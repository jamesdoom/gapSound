import type { db } from "../src/db";
import { socCatalog } from "../src/lib/soc-scenarios";
import { emptySocWorkspace } from "../src/lib/soc-workspace";
import { phishguardExample } from "../src/lib/phishguard";
import { updateSoc, readSoc } from "../src/services/soc";
import {
  readSocWorkspace,
  updateSocWorkspace,
} from "../src/services/soc-workspace";
import { updatePhishguardHistory } from "../src/services/phishguard-history";
import { updateRecall } from "../src/services/recall";
import { updateDefensiveLearning } from "../src/services/defensive-learning";
// Only the gated disposable manual fixture calls this; every write uses its passed database.
export async function seedDefensiveReview(
  database: typeof db,
  now = new Date(),
) {
  const completedCase = crypto.randomUUID(),
    scenario = socCatalog().find((s) => s.id === "harbor-lantern-logs")!;
  await updateSoc(
    {
      action: "start",
      id: completedCase,
      scenarioId: scenario.id,
      scenarioVersion: scenario.version,
    },
    database,
    now,
  );
  await updateSoc(
    {
      action: "submit",
      id: crypto.randomUUID(),
      caseId: completedCase,
      revision: 1,
      answers: Object.fromEntries(
        scenario.questions.map((q) => [q.id, q.correctChoiceId]),
      ),
    },
    database,
    now,
  );
  const context = (await readSocWorkspace({ caseId: completedCase }, database))
    .context;
  const document = {
    ...emptySocWorkspace(),
    notes:
      "Synthetic acceptance: analyst journal. Private learning fixture only.",
    severity: "medium",
    severityReason:
      "Original synthetic sign-in evidence needs scoped follow-up.",
    findings: "The supplied session evidence supports investigation.",
    unknowns: "Attribution and onward data movement remain unknown.",
    nextSteps: "Preserve evidence and verify through the established channel.",
    bookmarks: [
      { kind: "curated", id: "e4", note: "Curated success" },
      { kind: "log", id: "auth-4", note: "Captured event" },
    ],
    timeline: [
      {
        id: crypto.randomUUID(),
        reference: { kind: "log", id: "auth-4" },
        annotation: "Synthetic timeline note",
      },
    ],
  };
  await updateSocWorkspace(
    {
      action: "save",
      id: crypto.randomUUID(),
      caseId: completedCase,
      revision: 0,
      caseRevision: context.caseRevision,
      sourceToken: context.sourceToken,
      document,
    },
    database,
    now,
  );
  const socReport = await updateSocWorkspace(
    {
      action: "report",
      id: crypto.randomUUID(),
      caseId: completedCase,
      revision: 1,
      caseRevision: context.caseRevision,
      sourceToken: context.sourceToken,
      title: "Synthetic acceptance: SOC private report",
      reviewed: true,
    },
    database,
    now,
  );
  const input = {
    ...phishguardExample,
    body: phishguardExample.body + " SYNTHETIC_NATIVE_EMAIL_BODY",
    sanitized: true,
  };
  const title = "Synthetic acceptance: PhishGuard analysis";
  const p = await updatePhishguardHistory(
    { action: "preview", title, input },
    database,
    now,
  );
  if (!("previewHash" in p)) throw Error("Invalid synthetic analysis preview");
  const analysis = crypto.randomUUID();
  await updatePhishguardHistory(
    {
      action: "save",
      id: analysis,
      title,
      input,
      previewHash: p.previewHash,
      reviewed: true,
    },
    database,
    now,
  );
  const reportTitle = "Synthetic acceptance: PhishGuard private report",
    notes = "Synthetic analyst report notes. Heuristics remain unverified.";
  const rp = await updatePhishguardHistory(
    {
      action: "report-preview",
      analysisId: analysis,
      title: reportTitle,
      notes,
    },
    database,
    now,
  );
  if (!("previewHash" in rp)) throw Error("Invalid synthetic report preview");
  const phishReport = crypto.randomUUID();
  await updatePhishguardHistory(
    {
      action: "report",
      id: phishReport,
      analysisId: analysis,
      title: reportTitle,
      notes,
      previewHash: rp.previewHash,
      reviewed: true,
    },
    database,
    now,
  );
  const deck = crypto.randomUUID();
  await updateRecall(
    {
      action: "create",
      id: deck,
      deckId: null,
      deckRevision: null,
      document: {
        kind: "deck",
        title: "Synthetic defensive acceptance deck",
        description: "Disposable native review only.",
      },
    },
    database,
    now,
  );
  const selection = { kind: "phishguard-analysis", id: analysis };
  const drafts = [
    {
      kind: "notebook",
      title: "Synthetic defensive acceptance note",
      body: "Manually authored study: verify requests independently.",
      tags: "defensive acceptance",
    },
    {
      kind: "review",
      title: "Synthetic defensive acceptance concept",
      dueDay: now.toISOString().slice(0, 10),
    },
    {
      kind: "card",
      deckId: deck,
      deckRevision: 1,
      prompt: "What can a pasted authentication pass establish?",
      answer:
        "Only a reported claim; trusted delivery context and independent verification remain unknown.",
      explanation: "Original manually authored synthetic study content.",
      tags: ["defensive acceptance"],
    },
  ];
  const connections: string[] = [];
  for (const draft of drafts) {
    const p = await updateDefensiveLearning(
      { action: "preview", selection, draft },
      database,
      now,
    );
    if (!("previewHash" in p)) throw Error("Invalid synthetic study preview");
    const id = crypto.randomUUID();
    connections.push(id);
    await updateDefensiveLearning(
      {
        action: "save",
        id,
        selection,
        draft,
        previewHash: p.previewHash,
        reviewed: true,
      },
      database,
      now,
    );
  }
  const activeCase = crypto.randomUUID();
  await updateSoc(
    {
      action: "start",
      id: activeCase,
      scenarioId: "cross-source-containment",
      scenarioVersion: 1,
    },
    database,
    now,
  );
  if ((await readSoc({ id: activeCase }, database)).view?.status !== "active")
    throw Error("Invalid synthetic active SOC case");
  return {
    completedCase,
    activeCase,
    socReport: socReport.reportId!,
    analysis,
    phishReport,
    deck,
    connections,
  };
}
