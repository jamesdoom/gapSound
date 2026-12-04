import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
test("PhishGuard previews exact retained input, retries safely and exports immutable saved analyses/reports without using dirty editor text", async ({
  page,
  request,
}) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("button", { name: "PhishGuard", exact: true }).click();
  const panel = page.getByRole("region", { name: "PhishGuard", exact: true }),
    archive = panel.getByRole("region", {
      name: "Saved PhishGuard history and private reports",
    });
  await panel
    .getByRole("button", {
      name: "Load fictional PhishGuard sample into empty fields",
    })
    .click();
  const body = panel.getByRole("textbox", {
    name: "Sanitized email body (up to 12,000 characters)",
  });
  const sourceBody =
    'GS406_SYNTHETIC_SAVED Verify your password at https://other.example/<img src=x onerror="window.archiveMarker=true">';
  await body.fill(sourceBody);
  await panel
    .getByRole("checkbox", {
      name: "I removed sensitive information and reviewed this sanitized text for local analysis.",
    })
    .check();
  await panel
    .getByRole("button", { name: "Analyze sanitized email locally" })
    .click();
  await expect(
    panel.getByRole("heading", { name: "Review indicators found" }),
  ).toBeVisible();
  const before = await (await request.get("/api/phishguard/history")).json();
  const title = archive.getByRole("textbox", {
    name: "Saved PhishGuard analysis title",
  });
  await title.fill("Private synthetic <img src=x>");
  await archive
    .getByRole("button", { name: "Preview exact PhishGuard save" })
    .click();
  const preview = archive.getByRole("region", {
    name: "Exact PhishGuard retained-content preview",
  });
  await expect(preview).toBeVisible();
  await expect(
    preview.getByRole("textbox", {
      name: "Retained sanitized body (read only)",
    }),
  ).toHaveValue(sourceBody);
  expect(
    (await (await request.get("/api/phishguard/history")).json()).analyses
      .pagination.total,
  ).toBe(before.analyses.pagination.total);
  const check = preview.getByRole("checkbox");
  await check.check();
  await title.fill("Reviewed title");
  await expect(preview).toHaveCount(0);
  await archive
    .getByRole("button", { name: "Preview exact PhishGuard save" })
    .click();
  await expect(check).not.toBeChecked();
  await check.check();
  const saveIds: string[] = [];
  let uncertain = true;
  await page.route("**/api/phishguard/history", async (route) => {
    const payload =
      route.request().method() === "POST"
        ? route.request().postDataJSON()
        : null;
    if (payload?.action === "save") {
      saveIds.push(payload.id);
      if (uncertain) {
        uncertain = false;
        const response = await route.fetch();
        expect(response.ok()).toBe(true);
        await route.abort("failed");
        return;
      }
    }
    await route.continue();
  });
  await preview
    .getByRole("button", { name: "Save reviewed PhishGuard analysis" })
    .click();
  await expect(archive.getByRole("alert")).toBeVisible();
  await preview
    .getByRole("button", { name: "Save reviewed PhishGuard analysis" })
    .click();
  await expect(
    archive.getByText(/Saved immutable PhishGuard analysis/),
  ).toBeVisible();
  expect(saveIds).toHaveLength(2);
  expect(saveIds[1]).toBe(saveIds[0]);
  const id = saveIds[0];
  await archive
    .getByRole("button", { name: "Load saved PhishGuard history" })
    .click();
  await archive
    .getByRole("button", {
      name: "Inspect saved PhishGuard analysis " + id,
      exact: true,
    })
    .click();
  const inspection = archive.getByRole("region", {
    name: "Saved PhishGuard inspection",
  });
  await expect(
    inspection.getByRole("textbox", {
      name: "Retained sanitized body (read only)",
    }),
  ).toHaveValue(sourceBody);
  const ad = page.waitForEvent("download");
  await inspection
    .getByRole("button", { name: "Download private PhishGuard analysis JSON" })
    .click();
  const analysisDownload = await ad;
  expect(analysisDownload.suggestedFilename()).toBe(
    `gapsound-phishguard-analysis-${id}.json`,
  );
  const analysisEnvelope = JSON.parse(
    await readFile((await analysisDownload.path())!, "utf8"),
  );
  expect(analysisEnvelope).toEqual(
    await (await request.get("/api/phishguard/history?id=" + id)).json(),
  );
  await body.fill("UNSAVED_DIFFERENT_INPUT should never enter this report");
  await inspection
    .getByRole("textbox", { name: "Private PhishGuard report title" })
    .fill("Private report <img src=x>");
  const notes = inspection.getByRole("textbox", {
    name: "Private PhishGuard report notes",
  });
  await notes.fill("Analyst notes <script>window.archiveMarker=true</script>");
  await inspection
    .getByRole("button", { name: "Preview exact private PhishGuard report" })
    .click();
  await expect(
    preview.getByRole("textbox", {
      name: "Retained sanitized body (read only)",
    }),
  ).toHaveValue(sourceBody);
  await check.check();
  await notes.fill("Final private notes <img src=x>");
  await expect(preview).toHaveCount(0);
  await inspection
    .getByRole("button", { name: "Preview exact private PhishGuard report" })
    .click();
  await check.check();
  await preview
    .getByRole("button", { name: "Save reviewed PhishGuard report" })
    .click();
  await expect(
    archive.getByText(/Saved immutable PhishGuard report/),
  ).toBeVisible();
  await archive
    .getByRole("button", { name: "Load saved PhishGuard history" })
    .click();
  const history = await (await request.get("/api/phishguard/history")).json();
  const report = history.reports.items.find(
    (r: { analysisId: string }) => r.analysisId === id,
  );
  expect(report).toBeTruthy();
  await archive
    .getByRole("button", {
      name: "Inspect private PhishGuard report " + report.id,
      exact: true,
    })
    .click();
  await expect(inspection).toContainText("Final private notes <img src=x>");
  await expect(body).toHaveValue(
    "UNSAVED_DIFFERENT_INPUT should never enter this report",
  );
  const rd = page.waitForEvent("download");
  await inspection
    .getByRole("button", { name: "Download private PhishGuard report JSON" })
    .click();
  const reportDownload = await rd;
  const reportEnvelope = JSON.parse(
    await readFile((await reportDownload.path())!, "utf8"),
  );
  expect(reportEnvelope).toEqual(
    await (
      await request.get("/api/phishguard/history?reportId=" + report.id)
    ).json(),
  );
  expect(JSON.stringify(reportEnvelope)).not.toContain(
    "UNSAVED_DIFFERENT_INPUT",
  );
  expect(Buffer.byteLength(JSON.stringify(reportEnvelope))).toBeLessThanOrEqual(
    147456,
  );
  await expect(archive.locator("a[href],img,script,iframe")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => (window as unknown as Record<string, unknown>).archiveMarker,
    ),
  ).toBeUndefined();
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
          .include('[aria-labelledby="phishguard-history-title"]')
          .analyze()
      ).violations,
    ).toEqual([]);
  }
  await page.emulateMedia({ forcedColors: "none" });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.reload();
  await nav.getByRole("button", { name: "PhishGuard", exact: true }).click();
  await expect(body).toHaveValue("");
  await archive
    .getByRole("button", { name: "Load saved PhishGuard history" })
    .click();
  await archive
    .getByRole("button", {
      name: "Inspect private PhishGuard report " + report.id,
      exact: true,
    })
    .click();
  await expect(
    inspection.getByRole("textbox", {
      name: "Retained sanitized body (read only)",
    }),
  ).toHaveValue(sourceBody);
  expect(
    await (
      await request.get("/api/phishguard/history?reportId=" + report.id)
    ).json(),
  ).toEqual(reportEnvelope);
  expect(
    (await (await request.get("/api/phishguard/history")).json()).analyses
      .pagination.total,
  ).toBe(before.analyses.pagination.total + 1);
});

test("PhishGuard history enforces reviewed hashes, local origin and strict private-record input bounds", async ({
  request,
  baseURL,
}) => {
  const headers = { origin: new URL(baseURL!).origin },
    input = {
      headers: "From: desk@harbor-lantern.example",
      body: "GS406_PRIVATE_TEST password review",
      sanitized: true,
    };
  const p = await (
    await request.post("/api/phishguard/history", {
      headers,
      data: { action: "preview", title: "Boundary sample", input },
    })
  ).json();
  const save = {
    action: "save",
    id: crypto.randomUUID(),
    title: "Boundary sample",
    input,
    previewHash: p.previewHash,
    reviewed: true,
  };
  expect(
    (
      await request.post("/api/phishguard/history", {
        headers: { origin: "https://untrusted.example" },
        data: save,
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.get("/api/phishguard/history", {
        headers: { host: "rebind.example" },
      })
    ).status(),
  ).toBe(403);
  expect((await request.get("/api/phishguard/history?page=11")).status()).toBe(
    400,
  );
  expect((await request.get("/api/phishguard/history?id=bad")).status()).toBe(
    400,
  );
  expect(
    (
      await request.get("/api/phishguard/history?id=" + crypto.randomUUID())
    ).status(),
  ).toBe(404);
  expect(
    (
      await request.get(
        "/api/phishguard/history?id=" + save.id + "&reportId=" + save.id,
      )
    ).status(),
  ).toBe(400);
  for (const body of [
    { ...save, reviewed: false },
    { ...save, result: { summary: "safe" } },
    { ...save, input: { ...input, body: "Different" } },
    { ...save, previewHash: "0".repeat(64) },
  ]) {
    const r = await request.post("/api/phishguard/history", {
      headers,
      data: body,
    });
    expect([400, 409]).toContain(r.status());
    expect(await r.text()).not.toContain("GS406_PRIVATE_TEST");
  }
  for (let i = 0; i < 2; i++) {
    const r = await request.post("/api/phishguard/history", {
      headers,
      data: save,
    });
    expect(r.ok()).toBe(true);
    expect(r.headers()["cache-control"]).toBe("no-store");
  }
  expect(
    (
      await request.post("/api/phishguard/history", {
        headers,
        data: { ...save, title: "Conflicting retry" },
      })
    ).status(),
  ).toBe(409);
  const saved = await (
    await request.get("/api/phishguard/history?id=" + save.id)
  ).json();
  expect(saved.analysis.snapshot.input).toEqual(input);
});
