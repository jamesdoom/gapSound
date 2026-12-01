import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("EPSS cache, unknown data, cooldowns and provenance stay independent of CVSS and KEV", async ({
  page,
  request,
  baseURL,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "CVE Watchtower", exact: true })
    .click();
  await page.getByLabel("Search workspace").fill("CVE-2099-99999");
  await expect(
    page.getByText(/12.5% · Percentile rank: 98.760000/),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Look up EPSS for CVE-2099-99999",
      exact: true,
    })
    .click();
  await expect(
    page.getByText(/Using stored EPSS data fetched within 24 hours/),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Refresh EPSS for CVE-2099-99999",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("alert").filter({ hasText: "EPSS lookup cooldown" }),
  ).toBeVisible();
  await expect(page.getByText(/12.5% · Percentile rank/)).toBeVisible();
  const before = await (await request.get("/api/cves?q=CVE-2099-99999")).json();
  expect(before.items[0].epss.probability).toBe(0.125);
  expect(
    before.publisherNotices.items.some(
      (notice: { id: string }) => notice.id === "epss",
    ),
  ).toBe(true);
  await page.reload();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "CVE Watchtower", exact: true })
    .click();
  await page.getByLabel("Search workspace").fill("CVE-2099-77777");
  await expect(
    page.getByText(/Unknown \/ no validated score stored/),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Look up EPSS for CVE-2099-77777",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("alert").filter({ hasText: "EPSS provider cooldown" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(
    (
      await request.post("/api/epss", {
        headers: { Origin: "https://attacker.example" },
        data: { action: "lookup", id: "CVE-2099-99999" },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/epss", {
        data: { action: "lookup", id: "CVE-2099-99999" },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/epss", {
        headers: { Origin: baseURL! },
        data: { action: "lookup", id: "https://internal.local" },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.post("/api/epss", {
        headers: { Origin: baseURL! },
        data: { action: "lookup", id: "CVE-2099-12345" },
      })
    ).status(),
  ).toBe(400);
});
