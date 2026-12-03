import { eq } from "drizzle-orm";
import { db } from "../db";
import { socCases, socLogSnapshots } from "../db/schema";
import { socScenario, type SocScenario } from "../lib/soc";
import {
  socLogSet,
  socLogQuery,
  socLogLabels,
  type SocLog,
} from "../lib/soc-logs";
import { socLogDigest } from "../lib/soc-log-data";
import { SocError } from "./soc";
export async function capturedSocLogs(
  database: Pick<typeof db, "select">,
  caseId: string,
  scenario: SocScenario,
) {
  const manifest = scenario.logDataset ?? null;
  let records: SocLog[] = [];
  if (manifest) {
    const [saved] = await database
      .select()
      .from(socLogSnapshots)
      .where(eq(socLogSnapshots.caseId, caseId))
      .limit(1);
    try {
      if (!saved) throw Error("Missing");
      const set = socLogSet.parse(JSON.parse(saved.snapshot));
      if (
        saved.datasetId !== manifest.id ||
        saved.datasetVersion !== manifest.version ||
        saved.sha256 !== manifest.sha256 ||
        set.id !== manifest.id ||
        set.version !== manifest.version ||
        set.normalization !== manifest.normalization ||
        set.records.length !== manifest.total ||
        socLogDigest(set) !== manifest.sha256 ||
        set.records.some((r) =>
          r.evidenceIds.some(
            (id) => !scenario.evidence.some((e) => e.id === id),
          ),
        )
      )
        throw Error("Mismatch");
      records = set.records;
    } catch {
      throw new SocError(
        "Captured SOC logs are unavailable or failed their integrity check. Saved cases, answers and results are preserved.",
        503,
      );
    }
  }
  return { manifest, records };
}
export async function readSocLogs(input: unknown, database: typeof db = db) {
  const filters = socLogQuery.parse(input);
  return database.transaction(async (tx) => {
    const [row] = await tx
      .select({ snapshot: socCases.snapshot })
      .from(socCases)
      .where(eq(socCases.id, filters.caseId))
      .limit(1);
    if (!row) throw new SocError("SOC case no longer exists.", 404);
    let scenario;
    try {
      scenario = socScenario.parse(JSON.parse(row.snapshot));
    } catch {
      throw new SocError(
        "Saved SOC scenario is invalid. Its data is preserved.",
        503,
      );
    }
    const { manifest, records } = await capturedSocLogs(
      tx,
      filters.caseId,
      scenario,
    );
    const text = filters.query.toLowerCase();
    const matches = records.filter(
      (r) =>
        (!filters.kind || r.kind === filters.kind) &&
        (!filters.asset || r.asset === filters.asset) &&
        (!filters.outcome || r.outcome === filters.outcome) &&
        (!filters.from || r.at >= filters.from) &&
        (!filters.to || r.at <= filters.to) &&
        (!text ||
          [
            r.id,
            r.kind,
            socLogLabels[r.kind],
            r.asset,
            r.actor,
            r.address ?? "",
            r.outcome,
            r.at,
            r.summary,
            ...r.evidenceIds,
            ...Object.values(r.details),
          ]
            .join("\n")
            .toLowerCase()
            .includes(text)),
    );
    const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
    matches.sort(
      (a, b) =>
        (filters.sort === "oldest"
          ? compare(a.at, b.at)
          : compare(b.at, a.at)) || compare(a.id, b.id),
    );
    const totalPages = Math.max(1, Math.ceil(matches.length / 20)),
      page = Math.min(filters.page, totalPages);
    const result = {
      caseId: filters.caseId,
      available: !!manifest,
      manifest,
      items: matches.slice((page - 1) * 20, page * 20),
      filters: { ...filters, page },
      facets: {
        assets: [...new Set(records.map((r) => r.asset))].sort(),
        kinds: [...new Set(records.map((r) => r.kind))].sort(),
        outcomes: [...new Set(records.map((r) => r.outcome))].sort(),
      },
      pagination: { page, totalPages, total: matches.length },
    };
    if (Buffer.byteLength(JSON.stringify(result)) > 65536)
      throw new SocError(
        "SOC log response exceeds its display bound. Data is preserved.",
        503,
      );
    return result;
  });
}
