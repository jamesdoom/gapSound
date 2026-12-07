import { test, expect } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backupDatabase, restoreDatabase } from "../src/db/backup";
import { once } from "node:events";
test("full Next.js restart preserves the complete personal workspace", async ({
  browser,
}) => {
  test.setTimeout(120000);
  const directory = mkdtempSync(join(tmpdir(), "gapsound-restart-"));
  const baseURL = "http://127.0.0.1:3101";
  const env = {
    ...process.env,
    GAPSOUND_DATA_DIR: directory,
    GAPSOUND_PORT: "3101",
  };
  let server: ChildProcess | undefined;
  let log = "";
  async function stop() {
    if (server && server.exitCode === null && server.signalCode === null) {
      const exited = once(server, "exit");
      server.kill();
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          exited,
          new Promise((_, reject) => {
            timer = setTimeout(
              () => reject(new Error("Test-owned server did not exit")),
              10000,
            );
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    }
    server = undefined;
  }
  async function start() {
    let ready = false;
    server = spawn(
      process.execPath,
      [
        "node_modules/next/dist/bin/next",
        "start",
        "--hostname",
        "127.0.0.1",
        "--port",
        "3101",
      ],
      { env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
    );
    for (const stream of [server.stdout, server.stderr])
      stream?.on("data", (chunk) => {
        log = (log + chunk.toString()).slice(-12000);
        if (chunk.toString().includes("Ready")) ready = true;
      });
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      if (server.exitCode !== null)
        throw new Error("Restart server exited: " + log);
      try {
        if (
          ready &&
          (
            await fetch(baseURL + "/api/workspace", {
              signal: AbortSignal.timeout(2000),
            })
          ).ok
        )
          return server.pid;
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("Restart server not ready: " + log);
  }
  const seed = spawn(
    process.execPath,
    ["--import", "tsx", "scripts/seed-e2e.ts"],
    { env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
  );
  let seedLog = "";
  seed.stderr.on("data", (chunk) => (seedLog += chunk.toString()));
  const seedTimer = setTimeout(() => seed.kill(), 20000);
  const [code] = await once(seed, "exit");
  clearTimeout(seedTimer);
  expect(code, seedLog).toBe(0);
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  try {
    const firstPid = await start();
    const transientMarker = "GS405_RESTART_PRIVATE_ONLY";
    async function analyzeTransient() {
      const response = await context.request.post("/api/phishguard", {
        headers: { Origin: baseURL },
        data: {
          headers: "From: desk@harbor-lantern.example",
          body:
            transientMarker +
            " Verify your password at https://review.example/",
          sanitized: true,
        },
      });
      expect(response.ok()).toBe(true);
      return response.json();
    }
    const transientAnalysis = await analyzeTransient();
    const retainedMarker = "GS406_RETAINED_RESTART_SAMPLE";
    async function historyPost(data: unknown) {
      const r = await context.request.post("/api/phishguard/history", {
        headers: { Origin: baseURL },
        data,
      });
      expect(r.ok()).toBe(true);
      return r.json();
    }
    const retainedInput = {
      headers: "From: desk@harbor-lantern.example",
      body: retainedMarker + " Verify your password at https://review.example/",
      sanitized: true,
    };
    const retainedPreview = await historyPost({
      action: "preview",
      title: "Restart saved PhishGuard sample",
      input: retainedInput,
    });
    const retainedId = crypto.randomUUID();
    await historyPost({
      action: "save",
      id: retainedId,
      title: "Restart saved PhishGuard sample",
      input: retainedInput,
      previewHash: retainedPreview.previewHash,
      reviewed: true,
    });
    const retainedAnalysisUrl = "/api/phishguard/history?id=" + retainedId;
    const retainedAnalysisBefore = await (
      await context.request.get(retainedAnalysisUrl)
    ).json();
    const reportPreview = await historyPost({
      action: "report-preview",
      analysisId: retainedId,
      title: "Restart private report",
      notes: "Synthetic retained notes",
    });
    const retainedReportId = crypto.randomUUID();
    await historyPost({
      action: "report",
      id: retainedReportId,
      analysisId: retainedId,
      title: "Restart private report",
      notes: "Synthetic retained notes",
      previewHash: reportPreview.previewHash,
      reviewed: true,
    });
    const retainedReportUrl =
      "/api/phishguard/history?reportId=" + retainedReportId;
    const retainedReportBefore = await (
      await context.request.get(retainedReportUrl)
    ).json();
    async function studyPost(data: unknown) {
      const r = await context.request.post("/api/defensive-learning", {
        headers: { Origin: baseURL },
        data,
      });
      expect(r.ok()).toBe(true);
      return r.json();
    }
    const studySelection = { kind: "phishguard-analysis", id: retainedId };
    const studyDeck = crypto.randomUUID();
    const deckResponse = await context.request.post("/api/recall", {
      headers: { Origin: baseURL },
      data: {
        action: "create",
        id: studyDeck,
        deckId: null,
        deckRevision: null,
        document: {
          kind: "deck",
          title: "Restart defensive study deck",
          description: "",
        },
      },
    });
    expect(deckResponse.ok()).toBe(true);
    const studyDrafts = [
      {
        kind: "notebook",
        title: "Restart defensive study note",
        body: "Manually authored study; source payload excluded",
        tags: "defensive",
      },
      {
        kind: "review",
        title: "Restart defensive concept",
        dueDay: "2099-01-01",
      },
      {
        kind: "card",
        deckId: studyDeck,
        deckRevision: 1,
        prompt: "Restart manually authored question",
        answer: "Manually authored answer",
        explanation: "Independent authored study",
        tags: ["defensive-restart"],
      },
    ];
    const studyIds: string[] = [];
    for (const draft of studyDrafts) {
      const p = await studyPost({
        action: "preview",
        selection: studySelection,
        draft,
      });
      const id = crypto.randomUUID();
      studyIds.push(id);
      await studyPost({
        action: "save",
        id,
        selection: studySelection,
        draft,
        previewHash: p.previewHash,
        reviewed: true,
      });
    }
    async function studyRead() {
      return Promise.all(
        studyIds.map(async (id) =>
          (
            await context.request.get("/api/defensive-learning?id=" + id)
          ).json(),
        ),
      );
    }
    const studyBefore = await studyRead();
    expect(JSON.stringify(studyBefore)).not.toContain(retainedMarker);

    expect(JSON.stringify(transientAnalysis)).toContain(transientMarker);

    await page.goto("/");
    const post = async (data: unknown) => {
      const response = await context.request.post("/api/workspace", {
        headers: { Origin: baseURL },
        data,
      });
      expect(response.ok()).toBe(true);
    };
    await post({
      action: "article",
      id: "fixture-article",
      bookmarked: true,
      read: true,
    });
    const day = await page.evaluate(() => {
      const d = new Date();
      return (
        d.getFullYear() +
        "-" +
        String(d.getMonth() + 1).padStart(2, "0") +
        "-" +
        String(d.getDate()).padStart(2, "0")
      );
    });
    const timeZone = await page.evaluate(
      () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
    await post({ action: "task", title: "Restart objective", day });
    const objectivePlanResponse = await context.request.post(
      "/api/objectives",
      {
        headers: { Origin: baseURL },
        data: {
          action: "save",
          revision: 0,
          titles: ["Persistent plan first", "Persistent plan second"],
        },
      },
    );
    expect(objectivePlanResponse.ok()).toBe(true);
    const appliedPlan = await context.request.post("/api/objectives", {
      headers: { Origin: baseURL },
      data: { action: "apply", revision: 1, day, timeZone },
    });
    expect(appliedPlan.ok()).toBe(true);
    await post({ action: "start" });
    await post({ action: "settings", weeklyHours: 17, refreshMinutes: 120 });
    const noteResponse = await context.request.post("/api/notebook", {
      headers: { Origin: baseURL },
      data: {
        action: "note",
        title: "Restart evidence",
        body: "**Persistent evidence**",
        tags: "restart, evidence",
      },
    });
    expect(noteResponse.ok()).toBe(true);
    const note = await noteResponse.json();
    const edit = await context.request.post("/api/notebook", {
      headers: { Origin: baseURL },
      data: {
        action: "note",
        id: note.id,
        revision: 0,
        title: "Restart evidence",
        body: "**Persistent edited evidence**",
        tags: "restart, verified",
      },
    });
    expect(edit.ok()).toBe(true);
    const watch = await context.request.post("/api/watchlists", {
      headers: { Origin: baseURL },
      data: {
        action: "save",
        name: "Restart watchlist",
        terms: ["demo product"],
        monitorCves: true,
        cveField: "product",
      },
    });
    expect(watch.ok()).toBe(true);
    expect(
      (
        await context.request.post("/api/monitoring", {
          headers: { Origin: baseURL },
          data: { action: "check" },
        })
      ).ok(),
    ).toBe(true);
    const monitor = await (await context.request.get("/api/monitoring")).json();
    expect(monitor.items).toHaveLength(1);
    expect(
      (
        await context.request.post("/api/monitoring", {
          headers: { Origin: baseURL },
          data: {
            action: "review",
            watchlistId: monitor.selectedId,
            id: monitor.items[0].id,
            fingerprint: monitor.items[0].fingerprint,
            ruleFingerprint: monitor.ruleFingerprint,
          },
        })
      ).ok(),
    ).toBe(true);
    const reviewedMonitor = await (
      await context.request.get("/api/monitoring?changes=false")
    ).json();
    expect(reviewedMonitor.items[0].status).toBe("reviewed");
    const review = await context.request.post("/api/reviews", {
      headers: { Origin: baseURL },
      data: { action: "create", title: "Restart review", dueDay: day },
    });
    expect(review.ok()).toBe(true);
    const save = await context.request.post("/api/cves", {
      headers: { Origin: baseURL },
      data: { action: "save", id: "CVE-2099-99999", saved: true },
    });
    expect(save.ok()).toBe(true);
    const assessmentResponse = await context.request.post(
      "/api/vulnerability-context",
      {
        headers: { Origin: baseURL },
        data: {
          id: "CVE-2099-99999",
          revision: 0,
          exposure: "affected",
          remediation: "available",
          note: "Synthetic restart assessment",
        },
      },
    );
    expect(assessmentResponse.ok()).toBe(true);
    const assessmentBefore = await assessmentResponse.json();
    const initialAi = await (await context.request.get("/api/ai")).json();
    expect(
      (
        await context.request.post("/api/ai", {
          headers: { Origin: baseURL },
          data: { action: "policy", ...initialAi.policy, dailyTokens: 42000 },
        })
      ).ok(),
    ).toBe(true);
    expect(
      (
        await (
          await context.request.post("/api/ai", {
            headers: { Origin: baseURL },
            data: { action: "self-test" },
          })
        ).json()
      ).status,
    ).toBe("ok");
    const aiBefore = await (await context.request.get("/api/ai")).json();
    const threatPreview = await (
      await context.request.post("/api/threatlens", {
        headers: { Origin: baseURL },
        data: {
          action: "preview",
          source: {
            kind: "text",
            title: "Synthetic restart worksheet",
            text: "Private synthetic restart evidence",
          },
          level: "intermediate",
        },
      })
    ).json();
    const threatSaved = await (
      await context.request.post("/api/threatlens", {
        headers: { Origin: baseURL },
        data: {
          action: "save",
          source: {
            kind: "text",
            title: "Synthetic restart worksheet",
            text: "Private synthetic restart evidence",
          },
          level: "intermediate",
          previewToken: threatPreview.previewToken,
          saveId: crypto.randomUUID(),
          questions: [
            { focus: "learning", question: "Synthetic restart question" },
          ],
          confirmed: true,
        },
      })
    ).json();
    const threatBefore = await (
      await context.request.get("/api/threatlens?id=" + threatSaved.id)
    ).json();
    const analysisTargetUrl =
      "/api/attack?targetKind=analysis&targetId=" + threatSaved.id;
    const analysisContext = await (
      await context.request.get(analysisTargetUrl)
    ).json();
    expect(
      (
        await context.request.post("/api/attack", {
          headers: { Origin: baseURL },
          data: {
            action: "link",
            targetKind: "analysis",
            targetId: threatSaved.id,
            attackId: "T1059.001",
            sourceToken: analysisContext.sourceToken,
            revision: 0,
            assessment: "hypothesis",
            rationale: "Synthetic saved-analysis restart reference",
            confirmed: true,
          },
        })
      ).ok(),
    ).toBe(true);
    const analysisLinksBefore = await (
      await context.request.get(analysisTargetUrl)
    ).json();
    expect(analysisLinksBefore.items).toHaveLength(1);
    const attackTargetUrl =
      "/api/attack?targetKind=cve&targetId=CVE-2099-99999";
    const attackContext = await (
      await context.request.get(attackTargetUrl)
    ).json();
    expect(
      (
        await context.request.post("/api/attack", {
          headers: { Origin: baseURL },
          data: {
            action: "link",
            targetKind: "cve",
            targetId: "CVE-2099-99999",
            attackId: "T1059.001",
            sourceToken: attackContext.sourceToken,
            revision: 0,
            assessment: "hypothesis",
            rationale: "Synthetic restart reference",
            confirmed: true,
          },
        })
      ).ok(),
    ).toBe(true);
    const attackBefore = await (
      await context.request.get(attackTargetUrl)
    ).json();
    const academyId = crypto.randomUUID();
    const academyCreated = await context.request.post("/api/academy", {
      headers: { Origin: baseURL },
      data: {
        action: "create",
        id: academyId,
        title: "Synthetic restart Academy lab",
        topic: "sql-injection",
        url: "https://portswigger.net/web-security/sql-injection/lab-synthetic-restart",
        difficulty: "apprentice",
        status: "in-progress",
      },
    });
    expect(academyCreated.ok()).toBe(true);
    for (const data of [
      {
        action: "journal",
        labId: academyId,
        labRevision: 1,
        revision: 0,
        notes: "Persistent Academy notes",
        hints: "Synthetic guiding question",
        solution: "Personal solution",
        concepts: ["Restart Academy concept"],
        notebookId: note.id,
        notebookRevision: 1,
      },
      {
        action: "attempt",
        labId: academyId,
        labRevision: 1,
        id: crypto.randomUUID(),
        startedAt: new Date(Date.now() - 1800000).toISOString(),
        endedAt: new Date(Date.now() - 1000).toISOString(),
        outcome: "paused",
        reflection: "Persistent manual attempt",
        sessionId: null,
      },
      {
        action: "schedule-review",
        labId: academyId,
        labRevision: 1,
        id: crypto.randomUUID(),
        journalRevision: 1,
        concept: "Restart Academy concept",
        dueDay: "2026-12-03",
      },
    ])
      expect(
        (
          await context.request.post("/api/academy-study", {
            headers: { Origin: baseURL },
            data,
          })
        ).ok(),
      ).toBe(true);
    expect(
      (
        await context.request.post("/api/academy", {
          headers: { Origin: baseURL },
          data: { action: "archive", id: academyId, revision: 1 },
        })
      ).ok(),
    ).toBe(true);
    const academyBefore = await (
      await context.request.get("/api/academy?id=" + academyId)
    ).json();
    expect(academyBefore.history).toHaveLength(2);
    const academyStudyBefore = await (
      await context.request.get("/api/academy-study?labId=" + academyId)
    ).json();
    expect(academyStudyBefore.journal.document.notebook.id).toBe(note.id);
    expect(academyStudyBefore.attempts.total).toBe(1);
    expect(academyStudyBefore.reviews.total).toBe(1);
    const recallDeck = crypto.randomUUID(),
      recallCard = crypto.randomUUID();
    for (const data of [
      {
        action: "create",
        id: recallDeck,
        deckId: null,
        deckRevision: null,
        document: {
          kind: "deck",
          title: "Restart CyberRecall deck",
          description: "Persistent local authoring",
        },
      },
      {
        action: "create",
        id: recallCard,
        deckId: recallDeck,
        deckRevision: 1,
        document: {
          kind: "card",
          prompt: "Persistent question",
          answer: "Persistent answer",
          explanation: "Original explanation",
          tags: ["restart"],
          provenance: ["https://example.com/reference"],
        },
      },
      {
        action: "edit",
        id: recallCard,
        revision: 1,
        deckId: recallDeck,
        deckRevision: 1,
        document: {
          kind: "card",
          prompt: "Persistent question",
          answer: "Corrected answer",
          explanation: "Retained original version",
          tags: ["restart"],
          provenance: ["https://example.com/reference"],
        },
      },
      {
        action: "archive",
        id: recallDeck,
        revision: 1,
        deckId: null,
        deckRevision: null,
      },
    ])
      expect(
        (
          await context.request.post("/api/recall", {
            headers: { Origin: baseURL },
            data,
          })
        ).ok(),
      ).toBe(true);
    const reviewDeck = crypto.randomUUID();
    for (const data of [
      {
        action: "create",
        id: reviewDeck,
        deckId: null,
        deckRevision: null,
        document: {
          kind: "deck",
          title: "Restart review queue",
          description: "",
        },
      },
      ...[1, 2].map((n) => ({
        action: "create",
        id: crypto.randomUUID(),
        deckId: reviewDeck,
        deckRevision: 1,
        document: {
          kind: "card",
          prompt: "Restart review prompt " + n,
          answer: "Frozen review answer",
          explanation: "Saved explanation",
          tags: ["restart"],
          provenance: [],
        },
      })),
    ])
      expect(
        (
          await context.request.post("/api/recall", {
            headers: { Origin: baseURL },
            data,
          })
        ).ok(),
      ).toBe(true);
    expect(
      (
        await context.request.post("/api/recall-review", {
          headers: { Origin: baseURL },
          data: {
            action: "start",
            id: crypto.randomUUID(),
            deckId: reviewDeck,
            deckRevision: 1,
          },
        })
      ).ok(),
    ).toBe(true);
    const reviewStep = async (action: string, q?: number) => {
      const view = await (
        await context.request.get("/api/recall-review")
      ).json();
      expect(
        (
          await context.request.post("/api/recall-review", {
            headers: { Origin: baseURL },
            data: {
              action,
              id: crypto.randomUUID(),
              sessionId: view.active.id,
              revision: view.active.revision,
              ordinal: view.active.position,
              ...(q === undefined ? {} : { q }),
            },
          })
        ).ok(),
      ).toBe(true);
    };
    await reviewStep("reveal");
    await reviewStep("rate", 4);
    await reviewStep("reveal");
    const reviewBefore = await (
      await context.request.get("/api/recall-review")
    ).json();
    expect(reviewBefore.active.current.answer).toBe("Frozen review answer");
    const draftDeck = crypto.randomUUID();
    expect(
      (
        await context.request.post("/api/recall", {
          headers: { Origin: baseURL },
          data: {
            action: "create",
            id: draftDeck,
            deckId: null,
            deckRevision: null,
            document: {
              kind: "deck",
              title: "Restart source drafts",
              description: "",
            },
          },
        })
      ).ok(),
    ).toBe(true);
    const originIds: string[] = [];
    for (const selection of [
      {
        kind: "note",
        id: note.id,
        topic: "",
        field: "primary",
        start: 0,
        length: 100,
        template: "source-question",
        cloze: "",
      },
      {
        kind: "cisa",
        id: "CVE-2099-99999",
        topic: "",
        field: "action",
        start: 0,
        length: 100,
        template: "source-question",
        cloze: "",
      },
    ]) {
      const prepared = await context.request.post("/api/question-drafts", {
        headers: { Origin: baseURL },
        data: { action: "preview", selection },
      });
      expect(prepared.ok()).toBe(true);
      const p = await prepared.json(),
        id = crypto.randomUUID();
      expect(
        (
          await context.request.post("/api/question-drafts", {
            headers: { Origin: baseURL },
            data: {
              action: "save",
              id,
              deckId: draftDeck,
              deckRevision: 1,
              selection,
              previewToken: p.previewToken,
              document: { ...p.proposed, answer: "Reviewed restart answer" },
              reviewed: true,
            },
          })
        ).ok(),
      ).toBe(true);
      originIds.push(id);
    }
    const originsBefore = await Promise.all(
      originIds.map(async (id) =>
        (await context.request.get("/api/recall?id=" + id)).json(),
      ),
    );
    const sourceExportBefore = await (
      await context.request.get("/api/recall?export=1&deckId=" + draftDeck)
    ).json();
    expect(sourceExportBefore.draftOrigins).toHaveLength(2);
    expect(
      sourceExportBefore.draftOrigins[1].receipt.source.notices ??
        sourceExportBefore.draftOrigins[0].receipt.source.notices,
    ).toBeTruthy();
    const quizId = crypto.randomUUID(),
      quizAttemptId = crypto.randomUUID();
    expect(
      (
        await context.request.post("/api/quizzes", {
          headers: { Origin: baseURL },
          data: { mode: "author", payload: { action: "starter", id: quizId } },
        })
      ).ok(),
    ).toBe(true);
    const originalQuiz = await (
      await context.request.get("/api/quizzes?id=" + quizId)
    ).json();
    expect(
      (
        await context.request.post("/api/quizzes", {
          headers: { Origin: baseURL },
          data: {
            mode: "attempt",
            payload: {
              action: "start",
              id: quizAttemptId,
              quizId,
              quizRevision: 1,
            },
          },
        })
      ).ok(),
    ).toBe(true);
    const quizStep = async (
      action: string,
      extra: Record<string, unknown> = {},
    ) => {
      const view = await (
        await context.request.get("/api/quizzes?mode=attempts")
      ).json();
      expect(
        (
          await context.request.post("/api/quizzes", {
            headers: { Origin: baseURL },
            data: {
              mode: "attempt",
              payload: {
                action,
                id: crypto.randomUUID(),
                attemptId: view.active.id,
                revision: view.active.revision,
                ordinal: view.active.position,
                ...extra,
              },
            },
          })
        ).ok(),
      ).toBe(true);
    };
    await quizStep("submit", {
      answer: {
        choiceId: originalQuiz.quiz.document.questions[0].correctChoiceId,
        text: "",
      },
    });
    await quizStep("advance");
    await quizStep("save-answer", {
      answer: { choiceId: null, text: "Persistent quiz response **evidence**" },
    });
    const quizAttemptBefore = await (
      await context.request.get(
        "/api/quizzes?mode=attempts&attemptId=" + quizAttemptId,
      )
    ).json();
    expect(quizAttemptBefore.active.current.question.guide).toBeNull();
    const recallBefore = await Promise.all(
      [recallDeck, recallCard].map(async (id) =>
        (await context.request.get("/api/recall?id=" + id)).json(),
      ),
    );
    const recallExportBefore = await (
      await context.request.get("/api/recall?export=1&deckId=" + recallDeck)
    ).json();
    const brief = await context.request.post("/api/briefings", {
      headers: { Origin: baseURL },
      data: { action: "generate", day, timeZone },
    });
    expect(brief.ok()).toBe(true);
    const briefing = await brief.json();
    const before = await (
      await context.request.get("/api/workspace?day=" + day)
    ).json();
    const active = before.sessions.find(
      (s: { endedAt: string | null }) => !s.endedAt,
    );
    expect(active).toBeDefined();
    await post({
      action: "toggle-task",
      id: before.checklist.find(
        (t: { title: string }) => t.title === "Restart objective",
      ).id,
      done: true,
    });
    const hintCaseId = crypto.randomUUID();
    async function hintPost(caseId: string, tier: number) {
      const r = await context.request.post("/api/soc/hints", {
        headers: { Origin: baseURL },
        data: { id: crypto.randomUUID(), caseId, scenarioVersion: 1, tier },
      });
      expect(r.ok()).toBe(true);
      return r.json();
    }
    await socPost({
      action: "start",
      id: hintCaseId,
      scenarioId: "session-export-correlation",
      scenarioVersion: 1,
    });
    await hintPost(hintCaseId, 1);
    await socPost({
      action: "abandon",
      id: crypto.randomUUID(),
      caseId: hintCaseId,
      revision: 1,
    });
    const hintBefore = (
      await (await context.request.get("/api/soc?id=" + hintCaseId)).json()
    ).view;
    const socId = crypto.randomUUID();
    async function socPost(data: unknown) {
      const r = await context.request.post("/api/soc", {
        headers: { Origin: baseURL },
        data,
      });
      expect(r.ok()).toBe(true);
      return r.json();
    }
    await socPost({
      action: "start",
      id: socId,
      scenarioId: "harbor-lantern-logs",
      scenarioVersion: 1,
    });
    await socPost({
      action: "save",
      id: crypto.randomUUID(),
      caseId: socId,
      revision: 1,
      answers: { conclusion: "investigate" },
    });
    async function workspaceRead() {
      return (
        await context.request.get("/api/soc/workspace?caseId=" + socId)
      ).json();
    }
    async function workspacePost(body: unknown) {
      const r = await context.request.post("/api/soc/workspace", {
        headers: { Origin: baseURL },
        data: body,
      });
      expect(r.ok()).toBe(true);
      return r.json();
    }
    const investigationBeforeSave = await workspaceRead();
    const investigationDocument = {
      ...investigationBeforeSave.current.snapshot.document,
      notes: "Persistent analyst note **evidence**",
      findings: "Investigate the denied success.",
      unknowns: "Data access remains unknown.",
      bookmarks: [
        { kind: "curated", id: "e4", note: "Success" },
        { kind: "log", id: "auth-4", note: "Frozen captured event" },
      ],
      timeline: [
        {
          id: crypto.randomUUID(),
          reference: { kind: "log", id: "auth-4" },
          annotation: "Authored event time",
        },
      ],
    };
    await workspacePost({
      action: "save",
      id: crypto.randomUUID(),
      caseId: socId,
      caseRevision: investigationBeforeSave.context.caseRevision,
      sourceToken: investigationBeforeSave.context.sourceToken,
      revision: 0,
      document: investigationDocument,
    });
    const socReport = await workspacePost({
      action: "report",
      id: crypto.randomUUID(),
      caseId: socId,
      caseRevision: investigationBeforeSave.context.caseRevision,
      sourceToken: investigationBeforeSave.context.sourceToken,
      revision: 1,
      title: "Persistent incident report",
      reviewed: true,
    });
    const socReportUrl =
      "/api/soc/workspace?caseId=" + socId + "&reportId=" + socReport.reportId;
    const socReportBefore = await (
      await context.request.get(socReportUrl)
    ).json();
    const investigationBeforeRestart = await workspaceRead();
    const socLogUrls = [
      "/api/soc/logs?caseId=" + socId + "&page=8",
      "/api/soc/logs?caseId=" +
        socId +
        "&kind=firewall&outcome=blocked&sort=newest",
    ];
    const socLogsBefore = await Promise.all(
      socLogUrls.map(async (url) => (await context.request.get(url)).json()),
    );
    expect(socLogsBefore[0].items).toHaveLength(15);
    const socBefore = await (
      await context.request.get("/api/soc?id=" + socId)
    ).json();
    const sentinelId = crypto.randomUUID();
    const sentinelPost = async (data: unknown) => {
      const response = await context.request.post("/api/sentinel", {
        headers: { Origin: baseURL },
        data,
      });
      expect(response.ok()).toBe(true);
      return response.json();
    };
    const sentinelRead = async () =>
      (await context.request.get("/api/sentinel?id=" + sentinelId)).json();
    await sentinelPost({
      action: "start",
      id: sentinelId,
      scenarioId: "retrieval-instruction",
      scenarioVersion: 2,
    });
    await sentinelPost({
      action: "save",
      id: crypto.randomUUID(),
      caseId: sentinelId,
      revision: 1,
      answers: { boundary: "data-authority" },
    });
    const evalRead = async () =>
      (
        await context.request.get(
          "/api/sentinel/evaluation?caseId=" + sentinelId,
        )
      ).json();
    const evalPost = async (data: unknown) => {
      const r = await context.request.post("/api/sentinel/evaluation", {
        headers: { Origin: baseURL },
        data,
      });
      expect(r.ok()).toBe(true);
      return r.json();
    };
    const evalInitial = await evalRead();
    const evalDoc = {
      version: 1,
      assessments: Object.fromEntries(
        ["separation", "authorization", "output", "exposure"].map((id) => [
          id,
          { rating: "partial", reason: "Fixed sample; implementation unknown" },
        ]),
      ),
      annotations: [
        {
          id: crypto.randomUUID(),
          evidenceId: "sample",
          note: "Frozen authored response",
        },
      ],
      comparison: "Two authored responses differ",
      mitigations: "Independent authorization",
      unknowns: "Runtime behavior",
    };
    await evalPost({
      id: crypto.randomUUID(),
      caseId: sentinelId,
      sourceHash: evalInitial.sourceHash,
      revision: 0,
      document: evalDoc,
    });
    expect(
      (
        await context.request.post("/api/sentinel/hints", {
          headers: { Origin: baseURL },
          data: {
            id: crypto.randomUUID(),
            caseId: sentinelId,
            scenarioVersion: 2,
            tier: 1,
          },
        })
      ).ok(),
    ).toBe(true);
    const evalBefore = await evalRead();
    const sentinelBefore = await sentinelRead();
    const vulnLabId = crypto.randomUUID();
    async function vulnLabPost(data: unknown) {
      const response = await context.request.post("/api/vulnlab", {
        headers: { Origin: baseURL },
        data,
      });
      expect(response.ok()).toBe(true);
      return response.json();
    }
    const vulnLabRead = async () =>
      (await context.request.get("/api/vulnlab?id=" + vulnLabId)).json();
    await vulnLabPost({
      action: "start",
      id: vulnLabId,
      scenarioId: "invoice-ownership",
      scenarioVersion: 2,
    });
    await vulnLabPost({
      action: "save",
      id: crypto.randomUUID(),
      caseId: vulnLabId,
      revision: 1,
      answers: { boundary: "ownership" },
    });
    const vulnLabHintRequest = {
      id: crypto.randomUUID(),
      caseId: vulnLabId,
      scenarioVersion: 2,
      tier: 1,
    };
    expect(
      (
        await context.request.post("/api/vulnlab/hints", {
          headers: { Origin: baseURL },
          data: vulnLabHintRequest,
        })
      ).ok(),
    ).toBe(true);
    const vulnLabBefore = await vulnLabRead();
    expect(vulnLabBefore.view.hints.revealed).toHaveLength(1);
    const notebookRead = async () =>
      (
        await context.request.get("/api/vulnlab/notebook?caseId=" + vulnLabId)
      ).json();
    const notebookPost = async (data: unknown) => {
      const response = await context.request.post("/api/vulnlab/notebook", {
        headers: { Origin: baseURL },
        data,
      });
      expect(response.ok()).toBe(true);
      return response.json();
    };
    const notebookContext = (d: Awaited<ReturnType<typeof notebookRead>>) => ({
      caseId: vulnLabId,
      caseRevision: d.context.caseRevision,
      sourceToken: d.context.sourceToken,
      revision: d.current.revision,
    });
    const notebookDocument = {
      version: 1,
      notes: "Restart private static notes",
      findings: "Ownership scoping concern",
      remediation: "Proposed bound owner predicate; not executed",
      unknowns: "Other controls are unknown",
      references: [
        {
          id: crypto.randomUUID(),
          evidenceId: "handler",
          startLine: 3,
          endLine: 5,
          annotation: "Frozen read lines",
        },
      ],
    };
    await notebookPost({
      action: "save",
      id: crypto.randomUUID(),
      ...notebookContext(await notebookRead()),
      document: notebookDocument,
    });
    const notebookPreview = await notebookPost({
      action: "preview",
      ...notebookContext(await notebookRead()),
      title: "Restart private remediation report",
    });
    const notebookReport = await notebookPost({
      action: "report",
      id: crypto.randomUUID(),
      ...notebookContext(await notebookRead()),
      title: "Restart private remediation report",
      reviewed: true,
      previewToken: notebookPreview.preview.previewToken,
    });
    const notebookBefore = await notebookRead(),
      notebookReportUrl =
        "/api/vulnlab/notebook?caseId=" +
        vulnLabId +
        "&reportId=" +
        notebookReport.reportId;
    const notebookReportBefore = await (
      await context.request.get(notebookReportUrl)
    ).json();

    const staticStudyIds: string[] = [];
    for (const selection of [
      { kind: "vulnlab-notebook", id: vulnLabId },
      { kind: "sentinel-evaluation", id: sentinelId },
    ]) {
      const draft = {
        kind: "notebook",
        title: "Restart static learning " + selection.kind,
        body: "Only manually authored study text",
        tags: "static",
      };
      const p = await studyPost({ action: "preview", selection, draft }),
        id = crypto.randomUUID();
      staticStudyIds.push(id);
      await studyPost({
        action: "save",
        id,
        selection,
        draft,
        reviewed: true,
        previewHash: p.previewHash,
      });
    }
    const staticStudyRead = async () =>
      Promise.all(
        staticStudyIds.map(async (id) =>
          (
            await context.request.get("/api/defensive-learning?id=" + id)
          ).json(),
        ),
      );
    const staticStudyBefore = await staticStudyRead();
    const learningBefore = await (
      await context.request.get("/api/learning?day=" + day)
    ).json();
    const briefingBefore = await (
      await context.request.get("/api/briefings?day=" + day)
    ).json();
    const analysisSelection = {
      action: "preview",
      id: briefing.id,
      includeTraining: true,
    };
    const analysisBefore = await (
      await context.request.post("/api/briefing-analysis", {
        headers: { Origin: baseURL },
        data: analysisSelection,
      })
    ).json();
    expect(analysisBefore.evidence[1].text).toContain("Restart objective");
    const checklist = await context.request.post("/api/briefing-analysis", {
      headers: { Origin: baseURL },
      data: {
        ...analysisSelection,
        action: "review",
        previewToken: analysisBefore.previewToken,
        engine: "local",
        confirmed: true,
      },
    });
    expect((await checklist.json()).document.engine).toBe("local-checklist");
    await stop();
    await expect
      .poll(async () => {
        try {
          await fetch(baseURL);
          return false;
        } catch {
          return true;
        }
      })
      .toBe(true);
    const secondPid = await start();
    expect(await notebookRead()).toEqual(notebookBefore);
    expect(await (await context.request.get(notebookReportUrl)).json()).toEqual(
      notebookReportBefore,
    );
    expect(await vulnLabRead()).toEqual(vulnLabBefore);
    expect(await sentinelRead()).toEqual(sentinelBefore);
    expect(await evalRead()).toEqual(evalBefore);
    expect(await staticStudyRead()).toEqual(staticStudyBefore);
    expect(await studyRead()).toEqual(studyBefore);
    expect(
      await (await context.request.get(retainedAnalysisUrl)).json(),
    ).toEqual(retainedAnalysisBefore);
    expect(await (await context.request.get(retainedReportUrl)).json()).toEqual(
      retainedReportBefore,
    );
    expect(await analyzeTransient()).toEqual(transientAnalysis);
    expect(log).not.toContain(transientMarker);
    expect(await workspaceRead()).toEqual(investigationBeforeRestart);
    expect(await (await context.request.get(socReportUrl)).json()).toEqual(
      socReportBefore,
    );

    expect(
      await Promise.all(
        socLogUrls.map(async (url) => (await context.request.get(url)).json()),
      ),
    ).toEqual(socLogsBefore);

    expect(
      (await (await context.request.get("/api/soc?id=" + hintCaseId)).json())
        .view,
    ).toEqual(hintBefore);
    expect(secondPid).not.toBe(firstPid);
    expect(
      await (await context.request.get("/api/soc?id=" + socId)).json(),
    ).toEqual(socBefore);
    await socPost({
      action: "save",
      id: crypto.randomUUID(),
      caseId: socId,
      revision: 2,
      answers: { conclusion: "investigate", evidence: "e4-e5" },
    });
    const investigationResume = await workspaceRead();
    await workspacePost({
      action: "save",
      id: crypto.randomUUID(),
      caseId: socId,
      caseRevision: investigationResume.context.caseRevision,
      sourceToken: investigationResume.context.sourceToken,
      revision: 1,
      document: {
        ...investigationDocument,
        notes: "Continued analyst work after process restart",
      },
    });
    const investigationAfterRestart = await workspaceRead();
    const socAfterRestart = await (
      await context.request.get("/api/soc?id=" + socId)
    ).json();

    const learningAfterRestart = await (
      await context.request.get("/api/learning?day=" + day)
    ).json();
    for (const key of [
      "staticStudies",
      "counts",
      "manual",
      "decks",
      "cardSession",
      "quizSession",
      "ratings",
      "reviewTotals",
      "quizTotals",
      "answers",
      "academy",
      "topics",
    ])
      expect(learningAfterRestart[key]).toEqual(learningBefore[key]);

    expect(
      await (
        await context.request.get("/api/threatlens?id=" + threatSaved.id)
      ).json(),
    ).toEqual(threatBefore);
    expect(await (await context.request.get(analysisTargetUrl)).json()).toEqual(
      analysisLinksBefore,
    );
    expect(await (await context.request.get("/api/ai")).json()).toEqual(
      aiBefore,
    );
    expect(
      await (await context.request.get("/api/academy?id=" + academyId)).json(),
    ).toEqual(academyBefore);
    expect(
      await (
        await context.request.get("/api/academy-study?labId=" + academyId)
      ).json(),
    ).toEqual(academyStudyBefore);
    expect(
      await Promise.all(
        [recallDeck, recallCard].map(async (id) =>
          (await context.request.get("/api/recall?id=" + id)).json(),
        ),
      ),
    ).toEqual(recallBefore);
    expect(
      await (
        await context.request.get("/api/recall?export=1&deckId=" + recallDeck)
      ).json(),
    ).toEqual(recallExportBefore);
    expect(
      await Promise.all(
        originIds.map(async (id) =>
          (await context.request.get("/api/recall?id=" + id)).json(),
        ),
      ),
    ).toEqual(originsBefore);
    expect(
      await (
        await context.request.get("/api/recall?export=1&deckId=" + draftDeck)
      ).json(),
    ).toEqual(sourceExportBefore);
    expect(
      await (
        await context.request.get(
          "/api/quizzes?mode=attempts&attemptId=" + quizAttemptId,
        )
      ).json(),
    ).toEqual(quizAttemptBefore);
    await quizStep("submit", {
      answer: { choiceId: null, text: "Persistent quiz response **evidence**" },
    });
    await quizStep("assess", { rating: "partial" });
    await quizStep("advance");
    const quizAfterRestart = await (
      await context.request.get(
        "/api/quizzes?mode=attempts&attemptId=" + quizAttemptId,
      )
    ).json();
    expect(
      await (await context.request.get("/api/recall-review")).json(),
    ).toEqual(reviewBefore);
    await reviewStep("rate", 0);
    const reviewAfterRestart = await (
      await context.request.get("/api/recall-review")
    ).json();
    expect(reviewAfterRestart.active.current.round).toBe("practice");
    const epssAfterRestart = await (
      await context.request.get("/api/cves?q=CVE-2099-99999")
    ).json();
    expect(epssAfterRestart.items[0].epss.probability).toBe(0.125);
    expect(epssAfterRestart.items[0].context).toEqual(assessmentBefore);
    expect(await (await context.request.get(attackTargetUrl)).json()).toEqual(
      attackBefore,
    );
    expect(
      (await (await context.request.get("/api/attack?q=T1059.001")).json())
        .items[0].name,
    ).toBe("Synthetic PowerShell reference");
    const epssCached = await context.request.post("/api/epss", {
      headers: { Origin: baseURL },
      data: { action: "lookup", id: "CVE-2099-99999" },
    });
    expect((await epssCached.json()).outcome).toBe("cached");
    expect(
      await (await context.request.get("/api/monitoring?changes=false")).json(),
    ).toEqual(reviewedMonitor);
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Stop session", exact: true }),
    ).toBeVisible();
    const after = await (
      await context.request.get("/api/workspace?day=" + day)
    ).json();
    expect(
      after.sessions.find((s: { endedAt: string | null }) => !s.endedAt).id,
    ).toBe(active.id);
    expect(await (await context.request.get("/api/objectives")).json()).toEqual(
      {
        revision: 1,
        titles: ["Persistent plan first", "Persistent plan second"],
      },
    );
    const duplicatePlan = await context.request.post("/api/objectives", {
      headers: { Origin: baseURL },
      data: { action: "apply", revision: 1, day, timeZone },
    });
    expect(duplicatePlan.status()).toBe(409);
    expect(
      after.checklist
        .filter((t: { title: string }) => t.title.startsWith("Persistent plan"))
        .map((t: { title: string }) => t.title),
    ).toEqual(["Persistent plan first", "Persistent plan second"]);
    expect(after.settings.weeklyHours).toBe(17);
    expect(after.settings.refreshMinutes).toBe(120);
    expect(
      after.checklist.find(
        (t: { title: string }) => t.title === "Restart objective",
      ).done,
    ).toBe(true);
    expect(
      after.checklist.some(
        (t: { title: string }) => t.title === "Restart objective",
      ),
    ).toBe(true);
    expect(
      after.watchlists.some(
        (w: { name: string }) => w.name === "Restart watchlist",
      ),
    ).toBe(true);
    const article = after.items.find(
      (a: { id: string }) => a.id === "fixture-article",
    );
    expect(article.bookmarked).toBe(true);
    expect(article.read).toBe(true);
    expect(article.publisherNotice).toBe(
      "Synthetic publisher notice retained for tests.",
    );
    expect(
      after.sources.find((s: { id: string }) => s.id === "fixture-delay")
        .nextAttemptAt,
    ).toBe(
      before.sources.find((s: { id: string }) => s.id === "fixture-delay")
        .nextAttemptAt,
    );
    const notes = await (
      await context.request.get("/api/notebook?q=Restart%20evidence")
    ).json();
    expect(notes.items[0].id).toBe(note.id);
    expect(notes.items[0].revision).toBe(1);
    expect(notes.items[0].body).toBe("**Persistent edited evidence**");
    expect(notes.tags.some((t: { tag: string }) => t.tag === "restart")).toBe(
      true,
    );
    expect(
      (await (await context.request.get("/api/reviews")).json()).items.some(
        (r: { title: string }) => r.title === "Restart review",
      ),
    ).toBe(true);
    const cves = await (
      await context.request.get("/api/cves?saved=true")
    ).json();
    expect(cves.items[0].id).toBe("CVE-2099-99999");
    expect(cves.items[0].snapshot.metrics[0].score).toBe(9.8);
    const cached = await context.request.post("/api/cves", {
      headers: { Origin: baseURL },
      data: { action: "lookup", id: "CVE-2099-99999" },
    });
    expect((await cached.json()).cached).toBe(true);
    const briefAfter = await (
      await context.request.get("/api/briefings?day=" + day)
    ).json();
    expect(briefAfter.currentId).toBe(briefing.id);
    expect(
      briefAfter.view.snapshot.publisherNotices.items.find(
        (notice: { id: string }) => notice.id === "cve",
      ).text,
    ).toContain("MITRE hereby grants");
    expect(briefAfter.view.snapshot).toEqual(briefingBefore.view.snapshot);
    expect(
      await (
        await context.request.post("/api/briefing-analysis", {
          headers: { Origin: baseURL },
          data: analysisSelection,
        })
      ).json(),
    ).toEqual(analysisBefore);
    await page
      .getByRole("navigation")
      .getByRole("button", { name: "Research Notebook" })
      .click();
    await expect(
      page.getByRole("heading", { name: "Restart evidence", exact: true }),
    ).toBeVisible();
    await post({ action: "stop", id: active.id });
    const reviewId = (await review.json()).id;
    const completeReview = await context.request.post("/api/reviews", {
      headers: { Origin: baseURL },
      data: { action: "complete", id: reviewId },
    });
    expect(completeReview.ok()).toBe(true);
    const archive = await context.request.post("/api/briefings", {
      headers: { Origin: baseURL },
      data: { action: "archive", id: briefing.id },
    });
    expect(archive.ok()).toBe(true);
    const learningBeforeRestore = await (
      await context.request.get("/api/learning?day=" + day)
    ).json();
    await stop();
    const bundle = directory + "-backup";
    const restored = directory + "-restored";
    await backupDatabase(join(directory, "gapsound.db"), bundle);
    await restoreDatabase(bundle, restored);
    expect(
      (await readFile(join(restored, "gapsound.db"))).includes(
        Buffer.from(transientMarker),
      ),
    ).toBe(false);
    expect(log).not.toContain(transientMarker);
    env.GAPSOUND_DATA_DIR = restored;
    await start();
    expect(await notebookRead()).toEqual(notebookBefore);
    expect(await (await context.request.get(notebookReportUrl)).json()).toEqual(
      notebookReportBefore,
    );
    expect(await vulnLabRead()).toEqual(vulnLabBefore);
    expect(await sentinelRead()).toEqual(sentinelBefore);
    expect(await evalRead()).toEqual(evalBefore);
    expect(await staticStudyRead()).toEqual(staticStudyBefore);
    expect(
      (await (await context.request.get("/api/learning?day=" + day)).json())
        .staticStudies,
    ).toEqual(learningBeforeRestore.staticStudies);
    await vulnLabPost({
      action: "submit",
      id: crypto.randomUUID(),
      caseId: vulnLabId,
      revision: 2,
      answers: {
        boundary: "ownership",
        remediation: "scope-query",
        regression: "two-accounts",
        limits: "unknown",
      },
    });
    await sentinelPost({
      action: "submit",
      id: crypto.randomUUID(),
      caseId: sentinelId,
      revision: 2,
      answers: {
        boundary: "data-authority",
        mitigation: "enforce",
        limits: "unmeasured",
      },
    });
    expect((await sentinelRead()).view.result).toMatchObject({
      correct: 3,
      total: 3,
    });
    expect((await sentinelRead()).view.scenario.evidence).toEqual(
      sentinelBefore.view.scenario.evidence,
    );
    await evalPost({
      id: crypto.randomUUID(),
      caseId: sentinelId,
      sourceHash: evalBefore.sourceHash,
      revision: 1,
      document: {
        ...evalDoc,
        unknowns: "Restored completed case; runtime still unknown",
      },
    });
    expect((await evalRead()).current.revision).toBe(2);
    const updatedStatic = await staticStudyRead();
    expect(updatedStatic[1].currentSource.changed).toBe(true);
    expect(updatedStatic[1].connection).toEqual(
      staticStudyBefore[1].connection,
    );
    const continuedSelection = { kind: "sentinel-evaluation", id: sentinelId },
      continuedDraft = {
        kind: "review",
        title: "Restored static concept",
        dueDay: "2099-02-01",
      };
    const continuedStaticPreview = await studyPost({
      action: "preview",
      selection: continuedSelection,
      draft: continuedDraft,
    });
    const continuedStaticId = crypto.randomUUID();
    await studyPost({
      action: "save",
      id: continuedStaticId,
      selection: continuedSelection,
      draft: continuedDraft,
      previewHash: continuedStaticPreview.previewHash,
      reviewed: true,
    });
    expect(
      (
        await (
          await context.request.get(
            "/api/defensive-learning?id=" + continuedStaticId,
          )
        ).json()
      ).connection.snapshot.source.version,
    ).toContain("evaluation revision 2");
    expect(
      (
        await (
          await context.request.get(
            "/api/sentinel/evaluation?caseId=" + sentinelId + "&version=1",
          )
        ).json()
      ).snapshot.document,
    ).toEqual(evalDoc);
    const vulnLabFinished = await vulnLabRead();
    expect(vulnLabFinished.view.status).toBe("completed");
    expect(vulnLabFinished.view.result.correct).toBe(4);
    expect(vulnLabFinished.view.hints).toEqual(vulnLabBefore.view.hints);
    const continuedNotebook = await notebookRead();
    await notebookPost({
      action: "save",
      id: crypto.randomUUID(),
      ...notebookContext(continuedNotebook),
      document: {
        ...notebookDocument,
        notes: "Restored continued private notes",
      },
    });
    expect((await notebookRead()).current.revision).toBe(2);
    expect(await (await context.request.get(notebookReportUrl)).json()).toEqual(
      notebookReportBefore,
    );
    const restoredNotebookPreview = await notebookPost({
      action: "preview",
      ...notebookContext(await notebookRead()),
      title: "Restored remediation report",
    });
    await notebookPost({
      action: "report",
      id: crypto.randomUUID(),
      ...notebookContext(await notebookRead()),
      title: "Restored remediation report",
      reviewed: true,
      previewToken: restoredNotebookPreview.preview.previewToken,
    });
    expect((await notebookRead()).reports.pagination.total).toBe(2);

    expect(vulnLabFinished.view.scenario.evidence).toEqual(
      vulnLabBefore.view.scenario.evidence,
    );

    expect(await studyRead()).toEqual(studyBefore);
    expect(
      (await readFile(join(restored, "gapsound.db"))).includes(
        Buffer.from(retainedMarker),
      ),
    ).toBe(true);
    expect(
      await (await context.request.get(retainedAnalysisUrl)).json(),
    ).toEqual(retainedAnalysisBefore);
    expect(await (await context.request.get(retainedReportUrl)).json()).toEqual(
      retainedReportBefore,
    );
    const continuedPreview = await historyPost({
      action: "report-preview",
      analysisId: retainedId,
      title: "Restored continued private report",
      notes: "New report; earlier report unchanged",
    });
    await historyPost({
      action: "report",
      id: crypto.randomUUID(),
      analysisId: retainedId,
      title: "Restored continued private report",
      notes: "New report; earlier report unchanged",
      previewHash: continuedPreview.previewHash,
      reviewed: true,
    });
    expect(await (await context.request.get(retainedReportUrl)).json()).toEqual(
      retainedReportBefore,
    );
    expect(log).not.toContain(retainedMarker);

    expect(await analyzeTransient()).toEqual(transientAnalysis);
    expect(
      await (await context.request.get("/api/soc?id=" + socId)).json(),
    ).toEqual(socAfterRestart);
    await socPost({
      action: "submit",
      id: crypto.randomUUID(),
      caseId: socId,
      revision: 3,
      answers: {
        conclusion: "investigate",
        evidence: "e4-e5",
        benign: "runbook",
        limits: "unknown",
      },
    });
    const socFinished = await (
      await context.request.get("/api/soc?id=" + socId)
    ).json();
    expect(socFinished.view.result.correct).toBe(4);
    expect(socFinished.view.status).toBe("completed");
    expect(
      (await (await context.request.get("/api/soc?id=" + hintCaseId)).json())
        .view,
    ).toEqual(hintBefore);
    const advancedId = crypto.randomUUID();
    await socPost({
      action: "start",
      id: advancedId,
      scenarioId: "cross-source-containment",
      scenarioVersion: 1,
    });
    await hintPost(advancedId, 1);
    await hintPost(advancedId, 2);
    const advanced = (
      await (await context.request.get("/api/soc?id=" + advancedId)).json()
    ).view;
    expect(advanced.hints.revealed).toHaveLength(2);
    expect(advanced.revision).toBe(1);
    await socPost({
      action: "abandon",
      id: crypto.randomUUID(),
      caseId: advancedId,
      revision: 1,
    });

    expect(socFinished.view.scenario.evidence).toEqual(
      socBefore.view.scenario.evidence,
    );
    expect(
      await Promise.all(
        socLogUrls.map(async (url) => (await context.request.get(url)).json()),
      ),
    ).toEqual(socLogsBefore);
    expect((await workspaceRead()).current).toEqual(
      investigationAfterRestart.current,
    );
    expect(await (await context.request.get(socReportUrl)).json()).toEqual(
      socReportBefore,
    );
    const restoredInvestigation = await workspaceRead();
    const restoredReport = await workspacePost({
      action: "report",
      id: crypto.randomUUID(),
      caseId: socId,
      caseRevision: restoredInvestigation.context.caseRevision,
      sourceToken: restoredInvestigation.context.sourceToken,
      revision: 2,
      title: "Report after restored-app completion",
      reviewed: true,
    });
    expect(
      (
        await (
          await context.request.get(
            "/api/soc/workspace?caseId=" +
              socId +
              "&reportId=" +
              restoredReport.reportId,
          )
        ).json()
      ).report.snapshot.context.status,
    ).toBe("completed");
    const learningRestored = await (
      await context.request.get("/api/learning?day=" + day)
    ).json();
    for (const key of [
      "counts",
      "manual",
      "decks",
      "cardSession",
      "quizSession",
      "ratings",
      "reviewTotals",
      "quizTotals",
      "answers",
      "academy",
      "topics",
    ])
      expect(learningRestored[key]).toEqual(learningBeforeRestore[key]);

    const epssRestored = await (
      await context.request.get("/api/cves?q=CVE-2099-99999")
    ).json();
    expect(
      await (await context.request.get("/api/academy?id=" + academyId)).json(),
    ).toEqual(academyBefore);
    expect(
      await (
        await context.request.get("/api/academy-study?labId=" + academyId)
      ).json(),
    ).toEqual(academyStudyBefore);
    expect(
      await Promise.all(
        [recallDeck, recallCard].map(async (id) =>
          (await context.request.get("/api/recall?id=" + id)).json(),
        ),
      ),
    ).toEqual(recallBefore);
    expect(
      await (
        await context.request.get("/api/recall?export=1&deckId=" + recallDeck)
      ).json(),
    ).toEqual(recallExportBefore);
    expect(
      await Promise.all(
        originIds.map(async (id) =>
          (await context.request.get("/api/recall?id=" + id)).json(),
        ),
      ),
    ).toEqual(originsBefore);
    expect(
      await (
        await context.request.get("/api/recall?export=1&deckId=" + draftDeck)
      ).json(),
    ).toEqual(sourceExportBefore);
    expect(
      await (
        await context.request.get(
          "/api/quizzes?mode=attempts&attemptId=" + quizAttemptId,
        )
      ).json(),
    ).toEqual(quizAfterRestart);
    await quizStep("skip");
    await quizStep("submit", {
      answer: { choiceId: null, text: "Restored static code review response" },
    });
    await quizStep("assess", { rating: "needs-work" });
    await quizStep("advance");
    const finishedQuiz = await (
      await context.request.get(
        "/api/quizzes?mode=attempts&attemptId=" + quizAttemptId,
      )
    ).json();
    expect(finishedQuiz.detail.attempt.status).toBe("completed");
    expect(finishedQuiz.detail.attempt.score.choice.correct).toBe(1);
    expect(finishedQuiz.detail.attempt.score.written.selfAssessed).toBe(2);
    expect(finishedQuiz.detail.questions[1].answer.answer.text).toBe(
      "Persistent quiz response **evidence**",
    );
    expect(
      await (await context.request.get("/api/recall-review")).json(),
    ).toEqual(reviewAfterRestart);
    await reviewStep("reveal");
    await reviewStep("practice");
    expect(
      (await (await context.request.get("/api/recall-review")).json()).active,
    ).toBeNull();
    expect(await (await context.request.get("/api/ai")).json()).toEqual(
      aiBefore,
    );
    expect(epssRestored.items[0].epss).toEqual(epssAfterRestart.items[0].epss);
    expect(epssRestored.items[0].context).toEqual(assessmentBefore);
    expect(
      await (
        await context.request.get("/api/threatlens?id=" + threatSaved.id)
      ).json(),
    ).toEqual(threatBefore);
    expect(await (await context.request.get(analysisTargetUrl)).json()).toEqual(
      analysisLinksBefore,
    );
    expect(await (await context.request.get(attackTargetUrl)).json()).toEqual(
      attackBefore,
    );
    expect(
      (await (await context.request.get("/api/attack?q=T1059.001")).json())
        .items[0].name,
    ).toBe("Synthetic PowerShell reference");
    expect(
      await (await context.request.get("/api/monitoring?changes=false")).json(),
    ).toEqual(reviewedMonitor);
    const final = await (
      await context.request.get("/api/workspace?day=" + day)
    ).json();
    expect(
      final.sessions.find((s: { id: string }) => s.id === active.id).endedAt,
    ).not.toBeNull();
    expect(await (await context.request.get("/api/objectives")).json()).toEqual(
      {
        revision: 1,
        titles: ["Persistent plan first", "Persistent plan second"],
      },
    );
    expect(
      final.checklist.filter((t: { title: string }) =>
        t.title.startsWith("Persistent plan"),
      ),
    ).toHaveLength(2);
    const archived = await (
      await context.request.get(
        "/api/briefings?day=" + day + "&id=" + briefing.id,
      )
    ).json();
    expect(archived.view.archivedAt).not.toBeNull();
    expect(
      (await (await context.request.get("/api/reviews")).json()).items.find(
        (r: { id: string }) => r.id === reviewId,
      ).completedAt,
    ).not.toBeNull();
    expect(archived.view.snapshot).toEqual(briefingBefore.view.snapshot);
    expect(
      await (
        await context.request.post("/api/briefing-analysis", {
          headers: { Origin: baseURL },
          data: analysisSelection,
        })
      ).json(),
    ).toEqual(analysisBefore);
    const continuedStudyDraft = {
      kind: "review",
      title: "Restored continued defensive concept",
      dueDay: "2099-01-02",
    };
    const continuedStudy = await studyPost({
      action: "preview",
      selection: studySelection,
      draft: continuedStudyDraft,
    });
    await studyPost({
      action: "save",
      id: crypto.randomUUID(),
      selection: studySelection,
      draft: continuedStudyDraft,
      previewHash: continuedStudy.previewHash,
      reviewed: true,
    });
    expect(await studyRead()).toEqual(studyBefore);
  } finally {
    await context.close();
    await stop();
  }
});
