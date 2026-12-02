// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RecallPanel } from "../src/components/recall-panel";
const emptyReview = {
  active: null,
  availability: null,
  history: { items: [], total: 0, page: 1, totalPages: 1 },
  clockBlocked: false,
};
const quizReply = (url: string) =>
  url.includes("mode=attempts")
    ? {
        active: null,
        history: { items: [], page: 1, totalPages: 1, total: 0 },
        detail: null,
      }
    : { items: [], page: 1, totalPages: 1, total: 0 };
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("does not reopen a closed deck when its delayed context reload completes", async () => {
  const record = {
    id: crypto.randomUUID(),
    kind: "deck",
    deckId: null,
    revision: 1,
    document: { kind: "deck", title: "Delayed deck", description: "" },
    createdAt: "2026-12-02T00:00:00Z",
    updatedAt: "2026-12-02T00:00:00Z",
    archivedAt: null,
  };
  let finish!: (value: { ok: boolean; json: () => Promise<unknown> }) => void;
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      url.startsWith("/api/quizzes")
        ? Promise.resolve({ ok: true, json: async () => quizReply(url) })
        : url.startsWith("/api/recall-review")
          ? Promise.resolve({ ok: true, json: async () => emptyReview })
          : url.includes("?id=")
            ? new Promise((resolve) => {
                finish = resolve;
              })
            : Promise.resolve({
                ok: true,
                json: async () =>
                  url.includes("kind=card")
                    ? {
                        deck: record,
                        items: [],
                        total: 0,
                        page: 1,
                        totalPages: 1,
                      }
                    : {
                        deck: null,
                        items: [record],
                        total: 1,
                        page: 1,
                        totalPages: 1,
                      },
              }),
    ),
  );
  render(<RecallPanel />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Open deck Delayed deck" }),
  );
  await screen.findByRole("heading", { name: "Flashcard library" });
  fireEvent.click(
    screen.getByRole("button", {
      name: "Reload deck context and acknowledge its latest version",
    }),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Close deck and discard card drafts" }),
  );
  await act(async () => {
    finish({ ok: true, json: async () => ({ record }) });
  });
  expect(
    screen.queryByRole("heading", { name: "Selected deck: Delayed deck" }),
  ).toBeNull();
});
it("retains an editor's original revision and private draft through list reload and a stale-save conflict", async () => {
  const record = {
    id: crypto.randomUUID(),
    kind: "deck",
    deckId: null,
    revision: 1,
    document: {
      kind: "deck",
      title: "Saved deck",
      description: "Saved description",
    },
    createdAt: "2026-12-02T00:00:00Z",
    updatedAt: "2026-12-02T00:00:00Z",
    archivedAt: null,
  };
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => ({
    ok: !init,
    json: async () =>
      _url.startsWith("/api/quizzes")
        ? quizReply(_url)
        : _url.startsWith("/api/recall-review")
          ? emptyReview
          : init
            ? { error: "Record changed. Your draft is preserved." }
            : { items: [record], total: 1, page: 1, totalPages: 1, deck: null },
  }));
  vi.stubGlobal("fetch", fetcher);
  render(<RecallPanel />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Edit deck Saved deck" }),
  );
  const input = screen.getByRole("textbox", { name: "Deck title" });
  fireEvent.change(input, { target: { value: "Keep private draft" } });
  fireEvent.click(screen.getByRole("button", { name: "Reload deck list" }));
  await waitFor(() => expect(fetcher.mock.calls.length).toBeGreaterThan(1));
  expect((input as HTMLInputElement).value).toBe("Keep private draft");
  fireEvent.click(screen.getByRole("button", { name: "Save deck" }));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "draft is preserved",
  );
  expect((input as HTMLInputElement).value).toBe("Keep private draft");
  const post = fetcher.mock.calls.find(
    ([, init]) => init?.method === "POST",
  )![1]!;
  expect(JSON.parse(String(post.body))).toEqual({
    action: "edit",
    id: record.id,
    deckId: null,
    deckRevision: null,
    revision: 1,
    document: {
      kind: "deck",
      title: "Keep private draft",
      description: "Saved description",
    },
  });
});
