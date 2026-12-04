import { expect, type Locator, type Page, test } from "@playwright/test";

export async function checkReviewSpacing(
  page: Page,
  panel: Locator,
  name: string,
  requireFields = true,
) {
  for (const width of [1600, 1280, 320, 240]) {
    for (const scheme of ["normal", "dark", "light"] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({
        forcedColors: scheme === "normal" ? "none" : "active",
        colorScheme: scheme === "light" ? "light" : "dark",
      });
      const layout = await panel.evaluate((root) => {
        const containers = [
          root,
          ...root.querySelectorAll("form, section, article"),
        ].filter((el) => el.getBoundingClientRect().height > 0);
        const fields = [...root.querySelectorAll("label")]
          .filter(
            (label) =>
              label.getBoundingClientRect().height > 0 &&
              !label.querySelector(
                'input[type="checkbox"], input[type="radio"]',
              ),
          )
          .map((label) => {
            const control = label.querySelector("textarea, input, select");
            const text = [...label.childNodes].find(
              (node) =>
                node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
            );
            if (!control || !text) return null;
            const range = document.createRange();
            range.selectNodeContents(text);
            const t = range.getBoundingClientRect(),
              c = control.getBoundingClientRect(),
              l = label.getBoundingClientRect();
            return {
              gap: c.top - t.bottom,
              width: c.width,
              labelWidth: l.width,
            };
          })
          .filter((f) => f !== null);
        return {
          gaps: containers.map((el) => ({
            display: getComputedStyle(el).display,
            gap: parseFloat(getComputedStyle(el).rowGap),
          })),
          fields,
          filterToggles: [
            ...root.querySelectorAll(
              '.filter-grid label:has(input[type="checkbox"])',
            ),
          ].map((el) => ({
            height: el.getBoundingClientRect().height,
            align: getComputedStyle(el).alignSelf,
          })),
          canvas: getComputedStyle(root).backgroundColor,
          badges: [...root.querySelectorAll(".tag, .warning")].map(
            (el) => getComputedStyle(el).backgroundColor,
          ),
        };
      });
      for (const toggle of layout.filterToggles) {
        expect(toggle.height).toBeGreaterThanOrEqual(44);
        expect(toggle.align).toBe("end");
      }
      if (scheme !== "normal")
        for (const background of layout.badges)
          expect(background).toBe(layout.canvas);
      for (const container of layout.gaps) {
        expect(container.display).toBe("grid");
        expect(container.gap).toBeGreaterThanOrEqual(12);
      }
      if (requireFields) expect(layout.fields.length).toBeGreaterThan(0);
      for (const field of layout.fields) {
        expect(field.gap).toBeGreaterThanOrEqual(4);
        expect(field.width).toBeGreaterThanOrEqual(field.labelWidth - 2);
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      if (width === 1280 && scheme === "light")
        await panel.screenshot({
          path: test.info().outputPath(name + "-spacing.png"),
        });
    }
  }
  await page.emulateMedia({ forcedColors: "none", colorScheme: "dark" });
  await page.setViewportSize({ width: 1280, height: 900 });
}
