// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import { DefensiveLearningPanel } from "../src/components/defensive-learning-panel";
const id = crypto.randomUUID();
const metadata = {
  sources: {
    kind: "soc-case",
    items: [{ id, title: "Frozen authored source" }],
    pagination: { page: 1, totalPages: 2, total: 21 },
  },
  decks: { items: [], pagination: { page: 1, totalPages: 1, total: 0 } },
  connections: { items: [], pagination: { page: 1, totalPages: 1, total: 0 } },
};
const props = {
  onNotebook: () => {},
  onTraining: () => {},
  onRecall: () => {},
};
const snapshot = (body: {
  draft: { title: string; body: string; tags: string };
}) => ({
  version: 1,
  engine: "reviewed-defensive-study-v1",
  source: {
    kind: "soc-case",
    id,
    title: "Frozen authored source",
    version: "scenario v1",
    assessment: "authored-key",
    fingerprint: "0".repeat(64),
  },
  target: { kind: "notebook", ...body.draft },
  notice: "Only reviewed study content and metadata are copied.",
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
async function fill() {
  fireEvent.click(
    screen.getByRole("button", {
      name: "Load defensive sources and connections",
    }),
  );
  await screen.findByRole("button", { name: "Select defensive source " + id });
  fireEvent.click(
    screen.getByRole("button", { name: "Select defensive source " + id }),
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Study title" }), {
    target: { value: "Authored title" },
  });
  fireEvent.change(
    screen.getByRole("textbox", { name: "Authored study note" }),
    { target: { value: "Authored body" } },
  );
}
it("requires renewed review and preserves authored drafts across paging and identical uncertain retries", async () => {
  const writes: Record<string, unknown>[] = [];
  let uncertain = true;
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
    if (!init?.body) return { ok: true, json: async () => metadata };
    const body = JSON.parse(init.body as string);
    writes.push(body);
    if (body.action === "preview")
      return {
        ok: true,
        json: async () => ({
          snapshot: snapshot(body),
          previewHash: "a".repeat(64),
        }),
      };
    if (uncertain) throw Error("Uncertain study save");
    return { ok: true, json: async () => ({ id: body.id }) };
  });
  vi.stubGlobal("fetch", fetcher);
  render(<DefensiveLearningPanel {...props} />);
  expect(fetcher).not.toHaveBeenCalled();
  await fill();
  fireEvent.click(
    screen.getByRole("button", { name: "Next defensive sources" }),
  );
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  expect(
    screen.getByRole("textbox", { name: "Authored study note" }),
  ).toHaveProperty("value", "Authored body");
  fireEvent.click(
    screen.getByRole("button", { name: "Preview reviewed study connection" }),
  );
  await screen.findByRole("region", { name: "Exact defensive study preview" });
  const save = screen.getByRole("button", {
    name: "Create reviewed study record and provenance",
  });
  expect(save).toHaveProperty("disabled", true);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.change(screen.getByRole("textbox", { name: "Study title" }), {
    target: { value: "Changed title" },
  });
  expect(
    screen.queryByRole("region", { name: "Exact defensive study preview" }),
  ).toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: "Preview reviewed study connection" }),
  );
  await screen.findByRole("checkbox");
  expect(screen.getByRole("checkbox")).toHaveProperty("checked", false);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(
    screen.getByRole("button", {
      name: "Create reviewed study record and provenance",
    }),
  );
  await screen.findByText("Uncertain study save");
  uncertain = false;
  fireEvent.click(
    screen.getByRole("button", {
      name: "Create reviewed study record and provenance",
    }),
  );
  await screen.findByText(/Study record and immutable provenance saved/);
  const saves = writes.filter((w) => w.action === "save");
  expect(saves).toHaveLength(2);
  expect(saves[0]).toEqual(saves[1]);
  expect(screen.getByRole("textbox", { name: "Study title" })).toHaveProperty(
    "value",
    "Changed title",
  );
});
it("aborts and ignores a late preview after editing without clobbering the latest draft", async () => {
  let resolve!: (v: unknown) => void;
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) =>
    init?.body
      ? new Promise((r) => {
          resolve = r;
        })
      : { ok: true, json: async () => metadata },
  );
  vi.stubGlobal("fetch", fetcher);
  render(<DefensiveLearningPanel {...props} />);
  await fill();
  fireEvent.click(
    screen.getByRole("button", { name: "Preview reviewed study connection" }),
  );
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  fireEvent.change(
    screen.getByRole("textbox", { name: "Authored study note" }),
    { target: { value: "Newer manual content" } },
  );
  resolve({
    ok: true,
    json: async () => ({
      snapshot: snapshot({ draft: { title: "Old", body: "Old", tags: "" } }),
      previewHash: "a".repeat(64),
    }),
  });
  await waitFor(() =>
    expect(
      screen.queryByRole("region", { name: "Exact defensive study preview" }),
    ).toBeNull(),
  );
  expect(
    screen.getByRole("textbox", { name: "Authored study note" }),
  ).toHaveProperty("value", "Newer manual content");
  expect(
    (fetcher.mock.calls[1] as [string, RequestInit])[1].signal?.aborted,
  ).toBe(true);
});
