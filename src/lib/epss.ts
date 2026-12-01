import { z } from "zod";
import { cveId } from "./cve-record";
export const epssAction = z.object({
  action: z.literal("lookup"),
  id: cveId,
  refresh: z.boolean().default(false),
});
export const epssSourceUrl = (id: string) =>
  "https://api.first.org/data/v1/epss?cve=" + cveId.parse(id) + "&limit=1";
const fraction = z.union([
  z.number().finite().min(0).max(1),
  z
    .string()
    .regex(/^(?:0(?:\.\d{1,18})?|1(?:\.0{1,18})?)$/)
    .transform(Number),
]);
const score = z.object({
  cve: cveId,
  epss: fraction,
  percentile: fraction,
  date: z.iso.date(),
});
export function normalizeEpss(raw: unknown, id: string, now = new Date()) {
  const body = z
    .object({
      status: z.literal("OK"),
      "status-code": z.literal(200),
      version: z.string().min(1).max(40),
      total: z.number().int().min(0).max(1),
      offset: z.literal(0),
      limit: z.number().int().min(1).max(10000),
      data: z.array(score).max(1),
    })
    .parse(raw);
  if (body.total !== body.data.length) throw Error("Incomplete EPSS response");
  const value = body.data[0];
  if (!value) return null;
  if (
    value.cve !== cveId.parse(id) ||
    value.date > now.toISOString().slice(0, 10) ||
    value.date < "2021-04-14"
  )
    throw Error("Unsupported EPSS identity/date");
  return {
    probability: value.epss,
    percentile: value.percentile,
    scoreDate: value.date,
    apiVersion: body.version,
  };
}
const storedScore = z.object({
  probability: z.number().finite().min(0).max(1),
  percentile: z.number().finite().min(0).max(1),
  scoreDate: z.iso.date(),
  retrievedAt: z.iso.datetime(),
  sourceUrl: z.string(),
  apiVersion: z.string().min(1).max(40),
});
type Row = {
  id: string;
  probability: number | null;
  percentile: number | null;
  scoreDate: string | null;
  retrievedAt: string | null;
  sourceUrl: string | null;
  apiVersion: string | null;
  lastAttempt: string | null;
  nextAttemptAt: string | null;
  outcome: string | null;
  error: string | null;
};
export function epssView(row: Row | null, now = new Date()) {
  if (!row) return null;
  const parsed = storedScore.safeParse(row),
    today = now.toISOString().slice(0, 10);
  const valid =
    parsed.success &&
    parsed.data.sourceUrl === epssSourceUrl(row.id) &&
    parsed.data.scoreDate <= today &&
    parsed.data.scoreDate >= "2021-04-14" &&
    Date.parse(parsed.data.retrievedAt) <= now.getTime();
  const value = valid && parsed.success ? parsed.data : null;
  return {
    ...value,
    probability: value?.probability ?? null,
    percentile: value?.percentile ?? null,
    scoreDate: value?.scoreDate ?? null,
    retrievedAt: value?.retrievedAt ?? null,
    sourceUrl: value?.sourceUrl ?? null,
    apiVersion: value?.apiVersion ?? null,
    stale:
      !!value &&
      (Date.parse(today) - Date.parse(value.scoreDate) > 86400000 ||
        now.getTime() - Date.parse(value.retrievedAt) >= 2 * 86400000),
    lastAttempt: row.lastAttempt,
    nextAttemptAt: row.nextAttemptAt,
    outcome: row.outcome,
    error:
      row.error ??
      (row.probability !== null && !value
        ? "Stored EPSS data could not be validated."
        : row.outcome === "pending"
          ? "EPSS lookup is in progress or was interrupted. Stored data may be incomplete."
          : null),
  };
}
export type EpssView = ReturnType<typeof epssView>;
