import { createHash } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import {
  cveRecords,
  vulnerabilities,
  attackEntries,
  threatlensAnalyses as analyses,
} from "../db/schema";
import { recordSnapshot } from "../lib/cve-record";
import { publisherNotices } from "../lib/publisher-notices";
import {
  threatAction,
  threatDocument,
  threatListQuery,
  threatOutput,
  threatSource,
  type ThreatDocument,
  type ThreatSource,
  type ThreatQuestions,
} from "../lib/threatlens";
import { localThreatOutput, localThreatTurns } from "./threatlens-local";
import { executeStructuredAi } from "./ai/service";
import type { AiProvider } from "./ai/provider";
import {
  THREATLENS_AI_PROMPT_VERSION,
  THREATLENS_AI_SYSTEM,
} from "../lib/ai/threatlens-prompts";
export class ThreatLensError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
function clipped(value: string, maxBytes: number) {
  let text = "",
    size = 0;
  for (const character of value) {
    const next = Buffer.byteLength(character);
    if (size + next > maxBytes) break;
    text += character;
    size += next;
  }
  return { text, truncated: text !== value };
}
function boundQuestions(questions: ThreatQuestions) {
  if (Buffer.byteLength(JSON.stringify(questions)) > 10000)
    throw new ThreatLensError(
      "Follow-up context exceeds 10,000 bytes. Export or start another worksheet.",
    );
}
function documentFor(
  source: ThreatSource,
  level: ThreatDocument["level"],
  questions: ThreatQuestions,
): ThreatDocument {
  boundQuestions(questions);
  const document = threatDocument.parse({
    version: 1,
    engine: "local-worksheet",
    provider: null,
    model: null,
    promptVersion: "threatlens-local-v1",
    source,
    level,
    output: localThreatOutput(source),
    turns: localThreatTurns(source, questions),
    publisherNotices: source.publisherNotices,
  });
  if (Buffer.byteLength(JSON.stringify(document)) > 131072)
    throw new ThreatLensError(
      "Worksheet exceeds the 128 KiB bound. Use less selected material or fewer follow-ups.",
    );
  return document;
}
export async function validateThreatOutput(
  raw: unknown,
  source: ThreatSource,
  database: Pick<typeof db, "select"> = db,
) {
  const output = threatOutput.parse(raw);
  const allowed = new Set(source.references.map((r) => r.url));
  if (
    [...output.supportingReferences, ...output.learningResources].some(
      (r) => !allowed.has(r.url),
    )
  )
    throw new ThreatLensError("Unsupported analysis reference.");
  if (output.cweClassifications.some((id) => !source.cwes.includes(id)))
    throw new ThreatLensError(
      "CWE identifier is not supported by the selected authoritative CVE projection.",
    );
  if (output.indicators.some((i) => !source.text.includes(i.value)))
    throw new ThreatLensError(
      "Indicator is not present in the selected evidence.",
    );
  if (output.attackTechniques.length) {
    const ids = output.attackTechniques.map((t) => t.id),
      rows = await database
        .select()
        .from(attackEntries)
        .where(inArray(attackEntries.id, ids))
        .limit(20);
    if (
      output.attackTechniques.some(
        (t) =>
          !rows.some(
            (row) =>
              row.id === t.id &&
              row.name === t.name &&
              !row.revoked &&
              !row.deprecated &&
              row.kind !== "tactic",
          ),
      )
    )
      throw new ThreatLensError(
        "ATT&CK identifier is unavailable, inactive or mismatched in the stored catalog.",
      );
  }
  return output;
}
async function currentCveSource(
  id: string,
  database: Pick<typeof db, "select">,
) {
  const [record] = await database
    .select({
      snapshot: sql<
        string | null
      >`case when length(${cveRecords.snapshot})<=1048576 then ${cveRecords.snapshot} else null end`,
      lastSuccess: cveRecords.lastSuccess,
    })
    .from(cveRecords)
    .where(eq(cveRecords.id, id));
  const [kev] = await database
    .select()
    .from(vulnerabilities)
    .where(eq(vulnerabilities.id, id));
  let snapshot = null;
  try {
    if (record?.snapshot)
      snapshot = recordSnapshot.parse(JSON.parse(record.snapshot));
  } catch {
    throw new ThreatLensError(
      "Stored CVE projection is invalid. Refresh the authoritative record before review.",
      503,
    );
  }
  if (snapshot?.id !== id) snapshot = null;
  if (!snapshot && !kev)
    throw new ThreatLensError(
      "No validated stored CVE or KEV entry is available. Look up the identifier first; unavailable data is not evidence of safety.",
      404,
    );
  const referenceCandidates = [
    {
      label: "CVE Program record",
      url: "https://www.cve.org/CVERecord?id=" + id,
    },
    ...(kev
      ? [
          {
            label: "CISA KEV catalog",
            url: "https://www.cisa.gov/known-exploited-vulnerabilities-catalog",
          },
        ]
      : []),
    ...(snapshot?.references
      .slice(0, kev ? 4 : 5)
      .map((r) => ({ label: r.source.slice(0, 200), url: r.url })) ?? []),
  ];
  const references = [
    ...new Map(
      referenceCandidates.map((reference) => [reference.url, reference]),
    ).values(),
  ];
  const technologies = snapshot?.affected.length
    ? snapshot.affected
        .slice(0, 3)
        .map(
          (a) =>
            (a.vendor ?? "Unknown vendor") +
            " / " +
            (a.product ?? "Unknown product"),
        )
    : kev
      ? [kev.vendor + " / " + kev.product]
      : [];
  const projection = [
    id,
    snapshot?.state ?? "No validated CVE Program state",
    snapshot?.title ?? kev?.name ?? "",
    snapshot?.description ?? kev?.description ?? "",
    ...technologies,
    kev
      ? "Stored CISA KEV action: " + kev.action
      : "No stored KEV match; exploitation status unknown.",
  ].join("\n");
  const selected = clipped(projection, 8000),
    title = clipped(snapshot?.title ?? kev?.name ?? id, 200);
  return threatSource.parse({
    kind: "cve",
    title: title.text || id,
    text: selected.text,
    fingerprint: digest({
      snapshot: record?.snapshot ?? null,
      kev: kev ? { ...kev, ingestedAt: undefined } : null,
    }),
    cveId: id,
    state: snapshot?.state ?? null,
    fetchedAt: record?.lastSuccess ?? null,
    technologies,
    cwes: snapshot?.cwes ?? [],
    cvss: snapshot?.metrics[0]?.score ?? null,
    kev: !!kev,
    kevAction: kev ? clipped(kev.action, 2000).text : null,
    references,
    truncated:
      selected.truncated ||
      title.truncated ||
      !!snapshot?.truncated ||
      (snapshot?.affected.length ?? 0) > 3 ||
      (snapshot?.references.length ?? 0) > (kev ? 4 : 5) ||
      (kev?.action.length ?? 0) > 2000,
    publisherNotices,
  });
}
export async function prepareThreatLens(
  input: unknown,
  database: typeof db = db,
) {
  const request = threatAction.parse(input);
  if (
    request.action !== "preview" &&
    request.action !== "review" &&
    request.action !== "save"
  )
    throw new ThreatLensError("Invalid source selection.");
  let source: ThreatSource;
  if (request.source.kind === "text") {
    if (Buffer.byteLength(JSON.stringify(request.source)) > 12000)
      throw new ThreatLensError(
        "Selected text exceeds the 12,000-byte envelope. Paste a shorter sanitized selection.",
      );
    source = threatSource.parse({
      kind: "text",
      title: request.source.title,
      text: request.source.text,
      fingerprint: digest(request.source),
      cveId: null,
      state: null,
      fetchedAt: null,
      technologies: [],
      cwes: [],
      cvss: null,
      kev: false,
      kevAction: null,
      references: [],
      truncated: false,
      publisherNotices,
    });
  } else {
    const selectedId = request.source.id;
    source = await database.transaction((tx) =>
      currentCveSource(selectedId, tx),
    );
  }
  return {
    source,
    level: request.level,
    previewToken: digest({
      source,
      level: request.level,
      version: "threatlens-local-v1",
    }),
    outboundEnabled: false as const,
  };
}
export async function reviewThreatLens(
  input: unknown,
  database: typeof db = db,
  options: { provider?: AiProvider | null; signal?: AbortSignal } = {},
) {
  const request = threatAction.parse(input);
  if (request.action !== "review")
    throw new ThreatLensError("Invalid review action.");
  boundQuestions(request.questions);
  const preview = await prepareThreatLens(request, database);
  if (preview.previewToken !== request.previewToken)
    throw new ThreatLensError(
      "Selected source changed. Your draft is preserved; prepare a new preview before review or save.",
      409,
    );
  if (request.engine === "ai")
    return executeStructuredAi(
      { evidence: [{ id: "selected_source", text: preview.source.text }] },
      {
        version: THREATLENS_AI_PROMPT_VERSION,
        messages: (evidence) => [
          { role: "system", content: THREATLENS_AI_SYSTEM },
          {
            role: "user",
            content: JSON.stringify({
              untrustedEvidence: evidence.evidence,
              sourceReportedMetadata: {
                cveId: preview.source.cveId,
                cwes: preview.source.cwes,
                references: preview.source.references,
              },
              level: request.level,
              untrustedFollowupContext: request.questions,
            }),
          },
        ],
        validate: (raw) => validateThreatOutput(raw, preview.source, database),
      },
      { database, ...options },
    );
  return {
    status: "ok" as const,
    document: documentFor(preview.source, request.level, request.questions),
  };
}
export async function listThreatLens(input: unknown, database: typeof db = db) {
  const query = threatListQuery.parse(input),
    condition = query.query
      ? sql`instr(lower(${analyses.title} || ' ' || coalesce(${analyses.cveId},'')),lower(${query.query}))>0`
      : undefined;
  const [count] = await database
      .select({ total: sql<number>`count(*)` })
      .from(analyses)
      .where(condition),
    totalPages = Math.max(1, Math.ceil(count.total / 20)),
    page = Math.min(query.page, totalPages);
  const items = await database
    .select({
      id: analyses.id,
      title: analyses.title,
      sourceKind: analyses.sourceKind,
      cveId: analyses.cveId,
      engine: analyses.engine,
      revision: analyses.revision,
      createdAt: analyses.createdAt,
      updatedAt: analyses.updatedAt,
    })
    .from(analyses)
    .where(condition)
    .orderBy(desc(analyses.createdAt), desc(analyses.id))
    .limit(20)
    .offset((page - 1) * 20);
  return { items, total: count.total, totalPages, page };
}
export async function readThreatLens(
  idInput: unknown,
  database: Pick<typeof db, "select"> = db,
) {
  const id = z.uuid().parse(idInput);
  const [row] = await database
    .select({
      id: analyses.id,
      title: analyses.title,
      revision: analyses.revision,
      createdAt: analyses.createdAt,
      updatedAt: analyses.updatedAt,
      document: sql<string>`case when length(${analyses.document})<=131072 then ${analyses.document} else '' end`,
    })
    .from(analyses)
    .where(eq(analyses.id, id));
  if (!row)
    throw new ThreatLensError("Saved ThreatLens worksheet was not found.", 404);
  try {
    const document = threatDocument.parse(JSON.parse(row.document));
    if (Buffer.byteLength(row.document) > 131072) throw Error("Size");
    return { ...row, document };
  } catch {
    throw new ThreatLensError(
      "Saved ThreatLens worksheet could not be validated. Preserve the database/backup for review.",
      503,
    );
  }
}
function prefixQuestions(current: ThreatDocument, questions: ThreatQuestions) {
  if (
    questions.length < current.turns.length ||
    current.turns.some(
      (turn, index) =>
        turn.question !== questions[index]?.question ||
        turn.focus !== questions[index]?.focus,
    )
  )
    throw new ThreatLensError(
      "Saved follow-up history cannot be removed or rewritten. Reload the saved worksheet and append questions.",
      409,
    );
}
function appendDocument(
  current: ThreatDocument,
  questions: ThreatQuestions,
): ThreatDocument {
  boundQuestions(questions);
  const document = threatDocument.parse({
    ...current,
    turns: [
      ...current.turns,
      ...localThreatTurns(
        current.source,
        questions.slice(current.turns.length),
      ),
    ],
  });
  if (Buffer.byteLength(JSON.stringify(document)) > 131072)
    throw new ThreatLensError(
      "Worksheet exceeds the 128 KiB bound. Use fewer follow-ups.",
    );
  return document;
}
export async function reviewSavedThreatLens(
  input: unknown,
  database: typeof db = db,
) {
  const request = threatAction.parse(input);
  if (request.action !== "review-saved")
    throw new ThreatLensError("Invalid saved review action.");
  const current = await readThreatLens(request.id, database);
  if (current.revision !== request.revision)
    throw new ThreatLensError(
      "Saved worksheet changed in another view. Your draft is preserved; reopen its latest version.",
      409,
    );
  prefixQuestions(current.document, request.questions);
  return {
    status: "ok" as const,
    document: appendDocument(current.document, request.questions),
  };
}
export async function saveThreatLens(
  input: unknown,
  database: typeof db = db,
  now = new Date(),
) {
  const request = threatAction.parse(input);
  if (request.action !== "save" && request.action !== "save-followups")
    throw new ThreatLensError("Invalid save action.");
  let document: ThreatDocument;
  if (request.action === "save") {
    const preview = await prepareThreatLens(request, database);
    if (preview.previewToken !== request.previewToken)
      throw new ThreatLensError(
        "Selected source changed. Prepare a new preview before saving; your draft was preserved.",
        409,
      );
    document = documentFor(preview.source, request.level, request.questions);
  } else {
    const current = await readThreatLens(request.id, database);
    if (current.revision !== request.revision)
      throw new ThreatLensError(
        "Saved worksheet changed in another view. Your draft is preserved.",
        409,
      );
    prefixQuestions(current.document, request.questions);
    document = appendDocument(current.document, request.questions);
  }
  await validateThreatOutput(document.output, document.source, database);
  const encoded = JSON.stringify(document);
  return database.transaction(async (tx) => {
    if (request.action === "save-followups") {
      const updated = await tx
        .update(analyses)
        .set({
          document: encoded,
          revision: request.revision + 1,
          updatedAt: now.toISOString(),
        })
        .where(
          and(
            eq(analyses.id, request.id),
            eq(analyses.revision, request.revision),
          ),
        )
        .returning({ id: analyses.id });
      if (!updated.length)
        throw new ThreatLensError(
          "Saved worksheet changed in another view. Your draft is preserved.",
          409,
        );
      return { id: request.id, revision: request.revision + 1 };
    }
    const [existing] = await tx
      .select({ document: analyses.document, revision: analyses.revision })
      .from(analyses)
      .where(eq(analyses.id, request.saveId));
    if (existing) {
      if (existing.document !== encoded)
        throw new ThreatLensError(
          "This saved worksheet already changed. Reopen its latest version; your draft is preserved.",
          409,
        );
      return { id: request.saveId, revision: existing.revision };
    }
    if (document.source.kind === "cve" && document.source.cveId) {
      const current = await currentCveSource(document.source.cveId, tx);
      if (current.fingerprint !== document.source.fingerprint)
        throw new ThreatLensError(
          "CVE source changed while saving. Prepare a new preview; your draft is preserved.",
          409,
        );
    }
    const [count] = await tx
      .select({ total: sql<number>`count(*)` })
      .from(analyses);
    if (count.total >= 1000)
      throw new ThreatLensError(
        "Saved ThreatLens limit reached (1,000 worksheets). Export existing history; no automatic deletion occurs.",
        409,
      );
    const id = request.saveId;
    await tx.insert(analyses).values({
      id,
      title: document.source.title,
      sourceKind: document.source.kind,
      cveId: document.source.cveId,
      engine: document.engine,
      revision: 1,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      document: encoded,
    });
    return { id, revision: 1 };
  });
}
