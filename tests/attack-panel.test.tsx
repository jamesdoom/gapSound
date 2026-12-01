// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AttackPanel } from "../src/components/attack-panel";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("reloads the current catalog filters when an import finishes after the search changes", async () => {
  let finish!: () => void;
  const completed = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      await completed;
      return {
        ok: true,
        json: async () => ({
          outcome: "ok",
          message: "Synthetic catalog stored",
        }),
      };
    }
    return {
      ok: true,
      json: async () => ({
        items: [],
        tactics: [],
        catalog: null,
        page: 1,
        total: 0,
        totalPages: 1,
      }),
    };
  });
  vi.stubGlobal("fetch", fetcher);
  render(<AttackPanel />);
  await screen.findByText(
    "No matching stored references. Import the catalog or adjust filters.",
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Import Enterprise catalog" }),
  );
  fireEvent.change(
    screen.getByRole("textbox", { name: "Search ATT&CK references" }),
    { target: { value: "PowerShell" } },
  );
  await waitFor(() =>
    expect(
      fetcher.mock.calls.some(
        ([url, init]) => !init?.method && url.includes("q=PowerShell"),
      ),
    ).toBe(true),
  );
  finish();
  await screen.findByText("Synthetic catalog stored");
  await waitFor(() =>
    expect(fetcher.mock.calls.at(-1)![0]).toContain("q=PowerShell"),
  );
  expect(
    await screen.findByText(
      "No matching stored references. Import the catalog or adjust filters.",
    ),
  ).toBeDefined();
});
