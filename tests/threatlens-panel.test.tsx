// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ThreatLensPanel } from "../src/components/threatlens-panel";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("keeps selected text intact on preview failure and does not automatically save or request AI", async () => {
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => ({
    ok: !init,
    json: async () =>
      init
        ? { error: "Selected source is too large; draft preserved." }
        : { items: [], total: 0, totalPages: 1, page: 1 },
  }));
  vi.stubGlobal("fetch", fetcher);
  render(<ThreatLensPanel />);
  fireEvent.change(screen.getByRole("combobox", { name: "Review source" }), {
    target: { value: "text" },
  });
  fireEvent.change(screen.getByRole("textbox", { name: "Worksheet title" }), {
    target: { value: "Private synthetic draft" },
  });
  const text = screen.getByRole("textbox", { name: "Sanitized source text" });
  fireEvent.change(text, { target: { value: "<script>inert draft</script>" } });
  fireEvent.click(
    screen.getByRole("button", { name: "Preview selected material" }),
  );
  expect((await screen.findByRole("alert")).textContent).toContain(
    "draft preserved",
  );
  expect((text as HTMLTextAreaElement).value).toBe(
    "<script>inert draft</script>",
  );
  const posts = fetcher.mock.calls.filter(
    ([, init]) => init?.method === "POST",
  );
  expect(posts).toHaveLength(1);
  expect(JSON.parse(posts[0][1]!.body as string).action).toBe("preview");
});
