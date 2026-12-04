// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import { PhishguardPanel } from "../src/components/phishguard-panel";
import { analyzePhishguard } from "../src/services/phishguard";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const confirm = () => screen.getByRole("checkbox");
const submit = () =>
  screen.getByRole("button", { name: "Analyze sanitized email locally" });
it("makes no automatic request, requires reviewed sanitization, keeps drafts on errors and clears temporary state explicitly", async () => {
  const fetcher = vi.fn().mockResolvedValue({
    ok: false,
    json: async () => ({ error: "Synthetic local failure" }),
  });
  vi.stubGlobal("fetch", fetcher);
  render(<PhishguardPanel />);
  expect(fetcher).not.toHaveBeenCalled();
  expect(submit()).toHaveProperty("disabled", true);
  const body = screen.getByRole("textbox", {
    name: "Sanitized email body (up to 12,000 characters)",
  });
  fireEvent.change(body, { target: { value: "A private synthetic review" } });
  expect(submit()).toHaveProperty("disabled", true);
  fireEvent.click(confirm());
  fireEvent.click(submit());
  await screen.findByText("Synthetic local failure");
  expect(body).toHaveProperty("value", "A private synthetic review");
  expect(fetcher).toHaveBeenCalledOnce();
  expect(fetcher.mock.calls[0][0]).toBe("/api/phishguard");
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({
    headers: "",
    body: "A private synthetic review",
    sanitized: true,
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Clear PhishGuard fields and result" }),
  );
  expect(body).toHaveProperty("value", "");
  expect(confirm()).toHaveProperty("checked", false);
  expect(screen.queryByRole("alert")).toBeNull();
});
it("fences late results after edits/clear/unmount and renews confirmation when content changes", async () => {
  let resolve!: (v: unknown) => void;
  const fetcher = vi.fn(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  vi.stubGlobal("fetch", fetcher);
  const view = render(<PhishguardPanel />);
  const body = screen.getByRole("textbox", {
    name: "Sanitized email body (up to 12,000 characters)",
  });
  fireEvent.change(body, { target: { value: "Verify your password now" } });
  fireEvent.click(confirm());
  fireEvent.click(submit());
  await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  fireEvent.change(body, { target: { value: "Different private input" } });
  expect(confirm()).toHaveProperty("checked", false);
  expect(
    (fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].signal
      ?.aborted,
  ).toBe(true);
  resolve({
    ok: true,
    json: async () =>
      analyzePhishguard({
        headers: "",
        body: "Verify your password now",
        sanitized: true,
      }),
  });
  await waitFor(() =>
    expect(
      screen.queryByRole("heading", { name: "Review indicators found" }),
    ).toBeNull(),
  );
  expect(body).toHaveProperty("value", "Different private input");
  fireEvent.click(confirm());
  fireEvent.click(submit());
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  fireEvent.click(
    screen.getByRole("button", { name: "Clear PhishGuard fields and result" }),
  );
  resolve({
    ok: true,
    json: async () =>
      analyzePhishguard({
        headers: "",
        body: "Verify your password now",
        sanitized: true,
      }),
  });
  await waitFor(() => expect(body).toHaveProperty("value", ""));
  expect(
    screen.queryByRole("heading", { name: "Review indicators found" }),
  ).toBeNull();
  fireEvent.change(body, { target: { value: "Third input" } });
  fireEvent.click(confirm());
  fireEvent.click(submit());
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
  view.unmount();
  expect(
    (fetcher.mock.calls[2] as unknown as [string, RequestInit])[1].signal
      ?.aborted,
  ).toBe(true);
  resolve({
    ok: true,
    json: async () =>
      analyzePhishguard({
        headers: "",
        body: "Verify your password now",
        sanitized: true,
      }),
  });
});
it("renders matched source text inertly and discards a shown result when the editor changes", async () => {
  const value = analyzePhishguard({
    headers: "",
    body: "Verify your password at https://other.example/<img src=x onerror=alert(1)>",
    sanitized: true,
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => value })),
  );
  render(<PhishguardPanel />);
  const body = screen.getByRole("textbox", {
    name: "Sanitized email body (up to 12,000 characters)",
  });
  fireEvent.change(body, { target: { value: "Synthetic text" } });
  fireEvent.click(confirm());
  fireEvent.click(submit());
  const resultHeading = await screen.findByRole("heading", {
    name: "Review indicators found",
  });
  await waitFor(() => expect(document.activeElement).toBe(resultHeading));
  expect(document.querySelectorAll("img,script,a[href]")).toHaveLength(0);
  fireEvent.change(body, { target: { value: "Changed text" } });
  expect(
    screen.queryByRole("heading", { name: "Review indicators found" }),
  ).toBeNull();
  expect(confirm()).toHaveProperty("checked", false);
});
