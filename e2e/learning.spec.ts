import { checkReviewSpacing } from "./review-layout";
import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("daily learning links to measured analytics, saves count-only briefing v4 and keeps hostile deck titles inert", async ({
  page,
  request,
  baseURL,
}) => {
  const headers = { origin: new URL(baseURL!).origin },
    deck = crypto.randomUUID(),
    id = crypto.randomUUID(),
    title = "Synthetic learning <img src=x onerror=alert(1)>";
  async function post(url: string, data: unknown) {
    const r = await request.post(url, { headers, data });
    expect(r.ok()).toBe(true);
    return r.json();
  }
  await post("/api/recall", {
    action: "create",
    id: deck,
    deckId: null,
    deckRevision: null,
    document: { kind: "deck", title, description: "" },
  });
  await post("/api/recall", {
    action: "create",
    id,
    deckId: deck,
    deckRevision: 1,
    document: {
      kind: "card",
      prompt: "PRIVATE LEARNING PROMPT",
      answer: "PRIVATE LEARNING ANSWER",
      explanation: "",
      tags: ["synthetic learning"],
      provenance: [],
    },
  });
  const day = new Date().toLocaleDateString("en-CA");
  const before = await (await request.get("/api/learning?day=" + day)).json();
  expect(JSON.stringify(before)).not.toContain("PRIVATE LEARNING");
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav
    .getByRole("button", { name: "Daily Training", exact: true })
    .click();
  const queues = page.getByRole("region", {
    name: "Daily learning queues",
    exact: true,
  });
  await expect(queues.getByText(title, { exact: false })).toBeVisible();
  await checkReviewSpacing(page, queues, "learning-queues", false);
  expect(await queues.locator("img").count()).toBe(0);
  await queues.getByRole("button", { name: "Open measured analytics" }).click();
  const analytics = page.getByRole("region", {
    name: "Measured learning analytics",
    exact: true,
  });
  await expect(
    analytics.getByRole("heading", { name: "Recorded learning activity" }),
  ).toBeVisible();
  await expect(
    analytics.getByRole("heading", {
      name: "Recorded card ratings · all retained history",
    }),
  ).toBeVisible();
  for (const width of [320, 240]) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ forcedColors: "active" });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
  await analytics
    .getByRole("button", { name: "Open CyberRecall queues and quizzes" })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: "CyberRecall", exact: true }),
  ).toBeVisible();
  const briefing = await post("/api/briefings", {
    action: "generate",
    day,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  const saved = await (
    await request.get("/api/briefings?day=" + day + "&id=" + briefing.id)
  ).json();
  expect(saved.view.snapshot.version).toBe(4);
  expect(saved.view.snapshot.learningCounts.newCards).toBe(
    before.counts.newCards,
  );
  expect(JSON.stringify(saved.view.snapshot)).not.toContain(title);
  expect(JSON.stringify(saved.view.snapshot)).not.toContain("PRIVATE LEARNING");
  const after = await (await request.get("/api/learning?day=" + day)).json();
  expect(after.counts).toEqual(before.counts);
  expect(after.quizTotals).toEqual(before.quizTotals);
  expect(after.reviewTotals).toEqual(before.reviewTotals);
  // Retain the synthetic snapshot without leaving an active briefing for later tests.
  await post("/api/briefings", { action: "archive", id: briefing.id });
});
test("learning API rejects rebinding, cross-origin and invalid date/page input", async ({
  request,
}) => {
  for (const headers of [
    { origin: "https://evil.example" },
    { host: "evil.example" },
    { "sec-fetch-site": "cross-site" },
  ] as Record<string, string>[])
    expect(
      (await request.get("/api/learning?day=2026-12-02", { headers })).status(),
    ).toBe(403);
  for (const query of [
    "day=2026-02-30",
    "day=2026-12-02&page=0",
    "day=2026-12-02&topicPage=50001",
  ])
    expect((await request.get("/api/learning?" + query)).status()).toBe(400);
  expect(
    (await request.get("/api/learning?day=2026-12-02")).headers()[
      "cache-control"
    ],
  ).toBe("no-store");
});
