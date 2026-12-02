// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import { LearningPanel } from "../src/components/learning-panel";
const data = {
  generatedAt: "2026-12-02T16:00:00.000Z",
  windowStart: "2026-11-25T16:00:00.000Z",
  day: "2026-12-02",
  counts: {
    activeCards: 0,
    newCards: 0,
    dueCards: 0,
    overdueCards: 0,
    activeQuizzes: 0,
    unfinishedQuizAttempts: 0,
  },
  manual: { due: 0, overdue: 0 },
  decks: [],
  cardSession: null,
  quizSession: null,
  pagination: { page: 1, totalPages: 1, total: 0 },
  topics: [],
  topicPagination: { page: 1, totalPages: 1, total: 0 },
  ratings: [],
  reviewTotals: { grades: 0, corrections: 0, practice: 0 },
  quizTotals: { attempts: 0, completed: 0, active: 0, abandoned: 0 },
  answers: {
    choiceAnswered: 0,
    choiceCorrect: 0,
    writtenSubmitted: 0,
    needsWork: 0,
    partial: 0,
    confident: 0,
    skipped: 0,
  },
  study: { minutes: 0, sessions: 0 },
  academy: { attempts: 0, completedLabs: 0, activeLabs: 0 },
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("keeps previous counts labeled on refresh failure and links without any mutation", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce({ ok: true, json: async () => data })
    .mockResolvedValueOnce({
      ok: false,
      json: async () => ({ error: "Temporarily unavailable" }),
    });
  vi.stubGlobal("fetch", fetcher);
  const onRecall = vi.fn();
  render(<LearningPanel day={data.day} analytics onRecall={onRecall} />);
  await screen.findByText(/0 due cards/);
  fireEvent.click(
    screen.getByRole("button", { name: "Refresh learning counts" }),
  );
  await screen.findByRole("alert");
  expect(screen.getByRole("alert").textContent).toContain(
    "Previously loaded counts",
  );
  expect(screen.getByText(/0 due cards/)).toBeDefined();
  fireEvent.click(
    screen.getByRole("button", { name: "Open CyberRecall queues and quizzes" }),
  );
  expect(onRecall).toHaveBeenCalledOnce();
  expect(fetcher.mock.calls.every((args) => args.length === 1)).toBe(true);
});
it("rejects a late prior-day response after a newer day is loaded", async () => {
  let resolveOld!: (value: unknown) => void;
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
      json: async () => ({
        ...data,
        day: "2026-12-03",
        counts: { ...data.counts, dueCards: 7 },
      }),
    });
  vi.stubGlobal("fetch", fetcher);
  const onRecall = vi.fn();
  const view = render(<LearningPanel day={data.day} onRecall={onRecall} />);
  await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  view.rerender(<LearningPanel day="2026-12-03" onRecall={onRecall} />);
  await screen.findByText(/7 due cards/);
  resolveOld({ ok: true, json: async () => data });
  await waitFor(() => expect(screen.queryByText(/0 due cards/)).toBeNull());
});
