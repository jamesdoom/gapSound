import { checkReviewSpacing } from "./review-layout";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("a saved review resumes after reload, requires reveal, schedules one rating, practices without double scheduling and audits corrections", async ({
  page,
  request,
  baseURL,
}) => {
  const headers = { origin: new URL(baseURL!).origin },
    deckId = crypto.randomUUID(),
    cardId = crypto.randomUUID(),
    title = "Synthetic spaced review " + deckId;
  for (const data of [
    {
      action: "create",
      id: deckId,
      deckId: null,
      deckRevision: null,
      document: { kind: "deck", title, description: "" },
    },
    {
      action: "create",
      id: cardId,
      deckId,
      deckRevision: 1,
      document: {
        kind: "card",
        prompt: "What makes parameter binding useful?",
        answer: "Values remain data, not SQL syntax.",
        explanation:
          "<script>window.__review_xss=true</script> ![omitted](https://example.com/pixel)",
        tags: ["sql"],
        provenance: ["https://example.com/reference"],
      },
    },
  ])
    expect((await request.post("/api/recall", { headers, data })).ok()).toBe(
      true,
    );
  const nav = async () => {
    await page.goto("/");
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("button", { name: "CyberRecall", exact: true })
      .click();
  };
  await nav();
  await page
    .getByRole("button", { name: "Open deck " + title, exact: true })
    .click();
  const panel = page.getByRole("region", {
    name: "Spaced repetition review",
    exact: true,
  });
  await panel
    .getByRole("button", {
      name: "Start bounded review for selected deck",
      exact: true,
    })
    .click();
  await expect(
    panel.getByText("What makes parameter binding useful?", { exact: true }),
  ).toBeVisible();
  await checkReviewSpacing(page, panel, "card-review", false);
  await expect(panel.getByRole("button", { name: /^4 —/ })).toHaveCount(0);
  const before = await (await request.get("/api/recall-review")).json();
  expect(JSON.stringify(before)).not.toContain("Values remain data");
  const early = await request.post("/api/recall-review", {
    headers,
    data: {
      action: "rate",
      id: crypto.randomUUID(),
      sessionId: before.active.id,
      revision: before.active.revision,
      ordinal: before.active.position,
      q: 4,
    },
  });
  expect(early.status()).toBe(409);
  await panel
    .getByRole("button", { name: "Reveal review answer", exact: true })
    .click();
  await expect(
    panel.getByText("Values remain data, not SQL syntax.", { exact: true }),
  ).toBeVisible();
  await nav();
  await expect(
    panel.getByText("Values remain data, not SQL syntax.", { exact: true }),
  ).toBeVisible();
  await expect(panel.getByRole("button", { name: /^0 —/ })).toBeEnabled();
  await panel.getByRole("button", { name: /^0 —/ }).click();
  await expect(panel.getByRole("status")).toContainText(
    "Self-rating and schedule saved",
  );
  await expect(panel.getByText(/Ungraded practice repeat/)).toBeVisible();
  const graded = await (await request.get("/api/recall-review")).json();
  expect(graded.active.current.schedule.lapses).toBe(1);
  await panel
    .getByRole("button", { name: "Reveal review answer", exact: true })
    .click();
  await expect(panel.locator("img")).toHaveCount(0);
  expect(await page.evaluate(() => "__review_xss" in window)).toBe(false);
  for (const width of [320, 240]) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ forcedColors: "active" });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
  expect(
    (
      await new AxeBuilder({ page })
        .include('[aria-labelledby="recall-review-title"]')
        .analyze()
    ).violations,
  ).toEqual([]);
  await panel
    .getByRole("button", { name: "Finish ungraded practice", exact: true })
    .click();
  await expect(panel.getByRole("status")).toContainText(
    "schedule was not advanced again",
  );
  await panel.getByText(/Review event history/).click();
  const after = await (await request.get("/api/recall-review")).json();
  const grade = after.history.items.find(
    (e: { kind: string }) => e.kind === "grade",
  );
  await panel
    .getByRole("button", {
      name: "Correct latest rating " + grade.id,
      exact: true,
    })
    .click();
  await panel
    .getByRole("combobox", { name: "Corrected self-rating", exact: true })
    .selectOption("5");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(
    (
      await new AxeBuilder({ page })
        .include('[aria-labelledby="recall-review-title"]')
        .analyze()
    ).violations,
  ).toEqual([]);
  await panel
    .getByRole("button", {
      name: "Save auditable rating correction",
      exact: true,
    })
    .click();
  await expect(panel.getByRole("status")).toContainText(
    "Original events remain unchanged",
  );
  const corrected = await (await request.get("/api/recall-review")).json();
  expect(corrected.active).toBeNull();
  expect(
    corrected.history.items.find(
      (e: { kind: string }) => e.kind === "correction",
    ).payload.after.lapses,
  ).toBe(0);
  expect(
    corrected.history.items.find((e: { id: string }) => e.id === grade.id)
      .payload.q,
  ).toBe(0);
  expect(
    (
      await request.post("/api/recall-review", {
        headers: { origin: "https://hostile.example" },
        data: {},
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/recall-review", {
        headers,
        data: {
          action: "start",
          id: crypto.randomUUID(),
          deckId,
          deckRevision: 1,
          now: "forged",
        },
      })
    ).status(),
  ).toBe(400);
});
