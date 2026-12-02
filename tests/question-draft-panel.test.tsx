// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import { QuestionDraftPanel } from "../src/components/question-draft-panel";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("requires a filled answer and renewed review after edits, while preserving edited fields after stale save or failed rebuild", async () => {
  const selection = {
    kind: "topic",
    id: null,
    topic: "Input validation",
    field: "primary",
    start: 0,
    length: 1000,
    template: "source-question",
    cloze: "",
  };
  const preview = {
    engine: "local-question-template-v1",
    selection,
    source: {
      kind: "topic",
      id: null,
      title: "Input validation",
      version: "User-selected topic",
      fingerprint: "f".repeat(64),
      text: "",
      totalCharacters: 0,
      start: 0,
      end: 0,
      clipped: false,
      reference: null,
      notices: null,
    },
    proposed: {
      kind: "card",
      prompt: "Explain input validation",
      answer: "",
      explanation: "Manual answer required",
      tags: ["topic"],
      provenance: [],
    },
    missing: ["Answer required"],
    previewToken: "a".repeat(64),
  };
  let built = false;
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    if (body.action === "preview" && !built) {
      built = true;
      return { ok: true, json: async () => preview };
    }
    return {
      ok: false,
      json: async () => ({ error: "Selected source or template changed" }),
    };
  });
  vi.stubGlobal("fetch", fetcher);
  render(
    <QuestionDraftPanel
      deckId={crypto.randomUUID()}
      deckRevision={1}
      archived={false}
      onDirty={vi.fn()}
      onSaved={vi.fn()}
    />,
  );
  fireEvent.change(
    screen.getByRole("combobox", { name: "Question source type" }),
    { target: { value: "topic" } },
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Question topic" }), {
    target: { value: "Input validation" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Preview non-AI question draft" }),
  );
  const answer = await screen.findByRole("textbox", { name: "Draft answer" });
  const save = screen.getByRole("button", {
    name: "Save reviewed question as flashcard",
  });
  expect((save as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(answer, { target: { value: "User-authored answer" } });
  const checkbox = screen.getByRole("checkbox");
  fireEvent.click(checkbox);
  expect((save as HTMLButtonElement).disabled).toBe(false);
  fireEvent.change(screen.getByRole("textbox", { name: "Draft explanation" }), {
    target: { value: "Edited explanation" },
  });
  expect((checkbox as HTMLInputElement).checked).toBe(false);
  fireEvent.click(checkbox);
  fireEvent.click(save);
  await screen.findByRole("alert");
  expect((answer as HTMLTextAreaElement).value).toBe("User-authored answer");
  const body = JSON.parse(
    String(
      fetcher.mock.calls.find(
        ([, init]) => JSON.parse(String(init?.body)).action === "save",
      )![1]!.body,
    ),
  );
  expect(body).toMatchObject({
    reviewed: true,
    previewToken: preview.previewToken,
    selection,
  });
  expect(body).not.toHaveProperty("source");
  fireEvent.click(
    screen.getByRole("button", {
      name: "Discard edited question and rebuild selected source",
    }),
  );
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Existing edits are preserved",
  );
  expect((answer as HTMLTextAreaElement).value).toBe("User-authored answer");
});
