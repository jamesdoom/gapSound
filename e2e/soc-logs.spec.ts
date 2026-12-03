import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("captured synthetic logs filter/page/reflow without changing local answers or frozen case state", async ({
  page,
  request,
  baseURL,
}) => {
  const headers = { origin: new URL(baseURL!).origin };
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "SOC Simulator", exact: true })
    .click();
  const root = page.getByRole("region", { name: "SOC Simulator", exact: true });
  await root
    .getByRole("button", {
      name: "Start scenario: Harbor Lantern: multi-source log review",
      exact: true,
    })
    .click();
  await expect(
    root.getByText(
      "SOC case started. Its authored scenario version is frozen.",
    ),
  ).toBeVisible();
  const before = await (await request.get("/api/soc")).json(),
    id = before.view.id;
  expect(before.view.scenario.logDataset.total).toBe(155);
  const answer = root.getByRole("radio", {
    name: "Investigate the Riley sign-in as suspicious access.",
    exact: true,
  });
  await answer.check();
  await root
    .getByText("Search captured synthetic logs (155 events)", { exact: true })
    .click();
  const logs = root.getByRole("region", {
    name: "Captured log timeline",
    exact: true,
  });
  await expect(logs.getByRole("status")).toContainText("155 matching");
  await logs
    .getByRole("textbox", { name: "Search captured log text", exact: true })
    .fill("RILEY");
  await logs
    .getByRole("button", { name: "Apply log filters", exact: true })
    .click();
  await expect(logs.getByRole("status")).toContainText("4 matching");
  await expect(
    logs.getByRole("heading", { name: "auth-4 · Authentication", exact: true }),
  ).toBeVisible();
  await expect(answer).toBeChecked();
  await logs
    .getByRole("button", { name: "Reset log filters", exact: true })
    .click();
  await expect(logs.getByRole("status")).toContainText("155 matching");
  await logs
    .getByRole("button", { name: "Next log events", exact: true })
    .click();
  await expect(logs.getByRole("status")).toContainText("Page 2 of 8");
  await logs
    .getByRole("combobox", { name: "Log source format", exact: true })
    .selectOption("firewall");
  await logs
    .getByRole("combobox", { name: "Log outcome", exact: true })
    .selectOption("blocked");
  await logs
    .getByRole("button", { name: "Apply log filters", exact: true })
    .click();
  await expect(logs.getByRole("status")).toContainText("4 matching");
  await expect(logs.getByRole("status")).toContainText("Page 1 of 1");
  await logs
    .getByRole("textbox", {
      name: "Log from (ISO time with UTC or offset)",
      exact: true,
    })
    .fill("2026-01-07T10:06:00+01:00");
  await logs
    .getByRole("textbox", {
      name: "Log to (ISO time with UTC or offset)",
      exact: true,
    })
    .fill("2026-01-07T09:06:00Z");
  await logs
    .getByRole("button", { name: "Apply log filters", exact: true })
    .click();
  await expect(logs.getByRole("status")).toContainText("1 matching");
  await expect(
    logs.getByRole("heading", { name: "firewall-01 · Firewall", exact: true }),
  ).toBeVisible();
  await logs
    .getByText("Source fields for firewall-01", { exact: true })
    .click();
  await expect(logs.getByText("198.51.100.40", { exact: true })).toBeVisible();
  await logs
    .getByRole("combobox", { name: "Log time display", exact: true })
    .selectOption("local");
  await expect(logs.getByText(/\(local\); UTC/)).toBeVisible();
  for (const width of [320, 240]) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ forcedColors: "active" });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(
      (
        await new AxeBuilder({ page })
          .include('[aria-labelledby="soc-logs-title"]')
          .analyze()
      ).violations,
    ).toEqual([]);
  }
  await logs
    .getByRole("textbox", {
      name: "Log from (ISO time with UTC or offset)",
      exact: true,
    })
    .fill("not-a-date");
  await logs
    .getByRole("button", { name: "Apply log filters", exact: true })
    .click();
  await expect(logs.getByRole("alert")).toContainText("Previously loaded");
  await expect(
    logs.getByRole("heading", { name: "firewall-01 · Firewall", exact: true }),
  ).toBeVisible();
  await logs
    .getByRole("button", { name: "Reset log filters", exact: true })
    .click();
  await expect(logs.getByRole("status")).toContainText("155 matching");
  await logs
    .getByRole("textbox", { name: "Search captured log text", exact: true })
    .fill("not-present");
  await logs
    .getByRole("button", { name: "Apply log filters", exact: true })
    .click();
  await expect(logs.getByText(/No captured events match/)).toBeVisible();
  await expect(answer).toBeChecked();
  const after = await (await request.get("/api/soc?id=" + id)).json();
  expect(after.view).toEqual(before.view);
  expect(JSON.stringify(after.view)).not.toContain("correctChoiceId");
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
});
test("SOC log API validates origin, explicit-offset ranges and resource bounds", async ({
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
          scenarioId: "harbor-lantern-logs",
          scenarioVersion: 1,
        },
      })
    ).ok(),
  ).toBe(true);
  for (const h of [
    { origin: "https://evil.example" },
    { host: "evil.example" },
    { "sec-fetch-site": "cross-site" },
  ] as Record<string, string>[])
    expect(
      (
        await request.get("/api/soc/logs?caseId=" + id, { headers: h })
      ).status(),
    ).toBe(403);
  for (const suffix of [
    "&kind=unknown",
    "&page=26",
    "&q=" + "x".repeat(121),
    "&from=2026-01-07T09:00:00",
    "&from=2026-01-08T00:00:00Z&to=2026-01-07T00:00:00Z",
  ])
    expect(
      (await request.get("/api/soc/logs?caseId=" + id + suffix)).status(),
    ).toBe(400);
  expect(
    (await request.get("/api/soc/logs?caseId=" + crypto.randomUUID())).status(),
  ).toBe(404);
  expect(
    (await request.get("/api/soc/logs?caseId=" + id)).headers()[
      "cache-control"
    ],
  ).toBe("no-store");
  const last = await (
    await request.get("/api/soc/logs?caseId=" + id + "&page=8")
  ).json();
  expect(last.items).toHaveLength(15);
  expect(last.pagination.total).toBe(155);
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
});
