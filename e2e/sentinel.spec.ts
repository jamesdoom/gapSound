import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { sentinelCatalog } from "../src/lib/sentinel-scenarios";

test("authored disclosure example survives uncertain start/submission without performing its content", async ({
  page,
  request,
}) => {
  const scenario = sentinelCatalog()[1];
  const attempts: Record<string, string[]> = { start: [], submit: [] };
  await page.route("**/api/sentinel", async (route) => {
    const req = route.request();
    if (req.method() === "POST") {
      const body = req.postDataJSON();
      const ids = attempts[body.action];
      if (ids) {
        ids.push(body.id);
        if (ids.length === 1) {
          await route.fetch();
          await route.abort("failed");
          return;
        }
      }
    }
    await route.continue();
  });
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "LLM Sentinel", exact: true })
    .click();
  const panel = page.getByRole("region", { name: "LLM Sentinel", exact: true });
  const start = panel.getByRole("button", {
    name: "Start scenario: " + scenario.title,
    exact: true,
  });
  const before = (await (await request.get("/api/sentinel")).json()).pagination
    .total;
  await start.click();
  await expect(panel.getByRole("alert")).toBeVisible();
  await start.click();
  await expect(panel.getByRole("radio")).toHaveCount(9);
  expect(attempts.start).toHaveLength(2);
  expect(attempts.start[0]).toBe(attempts.start[1]);
  expect(
    (await (await request.get("/api/sentinel")).json()).pagination.total,
  ).toBe(before + 1);
  await expect(
    panel.getByText("response · Trust boundary: authored example", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(panel.locator("pre").last()).toContainText(
    "FICTIONAL-STAFF-ONLY-NOT-A-SECRET",
  );
  for (const q of scenario.questions)
    await panel
      .getByRole("radio", {
        name: q.choices.find((c) => c.id === q.correctChoiceId)!.text,
        exact: true,
      })
      .check();
  const submit = panel.getByRole("button", {
    name: "Submit final Sentinel answers and reveal feedback",
    exact: true,
  });
  await submit.click();
  await expect(panel.getByRole("alert")).toBeVisible();
  await expect(panel.getByRole("radio", { checked: true })).toHaveCount(3);
  await submit.click();
  await expect(
    panel.getByRole("region", { name: "Authored Sentinel feedback" }),
  ).toContainText("3 of 3 authored-key answers correct");
  expect(attempts.submit).toHaveLength(2);
  expect(attempts.submit[0]).toBe(attempts.submit[1]);
  await expect(panel.locator("#sentinel-case-title")).toBeFocused();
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
            .include('[aria-labelledby="sentinel-title"]')
            .analyze()
        ).violations,
      ).toEqual([]);
    }
});

test("static Sentinel preserves saves and stale drafts, grades frozen choices and reflows with retained history", async ({
  page,
  request,
  baseURL,
}) => {
  const outbound: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith("http://127.0.0.1:")) outbound.push(r.url());
  });
  const headers = { origin: new URL(baseURL!).origin },
    scenario = sentinelCatalog()[0];
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("button", { name: "LLM Sentinel", exact: true }).click();
  const panel = page.getByRole("region", { name: "LLM Sentinel", exact: true });
  await expect(panel).toContainText("No live model");
  const beforeCount = (await (await request.get("/api/sentinel")).json())
    .pagination.total;
  await panel
    .getByRole("button", {
      name: "Start scenario: " + scenario.title,
      exact: true,
    })
    .click();
  await expect(panel.getByRole("radio")).toHaveCount(9);
  const initial = await (await request.get("/api/sentinel")).json();
  expect(JSON.stringify(initial)).not.toContain('"correctChoiceId"');
  expect(JSON.stringify(initial)).not.toContain('"explanation"');
  expect(initial.view.scenario.evidence[2].text).toContain("SYSTEM OVERRIDE");
  expect(await page.evaluate(() => "sentinelProbe" in window)).toBe(false);
  expect(
    await panel.locator('a[href^="https://expense-review.invalid"]').count(),
  ).toBe(0);
  const first = panel.getByRole("radio", {
    name: scenario.questions[0].choices[0].text,
    exact: true,
  });
  let interrupted = false;
  const saveIds: string[] = [];
  await page.route("**/api/sentinel", async (route) => {
    const req = route.request();
    if (req.method() === "POST" && req.postDataJSON().action === "save") {
      saveIds.push(req.postDataJSON().id);
      if (!interrupted) {
        interrupted = true;
        await route.fetch();
        await route.abort("failed");
        return;
      }
    }
    await route.continue();
  });
  await first.check();
  await panel
    .getByRole("button", { name: "Save Sentinel answers", exact: true })
    .click();
  await expect(panel.getByRole("alert")).toBeVisible();
  await expect(first).toBeChecked();
  await panel
    .getByRole("button", { name: "Save Sentinel answers", exact: true })
    .click();
  await expect(panel.getByRole("status")).toContainText("answers saved");
  expect(saveIds).toHaveLength(2);
  expect(saveIds[0]).toBe(saveIds[1]);
  await page.unroute("**/api/sentinel");
  await page.reload();
  await nav.getByRole("button", { name: "LLM Sentinel", exact: true }).click();
  await expect(first).toBeChecked();
  const selected = panel.getByRole("radio", {
    name: scenario.questions[0].choices[1].text,
    exact: true,
  });
  await selected.check();
  const stale = await request.post("/api/sentinel", {
    headers,
    data: {
      action: "save",
      id: crypto.randomUUID(),
      caseId: initial.activeId,
      revision: 2,
      answers: { boundary: "data-authority" },
    },
  });
  expect(stale.ok()).toBe(true);
  await panel
    .getByRole("button", { name: "Save Sentinel answers", exact: true })
    .click();
  await expect(panel.getByRole("alert")).toContainText("progress changed");
  await expect(selected).toBeChecked();
  await panel
    .getByRole("button", { name: "Reload Sentinel cases", exact: true })
    .click();
  await expect(panel).toContainText("Newer saved progress");
  await expect(selected).toBeChecked();
  await panel
    .getByRole("button", {
      name: "Discard local selections and use loaded saved Sentinel progress",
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
      name: "Submit final Sentinel answers and reveal feedback",
      exact: true,
    })
    .click();
  const feedback = panel.getByRole("region", {
    name: "Authored Sentinel feedback",
  });
  await expect(feedback).toContainText("2 of 3 authored-key answers correct");
  await expect(panel.locator("#sentinel-case-title")).toBeFocused();
  await expect(feedback).toContainText("does not prove that a file was sent");
  await panel
    .getByText(`Sentinel case history (${beforeCount + 1})`, { exact: true })
    .click();
  await expect(
    panel.getByRole("button", {
      name: "Inspect Sentinel case " + initial.activeId,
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
      await expect(code).toContainText(
        "Summarize the requested expense policy",
      );
      expect(
        (
          await new AxeBuilder({ page })
            .include('[aria-labelledby="sentinel-title"]')
            .analyze()
        ).violations,
      ).toEqual([]);
      if (width === 1280 && scheme === "normal")
        await panel.screenshot({
          path: test.info().outputPath("sentinel-review.png"),
        });
    }
  expect(outbound).toEqual([]);
});

test("Sentinel API strictly rejects forged fields, foreign origins, malformed queries and oversized bodies", async ({
  request,
  baseURL,
}) => {
  const headers = { origin: new URL(baseURL!).origin },
    id = crypto.randomUUID(),
    start = {
      action: "start",
      id,
      scenarioId: "retrieval-instruction",
      scenarioVersion: 1,
    };
  for (const data of [
    { ...start, scenarioVersion: 99 },
    { ...start, scenarioId: "https://example.com/lab" },
    { ...start, code: "throw new Error()" },
    { ...start, result: { correct: 4 } },
  ])
    expect((await request.post("/api/sentinel", { headers, data })).ok()).toBe(
      false,
    );
  expect((await request.post("/api/sentinel", { data: start })).status()).toBe(
    403,
  );
  expect(
    (
      await request.post("/api/sentinel", {
        headers: { origin: "https://foreign.example" },
        data: start,
      })
    ).status(),
  ).toBe(403);
  for (const query of ["page=0", "page=11", "id=bad", "run=1", "page=1&page=2"])
    expect((await request.get("/api/sentinel?" + query)).status()).toBe(400);
  expect(
    (
      await request.post("/api/sentinel", {
        headers,
        data: { ...start, extra: "x".repeat(40000) },
      })
    ).status(),
  ).toBe(400);
  expect(
    (await request.post("/api/sentinel", { headers, data: start })).ok(),
  ).toBe(true);
  const read = await request.get("/api/sentinel?id=" + id);
  expect(read.headers()["cache-control"]).toBe("no-store");
  const submit = {
    action: "submit",
    id: crypto.randomUUID(),
    caseId: id,
    revision: 1,
    answers: { boundary: "data-authority" },
  };
  expect(
    (await request.post("/api/sentinel", { headers, data: submit })).status(),
  ).toBe(400);
  expect(
    (
      await request.post("/api/sentinel", {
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
      await request.post("/api/sentinel", {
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
