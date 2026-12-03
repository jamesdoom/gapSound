import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { socCatalog } from "../src/lib/soc-scenarios";

test("new SOC difficulties retain progressive hints, answer drafts and versioned evidence-linked feedback", async ({
  page,
  request,
}) => {
  const catalog = (await (await request.get("/api/soc")).json()).catalog;
  expect(catalog.map((s: { difficulty: string }) => s.difficulty)).toEqual([
    "beginner",
    "beginner",
    "intermediate",
    "advanced",
  ]);
  expect(JSON.stringify(catalog)).not.toContain("correctChoiceId");
  for (const scenario of socCatalog().slice(2)) {
    await page.goto("/");
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("button", { name: "SOC Simulator", exact: true })
      .click();
    const panel = page.getByRole("region", {
      name: "SOC Simulator",
      exact: true,
    });
    await panel
      .getByRole("button", {
        name: "Start scenario: " + scenario.title,
        exact: true,
      })
      .click();
    await expect(
      panel.getByText(
        "SOC case started. Its authored scenario version is frozen.",
      ),
    ).toBeVisible();
    const initial = (await (await request.get("/api/soc")).json()).view;
    expect(initial.scenario.difficulty).toBe(scenario.difficulty);
    expect(initial.hints).toEqual({ total: 3, revealed: [] });
    expect(JSON.stringify(initial)).not.toContain(scenario.hints![0].text);
    expect(JSON.stringify(initial)).not.toContain("explanation");
    const first = scenario.questions[0];
    await panel
      .getByRole("radio", { name: first.choices[1].text, exact: true })
      .check();
    const hints = panel.getByRole("region", { name: "Progressive SOC hints" });
    for (let tier = 1; tier <= 3; tier++) {
      await hints.getByRole("button", { name: "Reveal next SOC hint" }).click();
      await expect(
        hints.getByText(scenario.hints![tier - 1].text, { exact: true }),
      ).toBeVisible();
      await expect(
        panel.getByRole("radio", { name: first.choices[1].text, exact: true }),
      ).toBeChecked();
    }
    await expect(
      hints.getByRole("button", { name: "Reveal next SOC hint" }),
    ).toBeDisabled();
    const hinted = (await (await request.get("/api/soc")).json()).view;
    expect(hinted.revision).toBe(initial.revision);
    expect(hinted.answers).toEqual({});
    await panel
      .getByRole("button", { name: "Save SOC answers", exact: true })
      .click();
    await expect(
      panel.getByText("SOC answers saved. The case can resume after restart."),
    ).toBeVisible();
    await page.reload();
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("button", { name: "SOC Simulator", exact: true })
      .click();
    await expect(
      panel.getByRole("radio", { name: first.choices[1].text, exact: true }),
    ).toBeChecked();
    await expect(
      hints.getByText("3 of 3 hints revealed.", { exact: true }),
    ).toBeVisible();
    for (const question of scenario.questions) {
      const choice = question.choices.find(
        (c) => c.id === question.correctChoiceId,
      )!;
      await panel
        .getByRole("radio", { name: choice.text, exact: true })
        .check();
    }
    await panel
      .getByRole("button", {
        name: "Submit final SOC answers and reveal feedback",
      })
      .click();
    const feedback = panel.getByRole("region", {
      name: "Authored SOC feedback",
    });
    await expect(feedback).toBeVisible();
    await expect(feedback).toContainText(
      `${scenario.questions.length} of ${scenario.questions.length} authored-key answers correct`,
    );
    await expect(page.locator("#soc-case-title")).toBeFocused();
    for (const question of scenario.questions) {
      await feedback
        .getByText("Explain every choice for " + question.id, { exact: true })
        .click();
      for (const choice of question.choices)
        await expect(
          feedback.getByText(choice.explanation, { exact: true }),
        ).toBeVisible();
    }
    const evidenceLink = feedback
      .getByRole("link", {
        name: scenario.questions[0].evidenceIds[0].toUpperCase(),
        exact: true,
      })
      .first();
    await evidenceLink.click();
    expect(new URL(page.url()).hash).toBe(
      `#soc-evidence-${initial.id}-${scenario.questions[0].evidenceIds[0]}`,
    );
    const final = (
      await (await request.get("/api/soc?id=" + initial.id)).json()
    ).view;
    await page.reload();
    expect(
      (await (await request.get("/api/soc?id=" + initial.id)).json()).view,
    ).toEqual(final);
    const refreshed = (
      await (await request.get("/api/soc")).json()
    ).catalog.find((s: { id: string }) => s.id === scenario.id);
    expect(refreshed.progress.completed).toBeGreaterThanOrEqual(1);
    // Reflow and accessibility with all authored explanations exposed.
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("button", { name: "SOC Simulator", exact: true })
      .click();
    await panel.getByText(/^SOC case history \(/).click();
    await panel
      .getByRole("button", {
        name: "Inspect SOC case " + initial.id,
        exact: true,
      })
      .click();
    await expect(feedback).toBeVisible();
    for (const question of scenario.questions)
      await feedback
        .getByText("Explain every choice for " + question.id, { exact: true })
        .click();
    await page.setViewportSize({ width: 240, height: 900 });
    await page.emulateMedia({ forcedColors: "active" });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    const a11y = await new AxeBuilder({ page })
      .include('[aria-labelledby="soc-title"]')
      .analyze();
    expect(a11y.violations).toEqual([]);
    await page.emulateMedia({ forcedColors: "none" });
    await page.setViewportSize({ width: 1280, height: 900 });
  }
});

test("hint HTTP boundary rejects skipped tiers, foreign contexts and cross-origin/body abuse", async ({
  request,
  baseURL,
}) => {
  const headers = { origin: new URL(baseURL!).origin },
    id = crypto.randomUUID();
  expect(
    (
      await request.post("/api/soc", {
        headers,
        data: {
          action: "start",
          id,
          scenarioId: "session-export-correlation",
          scenarioVersion: 1,
        },
      })
    ).ok(),
  ).toBe(true);
  const data = {
    id: crypto.randomUUID(),
    caseId: id,
    scenarioVersion: 1,
    tier: 1,
  };
  expect(
    (
      await request.post("/api/soc/hints", {
        headers: { origin: "https://untrusted.example" },
        data,
      })
    ).status(),
  ).toBe(403);
  for (const body of [
    { ...data, tier: 0 },
    { ...data, tier: 4 },
    { ...data, extra: true },
    { ...data, caseId: "bad" },
  ])
    expect(
      (await request.post("/api/soc/hints", { headers, data: body })).status(),
    ).toBe(400);
  expect(
    (
      await request.post("/api/soc/hints", {
        headers,
        data: { ...data, tier: 2 },
      })
    ).status(),
  ).toBe(409);
  expect(
    (
      await request.post("/api/soc/hints", {
        headers,
        data: { ...data, scenarioVersion: 2 },
      })
    ).status(),
  ).toBe(409);
  expect(
    (
      await request.post("/api/soc/hints", {
        headers,
        data: { ...data, caseId: crypto.randomUUID() },
      })
    ).status(),
  ).toBe(404);
  for (let retry = 0; retry < 2; retry++) {
    const r = await request.post("/api/soc/hints", { headers, data });
    expect(r.ok()).toBe(true);
    expect(r.headers()["cache-control"]).toBe("no-store");
  }
  expect(
    (
      await request.post("/api/soc/hints", {
        headers,
        data: { ...data, tier: 2 },
      })
    ).status(),
  ).toBe(409);
  expect(
    (
      await request.post("/api/soc/hints", { headers, data: "x".repeat(32769) })
    ).status(),
  ).toBe(400);
  const view = (await (await request.get("/api/soc?id=" + id)).json()).view;
  expect(view.hints.revealed).toHaveLength(1);
  expect(view.revision).toBe(1);
  expect(view.result).toBeNull();
  expect(
    (
      await request.post("/api/soc", {
        headers,
        data: {
          action: "abandon",
          id: crypto.randomUUID(),
          caseId: id,
          revision: 1,
        },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (
      await request.post("/api/soc/hints", {
        headers,
        data: { ...data, id: crypto.randomUUID(), tier: 2 },
      })
    ).status(),
  ).toBe(409);
});
