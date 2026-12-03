// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import { SocLogPanel } from "../src/components/soc-log-panel";
import {
  packagedSocLogs,
  packagedSocLogManifest,
} from "../src/lib/soc-log-data";
const set = packagedSocLogs();
function response(caseId: string, query = "", label = "Current log snapshot") {
  return {
    caseId,
    available: true,
    manifest: packagedSocLogManifest(),
    items: [
      {
        ...set.records[0],
        summary: label,
        details: { image: "<script>window.__soc_log_ran=1</script>" },
      },
    ],
    filters: {
      caseId,
      query,
      kind: "",
      asset: "",
      outcome: "",
      from: "",
      to: "",
      sort: "oldest",
      page: 1,
    },
    facets: {
      assets: [set.records[0].asset],
      kinds: ["authentication"],
      outcomes: ["failure"],
    },
    pagination: { page: 1, totalPages: 1, total: 1 },
  };
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("applies only explicit filters, retains labeled results on failure and renders source payloads as inert text", async () => {
  const id = crypto.randomUUID();
  let fail = false;
  const fetcher = vi.fn(async (url: string) => {
    const q = new URL(url, "http://local").searchParams.get("q") ?? "";
    return fail
      ? { ok: false, json: async () => ({ error: "Invalid log range" }) }
      : {
          ok: true,
          json: async () =>
            response(id, q, "<img src=x onerror=window.__soc_log_ran=1>"),
        };
  });
  vi.stubGlobal("fetch", fetcher);
  const view = render(<SocLogPanel caseId={id} />);
  await screen.findByText("<img src=x onerror=window.__soc_log_ran=1>");
  expect(view.container.querySelector("img")).toBeNull();
  fireEvent.click(screen.getByText("Source fields for auth-1"));
  expect(
    screen.getByText("<script>window.__soc_log_ran=1</script>"),
  ).toBeDefined();
  expect(view.container.querySelector("script")).toBeNull();
  expect("__soc_log_ran" in window).toBe(false);
  const firstCalls = fetcher.mock.calls.length;
  fireEvent.change(
    screen.getByRole("textbox", { name: "Search captured log text" }),
    { target: { value: "draft only" } },
  );
  expect(fetcher).toHaveBeenCalledTimes(firstCalls);
  fail = true;
  fireEvent.click(screen.getByRole("button", { name: "Apply log filters" }));
  await screen.findByRole("alert");
  expect(screen.getByRole("alert").textContent).toContain("Previously loaded");
  expect(screen.getByText(/Successful result filters/).textContent).toContain(
    "text (none)",
  );
  expect(
    screen.getByRole("textbox", { name: "Search captured log text" }),
  ).toHaveProperty("value", "draft only");
  const beforeZone = fetcher.mock.calls.length;
  fireEvent.change(screen.getByRole("combobox", { name: "Log time display" }), {
    target: { value: "local" },
  });
  expect(fetcher).toHaveBeenCalledTimes(beforeZone);
  expect(screen.getByText(/\(local\); UTC/)).toBeDefined();
  fail = false;
  fireEvent.click(screen.getByRole("button", { name: "Apply log filters" }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect(screen.getByText(/Successful result filters/).textContent).toContain(
    "text draft only",
  );
});
it("fences late prior-case responses and never displays prior-case events in a new context", async () => {
  const first = crypto.randomUUID(),
    second = crypto.randomUUID();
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
      json: async () => response(second, "", "New case log"),
    });
  vi.stubGlobal("fetch", fetcher);
  const view = render(<SocLogPanel caseId={first} />);
  await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  view.rerender(<SocLogPanel caseId={second} />);
  await screen.findByText("New case log");
  resolveOld({
    ok: true,
    json: async () => response(first, "", "Old case log"),
  });
  await waitFor(() => expect(screen.queryByText("Old case log")).toBeNull());
  expect(screen.getByText("New case log")).toBeDefined();
});
