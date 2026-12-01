import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("optional briefing review is explicit, inert, temporary and accessible without changing saved snapshots", async ({
  page,
  request,
  baseURL,
}) => {
  await page.goto("/");
  const { day, timeZone } = await page.evaluate(() => ({
    day: new Intl.DateTimeFormat("en-CA").format(new Date()),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  }));
  const origin = new URL(baseURL!).origin;
  const malicious =
    "PRIVATE_SYNTHETIC <script>window.__briefing_xss=true</script>";
  expect(
    (
      await request.post("/api/workspace", {
        headers: { origin },
        data: { action: "task", day, title: malicious },
      })
    ).ok(),
  ).toBe(true);
  const generated = await request.post("/api/briefings", {
    headers: { origin },
    data: { action: "generate", day, timeZone },
  });
  expect(generated.ok()).toBe(true);
  const { id } = await generated.json();
  try {
    await page.reload();
    const before = (
      await (await request.get("/api/briefings?day=" + day)).json()
    ).view;
    const panel = page.getByRole("region", {
      name: "Optional briefing analysis",
      exact: true,
    });
    await expect(
      panel.getByRole("button", { name: /Generate AI briefing/ }),
    ).toBeDisabled();
    await expect(
      panel.getByRole("button", { name: "Prepare local briefing checklist" }),
    ).toBeDisabled();
    await panel
      .getByRole("button", { name: "Preview briefing material" })
      .click();
    await expect(
      panel.getByRole("heading", { name: "Selected snapshot projection" }),
    ).toBeVisible();
    await expect(panel.locator("pre")).toHaveCount(1);
    await expect(panel.locator("pre")).not.toContainText("PRIVATE_SYNTHETIC");
    await panel
      .getByRole("checkbox", {
        name: "Include private study text from this snapshot",
      })
      .check();
    await expect(
      panel.getByRole("heading", { name: "Selected snapshot projection" }),
    ).toHaveCount(0);
    await panel
      .getByRole("button", { name: "Preview briefing material" })
      .click();
    await expect(
      panel.locator("pre").filter({ hasText: "PRIVATE_SYNTHETIC" }),
    ).toContainText("<script>");
    await panel
      .getByRole("button", { name: "Prepare local briefing checklist" })
      .click();
    await expect(
      panel.getByRole("heading", {
        name: "Local briefing checklist",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      panel.getByRole("heading", {
        name: "Optional briefing analysis",
        exact: true,
      }),
    ).toBeFocused();
    for (const profile of [
      { width: 1280, forcedColors: "none" },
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
            .include('[aria-labelledby="briefing-analysis-title"]')
            .analyze()
        ).violations,
      ).toEqual([]);
    }
    expect(
      await page.evaluate(
        () => (window as Window & { __briefing_xss?: boolean }).__briefing_xss,
      ),
    ).toBeUndefined();
    await page.route("**/api/briefing-analysis", async (route) => {
      if (route.request().postDataJSON().action === "review")
        await route.fulfill({
          status: 503,
          json: { error: "Synthetic provider failure" },
        });
      else await route.continue();
    });
    await panel
      .getByRole("button", { name: "Prepare local briefing checklist" })
      .click();
    await expect(panel.getByRole("alert")).toContainText(
      "Synthetic provider failure",
    );
    await expect(
      panel.getByRole("heading", {
        name: "Local briefing checklist",
        exact: true,
      }),
    ).toBeVisible();
    expect(
      (await (await request.get("/api/briefings?day=" + day)).json()).view,
    ).toEqual(before);
    await page.reload();
    await expect(
      panel.getByRole("heading", {
        name: "Local briefing checklist",
        exact: true,
      }),
    ).toHaveCount(0);
    await expect(panel.getByRole("checkbox")).not.toBeChecked();
    expect(
      (await (await request.get("/api/briefings?day=" + day)).json()).view,
    ).toEqual(before);
  } finally {
    await request.post("/api/briefings", {
      headers: { origin },
      data: { action: "archive", id },
    });
  }
});

test("briefing analysis HTTP boundary refuses overrides and stale previews while disabled AI preserves the deterministic snapshot", async ({
  request,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  const day = new Date().toISOString().slice(0, 10);
  const generated = await request.post("/api/briefings", {
    headers: { origin },
    data: { action: "generate", day, timeZone: "UTC" },
  });
  const { id } = await generated.json();
  try {
    const before = (
      await (await request.get("/api/briefings?day=" + day)).json()
    ).view;
    const selection = { action: "preview", id, includeTraining: false };
    const response = await request.post("/api/briefing-analysis", {
      headers: { origin },
      data: selection,
    });
    expect(response.headers()["cache-control"]).toBe("no-store");
    const preview = await response.json();
    const review = {
      ...selection,
      action: "review",
      previewToken: preview.previewToken,
      engine: "ai",
      confirmed: true,
    };
    expect(
      (
        await (
          await request.post("/api/briefing-analysis", {
            headers: { origin },
            data: review,
          })
        ).json()
      ).status,
    ).toBe("unavailable");
    expect(
      (
        await request.post("/api/briefing-analysis", {
          headers: { origin: "https://example.com" },
          data: selection,
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.post("/api/briefing-analysis", {
          headers: { origin },
          data: { ...selection, provider: "override" },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await request.post("/api/briefing-analysis", {
          headers: { origin },
          data: { ...review, confirmed: false },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await request.post("/api/briefing-analysis", {
          headers: { origin },
          data: { ...review, includeTraining: true },
        })
      ).status(),
    ).toBe(409);
    expect(
      (await (await request.get("/api/briefings?day=" + day)).json()).view,
    ).toEqual(before);
  } finally {
    await request.post("/api/briefings", {
      headers: { origin },
      data: { action: "archive", id },
    });
  }
});
