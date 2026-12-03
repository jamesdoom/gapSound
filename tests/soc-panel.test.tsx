// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import { SocPanel } from "../src/components/soc-panel";
import { socCatalog } from "../src/lib/soc-scenarios";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("preserves local selections and original revisions across uncertain retries and reloads until explicit saved-state adoption", async () => {
  const scenario = socCatalog()[0],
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
          json: async () => ({ error: "SOC progress changed" }),
        };
      revision++;
      answers = body.answers;
      return { ok: true, json: async () => ({ id }) };
    }
    return { ok: true, json: async () => data() };
  });
  vi.stubGlobal("fetch", fetcher);
  render(<SocPanel />);
  const first = await screen.findByRole("radio", {
    name: scenario.questions[0].choices[0].text,
  });
  fireEvent.click(first);
  fireEvent.click(screen.getByRole("button", { name: "Save SOC answers" }));
  await screen.findByRole("alert");
  expect((first as HTMLInputElement).checked).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Save SOC answers" }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[0].id).toBe(writes[1].id);
  expect(writes[0].revision).toBe(1);
  revision = 2;
  answers = { conclusion: "theft" };
  fireEvent.click(screen.getByRole("button", { name: "Reload SOC cases" }));
  await screen.findByText(/Newer saved progress/);
  expect((first as HTMLInputElement).checked).toBe(true);
  mode = "stale";
  fireEvent.click(screen.getByRole("button", { name: "Save SOC answers" }));
  await screen.findByText("SOC progress changed");
  expect(writes.at(-1)?.revision).toBe(1);
  fireEvent.click(
    screen.getByRole("button", {
      name: "Discard local selections and use loaded saved SOC progress",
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
  fireEvent.click(screen.getByRole("button", { name: "Save SOC answers" }));
  await screen.findByText(
    "SOC answers saved. The case can resume after restart.",
  );
  expect(writes.at(-1)?.revision).toBe(2);
  expect(writes.at(-1)?.id).not.toBe(writes[0].id);
});

it("retains local answer selections and original save revision across uncertain progressive hint retries", async () => {
  const scenario = socCatalog()[2],
    id = crypto.randomUUID();
  let count = 0,
    uncertain = true;
  const posts: { url: string; body: Record<string, unknown> }[] = [];
  const data = () => ({
    catalog: [],
    activeId: id,
    view: {
      id,
      scenarioId: scenario.id,
      scenarioVersion: 1,
      revision: 1,
      status: "active",
      scenario: {
        ...scenario,
        questions: scenario.questions.map((q) => ({
          ...q,
          choices: q.choices.map((c) => ({ id: c.id, text: c.text })),
        })),
      },
      answers: {},
      result: null,
      hints: {
        total: 3,
        revealed: scenario.hints!.slice(0, count).map((h, i) => ({
          ...h,
          tier: i + 1,
          createdAt: "2026-12-03T22:00:00.000Z",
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
          if (uncertain) throw Error("Synthetic uncertain hint response");
          count = body.tier;
        }
        return { ok: true, json: async () => ({ id }) };
      }
      return { ok: true, json: async () => data() };
    }),
  );
  render(<SocPanel />);
  const radio = await screen.findByRole("radio", {
    name: scenario.questions[0].choices[1].text,
  });
  fireEvent.click(radio);
  const reveal = screen.getByRole("button", { name: "Reveal next SOC hint" });
  fireEvent.click(reveal);
  await screen.findByText("Synthetic uncertain hint response");
  uncertain = false;
  fireEvent.click(reveal);
  await screen.findByText(scenario.hints![0].text);
  expect(posts[0].body.id).toBe(posts[1].body.id);
  expect(radio).toHaveProperty("checked", true);
  expect(screen.queryByText(scenario.hints![1].text)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Save SOC answers" }));
  await waitFor(() => expect(posts).toHaveLength(3));
  expect(posts[2].url).toBe("/api/soc");
  expect(posts[2].body).toMatchObject({ revision: 1, answers: { join: "ip" } });
});
