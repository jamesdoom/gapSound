// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AttackLinks } from "../src/components/attack-links";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("loads only when opened, requires confirmation and preserves a failed mapping draft", async () => {
  const targetId = "CVE-2099-99999",
    token = "a".repeat(64);
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => ({
    ok: !init,
    json: async () =>
      init
        ? { error: "Research changed. Your mapping draft was preserved." }
        : { sourceToken: token, items: [] },
  }));
  vi.stubGlobal("fetch", fetcher);
  const { container } = render(
    <AttackLinks targetKind="cve" targetId={targetId} />,
  );
  expect(fetcher).not.toHaveBeenCalled();
  const details = container.querySelector("details")!;
  details.open = true;
  fireEvent(details, new Event("toggle"));
  await screen.findByText("No saved ATT&CK links.");
  fireEvent.change(
    screen.getByRole("textbox", { name: "ATT&CK identifier for " + targetId }),
    { target: { value: "T1059.001" } },
  );
  const rationale = screen.getByRole("textbox", {
    name: "Mapping rationale for " + targetId,
  });
  fireEvent.change(rationale, {
    target: { value: "My unfinished hypothesis" },
  });
  const save = screen.getByRole("button", {
    name: "Save ATT&CK research link",
  }) as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  fireEvent.click(
    screen.getByRole("checkbox", {
      name: "I reviewed this identifier and rationale and confirm saving this assessment.",
    }),
  );
  expect(save.disabled).toBe(false);
  fireEvent.click(save);
  expect((await screen.findByRole("alert")).textContent).toContain(
    "draft was preserved",
  );
  expect((rationale as HTMLTextAreaElement).value).toBe(
    "My unfinished hypothesis",
  );
  const post = fetcher.mock.calls.find(([, init]) => init?.method === "POST")!;
  expect(JSON.parse(post[1]!.body as string)).toMatchObject({
    targetKind: "cve",
    targetId,
    sourceToken: token,
    confirmed: true,
    assessment: "hypothesis",
  });
  fireEvent.change(rationale, { target: { value: "Revised hypothesis" } });
  await waitFor(() => expect(save.disabled).toBe(true));
});
