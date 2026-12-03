import { createHash } from "node:crypto";
import { normalizeSocLogs, socLogManifest, type SocLogSet } from "./soc-logs";
// Original reproducible synthetic records; no external collection or random generation.
export function packagedSocLogs(): SocLogSet {
  const records: unknown[] = [];
  for (let i = 0; i < 4; i++)
    records.push({
      kind: "authentication",
      id: `auth-${i + 1}`,
      at: new Date(Date.UTC(2026, 0, 7, 9, 0, i * 20)).toISOString(),
      asset: "portal.harbor-lantern.example",
      evidenceIds: [`e${i + 1}`],
      actor: "riley@harbor-lantern.example",
      sourceIp: "203.0.113.24",
      result: i === 3 ? "success" : "failure",
      method: "password",
      reason:
        i === 3
          ? "Password-only success; session synth-session-42"
          : "Incorrect password",
    });
  records.push({
    kind: "authentication",
    id: "auth-backup",
    at: "2026-01-07T09:05:00.000Z",
    asset: "backup.harbor-lantern.example",
    evidenceIds: ["e6", "e7"],
    actor: "svc-backup@harbor-lantern.example",
    sourceIp: "192.0.2.10",
    result: "success",
    method: "service-key",
    reason: "Approved synth-backup-daily job",
  });
  for (let i = 0; i < 30; i++) {
    const n = String(i + 1).padStart(2, "0"),
      at = new Date(Date.UTC(2026, 0, 7, 9, 6 + i)).toISOString(),
      base = { at, evidenceIds: [] };
    records.push({
      ...base,
      kind: "dns",
      id: `dns-${n}`,
      asset: "resolver.harbor-lantern.example",
      actor: "svc-backup@harbor-lantern.example",
      query:
        i % 10 === 0
          ? "retired-backup.harbor-lantern.example"
          : "backup-store.harbor-lantern.example",
      answer: i % 10 === 0 ? null : "198.51.100.40",
      rcode: i % 10 === 0 ? "NXDOMAIN" : "NOERROR",
    });
    records.push({
      ...base,
      kind: "http",
      id: `http-${n}`,
      asset: "status.harbor-lantern.example",
      actor: "svc-health@harbor-lantern.example",
      sourceIp: "192.0.2.20",
      method: "GET",
      path: "/health/" + n,
      status: i % 11 === 0 ? 503 : 200,
    });
    records.push({
      ...base,
      kind: "firewall",
      id: `firewall-${n}`,
      asset: "edge-fw.harbor-lantern.example",
      sourceIp: "192.0.2.10",
      destinationIp: "198.51.100.40",
      port: i % 9 === 0 ? 23 : 443,
      protocol: "tcp",
      action: i % 9 === 0 ? "blocked" : "allowed",
    });
    records.push({
      ...base,
      kind: "endpoint",
      id: `endpoint-${n}`,
      asset: "backup-worker.harbor-lantern.example",
      actor: "svc-backup@harbor-lantern.example",
      event: i % 2 === 0 ? "process-start" : "health-check",
      image: "synthetic-backup-agent",
      result: "observed",
    });
    records.push({
      ...base,
      kind: "cloud",
      id: `cloud-${n}`,
      asset: "audit.harbor-lantern.example",
      actor: "svc-monitor@harbor-lantern.example",
      sourceIp: "192.0.2.30",
      operation: i % 2 === 0 ? "ReadConfiguration" : "ListResources",
      resource: "synthetic-resource-index",
      result: i % 12 === 0 ? "denied" : "success",
    });
  }
  return normalizeSocLogs("harbor-lantern-context", 1, records);
}
export function socLogDigest(set: SocLogSet) {
  return createHash("sha256").update(JSON.stringify(set)).digest("hex");
}
export function packagedSocLogManifest() {
  const set = packagedSocLogs();
  return socLogManifest.parse({
    id: set.id,
    version: set.version,
    normalization: set.normalization,
    total: set.records.length,
    sha256: socLogDigest(set),
  });
}
