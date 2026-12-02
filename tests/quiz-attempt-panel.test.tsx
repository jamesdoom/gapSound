// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import { QuizAttemptPanel } from "../src/components/quiz-attempt-panel";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("preserves local text and original revisions through stale reloads, retries uncertain actions exactly and explicitly adopts saved state", async () => {
  const active = {
    id: crypto.randomUUID(),
    quizId: crypto.randomUUID(),
    quizRevision: 1,
    revision: 1,
    position: 0,
    status: "active",
    policy: "authored-key-v1",
    createdAt: "2026-12-02T00:00:00Z",
    updatedAt: "2026-12-02T00:00:00Z",
    title: "Saved written quiz",
    total: 1,
    references: [],
    sourceChanged: false,
    score: {
      choice: { correct: 0, answered: 0, total: 0, skipped: 0 },
      written: {
        submitted: 0,
        total: 1,
        selfAssessed: 0,
        needsWork: 0,
        partial: 0,
        confident: 0,
      },
    },
    current: {
      question: {
        id: crypto.randomUUID(),
        kind: "interview",
        prompt: "Explain the boundary",
        code: "",
        guide: null,
        choices: [],
        correctChoiceId: null,
      },
      answer: null,
    },
  };
  let changed = false;
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => ({
    ok: !init,
    json: async () =>
      init
        ? { error: "Quiz attempt changed" }
        : {
            active: changed
              ? {
                  ...active,
                  revision: 2,
                  current: {
                    ...active.current,
                    answer: {
                      ordinal: 0,
                      answer: { choiceId: null, text: "Other tab saved" },
                      status: "draft",
                      correct: null,
                      selfRating: null,
                      updatedAt: active.updatedAt,
                      submittedAt: null,
                      assessedAt: null,
                    },
                  },
                }
              : active,
            history: { items: [], page: 1, totalPages: 1, total: 0 },
            detail: null,
          },
  }));
  vi.stubGlobal("fetch", fetcher);
  render(<QuizAttemptPanel refreshKey={0} />);
  const input = await screen.findByRole("textbox", {
    name: "Your written quiz response",
  });
  fireEvent.change(input, { target: { value: "My local unsaved response" } });
  fireEvent.click(
    screen.getByRole("button", { name: "Save quiz answer draft" }),
  );
  await screen.findByRole("alert");
  fireEvent.click(
    screen.getByRole("button", { name: "Save quiz answer draft" }),
  );
  await waitFor(() =>
    expect(fetcher.mock.calls.filter(([, init]) => init).length).toBe(2),
  );
  const posts = fetcher.mock.calls
    .filter(([, init]) => init)
    .map(([, init]) => JSON.parse(String(init!.body)));
  expect(posts[0]).toEqual(posts[1]);
  expect(posts[0].payload).toMatchObject({
    revision: 1,
    answer: { choiceId: null, text: "My local unsaved response" },
  });
  expect(posts[0].payload).not.toHaveProperty("correct");
  changed = true;
  fireEvent.click(
    screen.getByRole("button", { name: "Reload saved quiz progress" }),
  );
  await screen.findByText(/Saved progress changed/);
  expect((input as HTMLTextAreaElement).value).toBe(
    "My local unsaved response",
  );
  fireEvent.click(
    screen.getByRole("button", {
      name: "Discard local answer and use loaded saved progress",
    }),
  );
  expect((input as HTMLTextAreaElement).value).toBe("Other tab saved");
  expect(
    screen.queryByRole("button", { name: "Self-assess: Confident" }),
  ).toBeNull();
});
