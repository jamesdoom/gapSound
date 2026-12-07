// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { VulnLabNotebookPanel } from "../src/components/vulnlab-notebook-panel";
import { emptyVulnLabNotebook } from "../src/lib/vulnlab-notebook";
const id = "10000000-0000-4000-8000-000000000001";
const context = {
  caseId: id,
  caseRevision: 1,
  status: "active",
  scenarioId: "invoice-ownership",
  scenarioVersion: 2,
  title: "Synthetic case",
  difficulty: "beginner",
  scenarioHash: "b".repeat(64),
  sourceToken: "a".repeat(64),
};
const snapshot = (document = emptyVulnLabNotebook()) => ({
  version: 1,
  contextAtSave: context,
  document,
  excerpts: [],
});
const data = (revision = 0, document = emptyVulnLabNotebook()) => ({
  context,
  current: {
    revision,
    savedAt: revision ? "2026-12-07T18:00:00.000Z" : null,
    snapshot: snapshot(document),
  },
  sources: [{ id: "handler", source: "Synthetic code", lineCount: 9 }],
  history: {
    items: [],
    pagination: { page: 1, totalPages: 1, total: revision },
  },
  reports: { items: [], pagination: { page: 1, totalPages: 1, total: 0 } },
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("keeps exact retry identity and local drafts through uncertain saves/stale reloads until explicit context adoption", async () => {
  let revision = 0,
    saved = emptyVulnLabNotebook(),
    uncertain = true;
  const seen = new Set<string>(),
    writes: Record<string, unknown>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        const body = JSON.parse(options.body as string);
        writes.push(body);
        if (!seen.has(body.id)) {
          if (body.revision !== revision)
            return {
              ok: false,
              json: async () => ({ error: "Notebook or case context changed" }),
            };
          revision++;
          saved = body.document;
          seen.add(body.id);
        }
        if (uncertain) {
          uncertain = false;
          throw Error("Synthetic uncertain save");
        }
        return {
          ok: true,
          json: async () => ({ caseId: id, revision, reportId: null }),
        };
      }
      return { ok: true, json: async () => data(revision, saved) };
    }),
  );
  render(<VulnLabNotebookPanel caseId={id} refreshKey={1} />);
  const notes = await screen.findByRole("textbox", {
    name: "Private VulnLab notes",
  });
  fireEvent.change(notes, { target: { value: "Local notes" } });
  fireEvent.click(
    screen.getByRole("button", { name: "Save VulnLab notebook" }),
  );
  await screen.findByText("Synthetic uncertain save");
  expect(notes).toHaveProperty("value", "Local notes");
  fireEvent.click(
    screen.getByRole("button", { name: "Save VulnLab notebook" }),
  );
  await screen.findByText(
    "VulnLab notebook saved with immutable version history.",
  );
  expect(writes[0].id).toBe(writes[1].id);
  fireEvent.change(notes, { target: { value: "Keep these new local edits" } });
  revision = 2;
  saved = { ...saved, notes: "Other tab saved notes" };
  fireEvent.click(
    screen.getByRole("button", { name: "Reload VulnLab notebook context" }),
  );
  await screen.findByText(/Newer saved notebook/);
  expect(notes).toHaveProperty("value", "Keep these new local edits");
  fireEvent.click(
    screen.getByRole("button", { name: "Save VulnLab notebook" }),
  );
  await screen.findByText("Notebook or case context changed");
  expect(writes.at(-1)?.revision).toBe(1);
  fireEvent.click(
    screen.getByRole("button", {
      name: "Keep draft and use loaded notebook context",
    }),
  );
  expect(notes).toHaveProperty("value", "Keep these new local edits");
  fireEvent.click(
    screen.getByRole("button", { name: "Save VulnLab notebook" }),
  );
  await screen.findByText(
    "VulnLab notebook saved with immutable version history.",
  );
  expect(writes.at(-1)?.revision).toBe(2);
});
it("requires renewed report review after draft edits, renders remediation literally and preserves reference focus and removal target", async () => {
  const literal =
    '<img src=x onerror="window.notebookProbe=1"><script>window.notebookProbe=1</script>';
  const document = {
    ...emptyVulnLabNotebook(),
    notes: "**Synthetic private notes**",
    findings: "My finding",
    remediation: literal,
    unknowns: "Unknown deployment state",
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, options?: RequestInit) =>
      options?.method === "POST"
        ? {
            ok: true,
            json: async () => ({
              preview: {
                report: {
                  version: 1,
                  title: "Private report",
                  context,
                  notebookRevision: 1,
                  notebookSavedAt: "2026-12-07T18:00:00.000Z",
                  notebook: snapshot(document),
                  notice: "Synthetic private preview",
                },
                previewToken: "c".repeat(64),
              },
            }),
          }
        : { ok: true, json: async () => data(1, document) },
    ),
  );
  const { container } = render(
    <VulnLabNotebookPanel caseId={id} refreshKey={1} />,
  );
  const title = await screen.findByRole("textbox", {
    name: "Private VulnLab report title",
  });
  fireEvent.change(title, { target: { value: "Private report" } });
  fireEvent.click(
    screen.getByRole("button", { name: "Preview saved VulnLab report" }),
  );
  const heading = await screen.findByRole("heading", {
    name: "Private report preview from saved revision 1",
  });
  await waitFor(() => expect(globalThis.document.activeElement).toBe(heading));
  fireEvent.click(
    screen.getByRole("checkbox", {
      name: "I reviewed this exact saved notebook and selected code for the private report.",
    }),
  );
  expect(
    screen.getByRole("button", { name: "Save reviewed VulnLab report" }),
  ).toHaveProperty("disabled", false);
  expect(container.querySelector("img,script")).toBeNull();
  expect(
    [...container.querySelectorAll("pre code")].some(
      (e) => e.textContent === literal,
    ),
  ).toBe(true);
  fireEvent.change(
    screen.getByRole("textbox", { name: "Private VulnLab notes" }),
    { target: { value: "Unsaved private edit" } },
  );
  expect(
    screen.queryByRole("button", { name: "Save reviewed VulnLab report" }),
  ).toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: "Add VulnLab code reference" }),
  );
  const start = screen.getByRole("spinbutton", {
    name: "Start line for reference 1",
  });
  start.focus();
  fireEvent.change(start, { target: { value: "3" } });
  expect(globalThis.document.activeElement).toBe(start);
  fireEvent.click(
    screen.getByRole("button", { name: "Remove local code reference 1" }),
  );
  expect(globalThis.document.activeElement).toBe(
    screen.getByRole("button", { name: "Add VulnLab code reference" }),
  );
});
