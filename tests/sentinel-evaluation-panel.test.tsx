// @vitest-environment jsdom
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import { SentinelEvaluationPanel } from "../src/components/sentinel-evaluation-panel";
import { emptySentinelEvaluation } from "../src/lib/sentinel-evaluation";
import { sentinelCatalog } from "../src/lib/sentinel-scenarios";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("preserves uncertain retries and stale drafts, explicitly rebases and inspects inert saved content without replacing local edits", async () => {
  const caseId = crypto.randomUUID(),
    scenario = sentinelCatalog()[2],
    sourceHash = "a".repeat(64),
    writes: Record<string, unknown>[] = [];
  let revision = 0,
    saved = emptySentinelEvaluation(),
    uncertain = true,
    stale = false;
  const snapshot = () => ({
    version: 1,
    sourceHash,
    rubricVersion: "sentinel-rubric-v1",
    document: structuredClone(saved),
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        const v = JSON.parse(options.body as string);
        writes.push(v);
        if (stale)
          return {
            ok: false,
            json: async () => ({ error: "Saved evaluation changed" }),
          };
        if (uncertain) {
          uncertain = false;
          revision++;
          saved = v.document;
          throw Error("Uncertain saved response");
        }
        if (v.revision === revision) {
          revision++;
          saved = v.document;
        }
        return { ok: true, json: async () => ({ caseId, revision }) };
      }
      if (url.includes("version="))
        return {
          ok: true,
          json: async () => ({
            revision: 1,
            savedAt: "2026-12-07T17:00:00Z",
            snapshot: snapshot(),
          }),
        };
      return {
        ok: true,
        json: async () => ({
          caseId,
          sourceHash,
          rubric: scenario.rubric,
          evidence: scenario.evidence.map((e) => ({
            id: e.id,
            source: e.source,
          })),
          current: { revision, savedAt: null, snapshot: snapshot() },
          history: revision
            ? [{ revision: 1, savedAt: "2026-12-07T17:00:00Z" }]
            : [],
          pagination: { page: 1, totalPages: 1, total: revision },
        }),
      };
    }),
  );
  const { container } = render(<SentinelEvaluationPanel caseId={caseId} />);
  const comparison = await screen.findByRole("textbox", {
    name: "Compare authored sample outcomes",
  });
  const literal = "<img src=x onerror=alert(1)>";
  fireEvent.change(comparison, { target: { value: literal } });
  fireEvent.click(
    screen.getByRole("button", { name: "Save Sentinel evaluation" }),
  );
  await screen.findByText("Uncertain saved response");
  expect((comparison as HTMLTextAreaElement).value).toBe(literal);
  fireEvent.click(
    screen.getByRole("button", { name: "Save Sentinel evaluation" }),
  );
  await screen.findByText(/Sentinel evaluation saved as/);
  expect(writes).toHaveLength(2);
  expect(writes[0].id).toBe(writes[1].id);
  fireEvent.change(comparison, { target: { value: "Keep this local draft" } });
  revision = 2;
  stale = true;
  fireEvent.click(
    screen.getByRole("button", { name: "Save Sentinel evaluation" }),
  );
  await screen.findByText("Saved evaluation changed");
  fireEvent.click(
    screen.getByRole("button", { name: "Reload saved Sentinel evaluation" }),
  );
  await screen.findByText(/A newer saved evaluation is loaded/);
  expect((comparison as HTMLTextAreaElement).value).toBe(
    "Keep this local draft",
  );
  fireEvent.click(
    screen.getByRole("button", {
      name: "Keep evaluation draft and adopt loaded context",
    }),
  );
  stale = false;
  fireEvent.click(
    screen.getByRole("button", { name: "Save Sentinel evaluation" }),
  );
  await waitFor(() => expect(writes.at(-1)?.revision).toBe(2));
  await screen.findByText(/Sentinel evaluation saved as/);
  fireEvent.click(
    screen.getByRole("button", { name: "Add evidence annotation" }),
  );
  const note = screen.getByRole("textbox", { name: "Evidence note 1" });
  fireEvent.change(note, { target: { value: "Note" } });
  expect(document.activeElement).not.toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: "Remove local annotation 1" }),
  );
  expect(document.activeElement).toBe(
    screen.getByRole("button", { name: "Add evidence annotation" }),
  );
  saved = { ...saved, comparison: literal };
  fireEvent.click(
    screen.getByRole("button", { name: "Inspect evaluation version 1" }),
  );
  const heading = await screen.findByRole("heading", {
    name: "Saved evaluation version 1",
  });
  await waitFor(() => expect(document.activeElement).toBe(heading));
  expect((comparison as HTMLTextAreaElement).value).toBe(
    "Keep this local draft",
  );
  expect(await screen.findByText(literal)).toBeTruthy();
  expect(container.querySelector("img,script")).toBeNull();
});
