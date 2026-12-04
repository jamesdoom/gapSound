import { checkReviewSpacing } from "./review-layout";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("PhishGuard explicitly analyzes inert sanitized text, explains unknowns and leaves no saved draft", async ({
  page,
}) => {
  const outbound: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith("http://127.0.0.1:")) outbound.push(r.url());
  });
  const apiCalls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/phishguard")) apiCalls.push(r.url());
  });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("button", { name: "PhishGuard", exact: true }).click();
  const panel = page.getByRole("region", { name: "PhishGuard", exact: true });
  const headers = panel.getByRole("textbox", {
    name: "Sanitized email headers (up to 6,000 characters)",
  });
  const body = panel.getByRole("textbox", {
    name: "Sanitized email body (up to 12,000 characters)",
  });
  await checkReviewSpacing(page, panel, "phishguard");
  const submit = panel.getByRole("button", {
    name: "Analyze sanitized email locally",
  });
  expect(apiCalls).toHaveLength(0);
  await expect(submit).toBeDisabled();
  await panel
    .getByRole("button", {
      name: "Load fictional PhishGuard sample into empty fields",
    })
    .click();
  await expect(submit).toBeDisabled();
  await body.fill(
    'Urgent! Verify your password and one-time code. <a href="https://other.example/login">https://harbor-lantern.example</a> <img src="https://pixel.example/a" onerror="window.phishMarker=true"> <script>window.phishMarker=true</script> https://safe.example@actual.example/',
  );
  await panel.getByRole("checkbox").check();
  await submit.click();
  const result = panel.getByRole("region", { name: "Review indicators found" });
  await expect(result).toBeVisible();
  await expect(panel.locator("#phishguard-result-title")).toBeFocused();
  await expect(
    result.getByRole("heading", {
      name: "Different From and Reply-To hostnames",
    }),
  ).toBeVisible();
  await expect(
    result.getByRole("heading", {
      name: "Visible URL label and href hostname differ",
    }),
  ).toBeVisible();
  await expect(result).toContainText("actual[.]example");
  await expect(result).toContainText("not independently verified");
  await expect(result).toContainText("cannot guarantee that an email is safe");
  await expect(result.locator("a[href],img,iframe,script")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => (window as unknown as Record<string, unknown>).phishMarker,
    ),
  ).toBeUndefined();
  expect(outbound).toEqual([]);
  expect(apiCalls).toHaveLength(1);
  for (const width of [320, 240])
    for (const forcedColors of ["none", "active"] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ forcedColors });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect(
        (
          await new AxeBuilder({ page })
            .include('[aria-labelledby="phishguard-title"]')
            .analyze()
        ).violations,
      ).toEqual([]);
    }
  await body.fill("Different sanitized input.");
  await expect(result).toHaveCount(0);
  await expect(panel.getByRole("checkbox")).not.toBeChecked();
  await panel
    .getByRole("button", { name: "Clear PhishGuard fields and result" })
    .click();
  await expect(headers).toHaveValue("");
  await expect(body).toHaveValue("");
  await headers.fill("");
  await body.fill("Hello, the meeting is tomorrow.");
  await panel.getByRole("checkbox").check();
  await submit.click();
  await expect(
    panel.getByRole("heading", { name: "No configured indicators matched" }),
  ).toBeVisible();
  await expect(panel).toContainText(
    "Authentication status is unknown, not pass or fail",
  );
  await page.emulateMedia({ forcedColors: "none" });
  await page.setViewportSize({ width: 1280, height: 900 });
  await nav
    .getByRole("button", { name: "Command Center", exact: true })
    .click();
  await nav.getByRole("button", { name: "PhishGuard", exact: true }).click();
  await expect(body).toHaveValue("");
  await expect(headers).toHaveValue("");
  await expect(
    panel.getByRole("heading", { name: "No configured indicators matched" }),
  ).toHaveCount(0);
  await page.reload();
  await nav.getByRole("button", { name: "PhishGuard", exact: true }).click();
  await expect(body).toHaveValue("");
  expect(apiCalls).toHaveLength(2);
});

test("PhishGuard API bounds temporary analysis and protects local origin without disclosing payloads in errors", async ({
  request,
  baseURL,
}) => {
  const headers = { origin: new URL(baseURL!).origin };
  const input = {
    headers: "From: a@harbor-lantern.example",
    body: "GS405_PRIVATE_MARKER Verify your password at https://other.example/",
    sanitized: true,
  };
  const a = await request.post("/api/phishguard", { headers, data: input });
  expect(a.ok()).toBe(true);
  expect(a.headers()["cache-control"]).toBe("no-store");
  expect(
    await (
      await request.post("/api/phishguard", { headers, data: input })
    ).json(),
  ).toEqual(await a.json());
  for (const data of [
    { ...input, sanitized: false },
    { ...input, extra: "GS405_PRIVATE_MARKER" },
    { ...input, body: "x".repeat(12001) },
    { ...input, headers: "X: a\n".repeat(81) },
    { ...input, body: "界".repeat(9000) },
  ]) {
    const r = await request.post("/api/phishguard", { headers, data });
    expect(r.status()).toBe(400);
    expect(await r.text()).not.toContain("GS405_PRIVATE_MARKER");
  }
  const oversized = await request.post("/api/phishguard", {
    headers: { ...headers, "content-type": "application/json" },
    data: Buffer.from("x".repeat(32769)),
  });
  expect(oversized.status()).toBe(400);
  expect(oversized.headers()["connection"]).toBe("close");
  expect(
    (await request.post("/api/phishguard", { data: input })).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/phishguard", {
        headers: { origin: "https://untrusted.example" },
        data: input,
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/phishguard", {
        headers: { ...headers, host: "rebind.example" },
        data: input,
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/phishguard", {
        headers: { ...headers, "sec-fetch-site": "cross-site" },
        data: input,
      })
    ).status(),
  ).toBe(403);
  expect((await request.get("/api/phishguard")).status()).toBe(405);
});
