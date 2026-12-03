import { z } from "zod";
export const socLogKinds = [
  "authentication",
  "dns",
  "http",
  "firewall",
  "endpoint",
  "cloud",
] as const;
export const socLogLabels: Record<(typeof socLogKinds)[number], string> = {
  authentication: "Authentication",
  dns: "DNS",
  http: "HTTP access",
  firewall: "Firewall",
  endpoint: "Endpoint",
  cloud: "Cloud audit",
};
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/);
const plain = z.string().min(1).max(200);
const address = z
  .ipv4()
  .refine(
    (s) => /^(192\.0\.2\.|198\.51\.100\.|203\.0\.113\.)/.test(s),
    "Use documentation IPv4 addresses",
  );
const domain = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9.-]+\.example$/i);
const timestamp = z.iso
  .datetime({ offset: true })
  .refine((s) => !/\.\d{4,}/.test(s), "Use at most millisecond precision")
  .transform((s) => new Date(s).toISOString());
const common = {
  id: slug,
  at: timestamp,
  asset: domain,
  evidenceIds: z.array(slug).max(6),
};
export const rawSocLog = z.discriminatedUnion("kind", [
  z
    .object({
      ...common,
      kind: z.literal("authentication"),
      actor: plain,
      sourceIp: address,
      result: z.enum(["success", "failure"]),
      method: z.enum(["password", "service-key"]),
      reason: plain,
    })
    .strict(),
  z
    .object({
      ...common,
      kind: z.literal("dns"),
      actor: plain,
      query: domain,
      answer: address.nullable(),
      rcode: z.enum(["NOERROR", "NXDOMAIN"]),
    })
    .strict()
    .refine(
      (s) => (s.rcode === "NOERROR" ? s.answer !== null : s.answer === null),
      "DNS answer must match response code",
    ),
  z
    .object({
      ...common,
      kind: z.literal("http"),
      actor: plain,
      sourceIp: address,
      method: z.enum(["GET", "POST"]),
      path: z.string().min(1).max(200).startsWith("/"),
      status: z.number().int().min(100).max(599),
    })
    .strict(),
  z
    .object({
      ...common,
      kind: z.literal("firewall"),
      sourceIp: address,
      destinationIp: address,
      port: z.number().int().min(1).max(65535),
      protocol: z.enum(["tcp", "udp"]),
      action: z.enum(["allowed", "blocked"]),
    })
    .strict(),
  z
    .object({
      ...common,
      kind: z.literal("endpoint"),
      actor: plain,
      event: z.enum(["process-start", "health-check"]),
      image: plain,
      result: z.enum(["observed", "failure"]),
    })
    .strict(),
  z
    .object({
      ...common,
      kind: z.literal("cloud"),
      actor: plain,
      sourceIp: address,
      operation: z.enum(["ReadConfiguration", "ListResources"]),
      resource: plain,
      result: z.enum(["success", "denied"]),
    })
    .strict(),
]);
export const normalizedSocLog = z
  .object({
    ...common,
    kind: z.enum(socLogKinds),
    actor: plain,
    address: address.nullable(),
    outcome: z.enum(["success", "failure", "allowed", "blocked", "observed"]),
    summary: z.string().min(1).max(600),
    details: z
      .record(z.string().regex(/^[a-z][a-zA-Z]{0,39}$/), z.string().max(200))
      .refine((d) => Object.keys(d).length <= 8, "Too many source fields"),
  })
  .strict();
export type SocLog = z.infer<typeof normalizedSocLog>;
export const socLogSet = z
  .object({
    id: slug,
    version: z.number().int().min(1).max(100),
    normalization: z.literal("soc-normalized-v1"),
    records: z.array(normalizedSocLog).min(1).max(500),
  })
  .strict()
  .refine(
    (s) => new Set(s.records.map((r) => r.id)).size === s.records.length,
    "Distinct log IDs required",
  )
  .refine(
    (s) => new Set(s.records.map((r) => r.asset)).size <= 50,
    "At most fifty assets",
  );
export type SocLogSet = z.infer<typeof socLogSet>;
export const socLogManifest = z
  .object({
    id: slug,
    version: z.number().int().min(1).max(100),
    normalization: z.literal("soc-normalized-v1"),
    total: z.number().int().min(1).max(500),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
export function normalizeSocLogs(
  id: string,
  version: number,
  input: unknown,
): SocLogSet {
  const raw = z.array(rawSocLog).min(1).max(500).parse(input);
  const records = raw.map((r) => {
    const base = {
      id: r.id,
      at: r.at,
      asset: r.asset,
      kind: r.kind,
      evidenceIds: r.evidenceIds,
    };
    switch (r.kind) {
      case "authentication":
        return {
          ...base,
          actor: r.actor,
          address: r.sourceIp,
          outcome: r.result,
          summary: `${r.actor}: ${r.result} (${r.method}); ${r.reason}`,
          details: { sourceIp: r.sourceIp, method: r.method, reason: r.reason },
        };
      case "dns":
        return {
          ...base,
          actor: r.actor,
          address: r.answer,
          outcome: r.rcode === "NOERROR" ? "success" : "failure",
          summary: `${r.actor} queried ${r.query}: ${r.rcode}`,
          details: {
            query: r.query,
            answer: r.answer ?? "No answer",
            rcode: r.rcode,
          },
        };
      case "http":
        return {
          ...base,
          actor: r.actor,
          address: r.sourceIp,
          outcome: r.status < 400 ? "success" : "failure",
          summary: `${r.method} ${r.path} → ${r.status}`,
          details: {
            sourceIp: r.sourceIp,
            method: r.method,
            path: r.path,
            status: String(r.status),
          },
        };
      case "firewall":
        return {
          ...base,
          actor: "Unattributed network flow",
          address: r.sourceIp,
          outcome: r.action,
          summary: `${r.action}: ${r.sourceIp} → ${r.destinationIp}:${r.port}/${r.protocol}`,
          details: {
            sourceIp: r.sourceIp,
            destinationIp: r.destinationIp,
            port: String(r.port),
            protocol: r.protocol,
            action: r.action,
          },
        };
      case "endpoint":
        return {
          ...base,
          actor: r.actor,
          address: null,
          outcome: r.result,
          summary: `${r.event}: ${r.image} (${r.result})`,
          details: { event: r.event, image: r.image, result: r.result },
        };
      case "cloud":
        return {
          ...base,
          actor: r.actor,
          address: r.sourceIp,
          outcome: r.result === "denied" ? "failure" : "success",
          summary: `${r.operation} ${r.resource}: ${r.result}`,
          details: {
            sourceIp: r.sourceIp,
            operation: r.operation,
            resource: r.resource,
            result: r.result,
          },
        };
    }
  });
  return socLogSet.parse({
    id,
    version,
    normalization: "soc-normalized-v1",
    records,
  });
}
export const socLogQuery = z
  .object({
    caseId: z.uuid(),
    query: z.string().trim().max(120).default(""),
    kind: z.enum(["", ...socLogKinds]).default(""),
    asset: z.string().trim().max(120).default(""),
    outcome: z
      .enum(["", "success", "failure", "allowed", "blocked", "observed"])
      .default(""),
    from: z.union([z.literal(""), timestamp]).default(""),
    to: z.union([z.literal(""), timestamp]).default(""),
    sort: z.enum(["oldest", "newest"]).default("oldest"),
    page: z.coerce.number().int().min(1).max(25).default(1),
  })
  .strict()
  .refine((q) => !q.from || !q.to || q.from <= q.to, "Time range is reversed");
