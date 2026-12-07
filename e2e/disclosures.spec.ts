import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

for (const width of [1280, 320, 240]) {
  for (const scheme of ["normal", "dark", "light"] as const) {
    test(`native disclosures retain keyboard, nesting and draft behavior at ${width}px ${scheme}`, async ({
      page,
      request,
      baseURL,
    }) => {
      const id = crypto.randomUUID();
      expect(
        (
          await request.post("/api/quizzes", {
            headers: { origin: new URL(baseURL!).origin },
            data: { mode: "author", payload: { action: "starter", id } },
          })
        ).ok(),
      ).toBe(true);
      try {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({
          forcedColors: scheme === "normal" ? "none" : "active",
          colorScheme: scheme === "light" ? "light" : "dark",
        });
        await page.goto("/");
        await page
          .getByRole("navigation", { name: "Main navigation" })
          .getByRole("button", { name: "CyberRecall", exact: true })
          .click();
        const root = page.getByRole("region", {
          name: "Scenario quizzes",
          exact: true,
        });
        const summary = root
          .locator("summary")
          .filter({ hasText: /^Quiz authoring library$/ });
        const disclosure = summary.locator("..");
        await expect(summary).toHaveAccessibleName("Quiz authoring library");
        await expect(disclosure).not.toHaveAttribute("open", "");
        const style = await summary.evaluate((el) => {
          const s = getComputedStyle(el),
            marker = getComputedStyle(el, "::marker"),
            r = el.getBoundingClientRect();
          return {
            height: r.height,
            padding: parseFloat(s.paddingInlineStart),
            border: s.borderTopStyle,
            background: s.backgroundColor,
            markerScale: parseFloat(marker.fontSize) / parseFloat(s.fontSize),
            display: s.display,
          };
        });
        expect(style.height).toBeGreaterThanOrEqual(48);
        expect(style.padding).toBeGreaterThanOrEqual(12);
        expect(style.border).toBe("solid");
        expect(style.markerScale).toBeGreaterThanOrEqual(1.2);
        expect(style.display).toBe("list-item");
        const closedBorder = await summary.evaluate(
          (el) => getComputedStyle(el).borderTopColor,
        );
        await summary.hover();
        const hoverBorder = await summary.evaluate(
          (el) => getComputedStyle(el).borderTopColor,
        );
        expect(hoverBorder).not.toBe(closedBorder);
        const box = (await summary.boundingBox())!;
        // Click the row's far padding, not just its marker or text.
        await summary.click({
          position: { x: box.width - 8, y: box.height / 2 },
        });
        await expect(disclosure).toHaveAttribute("open", "");
        expect(
          await summary.evaluate((el) => getComputedStyle(el).borderTopColor),
        ).toBe(hoverBorder);
        await summary.focus();
        await page.keyboard.press("Space");
        await expect(disclosure).not.toHaveAttribute("open", "");
        await expect(summary).toBeFocused();
        const focus = await summary.evaluate((el) => {
          const s = getComputedStyle(el);
          return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
        });
        expect(focus.style).toBe("solid");
        expect(focus.width).toBeGreaterThanOrEqual(3);
        await page.keyboard.press("Enter");
        await expect(disclosure).toHaveAttribute("open", "");
        await root
          .getByRole("button", { name: "History for quiz " + id, exact: true })
          .click();
        const history = root
          .locator("summary")
          .filter({ hasText: /^Quiz version history for / });
        await expect(history).toBeVisible();
        const version = root
          .locator("summary")
          .filter({ hasText: /^Quiz version 1/ })
          .last();
        await version.focus();
        await page.keyboard.press("Enter");
        await expect(version.locator("..")).toHaveAttribute("open", "");
        const guide = root
          .locator("summary")
          .filter({ hasText: /^Reveal historical authored guide and key$/ })
          .first();
        await guide.focus();
        await page.keyboard.press("Space");
        await expect(guide.locator("..")).toHaveAttribute("open", "");
        await expect(version.locator("..")).toHaveAttribute("open", "");
        await root
          .getByRole("button", { name: "New manual quiz", exact: true })
          .click();
        const title = root.getByRole("textbox", {
          name: "Quiz title",
          exact: true,
        });
        await title.fill("GS-501 unsaved draft");
        await summary.focus();
        await page.keyboard.press("Space");
        await expect(title).toBeHidden();
        await page.keyboard.press("Enter");
        await expect(title).toHaveValue("GS-501 unsaved draft");
        await expect(guide.locator("..")).toHaveAttribute("open", "");
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        if (width === 240)
          expect((await history.boundingBox())!.height).toBeGreaterThan(48);
        expect(
          (
            await new AxeBuilder({ page })
              .include('[aria-labelledby="scenario-quiz-title"]')
              .analyze()
          ).violations,
        ).toEqual([]);
        await history.focus();
        await page.keyboard.press("Enter");
        if (width === 240)
          await history.screenshot({
            path: test.info().outputPath("disclosure-" + scheme + ".png"),
          });
      } finally {
        expect(
          (
            await request.post("/api/quizzes", {
              headers: { origin: new URL(baseURL!).origin },
              data: {
                mode: "author",
                payload: { action: "archive", id, revision: 1 },
              },
            })
          ).ok(),
        ).toBe(true);
      }
    });
  }
}
