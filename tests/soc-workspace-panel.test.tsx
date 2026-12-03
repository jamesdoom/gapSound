// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import { SocWorkspacePanel } from "../src/components/soc-workspace-panel";
import {
  emptySocWorkspace,
  type SocWorkspaceDocument,
} from "../src/lib/soc-workspace";
const time = "2026-12-03T20:00:00.000Z";
function data(id: string, revision: number, document: SocWorkspaceDocument) {
  const context = {
    caseId: id,
    caseRevision: 1,
    status: "active",
    scenarioId: "suspicious-sign-in",
    scenarioVersion: 1,
    title: "Synthetic case",
    difficulty: "beginner",
    sourceToken: "a".repeat(64),
    logDataset: null,
  };
  return {
    context,
    current: {
      revision,
      savedAt: revision ? time : null,
      snapshot: { version: 1, contextAtSave: context, document, evidence: [] },
    },
    candidates: {
      items: [],
      available: true,
      pagination: { page: 1, totalPages: 1, total: 0 },
    },
    history: { items: [], pagination: { page: 1, totalPages: 1, total: 0 } },
    reports: { items: [], pagination: { page: 1, totalPages: 1, total: 0 } },
  };
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("keeps local drafts/original revisions and retry IDs through failures/reloads, requiring adoption and renewed report review", async () => {
  const id = crypto.randomUUID();
  let revision = 1,
    doc = {
      ...emptySocWorkspace(),
      notes: "Saved notes",
      findings: "Saved finding",
      unknowns: "Saved unknown",
    },
    mode = "uncertain";
  const writes: Record<string, unknown>[] = [];
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options?.method === "POST") {
      const body = JSON.parse(options.body as string);
      writes.push(body);
      if (mode === "uncertain") throw Error("Uncertain response");
      if (mode === "stale")
        return {
          ok: false,
          json: async () => ({
            error: "Investigation or case progress changed",
          }),
        };
      revision++;
      doc = body.document;
      return {
        ok: true,
        json: async () => ({ caseId: id, revision, reportId: null }),
      };
    }
    return { ok: true, json: async () => data(id, revision, doc) };
  });
  vi.stubGlobal("fetch", fetcher);
  render(<SocWorkspacePanel caseId={id} />);
  const notes = await screen.findByRole("textbox", {
    name: "Analyst notes",
  });
  fireEvent.change(notes, { target: { value: "Keep local draft" } });
  fireEvent.click(
    screen.getByRole("button", { name: "Save investigation revision" }),
  );
  await screen.findByRole("alert");
  fireEvent.click(
    screen.getByRole("button", { name: "Save investigation revision" }),
  );
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[0].id).toBe(writes[1].id);
  expect(writes[0].revision).toBe(1);
  revision = 2;
  doc = { ...doc, notes: "Other tab notes" };
  fireEvent.click(
    screen.getByRole("button", { name: "Reload investigation context" }),
  );
  await screen.findByText(/Newer investigation or case context/);
  expect(notes).toHaveProperty("value", "Keep local draft");
  mode = "stale";
  fireEvent.click(
    screen.getByRole("button", { name: "Save investigation revision" }),
  );
  await screen.findByText("Investigation or case progress changed");
  expect(writes.at(-1)?.revision).toBe(1);
  fireEvent.click(
    screen.getByRole("button", {
      name: "Discard investigation draft and adopt loaded saved context",
    }),
  );
  expect(notes).toHaveProperty("value", "Other tab notes");
  mode = "success";
  fireEvent.click(
    screen.getByRole("button", { name: "Save investigation revision" }),
  );
  await screen.findByText(
    "Investigation saved with immutable revision history.",
  );
  expect(writes.at(-1)?.revision).toBe(2);
  const title = screen.getByRole("textbox", {
    name: "Private SOC report title",
  });
  fireEvent.change(title, { target: { value: "Private handoff" } });
  const review = screen.getByRole("checkbox");
  fireEvent.click(review);
  expect(review).toHaveProperty("checked", true);
  fireEvent.change(title, { target: { value: "Changed handoff" } });
  expect(review).toHaveProperty("checked", false);
  fireEvent.click(review);
  fireEvent.change(notes, { target: { value: "Unsaved extra" } });
  expect(review).toHaveProperty("checked", false);
  expect(
    screen.getByRole("button", { name: "Save reviewed private SOC report" }),
  ).toHaveProperty("disabled", true);
});
it("rejects delayed prior-case data and initializes a new case without carrying its draft or selected inspection", async () => {
  const first = crypto.randomUUID(),
    second = crypto.randomUUID();
  let resolveOld!: (v: unknown) => void;
  const doc = { ...emptySocWorkspace(), notes: "Second case notes" };
  const fetcher = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
    )
    .mockResolvedValueOnce({
      ok: true,
      json: async () => data(second, 1, doc),
    });
  vi.stubGlobal("fetch", fetcher);
  const view = render(<SocWorkspacePanel caseId={first} />);
  await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  view.rerender(<SocWorkspacePanel caseId={second} />);
  await screen.findByRole("textbox", { name: "Analyst notes" });
  resolveOld({
    ok: true,
    json: async () => data(first, 1, { ...doc, notes: "Old case notes" }),
  });
  await waitFor(() =>
    expect(
      screen.getByRole("textbox", { name: "Analyst notes" }),
    ).toHaveProperty("value", "Second case notes"),
  );
});
