// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import { RecallReviewPanel } from "../src/components/recall-review-panel";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("does not expose ratings before saved reveal, preserves uncertain action identifiers and reloads after a stale response", async () => {
  const active = {
    id: crypto.randomUUID(),
    deckId: crypto.randomUUID(),
    deckTitle: "Saved review deck",
    revision: 1,
    position: 0,
    total: 1,
    policy: "gapsound-sm2-v1",
    current: {
      cardId: crypto.randomUUID(),
      cardRevision: 1,
      round: "graded",
      revealed: false,
      sourceChanged: false,
      scheduleChanged: false,
      prompt: "Original prompt",
      tags: [],
      answer: null,
      explanation: null,
      provenance: [],
    },
  };
  let revealed = false;
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => ({
    ok: !init,
    json: async () =>
      init
        ? { error: "Review session changed. Reload saved progress." }
        : {
            availability: null,
            clockBlocked: false,
            active: revealed
              ? {
                  ...active,
                  revision: 2,
                  current: {
                    ...active.current,
                    revealed: true,
                    answer: "Saved answer",
                  },
                }
              : active,
            history: { items: [], page: 1, totalPages: 1, total: 0 },
          },
  }));
  vi.stubGlobal("fetch", fetcher);
  render(<RecallReviewPanel archived={false} />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Reveal review answer" }),
  );
  await screen.findByRole("alert");
  expect(screen.queryByRole("button", { name: /^4 —/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Reveal review answer" }));
  await waitFor(() =>
    expect(fetcher.mock.calls.filter(([, init]) => init).length).toBe(2),
  );
  const requests = fetcher.mock.calls
    .filter(([, init]) => init)
    .map(([, init]) => JSON.parse(String(init!.body)));
  expect(requests[0]).toEqual(requests[1]);
  expect(requests[0]).toMatchObject({
    action: "reveal",
    sessionId: active.id,
    revision: 1,
    ordinal: 0,
  });
  revealed = true;
  fireEvent.click(
    screen.getByRole("button", {
      name: "Reload saved review progress and counts",
    }),
  );
  expect(await screen.findByText("Saved answer")).toBeTruthy();
  expect(screen.getByRole("button", { name: /^4 —/ })).toBeTruthy();
});
