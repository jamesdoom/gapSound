import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("Academy study saves explicit journal, attempts and reviews, keeps conflict drafts and renders safely at narrow widths", async ({
  page,
  request,
  baseURL,
}) => {
  const headers = { origin: new URL(baseURL!).origin };
  const id = crypto.randomUUID(),
    title = "Synthetic connected study " + id;
  expect(
    (
      await request.post("/api/academy", {
        headers,
        data: {
          action: "create",
          id,
          title,
          topic: "sql-injection",
          url: "https://portswigger.net/web-security/sql-injection",
          difficulty: "unspecified",
          status: "not-started",
        },
      })
    ).ok(),
  ).toBe(true);
  const read = async () =>
    (await request.get("/api/academy-study?labId=" + id)).json();
  const noteResponse = await request.post("/api/notebook", {
    headers,
    data: {
      action: "note",
      title: "Study notebook " + id,
      body: "PRIVATE_BODY_NOT_COPIED",
      tags: "study",
    },
  });
  expect(noteResponse.ok()).toBe(true);
  const note = await noteResponse.json();
  expect(
    (
      await request.post("/api/workspace", {
        headers,
        data: { action: "start" },
      })
    ).ok(),
  ).toBe(true);
  const active = (
    await (await request.get("/api/workspace")).json()
  ).sessions.find((s: { endedAt: string | null }) => !s.endedAt);
  expect(
    (
      await request.post("/api/workspace", {
        headers,
        data: { action: "stop", id: active.id },
      })
    ).ok(),
  ).toBe(true);
  const sessionBefore = (
    await (await request.get("/api/workspace")).json()
  ).sessions.find((s: { id: string }) => s.id === active.id);
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Web Security Academy", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Search lab titles", exact: true })
    .fill(title);
  await page
    .getByRole("button", { name: "Study " + title, exact: true })
    .click();
  const panel = page.getByRole("region", {
    name: "Academy study workspace: " + title,
    exact: true,
  });
  await panel
    .getByText("Edit study journal (includes solution text)", { exact: true })
    .click();
  const notes = panel.getByRole("textbox", {
    name: "Personal study notes",
    exact: true,
  });
  await notes.fill(
    "<script>window.__study_xss=true</script> ![remote image](https://127.0.0.1/secret)",
  );
  await panel
    .getByRole("textbox", { name: "Hints and guiding questions", exact: true })
    .fill("Inspect the boundary first");
  await panel
    .getByRole("textbox", { name: "Personal solution (spoilers)", exact: true })
    .fill("Synthetic private solution");
  await panel
    .getByRole("textbox", {
      name: "Concepts to review (one per line)",
      exact: true,
    })
    .fill("Study parameterization");
  await panel
    .getByRole("textbox", { name: "Search notebook titles", exact: true })
    .fill("Study notebook " + id);
  await panel
    .getByRole("button", { name: "Find notebook records", exact: true })
    .click();
  await expect(
    panel.getByRole("option", {
      name: "Study notebook " + id + " · revision 0",
      exact: true,
    }),
  ).toBeAttached();
  await panel
    .getByRole("combobox", { name: "Linked notebook record", exact: true })
    .selectOption(note.id);
  await panel
    .getByRole("button", { name: "Save study journal", exact: true })
    .click();
  await expect(panel.getByRole("status")).toContainText("Study journal saved");
  expect((await read()).reviews.total).toBe(0);
  expect((await read()).journal.document.notebook).toMatchObject({
    id: note.id,
    revision: 0,
  });
  expect(JSON.stringify(await read())).not.toContain("PRIVATE_BODY_NOT_COPIED");
  await expect(
    panel
      .locator("details")
      .filter({
        has: page.locator("summary", { hasText: /^Reveal saved solution/ }),
      })
      .getByText("Synthetic private solution", { exact: true }),
  ).toBeHidden();
  await panel
    .getByText("Read saved hints and guiding questions", { exact: true })
    .click();
  await expect(
    panel
      .locator("details")
      .filter({
        has: page.locator("summary", { hasText: /^Read saved hints/ }),
      })
      .getByText("Inspect the boundary first", { exact: true }),
  ).toBeVisible();
  await panel
    .getByText("Reveal saved solution (spoilers)", { exact: true })
    .click();
  await expect(
    panel
      .locator("details")
      .filter({
        has: page.locator("summary", { hasText: /^Reveal saved solution/ }),
      })
      .getByText("Synthetic private solution", { exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => "__study_xss" in window)).toBe(false);
  await expect(panel.locator("img")).toHaveCount(0);
  await notes.fill("Keep this stale study draft");
  expect(
    (
      await request.post("/api/academy-study", {
        headers,
        data: {
          action: "journal",
          labId: id,
          labRevision: 1,
          revision: 1,
          notes: "Other view",
          hints: "",
          solution: "",
          concepts: ["Study parameterization"],
          notebookId: null,
          notebookRevision: null,
        },
      })
    ).ok(),
  ).toBe(true);
  await panel
    .getByRole("button", { name: "Save study journal", exact: true })
    .click();
  await expect(panel.getByRole("alert")).toContainText("Journal changed");
  await expect(notes).toHaveValue("Keep this stale study draft");
  await panel
    .getByRole("button", {
      name: "Discard journal draft and reload study context",
      exact: true,
    })
    .click();
  await expect(notes).toHaveValue("Other view");
  await panel
    .getByRole("button", {
      name: "Use last 30 minutes for attempt window",
      exact: true,
    })
    .click();
  await panel
    .getByRole("textbox", { name: "Attempt reflection", exact: true })
    .fill("Manual attempt evidence");
  await panel
    .getByRole("textbox", {
      name: "Search completed sessions (UTC start date or ID)",
      exact: true,
    })
    .fill(active.id);
  await panel
    .getByRole("button", { name: "Find completed study sessions", exact: true })
    .click();
  await expect(
    panel.getByRole("option").filter({ hasText: active.id }),
  ).toBeAttached();
  await panel
    .getByRole("combobox", {
      name: "Linked completed study session",
      exact: true,
    })
    .selectOption(active.id);
  await panel
    .getByRole("button", { name: "Save attempt to history", exact: true })
    .click();
  await expect(panel.getByRole("status")).toContainText("Attempt saved");
  expect((await read()).lab.status).toBe("not-started");
  expect((await read()).attempts.items[0].snapshot.session.id).toBe(active.id);
  expect(
    (await (await request.get("/api/workspace")).json()).sessions.find(
      (s: { id: string }) => s.id === active.id,
    ),
  ).toEqual(sessionBefore);
  await panel
    .getByRole("combobox", { name: "Saved concept", exact: true })
    .selectOption("Study parameterization");
  await panel
    .getByLabel("Concept review due date", { exact: true })
    .fill("2026-12-03");
  await panel
    .getByRole("button", { name: "Schedule concept review", exact: true })
    .click();
  await expect(panel.getByRole("status")).toContainText(
    "Concept review scheduled",
  );
  expect((await read()).reviews.total).toBe(1);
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
        .include('[aria-labelledby="academy-study-title"]')
        .analyze()
    ).violations,
  ).toEqual([]);
  await panel
    .getByRole("button", {
      name: "Close study panel and discard drafts",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("heading", { name: "Academy tracker", exact: true }),
  ).toBeFocused();
  await page.reload();
  expect((await read()).attempts.total).toBe(1);
  expect(
    (
      await request.post("/api/academy-study", {
        headers: { origin: "https://evil.example" },
        data: {},
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/academy-study", {
        headers,
        data: {
          action: "journal",
          labId: id,
          labRevision: 1,
          revision: 2,
          notes: "",
          hints: "",
          solution: "",
          concepts: [],
          notebookId: null,
          notebookRevision: null,
          createdAt: "forged",
        },
      })
    ).status(),
  ).toBe(400);
});
