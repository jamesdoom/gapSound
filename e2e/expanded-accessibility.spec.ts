import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const profiles = ["normal", "forced-dark", "forced-light"] as const;
const long = "LongContent".repeat(24);
const reference = "https://example.com/" + "reference".repeat(90);
async function review(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(
    results.violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    JSON.stringify(
      await page.locator("main *").evaluateAll((elements) =>
        elements
          .map((element) => ({
            tag: element.tagName,
            class: element.className,
            right: element.getBoundingClientRect().right,
          }))
          .filter((item) => item.right > innerWidth + 1)
          .slice(0, 12),
      ),
    ),
  ).toBe(true);
  for (const region of await page
    .locator(".markdown-body pre, details[open], fieldset, .study-progress")
    .all())
    expect(
      await region.evaluate(
        (element) => element.getBoundingClientRect().right <= innerWidth + 1,
      ),
    ).toBe(true);
}
async function navigate(page: Page, name: string) {
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name, exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name, level: 1, exact: true }),
  ).toBeVisible();
}
for (const width of [1280, 640, 320, 240])
  for (const profile of width > 320 ? (["normal"] as const) : profiles)
    for (const screen of ["notebook", "training", "cve"]) {
      test(
        "expanded " + screen + ": " + width + "px " + profile,
        async ({ page }, testInfo) => {
          await page.setViewportSize({ width, height: 900 });
          await page.emulateMedia({
            forcedColors: profile === "normal" ? "none" : "active",
            colorScheme: profile === "forced-light" ? "light" : "dark",
          });
          if (screen === "training")
            await page.route("**/api/workspace?**", async (route) => {
              const response = await route.fetch();
              const data = await response.json();
              data.studyMinutes = 450;
              data.sessions = [
                {
                  id: "b9064129-d807-413d-a228-c2278cd10ceb",
                  startedAt: new Date(Date.now() - 3600000).toISOString(),
                  endedAt: null,
                },
              ];
              data.checklist = [
                {
                  id: "8c9263cb-70ee-44da-a811-543c674f7411",
                  title: long.slice(0, 200),
                  done: false,
                  day: data.trainingDay,
                },
              ];
              await route.fulfill({ response, json: data });
            });
          if (screen === "cve")
            await page.route("**/api/cves?**", async (route) => {
              const response = await route.fetch();
              const data = await response.json();
              const item = data.items.find(
                (item: { id: string }) => item.id === "CVE-2099-99999",
              );
              if (item?.snapshot) {
                item.snapshot.title = long;
                item.snapshot.references = [
                  { url: reference, source: "Synthetic source" },
                ];
                item.snapshot.affected[0].vendor = long;
              }
              await route.fulfill({ response, json: data });
            });
          await page.goto("/");
          await expect(
            page.getByRole("link", {
              name: "Demonstration: phishing investigation",
            }),
          ).toBeVisible();
          if (screen === "notebook") {
            await navigate(page, "Research Notebook");
            await page
              .getByLabel("Title", { exact: true })
              .fill(long.slice(0, 200));
            await page
              .getByLabel("Tags", { exact: true })
              .fill("synthetic-review, long-content");
            await page
              .getByLabel("Research note", { exact: true })
              .fill(
                "# Expanded draft\n\n" +
                  long +
                  "\n\n[" +
                  reference +
                  "](" +
                  reference +
                  ")\n\n> " +
                  long +
                  "\n\n~~~text\n" +
                  long.repeat(3) +
                  "\n~~~\n\n![inert image](https://example.com/image.png)",
              );
            const preview = page.getByText("Markdown preview", { exact: true });
            await preview.focus();
            await preview.press("Enter");
            await expect(
              page.getByRole("heading", { name: "Expanded draft" }),
            ).toBeVisible();
            await expect(
              page.getByText("[Image omitted: inert image]", { exact: true }),
            ).toBeVisible();
            const link = page
              .locator(".markdown-body")
              .getByRole("link", { name: reference });
            await expect(link).toHaveAttribute("rel", "noopener noreferrer");
            await link.focus();
            await expect(link).toBeFocused();
          } else if (screen === "training") {
            await navigate(page, "Daily Training");
            const addObjective = page.getByRole("button", {
              name: "Add",
              exact: true,
            });
            expect(
              await addObjective.evaluate((button) => {
                const range = document.createRange();
                range.selectNodeContents(button);
                return [...range.getClientRects()].filter(
                  (rect) => rect.width > 0,
                ).length;
              }),
              "The short Add label should remain on one line",
            ).toBe(1);
            const plan = page.getByRole("region", {
              name: "Reusable objective plan",
            });
            await expect(
              plan.getByRole("button", { name: "Add plan objective" }),
            ).toBeEnabled();
            await plan
              .getByRole("button", { name: "Add plan objective" })
              .click();
            await plan
              .getByLabel("Plan objective 1", { exact: true })
              .fill(long.slice(0, 200));
            const recovery = page.getByText("Recover a forgotten session", {
              exact: true,
            });
            await recovery.focus();
            await recovery.press("Enter");
            await page
              .getByLabel("Actual session end (local time)")
              .fill("2026-11-30T12:00");
            const progress = page.getByRole("progressbar");
            await expect(progress).toHaveAttribute("aria-valuenow", "450");
            await expect(progress).toHaveAttribute(
              "aria-valuetext",
              /450 of \d+ minutes/,
            );
            const painted = await progress.evaluate((track) => {
              const fill = track.firstElementChild!;
              return {
                fraction:
                  fill.getBoundingClientRect().width / track.clientWidth,
                expected:
                  Number(track.getAttribute("aria-valuenow")) /
                  Number(track.getAttribute("aria-valuemax")),
                track: getComputedStyle(track).backgroundColor,
                fill: getComputedStyle(fill).backgroundColor,
              };
            });
            expect(painted.fraction).toBeCloseTo(painted.expected, 2);
            expect(painted.fill).not.toBe(painted.track);
            await progress.screenshot({
              path: testInfo.outputPath("progress.png"),
            });
            if (profile !== "normal")
              await expect(progress).toHaveCSS("border-top-style", "solid");
          } else {
            await navigate(page, "CVE Watchtower");
            const article = page.locator(".cve-panel .article").filter({
              has: page.getByRole("link", {
                name: "CVE-2099-99999",
                exact: true,
              }),
            });
            const summary = article.getByText("CVE details and references", {
              exact: true,
            });
            await summary.focus();
            await summary.press("Enter");
            await expect(
              article.getByRole("link", { name: reference }),
            ).toBeVisible();
            const notices = page.getByRole("region", {
              name: "Publisher attribution and license notices",
              exact: true,
            });
            const notice = notices.locator("summary").first();
            await notice.focus();
            await notice.press("Enter");
            await expect(
              notices.locator("details[open]").first(),
            ).toBeVisible();
          }
          await testInfo.attach("palette.json", {
            body: JSON.stringify(
              await page.locator(".brand > div").evaluate((element) => ({
                color: getComputedStyle(element).color,
                background: getComputedStyle(document.body).backgroundColor,
                forced: matchMedia("(forced-colors: active)").matches,
                scheme: getComputedStyle(document.documentElement).colorScheme,
              })),
            ),
            contentType: "application/json",
          });
          await review(page);
          await page.screenshot({
            path: testInfo.outputPath("expanded.png"),
            fullPage: true,
          });
        },
      );
    }

test("objective plan keyboard editing keeps a useful focus target after add, move and remove", async ({
  page,
}) => {
  await page.goto("/");
  await navigate(page, "Daily Training");
  const plan = page.getByRole("region", { name: "Reusable objective plan" });
  const add = plan.getByRole("button", { name: "Add plan objective" });
  await expect(add).toBeEnabled();
  await add.focus();
  await add.press("Enter");
  const first = plan.getByLabel("Plan objective 1", { exact: true });
  await expect(first).toBeFocused();
  await first.fill("First draft");
  await add.focus();
  await add.press("Enter");
  const second = plan.getByLabel("Plan objective 2", { exact: true });
  await expect(second).toBeFocused();
  await second.fill("Second draft");
  await plan
    .getByRole("button", { name: "Move up objective 2", exact: true })
    .press("Enter");
  await expect(
    plan.getByLabel("Plan objective 1", { exact: true }),
  ).toHaveValue("Second draft");
  await expect(
    plan.getByLabel("Plan objective 1", { exact: true }),
  ).toBeFocused();
  await plan
    .getByRole("button", { name: "Remove objective 1 from plan", exact: true })
    .press("Enter");
  await expect(
    plan.getByLabel("Plan objective 1", { exact: true }),
  ).toHaveValue("First draft");
  await expect(
    plan.getByLabel("Plan objective 1", { exact: true }),
  ).toBeFocused();
  await plan
    .getByRole("button", { name: "Remove objective 1 from plan", exact: true })
    .press("Enter");
  await expect(add).toBeFocused();
});
