import { z } from "zod";
export const ATTACK_RELEASE = "20.1";
export const ATTACK_COMMIT = "f59b03ecf828579d5f9e93683ce25b7e2e5fd9d7";
export const ATTACK_SOURCE = `https://raw.githubusercontent.com/mitre-attack/attack-stix-data/${ATTACK_COMMIT}/enterprise-attack/enterprise-attack-${ATTACK_RELEASE}.json`;
export const ATTACK_SHA256 =
  "539a843a7b53ed9749740b2123dddae3726b1a4831841c32aca740b011b910b5";
export const attackId = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^(?:TA\d{4}|T\d{4}(?:\.\d{3})?)$/);
export const attackQuery = z.object({
  query: z.string().max(200).default(""),
  kind: z.enum(["", "tactic", "technique", "subtechnique"]).default(""),
  tactic: z
    .string()
    .regex(/^(?:|TA\d{4})$/)
    .default(""),
  inactive: z.boolean().default(false),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
export const attackTarget = z.object({
  targetKind: z.enum(["cve", "note", "analysis"]),
  targetId: z.string().min(1).max(64),
});
export const attackLinkInput = attackTarget.extend({
  action: z.literal("link"),
  attackId,
  sourceToken: z.string().regex(/^[a-f0-9]{64}$/),
  revision: z.number().int().min(0).max(2147483646),
  assessment: z.enum(["hypothesis", "supported"]),
  rationale: z.string().trim().min(1).max(1000),
  confirmed: z.literal(true),
});
export const attackAction = z.union([
  z.object({ action: z.literal("import") }),
  attackLinkInput,
]);
export function attackUrl(id: string) {
  return (
    "https://attack.mitre.org/" +
    (id.startsWith("TA") ? "tactics/" : "techniques/") +
    id.replace(".", "/") +
    "/"
  );
}
