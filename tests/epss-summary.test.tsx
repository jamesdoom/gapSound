// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { EpssSummary } from "../src/components/epss-summary";
import { CvePanel } from "../src/components/cve-panel";
import { epssView, epssSourceUrl } from "../src/lib/epss";
import { normalizeCve } from "../src/services/cve-normalization";
import { demonstrationCve } from "./fixtures/cve-record";
const id = "CVE-2099-99999",
  now = new Date("2026-12-01T15:00:00Z");
const row = {
  id,
  probability: 0,
  percentile: 0.5,
  scoreDate: "2026-12-01",
  retrievedAt: now.toISOString(),
  sourceUrl: epssSourceUrl(id),
  apiVersion: "1.0",
  lastAttempt: now.toISOString(),
  nextAttemptAt: null,
  outcome: "ok",
  error: null,
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("renders real zero separately from missing data and does not invent a missing percentile", () => {
  const { rerender } = render(<EpssSummary value={epssView(row, now)} />);
  expect(screen.getByText(/0% · Percentile rank: 50/)).toBeTruthy();
  rerender(<EpssSummary value={null} />);
  expect(screen.getByText(/Unknown \/ no validated score stored/)).toBeTruthy();
  expect(screen.queryByText(/0%/)).toBeNull();
  rerender(
    <EpssSummary value={{ ...epssView(row, now)!, percentile: null }} />,
  );
  expect(screen.getByText(/Percentile rank: Unknown/)).toBeTruthy();
});
it("labels stale and retained last-good scores with their independent dates", () => {
  render(
    <EpssSummary
      value={epssView(
        {
          ...row,
          probability: 0.25,
          error: "EPSS lookup unavailable.",
          outcome: "error",
        },
        new Date("2026-12-04T15:00:00Z"),
      )}
    />,
  );
  expect(screen.getByText(/25% · Percentile rank/)).toBeTruthy();
  expect(screen.getByText(/Stale EPSS data/)).toBeTruthy();
  expect(
    screen.getByText(/Showing the last successfully stored score/),
  ).toBeTruthy();
  expect(screen.getByText(/Score date \(UTC\): 2026-12-01/)).toBeTruthy();
});
it("requests EPSS explicitly and reloads its existing CVE view without changing research filters", async () => {
  const snapshot = normalizeCve(demonstrationCve(), id);
  let stored = false;
  const onQueryChange = vi.fn();
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      stored = true;
      return {
        ok: true,
        json: async () => ({
          outcome: "ok",
          message: "FIRST EPSS score stored.",
        }),
      };
    }
    return {
      ok: true,
      json: async () => ({
        items: [
          {
            id,
            snapshot,
            kev: null,
            savedAt: null,
            epss: stored ? epssView(row, now) : null,
            lastSuccess: now.toISOString(),
            lastAttempt: null,
            nextAttemptAt: null,
            error: null,
            outcome: "ok",
          },
        ],
        page: 1,
        totalPages: 1,
        total: 1,
        kevLastSuccess: null,
        kevError: null,
        providerNextAttemptAt: null,
        epssProviderNextAttemptAt: null,
      }),
    };
  });
  vi.stubGlobal("fetch", fetcher);
  render(<CvePanel query={id} onQueryChange={onQueryChange} />);
  fireEvent.click(
    await screen.findByRole("button", { name: `Look up EPSS for ${id}` }),
  );
  await screen.findByText(/0% · Percentile rank: 50/);
  const post = fetcher.mock.calls.find((call) => call[1]?.method === "POST")!;
  expect(post[0]).toBe("/api/epss");
  expect(JSON.parse(post[1]!.body as string)).toEqual({ action: "lookup", id });
  expect(onQueryChange).not.toHaveBeenCalled();
});
