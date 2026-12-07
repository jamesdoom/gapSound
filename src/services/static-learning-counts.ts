import type {
  DefensiveSelection,
  DefensiveDraft,
} from "../lib/defensive-learning";
import { sql } from "drizzle-orm";
import type { db } from "../db";
type Reader = Pick<typeof db, "all">;
type CaseCounts = {
  retained: number;
  active: number;
  completed: number;
  ended: number;
  correct: number;
  questions: number;
};
// Numeric aggregates only: never return a case body, answer key, note or assessment reason.
export async function readStaticLearningCounts(tx: Reader) {
  const caseCounts = async (table: "vulnlab_cases" | "sentinel_cases") => {
    const [r] = await tx.all<CaseCounts>(
      sql`SELECT count(*) AS retained,coalesce(sum(status='active'),0) AS active,coalesce(sum(status='completed'),0) AS completed,coalesce(sum(status='abandoned'),0) AS ended,coalesce(sum(CASE WHEN status='completed' THEN json_extract(result,'$.correct') ELSE 0 END),0) AS correct,coalesce(sum(CASE WHEN status='completed' THEN json_extract(result,'$.total') ELSE 0 END),0) AS questions FROM ${sql.identifier(table)}`,
    );
    return r;
  };
  const vulnlab = await caseCounts("vulnlab_cases"),
    sentinel = await caseCounts("sentinel_cases");
  const [notebooks] = await tx.all<{
    cases: number;
    versions: number;
    reports: number;
  }>(
    sql`SELECT (SELECT count(*) FROM vulnlab_notebooks) AS cases,(SELECT count(*) FROM vulnlab_notebook_versions) AS versions,(SELECT count(*) FROM vulnlab_reports) AS reports`,
  );
  const [evaluations] = await tx.all<{
    cases: number;
    versions: number;
    criteria: number;
    unreviewed: number;
    needsWork: number;
    partial: number;
    confident: number;
  }>(
    sql`WITH latest AS (SELECT e.snapshot FROM sentinel_evaluations e WHERE e.revision=(SELECT max(v.revision) FROM sentinel_evaluations v WHERE v.case_id=e.case_id)), ratings AS (SELECT j.value AS assessment FROM latest,json_each(latest.snapshot,'$.document.assessments') j) SELECT (SELECT count(*) FROM latest) AS cases,(SELECT count(*) FROM sentinel_evaluations) AS versions,count(*) AS criteria,coalesce(sum(json_extract(assessment,'$.rating')='not-reviewed'),0) AS unreviewed,coalesce(sum(json_extract(assessment,'$.rating')='needs-work'),0) AS needsWork,coalesce(sum(json_extract(assessment,'$.rating')='partial'),0) AS partial,coalesce(sum(json_extract(assessment,'$.rating')='confident'),0) AS confident FROM ratings`,
  );
  const connections = await tx.all<{
    sourceKind: DefensiveSelection["kind"];
    targetKind: DefensiveDraft["kind"];
    total: number;
  }>(
    sql`SELECT source_kind AS sourceKind,target_kind AS targetKind,count(*) AS total FROM defensive_learning_connections WHERE source_kind IN ('vulnlab-case','vulnlab-notebook','vulnlab-report','sentinel-case','sentinel-evaluation') GROUP BY source_kind,target_kind ORDER BY source_kind,target_kind`,
  );
  return { vulnlab, sentinel, notebooks, evaluations, connections };
}
