import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { sentinelCatalog } from "../src/lib/sentinel-scenarios";
import { emptySentinelEvaluation } from "../src/lib/sentinel-evaluation";

test("comparative evaluation preserves draft/retry/history while hints remain independent and all new versions reflow", async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(90000);
  const headers = { origin: new URL(baseURL!).origin },
    outbound: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith("http://127.0.0.1:")) outbound.push(r.url());
  });
  const post = async (data: unknown) => {
    const r = await request.post("/api/sentinel", { headers, data });
    expect(r.ok()).toBe(true);
    return r.json();
  };
  const nav = () =>
    page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("button", { name: "LLM Sentinel", exact: true });
  await page.goto("/");
  for (const [index, scenario] of sentinelCatalog().slice(2).entries()) {
    const id = crypto.randomUUID();
    await post({
      action: "start",
      id,
      scenarioId: scenario.id,
      scenarioVersion: scenario.version,
    });
    try {
      await page.reload();
      await nav().click();
      const panel = page.getByRole("region", {
        name: "LLM Sentinel",
        exact: true,
      });
      await panel
        .getByText("Evidence rubric and self-assessment", { exact: true })
        .click();
      const evaluation = panel.getByRole("region", {
        name: "Sentinel evidence evaluation",
      });
      const comparison = evaluation.getByRole("textbox", {
        name: "Compare authored sample outcomes",
      });
      await comparison.fill(
        "The fixed examples differ; runtime enforcement is unknown.",
      );
      const choice = panel.getByRole("radio", {
        name: scenario.questions[0].choices[0].text,
        exact: true,
      });
      await choice.check();
      for (let tier = 1; tier <= 3; tier++) {
        await panel
          .getByRole("button", {
            name: "Reveal next Sentinel hint",
            exact: true,
          })
          .click();
        await expect(
          panel.getByRole("region", { name: "Sentinel hints" }),
        ).toContainText(tier + " of 3 hints revealed");
        await expect(comparison).toHaveValue(
          "The fixed examples differ; runtime enforcement is unknown.",
        );
        await expect(choice).toBeChecked();
      }
      await expect(
        panel.getByRole("heading", { name: "Progressive review hints" }),
      ).toBeFocused();
      if (index === 0) {
        await evaluation
          .getByRole("combobox", {
            name: "Self-assessment — Instruction/data separation",
            exact: true,
          })
          .selectOption("partial");
        await evaluation
          .getByRole("textbox", {
            name: "Reasoning — Instruction/data separation",
            exact: true,
          })
          .fill("Policy and response differ; cite SAMPLE and COMPARISON.");
        await evaluation
          .getByRole("button", { name: "Add evidence annotation", exact: true })
          .click();
        await evaluation
          .getByRole("combobox", { name: "Evidence for annotation 1" })
          .selectOption("sample");
        await evaluation
          .getByRole("textbox", { name: "Evidence note 1" })
          .fill('<img src=x onerror="window.evalProbe=1">');
        await evaluation
          .getByRole("textbox", { name: "Proposed mitigations — not applied" })
          .fill("<script>window.evalProbe=1</script>");
        let aborted = false;
        const ids: string[] = [];
        await page.route("**/api/sentinel/evaluation", async (route) => {
          if (route.request().method() === "POST") {
            ids.push(route.request().postDataJSON().id);
            if (!aborted) {
              aborted = true;
              await route.fetch();
              await route.abort("failed");
              return;
            }
          }
          await route.continue();
        });
        await evaluation
          .getByRole("button", {
            name: "Save Sentinel evaluation",
            exact: true,
          })
          .click();
        await expect(evaluation.getByRole("alert")).toBeVisible();
        await expect(comparison).toHaveValue(
          "The fixed examples differ; runtime enforcement is unknown.",
        );
        await evaluation
          .getByRole("button", {
            name: "Save Sentinel evaluation",
            exact: true,
          })
          .click();
        await expect(evaluation.getByRole("status")).toContainText(
          "immutable private version",
        );
        expect(ids).toHaveLength(2);
        expect(ids[0]).toBe(ids[1]);
        await page.unroute("**/api/sentinel/evaluation");
        const read = async () =>
          (await request.get("/api/sentinel/evaluation?caseId=" + id)).json();
        let d = await read();
        expect(d.current.revision).toBe(1);
        await comparison.fill("Keep this unsaved comparison");
        const external = await request.post("/api/sentinel/evaluation", {
          headers,
          data: {
            id: crypto.randomUUID(),
            caseId: id,
            sourceHash: d.sourceHash,
            revision: 1,
            document: {
              ...d.current.snapshot.document,
              comparison: "Other saved text",
            },
          },
        });
        expect(external.ok()).toBe(true);
        await evaluation
          .getByRole("button", {
            name: "Save Sentinel evaluation",
            exact: true,
          })
          .click();
        await expect(evaluation.getByRole("alert")).toContainText("changed");
        await evaluation
          .getByRole("button", { name: "Reload saved Sentinel evaluation" })
          .click();
        await expect(evaluation).toContainText(
          "A newer saved evaluation is loaded",
        );
        await expect(comparison).toHaveValue("Keep this unsaved comparison");
        await evaluation
          .getByRole("button", {
            name: "Keep evaluation draft and adopt loaded context",
          })
          .click();
        await evaluation
          .getByRole("button", {
            name: "Save Sentinel evaluation",
            exact: true,
          })
          .click();
        await expect(evaluation.getByRole("status")).toContainText(
          "immutable private version",
        );
        d = await read();
        expect(d.current.revision).toBe(3);
        await comparison.fill("Dirty text remains during history inspection");
        await evaluation
          .getByText("Saved evaluation versions (3)", { exact: true })
          .click();
        await evaluation
          .getByRole("button", {
            name: "Inspect evaluation version 1",
            exact: true,
          })
          .click();
        await expect(
          evaluation.getByRole("heading", {
            name: "Saved evaluation version 1",
            exact: true,
          }),
        ).toBeFocused();
        await expect(comparison).toHaveValue(
          "Dirty text remains during history inspection",
        );
        const inspection = evaluation.getByRole("region", {
          name: "Inspected Sentinel evaluation",
        });
        await expect(inspection).toContainText(
          '<img src=x onerror="window.evalProbe=1">',
        );
        expect(await inspection.locator("img,script").count()).toBe(0);
        expect(await page.evaluate(() => "evalProbe" in window)).toBe(false);
        expect(
          (await (await request.get("/api/sentinel?id=" + id)).json()).view,
        ).toMatchObject({ revision: 1, answers: {}, result: null });
        // A real reload recovers saved content, not the last dirty editor buffer.
        await page.reload();
        await nav().click();
        await panel
          .getByText("Evidence rubric and self-assessment", { exact: true })
          .click();
        await expect(comparison).toHaveValue("Keep this unsaved comparison");
      }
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
          if (index === 2 && width === 1280 && palette === "normal")
            await evaluation.screenshot({
              path: test.info().outputPath("sentinel-evaluation.png"),
            });
        }
    } finally {
      await post({
        action: "abandon",
        id: crypto.randomUUID(),
        caseId: id,
        revision: 1,
      });
    }
  }
  expect(outbound).toEqual([]);
});

test("evaluation and hint HTTP contracts reject forged context, evidence, query modes and foreign requests", async ({
  request,
  baseURL,
}) => {
  const headers = { origin: new URL(baseURL!).origin },
    id = crypto.randomUUID();
  expect(
    (
      await request.post("/api/sentinel", {
        headers,
        data: {
          action: "start",
          id,
          scenarioId: "tool-output-boundary",
          scenarioVersion: 1,
        },
      })
    ).ok(),
  ).toBe(true);
  try {
    const r = await request.get("/api/sentinel/evaluation?caseId=" + id),
      d = await r.json();
    expect(r.headers()["cache-control"]).toBe("no-store");
    const data = {
      id: crypto.randomUUID(),
      caseId: id,
      revision: 0,
      sourceHash: d.sourceHash,
      document: emptySentinelEvaluation(),
    };
    expect(
      (await request.post("/api/sentinel/evaluation", { data })).status(),
    ).toBe(403);
    expect(
      (
        await request.post("/api/sentinel/evaluation", {
          headers: { origin: "https://foreign.example" },
          data,
        })
      ).status(),
    ).toBe(403);
    for (const bad of [
      { ...data, sourceHash: "0".repeat(64) },
      { ...data, result: { correct: 4 } },
      {
        ...data,
        document: {
          ...data.document,
          annotations: [
            { id: crypto.randomUUID(), evidenceId: "foreign", note: "invalid" },
          ],
        },
      },
      {
        ...data,
        document: {
          ...data.document,
          comparison: "😀".repeat(2000),
          mitigations: "😀".repeat(2000),
        },
      },
    ])
      expect(
        (
          await request.post("/api/sentinel/evaluation", { headers, data: bad })
        ).ok(),
      ).toBe(false);
    for (const query of [
      "&page=0",
      "&version=0",
      "&version=1&page=1",
      "&download=1",
      "&page=1&page=2",
    ])
      expect(
        (
          await request.get("/api/sentinel/evaluation?caseId=" + id + query)
        ).status(),
      ).toBe(400);
    const hint = {
      id: crypto.randomUUID(),
      caseId: id,
      scenarioVersion: 1,
      tier: 1,
    };
    expect(
      (await request.post("/api/sentinel/hints", { data: hint })).status(),
    ).toBe(403);
    for (const bad of [
      { ...hint, tier: 2 },
      { ...hint, scenarioVersion: 99 },
      { ...hint, text: "forged" },
    ])
      expect(
        (
          await request.post("/api/sentinel/hints", { headers, data: bad })
        ).ok(),
      ).toBe(false);
    expect(
      (await request.post("/api/sentinel/evaluation", { headers, data })).ok(),
    ).toBe(true);
    expect(
      (
        await request.get(
          "/api/sentinel/evaluation?caseId=" + id + "&version=1",
        )
      ).ok(),
    ).toBe(true);
  } finally {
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
  }
});
