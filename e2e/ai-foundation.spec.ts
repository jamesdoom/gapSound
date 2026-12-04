import { checkReviewSpacing } from "./review-layout";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("AI stays disabled while fixed local diagnostics respect persisted limits and stale policy drafts", async ({
  page,
  request,
  baseURL,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Settings", exact: true })
    .click();
  const panel = page.getByRole("region", {
    name: "Optional AI assistance",
    exact: true,
  });
  await expect(
    panel.getByText("Live AI: disabled.", { exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByRole("spinbutton", {
      name: "Daily token budget (UTC)",
      exact: true,
    }),
  ).toHaveValue("50000");
  await checkReviewSpacing(page, panel, "ai-settings");
  await panel
    .getByRole("button", { name: "Run local AI diagnostic", exact: true })
    .click();
  await expect(
    panel.getByRole("heading", {
      name: "Simulated diagnostic result",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    panel.getByRole("heading", { name: "Optional AI assistance", exact: true }),
  ).toBeFocused();
  await expect(
    panel.getByText("Synthetic diagnostic only. No AI model was contacted.", {
      exact: true,
    }),
  ).toBeVisible();
  let status = await (await request.get("/api/ai")).json();
  expect(status).toMatchObject({
    mode: "disabled",
    liveProvider: null,
    liveModel: null,
    liveRequests: 0,
    liveCostUsd: 0,
  });
  expect(status.usage.requests).toBe(1);
  const draft = panel.getByRole("spinbutton", {
    name: "Daily token budget (UTC)",
    exact: true,
  });
  await draft.fill("12345");
  expect(
    (
      await request.post("/api/ai", {
        headers: { Origin: baseURL! },
        data: { action: "policy", ...status.policy, dailyTokens: 40000 },
      })
    ).ok(),
  ).toBe(true);
  await panel
    .getByRole("button", { name: "Reload AI usage", exact: true })
    .click();
  await expect(draft).toHaveValue("12345");
  await panel
    .getByRole("button", { name: "Save AI limits", exact: true })
    .click();
  await expect(panel.getByRole("alert")).toContainText("another view");
  await expect(draft).toHaveValue("12345");
  await panel
    .getByRole("button", {
      name: "Discard draft and reload AI limits",
      exact: true,
    })
    .click();
  await expect(draft).toHaveValue("40000");
  await panel
    .getByRole("spinbutton", {
      name: "Daily diagnostic request limit (UTC)",
      exact: true,
    })
    .fill("0");
  await panel
    .getByRole("button", { name: "Save AI limits", exact: true })
    .click();
  await expect(panel.getByRole("status")).toContainText("limits saved");
  await panel
    .getByRole("button", { name: "Run local AI diagnostic", exact: true })
    .click();
  await expect(panel.getByRole("status")).toContainText("budget reached");
  status = await (await request.get("/api/ai")).json();
  expect(status.usage.requests).toBe(1);
  expect(
    (
      await request.post("/api/ai", {
        headers: { Origin: "https://attacker.example" },
        data: { action: "self-test" },
      })
    ).status(),
  ).toBe(403);
  expect(
    (await request.post("/api/ai", { data: { action: "self-test" } })).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/ai", {
        headers: { Origin: baseURL! },
        data: { action: "self-test", text: "must not accept private evidence" },
      })
    ).status(),
  ).toBe(400);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  // Restore the diagnostic policy for other synthetic workflows; no usage reset.
  await request.post("/api/ai", {
    headers: { Origin: baseURL! },
    data: {
      action: "policy",
      ...status.policy,
      dailyRequests: 20,
      timeoutMs: 100,
    },
  });
  const timeout = await (
    await request.post("/api/ai", {
      headers: { Origin: baseURL! },
      data: { action: "self-test" },
    })
  ).json();
  expect(timeout.status).toBe("timeout");
  const final = await (await request.get("/api/ai")).json();
  expect(final.usage.reservedTokens).toBe(0);
  expect(final.usage.failed).toBe(1);
  await request.post("/api/ai", {
    headers: { Origin: baseURL! },
    data: { action: "policy", ...final.policy, timeoutMs: 5000 },
  });
});
