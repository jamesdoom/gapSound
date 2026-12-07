import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { vulnLabCatalog } from "../src/lib/vulnlab-scenarios";

test("static VulnLab preserves saves and stale drafts, grades frozen choices and reflows with retained history", async ({
  page,
  request,
  baseURL,
}) => {
  const outbound: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith("http://127.0.0.1:")) outbound.push(r.url());
  });
  const headers = { origin: new URL(baseURL!).origin },
    scenario = vulnLabCatalog()[0];
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("button", { name: "VulnLab", exact: true }).click();
  const panel = page.getByRole("region", { name: "VulnLab", exact: true });
  await expect(panel).toContainText("No code execution");
  const beforeCount = (await (await request.get("/api/vulnlab")).json())
    .pagination.total;
  await panel
    .getByRole("button", {
      name: "Start scenario: " + scenario.title,
      exact: true,
    })
    .click();
  await expect(panel.getByRole("radio")).toHaveCount(12);
  const initial = await (await request.get("/api/vulnlab")).json();
  expect(JSON.stringify(initial)).not.toContain('"correctChoiceId"');
  expect(JSON.stringify(initial)).not.toContain('"explanation"');
  expect(initial.view.scenario.evidence[0].text).toContain("WHERE id = ?");
  const first = panel.getByRole("radio", {
    name: scenario.questions[0].choices[0].text,
    exact: true,
  });
  await first.check();
  await panel
    .getByRole("button", { name: "Save VulnLab answers", exact: true })
    .click();
  await expect(panel.getByRole("status")).toContainText("answers saved");
  await page.reload();
  await nav.getByRole("button", { name: "VulnLab", exact: true }).click();
  await expect(first).toBeChecked();
  const selected = panel.getByRole("radio", {
    name: scenario.questions[0].choices[1].text,
    exact: true,
  });
  await selected.check();
  const stale = await request.post("/api/vulnlab", {
    headers,
    data: {
      action: "save",
      id: crypto.randomUUID(),
      caseId: initial.activeId,
      revision: 2,
      answers: { boundary: "ownership" },
    },
  });
  expect(stale.ok()).toBe(true);
  await panel
    .getByRole("button", { name: "Save VulnLab answers", exact: true })
    .click();
  await expect(panel.getByRole("alert")).toContainText("progress changed");
  await expect(selected).toBeChecked();
  await panel
    .getByRole("button", { name: "Reload VulnLab cases", exact: true })
    .click();
  await expect(panel).toContainText("Newer saved progress");
  await expect(selected).toBeChecked();
  await panel
    .getByRole("button", {
      name: "Discard local selections and use loaded saved VulnLab progress",
      exact: true,
    })
    .click();
  await expect(first).toBeChecked();
  for (const q of scenario.questions) {
    const choice =
      q.id === "limits"
        ? q.choices[1]
        : q.choices.find((c) => c.id === q.correctChoiceId)!;
    await panel.getByRole("radio", { name: choice.text, exact: true }).check();
  }
  await panel
    .getByRole("button", {
      name: "Submit final VulnLab answers and reveal feedback",
      exact: true,
    })
    .click();
  const feedback = panel.getByRole("region", {
    name: "Authored VulnLab feedback",
  });
  await expect(feedback).toContainText("3 of 4 authored-key answers correct");
  await expect(panel.locator("#vulnlab-case-title")).toBeFocused();
  await expect(feedback).toContainText("actual exploitation remain unknown");
  await panel
    .getByText(`VulnLab case history (${beforeCount + 1})`, { exact: true })
    .click();
  await expect(
    panel.getByRole("button", {
      name: "Inspect VulnLab case " + initial.activeId,
      exact: true,
    }),
  ).toBeVisible();
  for (const width of [1280, 320, 240])
    for (const scheme of ["normal", "dark", "light"] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({
        forcedColors: scheme === "normal" ? "none" : "active",
        colorScheme: scheme === "light" ? "light" : "dark",
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      const code = panel.locator("pre").first();
      await expect(code).toContainText('router.get("/invoices/:id"');
      expect(
        (
          await new AxeBuilder({ page })
            .include('[aria-labelledby="vulnlab-title"]')
            .analyze()
        ).violations,
      ).toEqual([]);
      if (width === 1280 && scheme === "normal")
        await panel.screenshot({
          path: test.info().outputPath("vulnlab-review.png"),
        });
    }
  expect(outbound).toEqual([]);
});

test("VulnLab API strictly rejects forged fields, foreign origins, malformed queries and oversized bodies", async ({
  request,
  baseURL,
}) => {
  const headers = { origin: new URL(baseURL!).origin },
    id = crypto.randomUUID(),
    start = {
      action: "start",
      id,
      scenarioId: "invoice-ownership",
      scenarioVersion: 1,
    };
  for (const data of [
    { ...start, scenarioVersion: 99 },
    { ...start, scenarioId: "https://example.com/lab" },
    { ...start, code: "throw new Error()" },
    { ...start, result: { correct: 4 } },
  ])
    expect((await request.post("/api/vulnlab", { headers, data })).ok()).toBe(
      false,
    );
  expect((await request.post("/api/vulnlab", { data: start })).status()).toBe(
    403,
  );
  expect(
    (
      await request.post("/api/vulnlab", {
        headers: { origin: "https://foreign.example" },
        data: start,
      })
    ).status(),
  ).toBe(403);
  for (const query of ["page=0", "page=11", "id=bad", "run=1", "page=1&page=2"])
    expect((await request.get("/api/vulnlab?" + query)).status()).toBe(400);
  expect(
    (
      await request.post("/api/vulnlab", {
        headers,
        data: { ...start, extra: "x".repeat(40000) },
      })
    ).status(),
  ).toBe(400);
  expect(
    (await request.post("/api/vulnlab", { headers, data: start })).ok(),
  ).toBe(true);
  const read = await request.get("/api/vulnlab?id=" + id);
  expect(read.headers()["cache-control"]).toBe("no-store");
  const submit = {
    action: "submit",
    id: crypto.randomUUID(),
    caseId: id,
    revision: 1,
    answers: { boundary: "ownership" },
  };
  expect(
    (await request.post("/api/vulnlab", { headers, data: submit })).status(),
  ).toBe(400);
  expect(
    (
      await request.post("/api/vulnlab", {
        headers,
        data: {
          ...submit,
          action: "save",
          answers: { boundary: "not-in-case" },
        },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.post("/api/vulnlab", {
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
