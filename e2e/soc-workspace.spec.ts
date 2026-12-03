import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
test("SOC analyst work preserves drafts, builds selected timelines and downloads immutable reviewed reports", async ({
  page,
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
  const caseBefore = await (await request.get("/api/soc?id=" + id)).json();
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "SOC Simulator", exact: true })
    .click();
  await page
    .getByText("Open analyst investigation workspace", { exact: true })
    .click();
  const panel = page.getByRole("region", {
    name: "Analyst investigation workspace",
    exact: true,
  });
  const notes = panel.getByRole("textbox", {
    name: "Analyst notes",
    exact: true,
  });
  await expect(notes).toBeVisible();
  const original =
    "<img src=x onerror=window.__soc_workspace_ran=1>\n\n**Review the sign-in evidence.**";
  await notes.fill(original);
  await panel
    .getByRole("textbox", { name: "Analyst findings", exact: true })
    .fill("The account holder denied a successful sign-in.");
  await panel
    .getByRole("textbox", {
      name: "Remaining unknowns and limitations",
      exact: true,
    })
    .fill("Data access and attribution remain unknown.");
  await panel
    .getByRole("combobox", {
      name: "Analyst severity (self-assessed)",
      exact: true,
    })
    .selectOption("high");
  await panel
    .getByRole("textbox", { name: "Severity rationale", exact: true })
    .fill("Review the authenticated denial and success.");
  await panel
    .getByRole("button", { name: "Bookmark curated:e1", exact: true })
    .click();
  await panel
    .getByRole("button", { name: "Bookmark curated:e4", exact: true })
    .click();
  await panel
    .getByRole("combobox", {
      name: "Investigation evidence source",
      exact: true,
    })
    .selectOption("log");
  await panel
    .getByRole("textbox", {
      name: "Search investigation evidence",
      exact: true,
    })
    .fill("auth-4");
  await panel
    .getByRole("button", { name: "Find investigation evidence", exact: true })
    .click();
  await panel
    .getByRole("button", { name: "Bookmark log:auth-4", exact: true })
    .click();
  await expect(notes).toHaveValue(original);
  await panel
    .getByRole("button", {
      name: "Add log:auth-4 to investigation timeline",
      exact: true,
    })
    .click();
  await panel
    .getByRole("button", {
      name: "Add curated:e1 to investigation timeline",
      exact: true,
    })
    .click();
  await panel
    .getByRole("textbox", {
      name: "Timeline annotation for log:auth-4",
      exact: true,
    })
    .fill("Later successful sign-in");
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
          .include('[aria-labelledby="soc-workspace-title"]')
          .analyze()
      ).violations,
    ).toEqual([]);
  }
  await panel
    .getByRole("button", { name: "Save investigation revision", exact: true })
    .click();
  await expect(
    panel.getByText("Investigation saved with immutable revision history.", {
      exact: true,
    }),
  ).toBeVisible();
  const saved = await (
    await request.get("/api/soc/workspace?caseId=" + id)
  ).json();
  expect(saved.current.revision).toBe(1);
  expect(saved.current.snapshot.evidence).toHaveLength(3);
  expect((await (await request.get("/api/soc?id=" + id)).json()).view).toEqual(
    caseBefore.view,
  );
  await panel
    .getByText("Preview saved investigation for report", { exact: true })
    .click();
  await expect(panel.locator("img")).toHaveCount(0);
  expect(await page.evaluate(() => "__soc_workspace_ran" in window)).toBe(
    false,
  );
  await panel
    .getByRole("textbox", { name: "Private SOC report title", exact: true })
    .fill("Synthetic private incident handoff");
  await panel.getByRole("checkbox").check();
  await panel
    .getByRole("button", {
      name: "Save reviewed private SOC report",
      exact: true,
    })
    .click();
  await expect(
    panel.getByText(
      "Private SOC report saved. Its snapshot will not change when notes or case progress change.",
      { exact: true },
    ),
  ).toBeVisible();
  const reports = await (
      await request.get("/api/soc/workspace?caseId=" + id)
    ).json(),
    reportId = reports.reports.items[0].id,
    report = await (
      await request.get(
        "/api/soc/workspace?caseId=" + id + "&reportId=" + reportId,
      )
    ).json();
  expect(
    report.report.snapshot.timeline.map(
      (t: { reference: { id: string } }) => t.reference.id,
    ),
  ).toEqual(["e1", "auth-4"]);
  expect(JSON.stringify(report)).not.toContain("correctChoiceId");
  expect(JSON.stringify(report)).not.toContain("svc-monitor@");
  const downloadEvent = page.waitForEvent("download");
  await panel
    .getByRole("button", {
      name: "Download private SOC report JSON",
      exact: true,
    })
    .click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe(
    "gapsound-soc-report-" + reportId + ".json",
  );
  const json = await readFile((await download.path())!, "utf8");
  expect(Buffer.byteLength(json)).toBeLessThan(131072);
  expect(JSON.parse(json)).toEqual(report);
  await notes.fill("Keep this unsaved local investigation draft");
  const remote = await request.post("/api/soc/workspace", {
    headers,
    data: {
      action: "save",
      id: crypto.randomUUID(),
      caseId: id,
      revision: 1,
      caseRevision: saved.context.caseRevision,
      sourceToken: saved.context.sourceToken,
      document: {
        ...saved.current.snapshot.document,
        notes: "Other tab analyst notes",
      },
    },
  });
  expect(remote.ok()).toBe(true);
  await panel
    .getByRole("button", { name: "Save investigation revision", exact: true })
    .click();
  await expect(panel.getByRole("alert")).toContainText("progress changed");
  await expect(notes).toHaveValue(
    "Keep this unsaved local investigation draft",
  );
  await panel
    .getByRole("button", { name: "Reload investigation context", exact: true })
    .click();
  await expect(
    panel.getByText(/Newer investigation or case context/),
  ).toBeVisible();
  await expect(notes).toHaveValue(
    "Keep this unsaved local investigation draft",
  );
  await panel
    .getByRole("button", {
      name: "Discard investigation draft and adopt loaded saved context",
      exact: true,
    })
    .click();
  await expect(notes).toHaveValue("Other tab analyst notes");
  expect(
    await (
      await request.get(
        "/api/soc/workspace?caseId=" + id + "&reportId=" + reportId,
      )
    ).json(),
  ).toEqual(report);
  await panel
    .getByText("Investigation version history (2)", { exact: true })
    .click();
  await panel
    .getByRole("button", {
      name: "Inspect investigation revision 1",
      exact: true,
    })
    .click();
  await expect(
    panel.getByRole("region", {
      name: "Saved investigation inspection",
      exact: true,
    }),
  ).toContainText("Review the sign-in evidence.");
  await expect(notes).toHaveValue("Other tab analyst notes");
  expect(
    (
      await new AxeBuilder({ page })
        .include('[aria-labelledby="soc-workspace-title"]')
        .analyze()
    ).violations,
  ).toEqual([]);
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
  expect(
    await (
      await request.get(
        "/api/soc/workspace?caseId=" + id + "&reportId=" + reportId,
      )
    ).json(),
  ).toEqual(report);
});
test("investigation HTTP boundary validates context, report review, references, bounds and local origin", async ({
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
          scenarioId: "suspicious-sign-in",
          scenarioVersion: 1,
        },
      })
    ).ok(),
  ).toBe(true);
  const url = "/api/soc/workspace?caseId=" + id,
    data = await (await request.get(url)).json();
  expect(data.current.revision).toBe(0);
  expect((await request.get(url)).headers()["cache-control"]).toBe("no-store");
  for (const h of [
    { origin: "https://evil.example" },
    { host: "evil.example" },
    { "sec-fetch-site": "cross-site" },
  ] as Record<string, string>[])
    expect((await request.get(url, { headers: h })).status()).toBe(403);
  for (const suffix of [
    "&source=unknown",
    "&sourcePage=26",
    "&historyPage=0",
    "&reportId=invalid",
  ])
    expect((await request.get(url + suffix)).status()).toBe(400);
  expect(
    (await request.get(url + "&reportId=" + crypto.randomUUID())).status(),
  ).toBe(404);
  const base = {
    id: crypto.randomUUID(),
    caseId: id,
    revision: 0,
    caseRevision: data.context.caseRevision,
    sourceToken: data.context.sourceToken,
  };
  expect(
    (
      await request.post("/api/soc/workspace", {
        headers,
        data: {
          ...base,
          action: "save",
          document: data.current.snapshot.document,
          score: 10,
        },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.post("/api/soc/workspace", {
        headers,
        data: {
          ...base,
          action: "save",
          document: {
            ...data.current.snapshot.document,
            bookmarks: [{ kind: "log", id: "e4", note: "" }],
          },
        },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.post("/api/soc/workspace", {
        headers,
        data: {
          ...base,
          action: "report",
          revision: 1,
          title: "Unreviewed",
          reviewed: false,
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
