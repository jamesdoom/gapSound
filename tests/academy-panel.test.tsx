// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AcademyPanel } from "../src/components/academy-panel";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("preserves an edited draft after a conflict and submits no server timestamps or archive overrides", async () => {
  const row = {
    id: "0d29b69c-3f9e-4cb0-b919-4bac30711d3e",
    revision: 1,
    title: "Existing lab",
    topic: "xss",
    url: "https://portswigger.net/web-security/cross-site-scripting",
    difficulty: "unspecified",
    status: "not-started",
    createdAt: "2026-12-02T00:00:00Z",
    updatedAt: "2026-12-02T00:00:00Z",
    archivedAt: null,
  };
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => ({
    ok: !init,
    json: async () =>
      init
        ? { error: "Lab changed in another view. Your draft is preserved." }
        : { items: [row], page: 1, total: 1, totalPages: 1 },
  }));
  vi.stubGlobal("fetch", fetcher);
  render(<AcademyPanel />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Edit Existing lab" }),
  );
  const title = screen.getByRole("textbox", { name: "Lab title" });
  fireEvent.change(title, { target: { value: "Private unsaved draft" } });
  fireEvent.click(screen.getByRole("button", { name: "Save lab changes" }));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "draft is preserved",
  );
  expect((title as HTMLInputElement).value).toBe("Private unsaved draft");
  const post = fetcher.mock.calls.find(
    ([, init]) => init?.method === "POST",
  )![1]!;
  expect(JSON.parse(String(post.body))).toEqual({
    action: "edit",
    id: row.id,
    revision: 1,
    title: "Private unsaved draft",
    topic: "xss",
    url: row.url,
    difficulty: "unspecified",
    status: "not-started",
  });
  expect(
    (
      screen.getByRole("button", {
        name: "Archive Existing lab",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
});
