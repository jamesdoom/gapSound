import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("Academy records manual progress, keeps versions and drafts through conflicts, and archives without deleting history", async ({
  page,
  request,
  baseURL,
}) => {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Web Security Academy", exact: true })
    .click();
  const panel = page.getByRole("region", {
    name: "Academy tracker",
    exact: true,
  });
  const title = "Synthetic Academy <script>window.__academy_xss=true</script>";
  await panel
    .getByRole("textbox", { name: "Lab title", exact: true })
    .fill(title);
  await panel
    .getByRole("textbox", { name: "Official Academy reference", exact: true })
    .fill("https://portswigger.net/web-security/sql-injection/lab-synthetic");
  await panel.getByRole("button", { name: "Save lab", exact: true }).click();
  await expect(
    panel.getByRole("status").filter({ hasText: "Lab saved locally" }),
  ).toBeVisible();
  await expect(
    panel.getByRole("heading", { name: "Academy tracker", exact: true }),
  ).toBeFocused();
  const before = await (await request.get("/api/academy")).json();
  const record = before.items.find((r: { title: string }) => r.title === title);
  expect(record.revision).toBe(1);
  await panel
    .getByRole("button", { name: "Edit " + title, exact: true })
    .click();
  await panel
    .getByRole("combobox", {
      name: "Lab progress (self-reported)",
      exact: true,
    })
    .selectOption("completed");
  await panel
    .getByRole("combobox", {
      name: "Lab difficulty (self-entered)",
      exact: true,
    })
    .selectOption("practitioner");
  await panel
    .getByRole("button", { name: "Save lab changes", exact: true })
    .click();
  await expect(
    panel.getByRole("status").filter({ hasText: "Lab saved locally" }),
  ).toBeVisible();
  await panel
    .getByRole("button", { name: "Edit " + title, exact: true })
    .click();
  await panel
    .getByRole("textbox", { name: "Lab title", exact: true })
    .fill("Keep this stale draft");
  const remote = await request.post("/api/academy", {
    headers: { origin: new URL(baseURL!).origin },
    data: {
      action: "edit",
      id: record.id,
      revision: 2,
      title,
      topic: "sql-injection",
      url: record.url,
      difficulty: "expert",
      status: "in-progress",
    },
  });
  expect(remote.ok()).toBe(true);
  await panel
    .getByRole("button", { name: "Save lab changes", exact: true })
    .click();
  await expect(panel.getByRole("alert")).toContainText(
    "changed in another view",
  );
  await expect(
    panel.getByRole("textbox", { name: "Lab title", exact: true }),
  ).toHaveValue("Keep this stale draft");
  await panel
    .getByRole("button", {
      name: "Discard draft and reload latest lab",
      exact: true,
    })
    .click();
  await expect(
    panel.getByRole("combobox", {
      name: "Lab difficulty (self-entered)",
      exact: true,
    }),
  ).toHaveValue("expert");
  await panel
    .getByRole("button", {
      name: "Discard draft and start new lab",
      exact: true,
    })
    .click();
  await panel
    .getByRole("button", { name: "Reload lab list", exact: true })
    .click();
  await panel
    .getByRole("button", { name: "History for " + title, exact: true })
    .click();
  await expect(
    panel.getByRole("region", { name: "History: " + title, exact: true }),
  ).toContainText("Not started");
  for (const profile of [
    { width: 320, forcedColors: "none" },
    { width: 240, forcedColors: "active" },
  ] as const) {
    await page.setViewportSize({ width: profile.width, height: 900 });
    await page.emulateMedia({ forcedColors: profile.forcedColors });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(
      (
        await new AxeBuilder({ page })
          .include('[aria-labelledby="academy-title"]')
          .analyze()
      ).violations,
    ).toEqual([]);
  }
  expect(
    await page.evaluate(
      () => (window as Window & { __academy_xss?: boolean }).__academy_xss,
    ),
  ).toBeUndefined();
  await panel
    .getByRole("button", { name: "Archive " + title, exact: true })
    .click();
  await expect(
    panel.getByRole("status").filter({ hasText: "Lab archived" }),
  ).toBeVisible();
  await panel
    .getByRole("combobox", { name: "Show archived labs", exact: true })
    .selectOption("archived");
  await expect(
    panel.getByRole("button", { name: "Restore " + title, exact: true }),
  ).toBeVisible();
  await panel
    .getByRole("button", { name: "Restore " + title, exact: true })
    .click();
  await expect(
    panel.getByRole("status").filter({ hasText: "Lab restored" }),
  ).toBeVisible();
  const history = await (
    await request.get("/api/academy?id=" + record.id)
  ).json();
  expect(history.history).toHaveLength(5);
  expect(history.history[0].archivedAt).toBeNull();
  expect(history.history[1].archivedAt).not.toBeNull();
  await page.reload();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Web Security Academy", exact: true })
    .click();
  await expect(
    panel.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
});
test("Academy HTTP boundary rejects hostile origins, references and overrides", async ({
  request,
  baseURL,
}) => {
  const data = {
    action: "create",
    id: crypto.randomUUID(),
    title: "Rejected fixture",
    topic: "xss",
    url: "https://portswigger.net/web-security/cross-site-scripting",
    difficulty: "unspecified",
    status: "not-started",
  };
  const headers = { origin: new URL(baseURL!).origin };
  expect(
    (
      await request.post("/api/academy", {
        headers: { origin: "https://example.com" },
        data,
      })
    ).status(),
  ).toBe(403);
  for (const invalid of [
    { ...data, url: "https://example.com/private" },
    { ...data, revision: 90 },
    { ...data, status: "verified" },
  ])
    expect(
      (await request.post("/api/academy", { headers, data: invalid })).status(),
    ).toBe(400);
  const response = await request.get("/api/academy");
  expect(response.headers()["cache-control"]).toBe("no-store");
  expect((await request.get("/api/academy?page=0")).status()).toBe(400);
});
