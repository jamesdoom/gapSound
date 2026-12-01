// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AiPanel } from "../src/components/ai-panel";
import { demonstrationAiStatus, demonstrationAiOutput } from "./fixtures/ai";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("preserves policy drafts across usage reloads and stale saves until an explicit latest-policy reload", async () => {
  let status = structuredClone(demonstrationAiStatus);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "POST"
        ? {
            ok: false,
            json: async () => ({
              error:
                "AI limits changed in another view. Your draft is preserved.",
            }),
          }
        : { ok: true, json: async () => status },
    ),
  );
  render(<AiPanel />);
  const input = await screen.findByRole("spinbutton", {
    name: "Daily token budget (UTC)",
  });
  fireEvent.change(input, { target: { value: "12345" } });
  status = {
    ...status,
    policy: { ...status.policy, revision: 1, dailyTokens: 40000 },
  };
  fireEvent.click(screen.getByRole("button", { name: "Reload AI usage" }));
  await waitFor(() => expect((input as HTMLInputElement).value).toBe("12345"));
  fireEvent.click(screen.getByRole("button", { name: "Save AI limits" }));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "draft is preserved",
  );
  expect((input as HTMLInputElement).value).toBe("12345");
  fireEvent.click(
    screen.getByRole("button", { name: "Discard draft and reload AI limits" }),
  );
  await waitFor(() => expect((input as HTMLInputElement).value).toBe("40000"));
});
it("sends only the fixed diagnostic action and renders synthetic output as escaped text", async () => {
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => ({
    ok: true,
    json: async () =>
      init?.method === "POST"
        ? {
            status: "ok",
            provider: "local-mock",
            model: "synthetic-v1",
            promptVersion: "foundation-review-v1",
            simulated: true,
            output: {
              ...demonstrationAiOutput,
              summary: "<script>window.__ai_xss=true</script>",
            },
          }
        : demonstrationAiStatus,
  }));
  vi.stubGlobal("fetch", fetcher);
  const { container } = render(<AiPanel />);
  await screen.findByRole("spinbutton", { name: "Daily token budget (UTC)" });
  fireEvent.click(
    screen.getByRole("button", { name: "Run local AI diagnostic" }),
  );
  expect(
    await screen.findByText("<script>window.__ai_xss=true</script>"),
  ).toBeDefined();
  expect(container.querySelector("script")).toBeNull();
  const post = fetcher.mock.calls.find(([, init]) => init?.method === "POST")!;
  expect(JSON.parse(post[1]!.body as string)).toEqual({ action: "self-test" });
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Optional AI assistance" }),
    ),
  );
});
