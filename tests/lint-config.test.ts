import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

const lint = new ESLint();
// Load the real config/plugins once under a bounded integration setup budget.
// Rule assertions retain the normal per-test timeout; no rule/config bypass.
beforeAll(async () => {
  await lint.calculateConfigForFile("src/lint-compat-probe.jsx");
}, 20000);
describe("ESLint 10 and the Next.js configuration", () => {
  it("still reports React, accessibility, import and Next.js violations with inline globals", async () => {
    const [result] = await lint.lintText(
      '/* global reviewGlobal */\nexport default () => <div>{[1].map(value => <img src="/probe.png" title={String(value)} />)}{reviewGlobal}</div>;',
      { filePath: "src/lint-compat-probe.jsx" },
    );
    expect(result.fatalErrorCount).toBe(0);
    expect(result.messages.map((message) => message.ruleId)).toEqual(
      expect.arrayContaining([
        "import/no-anonymous-default-export",
        "react/display-name",
        "react/jsx-key",
        "@next/next/no-img-element",
        "jsx-a11y/alt-text",
      ]),
    );
  });

  it("continues checking TypeScript while accepting a valid component", async () => {
    const [invalid] = await lint.lintText(
      "export default function Probe() { const unused: number = 1; return <div />; }",
      { filePath: "src/lint-compat-probe.tsx" },
    );
    expect(invalid.fatalErrorCount).toBe(0);
    expect(invalid.messages.map((message) => message.ruleId)).toContain(
      "@typescript-eslint/no-unused-vars",
    );
    const [valid] = await lint.lintText(
      "export default function Probe() { return <button type='button'>Review</button>; }",
      { filePath: "src/lint-compat-probe.tsx" },
    );
    expect(valid.messages).toEqual([]);
  });

  it("keeps generated output and private workspace data outside linting", async () => {
    for (const filePath of [
      ".next/probe.js",
      "data/private.js",
      "test-results/probe.js",
    ])
      expect(await lint.isPathIgnored(filePath)).toBe(true);
  });
});
