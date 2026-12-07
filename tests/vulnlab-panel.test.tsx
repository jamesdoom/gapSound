// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import { VulnLabPanel } from "../src/components/vulnlab-panel";
import { vulnLabCatalog } from "../src/lib/vulnlab-scenarios";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("preserves local selections and original revisions across uncertain retries and reloads until explicit saved-state adoption", async () => {
  const scenario = vulnLabCatalog()[0],
    id = crypto.randomUUID();
  let revision = 1,
    answers: Record<string, string> = {},
    mode = "uncertain";
  const writes: Record<string, unknown>[] = [];
  const data = () => ({
    catalog: [],
    activeId: id,
    view: {
      seq: 1,
      id,
      scenarioId: scenario.id,
      scenarioVersion: 1,
      revision,
      status: "active",
      createdAt: "2026-12-03T18:00:00.000Z",
      updatedAt: "2026-12-03T18:00:00.000Z",
      scenario: {
        ...scenario,
        questions: scenario.questions.map((q) => ({
          id: q.id,
          prompt: q.prompt,
          choices: q.choices.map((c) => ({ id: c.id, text: c.text })),
        })),
      },
      answers: { ...answers },
      result: null,
    },
    history: [],
    pagination: { page: 1, totalPages: 1, total: 1 },
  });
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options?.method === "POST") {
      const body = JSON.parse(options.body as string);
      writes.push(body);
      if (mode === "uncertain") throw Error("Uncertain response");
      if (mode === "stale")
        return {
          ok: false,
          json: async () => ({ error: "VulnLab progress changed" }),
        };
      revision++;
      answers = body.answers;
      return { ok: true, json: async () => ({ id }) };
    }
    return { ok: true, json: async () => data() };
  });
  vi.stubGlobal("fetch", fetcher);
  render(<VulnLabPanel />);
  const first = await screen.findByRole("radio", {
    name: scenario.questions[0].choices[0].text,
  });
  fireEvent.click(first);
  fireEvent.click(screen.getByRole("button", { name: "Save VulnLab answers" }));
  await screen.findByRole("alert");
  expect((first as HTMLInputElement).checked).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Save VulnLab answers" }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[0].id).toBe(writes[1].id);
  expect(writes[0].revision).toBe(1);
  revision = 2;
  answers = { boundary: "uuid" };
  fireEvent.click(screen.getByRole("button", { name: "Reload VulnLab cases" }));
  await screen.findByText(/Newer saved progress/);
  expect((first as HTMLInputElement).checked).toBe(true);
  mode = "stale";
  fireEvent.click(screen.getByRole("button", { name: "Save VulnLab answers" }));
  await screen.findByText("VulnLab progress changed");
  expect(writes.at(-1)?.revision).toBe(1);
  fireEvent.click(
    screen.getByRole("button", {
      name: "Discard local selections and use loaded saved VulnLab progress",
    }),
  );
  expect(
    (
      screen.getByRole("radio", {
        name: scenario.questions[0].choices[1].text,
      }) as HTMLInputElement
    ).checked,
  ).toBe(true);
  mode = "success";
  fireEvent.click(screen.getByRole("button", { name: "Save VulnLab answers" }));
  await screen.findByText(
    "VulnLab answers saved. The case can resume after restart.",
  );
  expect(writes.at(-1)?.revision).toBe(2);
  expect(writes.at(-1)?.id).not.toBe(writes[0].id);
});

it("renders code evidence literally without creating HTML, images or scripts", async () => {
  const scenario = structuredClone(vulnLabCatalog()[0]);
  const literal =
    '<img src=x onerror="window.vulnlabProbe=1"><script>window.vulnlabProbe=1</script>';
  scenario.evidence[0].text = literal;
  const id = crypto.randomUUID();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => ({
        catalog: [],
        activeId: id,
        view: {
          id,
          revision: 1,
          status: "active",
          scenarioVersion: 1,
          scenario,
          answers: {},
          result: null,
        },
        history: [],
        pagination: { page: 1, totalPages: 1, total: 1 },
      }),
    })),
  );
  const { container } = render(<VulnLabPanel />);
  expect(await screen.findByText(literal)).toBeTruthy();
  expect(container.querySelector("pre code")?.textContent).toBe(literal);
  expect(container.querySelector("img, script")).toBeNull();
});

it("retains unsaved selections and their revision through uncertain hint retries without duplicating the reveal", async () => {
  const scenario = vulnLabCatalog()[1],
    id = crypto.randomUUID();
  let count = 0,
    uncertain = true;
  const posts: { url: string; body: Record<string, unknown> }[] = [];
  const data = () => ({
    catalog: [],
    activeId: id,
    view: {
      id,
      revision: 1,
      status: "active",
      scenarioVersion: 2,
      scenario: {
        ...scenario,
        questions: scenario.questions.map((q) => ({
          ...q,
          choices: q.choices.map((c) => ({ id: c.id, text: c.text })),
        })),
      },
      answers: { boundary: "ownership" },
      result: null,
      hints: {
        total: 3,
        revealed: scenario
          .hints!.slice(0, count)
          .map((h, i) => ({
            ...h,
            tier: i + 1,
            createdAt: "2026-12-07T15:00:00.000Z",
          })),
      },
    },
    history: [],
    pagination: { page: 1, totalPages: 1, total: 1 },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        const body = JSON.parse(options.body as string);
        posts.push({ url, body });
        if (url.endsWith("/hints")) {
          count = Math.max(count, body.tier);
          if (uncertain) {
            uncertain = false;
            throw Error("Synthetic uncertain hint response");
          }
        }
        return { ok: true, json: async () => ({ id }) };
      }
      return { ok: true, json: async () => data() };
    }),
  );
  render(<VulnLabPanel />);
  const local = await screen.findByRole("radio", {
    name: scenario.questions[0].choices[1].text,
  });
  fireEvent.click(local);
  const reveal = screen.getByRole("button", {
    name: "Reveal next VulnLab hint",
  });
  fireEvent.click(reveal);
  await screen.findByText("Synthetic uncertain hint response");
  expect(local).toHaveProperty("checked", true);
  fireEvent.click(reveal);
  await screen.findByText(scenario.hints![0].text);
  expect(posts[0].body.id).toBe(posts[1].body.id);
  expect(posts[1].body.tier).toBe(1);
  expect(local).toHaveProperty("checked", true);
  expect(screen.queryByText(scenario.hints![1].text)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Save VulnLab answers" }));
  await waitFor(() => expect(posts).toHaveLength(3));
  expect(posts[2].url).toBe("/api/vulnlab");
  expect(posts[2].body.revision).toBe(1);
  expect(posts[2].body.answers).toEqual({ boundary: "uuid" });
});
