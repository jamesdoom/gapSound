import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
import { emptyVulnLabNotebook } from "../src/lib/vulnlab-notebook";

test("private VulnLab notebooks recover exact saves, preserve stale drafts and export only reviewed saved report content", async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(90000);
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
  const notebookRead = async () =>
    (await request.get("/api/vulnlab/notebook?caseId=" + id)).json();
  const posts: Record<string, unknown>[] = [],
    dropped = new Set<string>(),
    net: string[] = [];
  page.on("request", (r) => {
    if (/^https?:/.test(r.url()) && !r.url().startsWith("http://127.0.0.1:"))
      net.push(r.url());
  });
  await page.route("**/api/vulnlab/notebook", async (route) => {
    const body = route.request().postDataJSON();
    posts.push(body);
    const response = await route.fetch();
    if (
      (body.action === "save" || body.action === "report") &&
      !dropped.has(body.action)
    ) {
      dropped.add(body.action);
      await route.abort("failed");
    } else await route.fulfill({ response });
  });
  const open = async () => {
    await page.goto("/");
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("button", { name: "VulnLab", exact: true })
      .click();
    await page
      .locator("summary")
      .filter({ hasText: /^Findings and remediation notebook$/ })
      .click();
  };
  try {
    await open();
    const panel = page.getByRole("region", {
        name: "VulnLab findings and remediation",
        exact: true,
      }),
      notes = panel.getByRole("textbox", {
        name: "Private VulnLab notes",
        exact: true,
      });
    const original =
      "Private **ownership review**. <img src=x onerror=window.notebookProbe=1>";
    const remediation =
      "<script>window.notebookProbe=1</script>\nWHERE id = ? AND account_id = ?";
    await notes.fill(original);
    await panel
      .getByRole("textbox", { name: "VulnLab findings", exact: true })
      .fill("The supplied read is scoped only by invoice id.");
    await panel
      .getByRole("textbox", {
        name: "Proposed remediation (inert text)",
        exact: true,
      })
      .fill(remediation);
    await panel
      .getByRole("textbox", { name: "Remaining unknowns", exact: true })
      .fill("Other deployed controls are unknown.");
    await panel
      .getByRole("button", { name: "Add VulnLab code reference", exact: true })
      .click();
    await panel
      .getByRole("spinbutton", { name: "Start line for reference 1" })
      .fill("3");
    await panel
      .getByRole("spinbutton", { name: "End line for reference 1" })
      .fill("5");
    await panel
      .getByRole("textbox", { name: "Reference note 1" })
      .fill("Read boundary");
    const save = panel.getByRole("button", {
      name: "Save VulnLab notebook",
      exact: true,
    });
    await save.click();
    await expect(panel.getByRole("alert")).toBeVisible();
    await expect(notes).toHaveValue(original);
    expect((await notebookRead()).current.revision).toBe(1);
    await save.click();
    await expect(panel.getByRole("status")).toContainText("notebook saved");
    const saves = posts.filter((p) => p.action === "save");
    expect(saves[0].id).toBe(saves[1].id);
    await open();
    await expect(notes).toHaveValue(original);
    await expect(
      panel.getByRole("spinbutton", { name: "Start line for reference 1" }),
    ).toHaveValue("3");
    const title = panel.getByRole("textbox", {
      name: "Private VulnLab report title",
      exact: true,
    });
    await title.fill("Private static review");
    await panel
      .getByRole("button", {
        name: "Preview saved VulnLab report",
        exact: true,
      })
      .click();
    const preview = panel.getByRole("region", {
      name: "Private VulnLab report preview",
      exact: true,
    });
    await expect(
      preview.getByRole("heading", {
        name: "Private report preview from saved revision 1",
      }),
    ).toBeFocused();
    await expect(
      preview.getByRole("button", { name: "Save reviewed VulnLab report" }),
    ).toBeDisabled();
    await preview.getByRole("checkbox").check();
    await title.fill("Reviewed static remediation");
    await expect(preview).toHaveCount(0);
    await panel
      .getByRole("button", {
        name: "Preview saved VulnLab report",
        exact: true,
      })
      .click();
    await preview.getByRole("checkbox").check();
    await preview
      .getByRole("button", { name: "Save reviewed VulnLab report" })
      .click();
    await expect(panel.getByRole("alert")).toBeVisible();
    expect((await notebookRead()).reports.pagination.total).toBe(1);
    await preview
      .getByRole("button", { name: "Save reviewed VulnLab report" })
      .click();
    await expect(panel.getByRole("status")).toContainText("report saved");
    const reports = posts.filter((p) => p.action === "report");
    expect(reports[0].id).toBe(reports[1].id);
    const inspection = panel.getByRole("region", {
      name: "Inspected VulnLab notebook or report",
      exact: true,
    });
    await expect(
      inspection.getByRole("heading", {
        name: "Reviewed static remediation",
        exact: true,
      }),
    ).toBeFocused();
    await notes.fill("DIRTY_EDIT_NOT_FOR_EXPORT");
    const downloadPromise = page.waitForEvent("download");
    await inspection
      .getByRole("button", { name: "Download private VulnLab JSON report" })
      .click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(
      /^gapsound-vulnlab-report-[a-f0-9-]+\.json$/,
    );
    const exported = JSON.parse(
      await readFile((await download.path())!, "utf8"),
    );
    expect(exported.report.snapshot.notebook.document.notes).toBe(original);
    expect(JSON.stringify(exported)).not.toContain("DIRTY_EDIT_NOT_FOR_EXPORT");
    expect(JSON.stringify(exported)).not.toContain('"correctChoiceId"');
    expect(JSON.stringify(exported)).not.toContain('"groundTruth"');
    expect(exported.report.snapshot.notebook.excerpts[0].text).toContain(
      "SELECT id, account_id",
    );
    expect(exported.report.snapshot.notebook.excerpts[0].text).not.toContain(
      "res.json",
    );
    const downloadPattern = /\/api\/vulnlab\/notebook\?.*download=1/;
    await page.route(downloadPattern, (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          error: "Synthetic report download unavailable",
        }),
      }),
    );
    const beforeUrl = page.url();
    await inspection
      .getByRole("button", { name: "Download private VulnLab JSON report" })
      .click();
    await expect(panel.getByRole("alert")).toContainText(
      "Synthetic report download unavailable",
    );
    await expect(notes).toHaveValue("DIRTY_EDIT_NOT_FOR_EXPORT");
    expect(page.url()).toBe(beforeUrl);
    await page.unroute(downloadPattern);
    await expect(panel.locator("img,iframe,script")).toHaveCount(0);
    expect(await page.evaluate(() => "notebookProbe" in window)).toBe(false);
    await save.click();
    await expect(panel.getByRole("status")).toContainText("notebook saved");
    await panel
      .locator("summary")
      .filter({ hasText: /^VulnLab notebook version history/ })
      .click();
    await panel
      .getByRole("button", {
        name: "Inspect VulnLab notebook version 1",
        exact: true,
      })
      .click();
    await expect(inspection).toContainText("ownership review");
    await expect(notes).toHaveValue("DIRTY_EDIT_NOT_FOR_EXPORT");
    const before = await notebookRead();
    expect(
      (
        await request.post("/api/vulnlab/notebook", {
          headers,
          data: {
            action: "save",
            id: crypto.randomUUID(),
            caseId: id,
            caseRevision: before.context.caseRevision,
            sourceToken: before.context.sourceToken,
            revision: before.current.revision,
            document: {
              ...before.current.snapshot.document,
              notes: "Other tab notebook",
            },
          },
        })
      ).ok(),
    ).toBe(true);
    await notes.fill("Local edits to keep");
    await panel
      .getByRole("button", { name: "Reload VulnLab notebook context" })
      .click();
    await expect(panel).toContainText("Newer saved notebook");
    await expect(notes).toHaveValue("Local edits to keep");
    await panel
      .getByRole("button", {
        name: "Keep draft and use loaded notebook context",
      })
      .click();
    await save.click();
    await expect(panel.getByRole("status")).toContainText("notebook saved");
    expect((await notebookRead()).current.revision).toBe(4);
    const frozen = await (
      await request.get(
        "/api/vulnlab/notebook?caseId=" +
          id +
          "&reportId=" +
          exported.report.id,
      )
    ).json();
    expect(frozen).toEqual(exported);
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
              .include(".vulnlab-notebook")
              .analyze()
          ).violations,
        ).toEqual([]);
        if (width === 1280 && scheme === "normal")
          await panel.screenshot({
            path: test.info().outputPath("vulnlab-notebook.png"),
          });
      }
    expect(net).toEqual([]);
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

test("VulnLab notebook HTTP contract bounds private input, line references, query modes and reviewed report context", async ({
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
          scenarioVersion: 1,
        },
      })
    ).ok(),
  ).toBe(true);
  try {
    const read = await request.get("/api/vulnlab/notebook?caseId=" + id);
    expect(read.headers()["cache-control"]).toBe("no-store");
    const d = await read.json(),
      document = {
        ...emptyVulnLabNotebook(),
        findings: "Finding",
        remediation: "Proposed text",
        unknowns: "Unknown",
        references: [
          {
            id: crypto.randomUUID(),
            evidenceId: "handler",
            startLine: 3,
            endLine: 5,
            annotation: "range",
          },
        ],
      },
      save = {
        action: "save",
        id: crypto.randomUUID(),
        caseId: id,
        caseRevision: d.context.caseRevision,
        sourceToken: d.context.sourceToken,
        revision: 0,
        document,
      };
    expect(
      (await request.post("/api/vulnlab/notebook", { data: save })).status(),
    ).toBe(403);
    expect(
      (
        await request.post("/api/vulnlab/notebook", {
          headers: { origin: "https://foreign.example" },
          data: save,
        })
      ).status(),
    ).toBe(403);
    for (const data of [
      { ...save, extra: "forged" },
      { ...save, sourceToken: "0".repeat(64) },
      {
        ...save,
        document: {
          ...document,
          references: [
            { ...document.references[0], evidenceId: "requirements" },
          ],
        },
      },
      {
        ...save,
        document: {
          ...document,
          references: [{ ...document.references[0], endLine: 99 }],
        },
      },
      { ...save, document: { ...document, notes: "x".repeat(40000) } },
    ])
      expect(
        (await request.post("/api/vulnlab/notebook", { headers, data })).ok(),
      ).toBe(false);
    for (const query of [
      "historyPage=6",
      "reportPage=3",
      "download=1",
      "unknown=1",
      "historyPage=1&historyPage=2",
      "version=bad",
      "version=1&reportPage=1",
      "reportId=bad",
      "reportId=00000000-0000-4000-8000-000000000000&download=2",
    ])
      expect(
        (
          await request.get("/api/vulnlab/notebook?caseId=" + id + "&" + query)
        ).ok(),
      ).toBe(false);
    expect(
      (
        await request.post("/api/vulnlab/notebook", { headers, data: save })
      ).ok(),
    ).toBe(true);
    const previewRequest = {
      action: "preview",
      caseId: id,
      caseRevision: d.context.caseRevision,
      sourceToken: d.context.sourceToken,
      revision: 1,
      title: "Private API report",
    };
    const preview = await (
      await request.post("/api/vulnlab/notebook", {
        headers,
        data: previewRequest,
      })
    ).json();
    expect(
      (
        await request.post("/api/vulnlab/notebook", {
          headers,
          data: {
            ...previewRequest,
            action: "report",
            id: crypto.randomUUID(),
            reviewed: true,
            previewToken: "0".repeat(64),
          },
        })
      ).status(),
    ).toBe(409);
    expect(
      (
        await request.post("/api/vulnlab/notebook", {
          headers,
          data: {
            ...previewRequest,
            action: "report",
            id: crypto.randomUUID(),
            reviewed: false,
            previewToken: preview.preview.previewToken,
          },
        })
      ).status(),
    ).toBe(400);
    const reportId = crypto.randomUUID();
    expect(
      (
        await request.post("/api/vulnlab/notebook", {
          headers,
          data: {
            ...previewRequest,
            action: "report",
            id: reportId,
            reviewed: true,
            previewToken: preview.preview.previewToken,
          },
        })
      ).ok(),
    ).toBe(true);
    const downloaded = await request.get(
      "/api/vulnlab/notebook?caseId=" +
        id +
        "&reportId=" +
        reportId +
        "&download=1",
    );
    expect(downloaded.headers()["content-disposition"]).toContain(
      reportId + ".json",
    );
    expect(downloaded.headers()["content-type"]).toContain("application/json");
    expect(
      (
        await request.get(
          "/api/vulnlab/notebook?caseId=00000000-0000-4000-8000-000000000000&reportId=" +
            reportId,
        )
      ).status(),
    ).toBe(404);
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
