import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("SOC case saves partial selections, handles a stale tab, grades frozen answers and retains completed feedback", async ({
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
  const panel = page.getByRole("region", {
    name: "SOC Simulator",
    exact: true,
  });
  await panel
    .getByRole("button", {
      name: "Start scenario: A suspicious sign-in at Harbor Lantern",
      exact: true,
    })
    .click();
  await expect(
    panel.getByText(
      "SOC case started. Its authored scenario version is frozen.",
    ),
  ).toBeVisible();
  await expect(
    panel.getByRole("heading", { name: "Exercise evidence" }),
  ).toBeVisible();
  await expect(
    panel.getByRole("region", { name: "Authored SOC feedback" }),
  ).toHaveCount(0);
  const data = await (await request.get("/api/soc")).json(),
    id = data.view.id;
  expect(JSON.stringify(data.view)).not.toContain("correctChoiceId");
  expect(data.view.scenario.evidence).toHaveLength(7);
  await panel
    .getByRole("radio", {
      name: "Investigate the Riley sign-in as suspicious access.",
      exact: true,
    })
    .check();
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
    panel.getByRole("radio", {
      name: "Investigate the Riley sign-in as suspicious access.",
      exact: true,
    }),
  ).toBeChecked();
  await panel
    .getByRole("radio", {
      name: "Declare that customer data was stolen.",
      exact: true,
    })
    .check();
  const current = await (await request.get("/api/soc")).json();
  const remote = await request.post("/api/soc", {
    headers,
    data: {
      action: "save",
      id: crypto.randomUUID(),
      caseId: id,
      revision: current.view.revision,
      answers: { conclusion: "investigate", evidence: "e4-e5" },
    },
  });
  expect(remote.ok()).toBe(true);
  await panel
    .getByRole("button", { name: "Save SOC answers", exact: true })
    .click();
  await expect(panel.getByRole("alert")).toContainText("progress changed");
  await expect(
    panel.getByRole("radio", {
      name: "Declare that customer data was stolen.",
      exact: true,
    }),
  ).toBeChecked();
  await panel
    .getByRole("button", { name: "Reload SOC cases", exact: true })
    .click();
  await expect(panel.getByText(/Newer saved progress/)).toBeVisible();
  await panel
    .getByRole("button", {
      name: "Discard local selections and use loaded saved SOC progress",
      exact: true,
    })
    .click();
  await expect(
    panel.getByRole("radio", {
      name: "Investigate the Riley sign-in as suspicious access.",
      exact: true,
    }),
  ).toBeChecked();
  await panel
    .getByRole("radio", {
      name: "Its account, source, time and job match E7’s approved runbook.",
      exact: true,
    })
    .check();
  await panel
    .getByRole("radio", {
      name: "Unknown from this evidence; request appropriate application/data-access telemetry.",
      exact: true,
    })
    .check();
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
          .include('[aria-labelledby="soc-title"]')
          .analyze()
      ).violations,
    ).toEqual([]);
  }
  await panel
    .getByRole("button", {
      name: "Submit final SOC answers and reveal feedback",
      exact: true,
    })
    .click();
  const feedback = panel.getByRole("region", {
    name: "Authored SOC feedback",
    exact: true,
  });
  await expect(feedback).toContainText("4 of 4 authored-key answers correct");
  await expect(feedback).toContainText("unauthorized sign-in");
  await expect(feedback).toContainText("Supporting evidence: E4, E5");
  await expect(
    panel.getByRole("button", { name: "Save SOC answers", exact: true }),
  ).toHaveCount(0);
  await page.reload();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "SOC Simulator", exact: true })
    .click();
  await panel.getByText(/SOC case history/).click();
  await panel
    .getByRole("button", { name: "Inspect SOC case " + id, exact: true })
    .click();
  await expect(feedback).toContainText("4 of 4");
  expect(
    (
      await new AxeBuilder({ page })
        .include('[aria-labelledby="soc-title"]')
        .analyze()
    ).violations,
  ).toEqual([]);
});
test("SOC API enforces local origin, strict field and frozen-choice boundaries", async ({
  request,
  baseURL,
}) => {
  const headers = { origin: new URL(baseURL!).origin };
  for (const h of [
    { origin: "https://evil.example" },
    { host: "evil.example" },
    { "sec-fetch-site": "cross-site" },
  ] as Record<string, string>[])
    expect((await request.get("/api/soc", { headers: h })).status()).toBe(403);
  expect((await request.get("/api/soc?page=0")).status()).toBe(400);
  expect((await request.get("/api/soc")).headers()["cache-control"]).toBe(
    "no-store",
  );
  expect(
    (
      await request.post("/api/soc", {
        headers,
        data: {
          action: "start",
          id: crypto.randomUUID(),
          scenarioId: "suspicious-sign-in",
          scenarioVersion: 1,
          score: 4,
        },
      })
    ).status(),
  ).toBe(400);
  const id = crypto.randomUUID();
  expect(
    (
      await request.post("/api/soc", {
        headers,
        data: {
          action: "start",
          id,
          scenarioId: "suspicious-sign-in",
          scenarioVersion: 1,
        },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (
      await request.post("/api/soc", {
        headers,
        data: {
          action: "save",
          id: crypto.randomUUID(),
          caseId: id,
          revision: 1,
          answers: { conclusion: "injected" },
        },
      })
    ).status(),
  ).toBe(400);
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
