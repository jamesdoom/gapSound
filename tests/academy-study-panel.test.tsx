// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AcademyStudyPanel } from "../src/components/academy-study-panel";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("preserves journal draft and its original revision through pagination and conflicts, without automatically loading private link choices", async () => {
  const id = "0d29b69c-3f9e-4cb0-b919-4bac30711d3e";
  const data = {
    lab: { id, revision: 1, title: "Study lab", archivedAt: null },
    journal: {
      revision: 1,
      document: {
        notes: "Saved",
        hints: "",
        solution: "Hidden solution",
        concepts: [],
        notebook: null,
      },
      updatedAt: null,
    },
    notebookState: null,
    attempts: { items: [], total: 21, page: 1, totalPages: 2 },
    history: { items: [], page: 1, totalPages: 1 },
    reviews: { items: [], total: 0, page: 1, totalPages: 1 },
    linkedTime: { sessions: 0, seconds: 0 },
  };
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => ({
    ok: !init,
    json: async () =>
      init
        ? { error: "Journal changed. Your draft is preserved." }
        : url.includes("page=2")
          ? {
              ...data,
              journal: {
                ...data.journal,
                revision: 2,
                document: { ...data.journal.document, notes: "Newer saved" },
              },
              attempts: { ...data.attempts, page: 2 },
            }
          : data,
  }));
  vi.stubGlobal("fetch", fetcher);
  render(
    <AcademyStudyPanel labId={id} onClose={vi.fn()} onDirtyChange={vi.fn()} />,
  );
  const input = await screen.findByRole("textbox", {
    name: "Personal study notes",
    hidden: true,
  });
  fireEvent.change(input, { target: { value: "Keep private draft" } });
  fireEvent.click(screen.getByRole("button", { name: "Next attempts" }));
  await waitFor(() =>
    expect(fetcher.mock.calls.some(([url]) => url.includes("page=2"))).toBe(
      true,
    ),
  );
  await screen.findByText("Page 2 of 2");
  expect((input as HTMLTextAreaElement).value).toBe("Keep private draft");
  fireEvent.submit(input.closest("form")!);
  expect((await screen.findByRole("alert")).textContent).toContain(
    "draft is preserved",
  );
  expect((input as HTMLTextAreaElement).value).toBe("Keep private draft");
  const post = fetcher.mock.calls.find(
    ([, init]) => init?.method === "POST",
  )![1]!;
  expect(JSON.parse(String(post.body))).toMatchObject({
    labRevision: 1,
    revision: 1,
    notes: "Keep private draft",
    notebookId: null,
    notebookRevision: null,
  });
  expect(fetcher.mock.calls.some(([url]) => url.includes("kind="))).toBe(false);
});
