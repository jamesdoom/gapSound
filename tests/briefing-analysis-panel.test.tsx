// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BriefingAnalysis } from "../src/components/briefing-analysis";
const id = "0d29b69c-3f9e-4cb0-b919-4bac30711d3e";
const preview = {
  id,
  day: "2026-12-01",
  snapshotVersion: 3,
  snapshotCreatedAt: "2026-12-01T16:00:00Z",
  previewToken: "a".repeat(64),
  includeTraining: false,
  evidence: [{ id: "cisa_snapshot", text: "<script>inert</script>" }],
  notices: [],
  outboundEnabled: false,
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("does not auto-request or enable AI; cancels a pending review, preserves preview and ignores a late response", async () => {
  let finish: (value: unknown) => void = () => {};
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    if (body.action === "preview")
      return { ok: true, json: async () => preview };
    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  vi.stubGlobal("fetch", fetcher);
  render(<BriefingAnalysis id={id} />);
  expect(fetcher).not.toHaveBeenCalled();
  expect(
    (screen.getByRole("button", { name: /Generate AI/ }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  fireEvent.click(
    screen.getByRole("button", { name: "Preview briefing material" }),
  );
  await screen.findByText("<script>inert</script>");
  fireEvent.click(
    screen.getByRole("button", { name: "Prepare local briefing checklist" }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Cancel briefing review" }),
  );
  expect(screen.getByRole("status").textContent).toContain("cancelled locally");
  expect(fetcher.mock.calls[1][1]?.signal?.aborted).toBe(true);
  finish({ ok: true, json: async () => ({ status: "ok", document: {} }) });
  await waitFor(() =>
    expect(screen.queryByText("Local briefing checklist")).toBeNull(),
  );
  expect(screen.getByText("<script>inert</script>")).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox"));
  expect(screen.queryByText("<script>inert</script>")).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(2);
});
