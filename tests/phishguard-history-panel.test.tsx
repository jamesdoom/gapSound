// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import { PhishguardHistoryPanel } from "../src/components/phishguard-history-panel";
import { analyzePhishguard } from "../src/services/phishguard";
const candidate = {
  headers: "From: desk@harbor-lantern.example",
  body: "Private synthetic password review",
  sanitized: true as const,
};
const snapshot = (title: string) => ({
  version: 1,
  retention: "explicit-local-input-result-v1",
  title,
  input: candidate,
  result: analyzePhishguard(candidate),
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("requires renewed exact-content review and retries uncertain saves identically without automatic history reads", async () => {
  const writes: Record<string, unknown>[] = [];
  let uncertain = true;
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(init!.body as string);
    writes.push(body);
    if (body.action === "preview")
      return {
        ok: true,
        json: async () => ({
          kind: "analysis",
          snapshot: snapshot(body.title),
          previewHash: "a".repeat(64),
        }),
      };
    if (uncertain) throw Error("Uncertain local save");
    return { ok: true, json: async () => ({ kind: "analysis", id: body.id }) };
  });
  vi.stubGlobal("fetch", fetcher);
  render(<PhishguardHistoryPanel candidate={candidate} sourceRevision={1} />);
  expect(fetcher).not.toHaveBeenCalled();
  const title = screen.getByRole("textbox", {
    name: "Saved PhishGuard analysis title",
  });
  fireEvent.change(title, { target: { value: "Private case" } });
  fireEvent.click(
    screen.getByRole("button", { name: "Preview exact PhishGuard save" }),
  );
  await screen.findByRole("region", {
    name: "Exact PhishGuard retained-content preview",
  });
  const save = screen.getByRole("button", {
    name: "Save reviewed PhishGuard analysis",
  });
  expect(save).toHaveProperty("disabled", true);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.change(title, { target: { value: "Changed title" } });
  expect(
    screen.queryByRole("region", {
      name: "Exact PhishGuard retained-content preview",
    }),
  ).toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: "Preview exact PhishGuard save" }),
  );
  await screen.findByRole("checkbox");
  expect(screen.getByRole("checkbox")).toHaveProperty("checked", false);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(
    screen.getByRole("button", { name: "Save reviewed PhishGuard analysis" }),
  );
  await screen.findByText("Uncertain local save");
  uncertain = false;
  fireEvent.click(
    screen.getByRole("button", { name: "Save reviewed PhishGuard analysis" }),
  );
  await screen.findByText(/Saved immutable PhishGuard analysis/);
  const saves = writes.filter((w) => w.action === "save");
  expect(saves).toHaveLength(2);
  expect(saves[0]).toEqual(saves[1]);
  expect(saves[0]).not.toHaveProperty("result");
  expect(title).toHaveProperty("value", "Changed title");
});
it("fences delayed previews after a newer editor revision and clears the busy state without discarding the save title", async () => {
  let resolveOld!: (v: unknown) => void;
  const fetcher = vi.fn(
    () =>
      new Promise((r) => {
        resolveOld = r;
      }),
  );
  vi.stubGlobal("fetch", fetcher);
  const view = render(
    <PhishguardHistoryPanel candidate={candidate} sourceRevision={1} />,
  );
  fireEvent.change(
    screen.getByRole("textbox", { name: "Saved PhishGuard analysis title" }),
    { target: { value: "Private case" } },
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Preview exact PhishGuard save" }),
  );
  await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  view.rerender(<PhishguardHistoryPanel candidate={null} sourceRevision={2} />);
  resolveOld({
    ok: true,
    json: async () => ({
      kind: "analysis",
      snapshot: snapshot("Private case"),
      previewHash: "a".repeat(64),
    }),
  });
  await waitFor(() =>
    expect(
      screen.queryByRole("region", {
        name: "Exact PhishGuard retained-content preview",
      }),
    ).toBeNull(),
  );
  expect(
    screen.getByRole("button", { name: "Load saved PhishGuard history" }),
  ).toHaveProperty("disabled", false);
  expect(
    (fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].signal
      ?.aborted,
  ).toBe(true);
  view.rerender(
    <PhishguardHistoryPanel candidate={candidate} sourceRevision={3} />,
  );
  expect(
    screen.queryByRole("region", {
      name: "Exact PhishGuard retained-content preview",
    }),
  ).toBeNull();
  expect(
    screen.getByRole("textbox", { name: "Saved PhishGuard analysis title" }),
  ).toHaveProperty("value", "Private case");
});
