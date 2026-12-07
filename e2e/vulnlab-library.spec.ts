import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { vulnLabCatalog } from "../src/lib/vulnlab-scenarios";

test("new static coding cases retain bounded hints through uncertain retries and grade every topic with accessible frozen feedback", async ({
  page,
  request,
}) => {
  test.setTimeout(90000);
  const net: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith("http://127.0.0.1:")) net.push(r.url());
  });
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "VulnLab", exact: true })
    .click();
  const panel = page.getByRole("region", { name: "VulnLab", exact: true });
  const posts: Record<string, unknown>[] = [];
  let uncertain = true;
  await page.route("**/api/vulnlab/hints", async (route) => {
    posts.push(route.request().postDataJSON());
    const response = await route.fetch();
    if (uncertain) {
      uncertain = false;
      await route.abort("failed");
    } else await route.fulfill({ response });
  });
  for (const [index, scenario] of vulnLabCatalog().slice(1).entries()) {
    await panel
      .getByRole("button", {
        name: "Start scenario: " + scenario.title,
        exact: true,
      })
      .click();
    await expect(panel.locator("#vulnlab-case-title")).toContainText(
      scenario.title,
    );
    const first = panel.getByRole("radio", {
      name: scenario.questions[0].choices[0].text,
      exact: true,
    });
    await first.check();
    const state = await (await request.get("/api/vulnlab")).json();
    expect(state.view.scenario.version).toBe(scenario.version);
    expect(JSON.stringify(state)).not.toContain(scenario.hints![0].text);
    expect(JSON.stringify(state)).not.toContain('"correctChoiceId"');
    const reveal = panel.getByRole("button", {
      name: "Reveal next VulnLab hint",
      exact: true,
    });
    await reveal.click();
    if (index === 0) {
      await expect(panel.getByRole("alert")).toBeVisible();
      await expect(first).toBeChecked();
      const saved = await (await request.get("/api/vulnlab")).json();
      expect(saved.view.hints.revealed).toHaveLength(1);
      expect(saved.view.revision).toBe(1);
      expect(saved.view.answers).toEqual({});
      await reveal.click();
      await expect(panel).toContainText(scenario.hints![0].text);
      expect(posts[0].id).toBe(posts[1].id);
      expect(posts[1].tier).toBe(1);
    }
    await expect(panel).toContainText(scenario.hints![0].text);
    await expect(first).toBeChecked();
    await expect(
      panel.getByText(scenario.hints![1].text, { exact: true }),
    ).toHaveCount(0);
    await reveal.click();
    await expect(panel).toContainText(scenario.hints![1].text);
    await reveal.click();
    await expect(panel).toContainText(scenario.hints![2].text);
    await expect(reveal).toHaveCount(0);
    await expect(
      panel.getByRole("heading", {
        name: "Progressive review hints",
        exact: true,
      }),
    ).toBeFocused();
    await panel
      .getByRole("button", { name: "Reload VulnLab cases", exact: true })
      .click();
    await expect(first).toBeChecked();
    const hints = panel.getByRole("region", {
      name: "VulnLab hints",
      exact: true,
    });
    await expect(hints).toContainText("3 of 3 hints revealed");
    for (const q of scenario.questions) {
      const c = q.choices.find((c) => c.id === q.correctChoiceId)!;
      await panel.getByRole("radio", { name: c.text, exact: true }).check();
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
    await expect(feedback).toContainText("4 of 4 authored-key answers correct");
    await expect(panel.locator("#vulnlab-case-title")).toBeFocused();
    await feedback
      .getByText("Explain every choice for " + scenario.questions[0].id, {
        exact: true,
      })
      .click();
    await expect(feedback).toContainText(
      scenario.questions[0].choices[0].explanation,
    );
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
        expect(
          (
            await new AxeBuilder({ page })
              .include('[aria-labelledby="vulnlab-title"]')
              .analyze()
          ).violations,
        ).toEqual([]);
      }
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.emulateMedia({ forcedColors: "none", colorScheme: "dark" });
    if (index === 4)
      await panel
        .locator('[aria-labelledby="vulnlab-case-title"]')
        .screenshot({ path: test.info().outputPath("vulnlab-library.png") });
  }
  const finished = await (await request.get("/api/vulnlab")).json();
  expect(
    finished.catalog
      .slice(1)
      .map((s: { progress: { completed: number } }) => s.progress.completed),
  ).toEqual([1, 1, 1, 1, 1]);
  expect(net).toEqual([]);
});

test("hint HTTP contract rejects skipped, stale, oversized and foreign actions without changing answer revisions", async ({
  request,
  baseURL,
}) => {
  const headers = { origin: new URL(baseURL!).origin },
    id = crypto.randomUUID();
  expect(
    (
      await request.post("/api/vulnlab", {
        headers,
        data: {
          action: "start",
          id,
          scenarioId: "invoice-ownership",
          scenarioVersion: 2,
        },
      })
    ).ok(),
  ).toBe(true);
  const hint = {
    id: crypto.randomUUID(),
    caseId: id,
    scenarioVersion: 2,
    tier: 1,
  };
  try {
    for (const data of [
      { ...hint, tier: 2 },
      { ...hint, scenarioVersion: 1 },
      { ...hint, tier: 4 },
      { ...hint, text: "client-authored" },
      { ...hint, extra: "x".repeat(40000) },
    ])
      expect(
        (await request.post("/api/vulnlab/hints", { headers, data })).ok(),
      ).toBe(false);
    expect(
      (await request.post("/api/vulnlab/hints", { data: hint })).status(),
    ).toBe(403);
    expect(
      (
        await request.post("/api/vulnlab/hints", {
          headers: { origin: "https://foreign.example" },
          data: hint,
        })
      ).status(),
    ).toBe(403);
    const first = await request.post("/api/vulnlab/hints", {
      headers,
      data: hint,
    });
    expect(first.ok()).toBe(true);
    expect(first.headers()["cache-control"]).toBe("no-store");
    expect(
      (await request.post("/api/vulnlab/hints", { headers, data: hint })).ok(),
    ).toBe(true);
    expect(
      (
        await request.post("/api/vulnlab/hints", {
          headers,
          data: { ...hint, tier: 2 },
        })
      ).status(),
    ).toBe(409);
    const view = (await (await request.get("/api/vulnlab?id=" + id)).json())
      .view;
    expect(view.revision).toBe(1);
    expect(view.answers).toEqual({});
    expect(view.hints.revealed).toHaveLength(1);
  } finally {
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
  }
});
