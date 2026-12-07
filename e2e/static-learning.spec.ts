import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
import { vulnLabCatalog } from "../src/lib/vulnlab-scenarios";
import { sentinelCatalog } from "../src/lib/sentinel-scenarios";
import { emptyVulnLabNotebook } from "../src/lib/vulnlab-notebook";
import { emptySentinelEvaluation } from "../src/lib/sentinel-evaluation";

test("static work creates reviewed study copies, exposes source changes and reports separate read-only denominators", async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(90000);
  const headers = { origin: new URL(baseURL!).origin },
    marker = "PRIVATE_STATIC_BODY_NOT_FOR_COPY",
    outbound: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith("http://127.0.0.1:")) outbound.push(r.url());
  });
  const post = async (url: string, data: unknown) => {
      const r = await request.post(url, { headers, data });
      expect(r.ok()).toBe(true);
      return r.json();
    },
    get = async (url: string) => (await request.get(url)).json();
  const v = crypto.randomUUID(),
    s = crypto.randomUUID(),
    deck = crypto.randomUUID();
  for (const [url, id, scenario] of [
    ["/api/vulnlab", v, vulnLabCatalog()[0]],
    ["/api/sentinel", s, sentinelCatalog()[2]],
  ] as const) {
    await post(url, {
      action: "start",
      id,
      scenarioId: scenario.id,
      scenarioVersion: scenario.version,
    });
    await post(url, {
      action: "submit",
      id: crypto.randomUUID(),
      caseId: id,
      revision: 1,
      answers: Object.fromEntries(
        scenario.questions.map((q) => [q.id, q.correctChoiceId]),
      ),
    });
  }
  let n = await get("/api/vulnlab/notebook?caseId=" + v);
  const ctx = (d: typeof n) => ({
    caseId: v,
    caseRevision: d.context.caseRevision,
    revision: d.current.revision,
    sourceToken: d.context.sourceToken,
  });
  await post("/api/vulnlab/notebook", {
    action: "save",
    id: crypto.randomUUID(),
    ...ctx(n),
    document: {
      ...emptyVulnLabNotebook(),
      notes: marker,
      findings: marker,
      remediation: marker,
      unknowns: marker,
      references: [
        {
          id: crypto.randomUUID(),
          evidenceId: "handler",
          startLine: 3,
          endLine: 5,
          annotation: marker,
        },
      ],
    },
  });
  n = await get("/api/vulnlab/notebook?caseId=" + v);
  const rp = await post("/api/vulnlab/notebook", {
      action: "preview",
      ...ctx(n),
      title: "Static learning report",
    }),
    report = await post("/api/vulnlab/notebook", {
      action: "report",
      id: crypto.randomUUID(),
      ...ctx(n),
      title: "Static learning report",
      reviewed: true,
      previewToken: rp.preview.previewToken,
    });
  let e = await get("/api/sentinel/evaluation?caseId=" + s);
  await post("/api/sentinel/evaluation", {
    id: crypto.randomUUID(),
    caseId: s,
    revision: 0,
    sourceHash: e.sourceHash,
    document: { ...emptySentinelEvaluation(), comparison: marker },
  });
  await post("/api/recall", {
    action: "create",
    id: deck,
    deckId: null,
    deckRevision: null,
    document: {
      kind: "deck",
      title: "Static connection deck",
      description: "",
    },
  });
  const beforeV = await get("/api/vulnlab?id=" + v),
    beforeS = await get("/api/sentinel?id=" + s),
    workspace = await get("/api/workspace");
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("button", { name: "LLM Sentinel", exact: true }).click();
  await page
    .getByRole("button", {
      name: "Connect Sentinel work to learning",
      exact: true,
    })
    .click();
  const panel = page.getByRole("region", {
      name: "Learning connections",
      exact: true,
    }),
    preview = panel.getByRole("region", {
      name: "Exact defensive study preview",
    });
  const ids: string[] = [];
  let aborted = false;
  await page.route("**/api/defensive-learning", async (route) => {
    if (
      route.request().method() === "POST" &&
      route.request().postDataJSON().action === "save"
    ) {
      ids.push(route.request().postDataJSON().id);
      if (!aborted) {
        aborted = true;
        await route.fetch();
        await route.abort("failed");
        return;
      }
    }
    await route.continue();
  });
  const selections = [
    { kind: "sentinel-evaluation", id: s },
    { kind: "vulnlab-case", id: v },
    { kind: "vulnlab-report", id: report.reportId },
    { kind: "vulnlab-notebook", id: v },
    { kind: "sentinel-case", id: s },
  ];
  for (const [i, selection] of selections.entries()) {
    await panel
      .getByRole("combobox", { name: "Defensive source type" })
      .selectOption(selection.kind);
    await panel
      .getByRole("button", { name: "Load defensive sources and connections" })
      .click();
    await panel
      .getByRole("button", {
        name: "Select defensive source " + selection.id,
        exact: true,
      })
      .click();
    await panel
      .getByRole("combobox", { name: "Study destination" })
      .selectOption(i === 1 ? "review" : i === 2 ? "card" : "notebook");
    if (i === 1) {
      await panel
        .getByRole("textbox", { name: "Study title" })
        .fill("Static manual concept");
      await panel.getByLabel("Concept review due date").fill("2099-01-01");
    } else if (i === 2) {
      await panel
        .getByRole("button", { name: "Choose study deck " + deck, exact: true })
        .click();
      await panel
        .getByRole("textbox", { name: "Authored card prompt" })
        .fill("My static review question");
      await panel
        .getByRole("textbox", { name: "Authored card answer" })
        .fill("My manually written answer");
      await panel
        .getByRole("textbox", { name: "Authored card explanation" })
        .fill("My reasoning");
    } else {
      await panel
        .getByRole("textbox", { name: "Study title" })
        .fill("Manually authored static learning " + i);
      await panel
        .getByRole("textbox", { name: "Authored study note" })
        .fill(
          'Only my own study text <img src=x onerror="window.copyProbe=1">',
        );
    }
    await panel
      .getByRole("button", { name: "Preview reviewed study connection" })
      .click();
    await expect(preview).toBeVisible();
    await expect(preview).not.toContainText(marker);
    await expect(preview).toContainText(
      i === 0
        ? "self-assessment"
        : i === 2 || i === 3
          ? "analyst"
          : "authored-key",
    );
    if (i < 3) {
      await preview.getByRole("checkbox").check();
      await preview
        .getByRole("button", {
          name: "Create reviewed study record and provenance",
        })
        .click();
      if (i === 0) {
        await expect(panel.getByRole("alert")).toBeVisible();
        await preview
          .getByRole("button", {
            name: "Create reviewed study record and provenance",
          })
          .click();
        expect(ids[0]).toBe(ids[1]);
      }
      await expect(
        panel.getByText(/Study record and immutable provenance saved/),
      ).toBeVisible();
    }
  }
  await page.unroute("**/api/defensive-learning");
  await panel
    .getByRole("button", { name: "Load defensive sources and connections" })
    .click();
  await panel
    .getByRole("button", {
      name: "Inspect study connection " + ids[0],
      exact: true,
    })
    .click();
  const inspection = panel.getByRole("region", {
    name: "Saved defensive study connection",
  });
  await expect(inspection).toContainText("unchanged from reviewed source");
  e = await get("/api/sentinel/evaluation?caseId=" + s);
  await post("/api/sentinel/evaluation", {
    id: crypto.randomUUID(),
    caseId: s,
    revision: 1,
    sourceHash: e.sourceHash,
    document: {
      ...e.current.snapshot.document,
      unknowns: "Later private reasoning",
    },
  });
  await panel
    .getByRole("button", {
      name: "Inspect study connection " + ids[0],
      exact: true,
    })
    .click();
  await expect(inspection).toContainText(
    "changed since review; renew review for a new copy",
  );
  const event = page.waitForEvent("download");
  await inspection
    .getByRole("button", { name: "Download private study provenance JSON" })
    .click();
  const download = await event;
  const exported = JSON.parse(await readFile((await download.path())!, "utf8"));
  expect(exported.connection.snapshot.source.version).toContain(
    "evaluation revision 1",
  );
  expect(exported.currentSource.changed).toBe(true);
  expect(JSON.stringify(exported)).not.toContain(marker);
  expect(await get("/api/vulnlab?id=" + v)).toEqual(beforeV);
  expect(await get("/api/sentinel?id=" + s)).toEqual(beforeS);
  expect((await get("/api/workspace")).sessions).toEqual(workspace.sessions);
  const counts = (await get("/api/learning?day=2026-12-07")).staticStudies;
  expect(counts.evaluations.criteria).toBe(counts.evaluations.cases * 4);
  expect(counts.evaluations.criteria).toBe(
    counts.evaluations.unreviewed +
      counts.evaluations.needsWork +
      counts.evaluations.partial +
      counts.evaluations.confident,
  );
  expect(JSON.stringify(counts)).not.toContain(marker);
  await nav.getByRole("button", { name: "Analytics", exact: true }).click();
  const progress = page.getByRole("region", {
    name: "Static application and AI security progress",
  });
  await expect(progress).toContainText("Latest versions only");
  await expect(progress).toContainText("Active/ended cases are excluded");
  await expect(progress).toContainText("not extra completed cases");
  for (const width of [1280, 320, 240])
    for (const palette of ["normal", "dark", "light"] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({
        forcedColors: palette === "normal" ? "none" : "active",
        colorScheme: palette === "light" ? "light" : "dark",
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect(
        (
          await new AxeBuilder({ page })
            .include(
              '[aria-label="Static application and AI security progress"]',
            )
            .analyze()
        ).violations,
      ).toEqual([]);
      if (width === 1280 && palette === "normal")
        await progress.screenshot({
          path: test.info().outputPath("static-learning-progress.png"),
        });
    }
  expect(outbound).toEqual([]);
});
