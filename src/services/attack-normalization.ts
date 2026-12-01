import { z } from "zod";
import { ATTACK_RELEASE, attackId, attackUrl } from "../lib/attack";
const stixId = z.string().regex(/^[a-z-]+--[0-9a-f-]{36}$/);
const object = z.object({
  type: z.enum(["attack-pattern", "x-mitre-tactic"]),
  id: stixId,
  spec_version: z.literal("2.1"),
  name: z.string().min(1).max(500),
  description: z.string().max(20000).default(""),
  modified: z.iso.datetime(),
  x_mitre_version: z.string().min(1).max(40),
  revoked: z.boolean().default(false),
  x_mitre_deprecated: z.boolean().default(false),
  x_mitre_is_subtechnique: z.boolean().default(false),
  x_mitre_shortname: z
    .string()
    .regex(/^[a-z0-9-]{1,100}$/)
    .optional(),
  x_mitre_domains: z.array(z.string().max(100)).max(10),
  x_mitre_platforms: z.array(z.string().max(100)).max(40).default([]),
  external_references: z
    .array(
      z.object({
        source_name: z.string().max(500),
        external_id: z.string().max(100).optional(),
        url: z.string().max(4000).optional(),
      }),
    )
    .max(300),
  kill_chain_phases: z
    .array(
      z.object({
        kill_chain_name: z.string().max(100),
        phase_name: z.string().max(100),
      }),
    )
    .max(30)
    .default([]),
});
export function normalizeAttack(raw: unknown) {
  const bundle = z
    .object({
      type: z.literal("bundle"),
      id: stixId,
      objects: z.array(z.unknown()).min(3).max(40000),
    })
    .parse(raw);
  const candidates = bundle.objects.map((value) =>
    z.object({ type: z.string(), id: stixId }).passthrough().parse(value),
  );
  if (new Set(candidates.map((v) => v.id)).size !== candidates.length)
    throw Error("Duplicate STIX identity");
  const collections = candidates.filter((v) => v.type === "x-mitre-collection");
  if (collections.length !== 1) throw Error("Missing collection");
  const collection = z
    .object({
      id: z.literal("x-mitre-collection--1f5f1533-f617-4ca8-9ab4-6a02367fa019"),
      name: z.literal("Enterprise ATT&CK"),
      spec_version: z.literal("2.1"),
      x_mitre_version: z.literal(ATTACK_RELEASE),
      modified: z.iso.datetime(),
    })
    .parse(collections[0]);
  const parsed = candidates
    .filter((v) => v.type === "x-mitre-tactic" || v.type === "attack-pattern")
    .map((value) => object.parse(value));
  if (
    !parsed.some((v) => v.type === "x-mitre-tactic") ||
    !parsed.some((v) => v.type === "attack-pattern") ||
    parsed.length > 3000
  )
    throw Error("Incomplete or oversized catalog");
  const entries = parsed.map((value) => {
    if (!value.x_mitre_domains.includes("enterprise-attack"))
      throw Error("Unsupported domain");
    const refs = value.external_references.filter(
      (r) => r.source_name === "mitre-attack",
    );
    if (refs.length !== 1) throw Error("Ambiguous ATT&CK identity");
    const id = attackId.parse(refs[0].external_id),
      tactic = value.type === "x-mitre-tactic";
    if (
      tactic !== id.startsWith("TA") ||
      (!tactic && value.x_mitre_is_subtechnique !== id.includes("."))
    )
      throw Error("Inconsistent ATT&CK identity");
    if (
      (refs[0].url ?? "").replace(/\/$/, "") !==
      attackUrl(id).replace(/\/$/, "")
    )
      throw Error("Unexpected original URL");
    if (tactic && !value.x_mitre_shortname) throw Error("Missing tactic slug");
    return {
      id,
      stixId: value.id,
      kind: tactic
        ? "tactic"
        : value.x_mitre_is_subtechnique
          ? "subtechnique"
          : "technique",
      name: value.name,
      description: value.description,
      objectVersion: value.x_mitre_version,
      modifiedAt: value.modified,
      revoked: value.revoked,
      deprecated: value.x_mitre_deprecated,
      slug: value.x_mitre_shortname ?? null,
      parentId: id.includes(".") ? id.split(".")[0] : null,
      platforms: JSON.stringify(value.x_mitre_platforms),
      phases: value.kill_chain_phases
        .filter((p) => p.kill_chain_name === "mitre-attack")
        .map((p) => p.phase_name),
      url: attackUrl(id),
      release: ATTACK_RELEASE,
    };
  });
  if (new Set(entries.map((v) => v.id)).size !== entries.length)
    throw Error("Duplicate ATT&CK identity");
  const tactics = new Map(
    entries.filter((v) => v.kind === "tactic").map((v) => [v.slug!, v.id]),
  );
  if (tactics.size !== entries.filter((v) => v.kind === "tactic").length)
    throw Error("Duplicate tactic slug");
  const rows = entries.map(({ phases, ...entry }) => {
    if (
      entry.parentId &&
      !entries.some((v) => v.id === entry.parentId && v.kind === "technique")
    )
      throw Error("Missing parent technique");
    const tacticIds = phases.map((phase) => {
      const id = tactics.get(phase);
      if (!id) throw Error("Unknown tactic");
      return id;
    });
    return {
      ...entry,
      tactics: JSON.stringify([...new Set(tacticIds)].sort()),
    };
  });
  return { rows, modifiedAt: collection.modified, bundleId: bundle.id };
}
