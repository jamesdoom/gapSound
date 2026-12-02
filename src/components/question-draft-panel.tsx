"use client";
import { memo, useEffect, useRef, useState } from "react";
import type {
  prepareQuestionDraft,
  listDraftSources,
} from "@/services/question-drafts";
import type { DraftSelection } from "@/lib/question-drafts";
import { SafeMarkdown } from "./safe-markdown";
import { PublisherNotices } from "./publisher-notices";
type Preview = Awaited<ReturnType<typeof prepareQuestionDraft>>;
const initial = (): DraftSelection => ({
  kind: "cve",
  id: null,
  topic: "",
  field: "primary",
  start: 0,
  length: 1000,
  template: "source-question",
  cloze: "",
});
const labels = {
  cve: "Stored CVE record",
  cisa: "Stored CISA KEV entry",
  note: "Notebook excerpt",
  objective: "Completed objective",
  session: "Completed study session",
  review: "Completed manual review",
  topic: "User-selected topic",
};
export const QuestionDraftPanel = memo(function QuestionDraftPanel({
  deckId,
  deckRevision,
  archived,
  onDirty,
  onSaved,
}: {
  deckId: string;
  deckRevision: number;
  archived: boolean;
  onDirty: (dirty: boolean) => void;
  onSaved: () => void;
}) {
  const [selection, setSelection] = useState(initial),
    [query, setQuery] = useState(""),
    [choices, setChoices] =
      useState<Awaited<ReturnType<typeof listDraftSources>>>(),
    [preview, setPreview] = useState<Preview>(),
    [fields, setFields] = useState({
      prompt: "",
      answer: "",
      explanation: "",
      tags: "",
      provenance: "",
    }),
    [reviewed, setReviewed] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [saveId, setSaveId] = useState(() => crypto.randomUUID());
  const alive = useRef(true),
    heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    onDirty(!!preview);
  }, [preview, onDirty]);
  function reset() {
    setPreview(undefined);
    setReviewed(false);
    setFields({
      prompt: "",
      answer: "",
      explanation: "",
      tags: "",
      provenance: "",
    });
    setError("");
    setSaveId(crypto.randomUUID());
    heading.current?.focus();
  }
  async function find(page = 1) {
    setPending(true);
    setError("");
    try {
      const response = await fetch(
        "/api/question-drafts?" +
          new URLSearchParams({
            kind: selection.kind,
            q: query,
            page: String(page),
          }),
      );
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (alive.current) setChoices(value);
    } catch (e) {
      if (alive.current)
        setError(e instanceof Error ? e.message : "Source choices unavailable");
    } finally {
      if (alive.current) setPending(false);
    }
  }
  async function build() {
    setPending(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/question-drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "preview", selection }),
      });
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (!alive.current) return;
      setPreview(value);
      setFields({
        ...value.proposed,
        tags: value.proposed.tags.join(", "),
        provenance: value.proposed.provenance.join("\n"),
      });
      setReviewed(false);
      setSaveId(crypto.randomUUID());
      setMessage("Non-AI draft prepared. Review and correct it before saving.");
      heading.current?.focus();
    } catch (e) {
      if (alive.current)
        setError(
          (e instanceof Error ? e.message : "Preview failed") +
            " Existing edits are preserved.",
        );
    } finally {
      if (alive.current) setPending(false);
    }
  }
  async function save() {
    if (!preview) return;
    setPending(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/question-drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          id: saveId,
          deckId,
          deckRevision,
          selection: preview.selection,
          previewToken: preview.previewToken,
          document: {
            kind: "card",
            prompt: fields.prompt,
            answer: fields.answer,
            explanation: fields.explanation,
            tags: fields.tags
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
            provenance: fields.provenance
              .split("\n")
              .map((s) => s.trim())
              .filter(Boolean),
          },
          reviewed,
        }),
      });
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (!alive.current) return;
      reset();
      setMessage(
        "Reviewed draft saved as a flashcard with its original source receipt. No review was completed or study time added.",
      );
      onSaved();
    } catch (e) {
      if (alive.current)
        setError(
          (e instanceof Error ? e.message : "Save failed") +
            " Your edited card is preserved. Inspect saved cards before retrying uncertain work.",
        );
    } finally {
      if (alive.current) setPending(false);
    }
  }
  function change(key: keyof typeof fields, value: string) {
    setFields((f) => ({ ...f, [key]: value }));
    setReviewed(false);
  }
  return (
    <section className="panel cve-panel" aria-labelledby="question-draft-title">
      <h4 id="question-draft-title" ref={heading} tabIndex={-1}>
        Source-to-question drafts
      </h4>
      <p>
        Local deterministic templates, not AI. Select one source; no URL is
        fetched. Publisher-news articles are excluded. Topic/explanation
        templates leave unknown answers blank. Stored text and completion
        records are assertions to review, not independently verified facts or
        mastery.
      </p>
      <p>
        Previews and unsaved edits disappear when you close the deck or leave
        this module. Saving retains the selected excerpt, source
        identity/version/hash, original proposal and reviewed card in private
        backups and deck exports—even if you remove that excerpt from your
        answer. It does not retain the full notebook body.
      </p>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      <div className="stack">
        <label>
          Question source type
          <select
            disabled={pending || !!preview}
            value={selection.kind}
            onChange={(e) => {
              setSelection({
                ...initial(),
                kind: e.target.value as DraftSelection["kind"],
              });
              setChoices(undefined);
              setQuery("");
            }}
          >
            {Object.entries(labels).map(([value, label]) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {selection.kind === "topic" ? (
          <label>
            Question topic
            <input
              maxLength={200}
              value={selection.topic}
              disabled={pending || !!preview}
              onChange={(e) =>
                setSelection((s) => ({ ...s, topic: e.target.value }))
              }
            />
          </label>
        ) : (
          <>
            <label>
              Search local source metadata
              <input
                maxLength={200}
                value={query}
                disabled={pending || !!preview}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <button disabled={pending || !!preview} onClick={() => void find()}>
              Find local question sources
            </button>
            <label>
              Selected question source
              <select
                disabled={pending || !!preview}
                value={selection.id ?? ""}
                onChange={(e) =>
                  setSelection((s) => ({ ...s, id: e.target.value || null }))
                }
              >
                <option value="">Choose one local record</option>
                {selection.id &&
                  !choices?.items.some((r) => r.id === selection.id) && (
                    <option value={selection.id}>
                      Selected record {selection.id}
                    </option>
                  )}
                {choices?.items.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title} · {r.id}
                  </option>
                ))}
              </select>
            </label>
            {choices && (
              <div className="input-row">
                <button
                  disabled={pending || !!preview || choices.page <= 1}
                  onClick={() => void find(choices.page - 1)}
                >
                  Previous question sources
                </button>
                <span>
                  Page {choices.page} of {choices.totalPages}
                </span>
                <button
                  disabled={
                    pending || !!preview || choices.page >= choices.totalPages
                  }
                  onClick={() => void find(choices.page + 1)}
                >
                  Next question sources
                </button>
              </div>
            )}
          </>
        )}
        {selection.kind === "cisa" && (
          <label>
            CISA source field
            <select
              disabled={pending || !!preview}
              value={selection.field}
              onChange={(e) =>
                setSelection((s) => ({
                  ...s,
                  field: e.target.value as "primary" | "action",
                }))
              }
            >
              <option value="primary">Stored description</option>
              <option value="action">Stored required action</option>
            </select>
          </label>
        )}
        {selection.kind !== "topic" && (
          <>
            <label>
              Excerpt start (Unicode characters, zero-based)
              <input
                type="number"
                min={0}
                max={20000}
                value={selection.start}
                disabled={pending || !!preview}
                onChange={(e) =>
                  setSelection((s) => ({ ...s, start: Number(e.target.value) }))
                }
              />
            </label>
            <label>
              Excerpt length (Unicode characters)
              <input
                type="number"
                min={1}
                max={2000}
                value={selection.length}
                disabled={pending || !!preview}
                onChange={(e) =>
                  setSelection((s) => ({
                    ...s,
                    length: Number(e.target.value),
                  }))
                }
              />
            </label>
            <p>
              At most 2,000 selected characters and 6,000 UTF-8 bytes. A
              shortened selection is labeled in the preview. Notebook search
              lists titles only; only your explicitly selected excerpt is
              previewed.
            </p>
          </>
        )}
        <label>
          Question template
          <select
            disabled={pending || !!preview}
            value={selection.template}
            onChange={(e) =>
              setSelection((s) => ({
                ...s,
                template: e.target.value as DraftSelection["template"],
              }))
            }
          >
            <option value="source-question">
              Quote selected record (topic answer remains blank)
            </option>
            <option value="cloze" disabled={selection.kind === "topic"}>
              Exact-phrase cloze
            </option>
            <option value="outline">
              Explanation outline (answer required)
            </option>
          </select>
        </label>
        {selection.template === "cloze" && (
          <label>
            Exact phrase to hide (appears once in excerpt)
            <input
              maxLength={200}
              value={selection.cloze}
              disabled={pending || !!preview}
              onChange={(e) =>
                setSelection((s) => ({ ...s, cloze: e.target.value }))
              }
            />
          </label>
        )}
        <div className="input-row">
          <button disabled={pending || archived} onClick={() => void build()}>
            {preview
              ? "Discard edited question and rebuild selected source"
              : "Preview non-AI question draft"}
          </button>
          {preview && (
            <button disabled={pending} onClick={reset}>
              Discard question draft and change source
            </button>
          )}
        </div>
      </div>
      {preview && (
        <>
          <h4>Selected source and proposed card</h4>
          <p>
            {preview.source.title} · {preview.source.version}. Fingerprint{" "}
            {preview.source.fingerprint}. Template {preview.selection.template};
            engine {preview.engine}.
          </p>
          <p>
            Excerpt characters {preview.source.start}–{preview.source.end} of{" "}
            {preview.source.totalCharacters}
            {preview.source.clipped
              ? ". Selection shortened by the byte limit or source boundary."
              : "."}{" "}
            Source text is retained locally, not a live freshness guarantee.
          </p>
          <SafeMarkdown
            body={preview.source.text || "No source answer supplied."}
          />
          {preview.source.reference && (
            <a
              href={preview.source.reference}
              target="_blank"
              rel="noopener noreferrer"
            >
              Selected source reference
            </a>
          )}
          {preview.source.notices && (
            <PublisherNotices
              bundle={preview.source.notices}
              label="Question draft source attribution and notices"
            />
          )}
          <details>
            <summary>Original deterministic proposal</summary>
            <SafeMarkdown body={preview.proposed.prompt} />
            <SafeMarkdown
              body={
                preview.proposed.answer || "Answer missing; author it below."
              }
            />
            <SafeMarkdown body={preview.proposed.explanation} />
          </details>
          {preview.missing.length > 0 && (
            <p>
              Original proposal missing fields: {preview.missing.join(" ")}{" "}
              Editing the answer below resolves the save requirement; it does
              not make this an automatic fact check.
            </p>
          )}
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            {(
              [
                ["prompt", "Draft question"],
                ["answer", "Draft answer"],
                ["explanation", "Draft explanation"],
              ] as const
            ).map(([key, label]) => (
              <label key={key}>
                {label}
                <textarea
                  rows={3}
                  maxLength={4000}
                  required={key !== "explanation"}
                  disabled={pending || archived}
                  value={fields[key]}
                  onChange={(e) => change(key, e.target.value)}
                />
              </label>
            ))}
            <label>
              Draft tags (comma-separated)
              <input
                maxLength={409}
                disabled={pending || archived}
                value={fields.tags}
                onChange={(e) => change("tags", e.target.value)}
              />
            </label>
            <label>
              Draft provenance links (one per line)
              <textarea
                maxLength={5004}
                disabled={pending || archived}
                value={fields.provenance}
                onChange={(e) => change("provenance", e.target.value)}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={reviewed}
                disabled={pending || archived}
                onChange={(e) => setReviewed(e.target.checked)}
              />
              I reviewed and corrected the question, answer and selected source
              context.
            </label>
            <button
              disabled={
                pending ||
                archived ||
                !reviewed ||
                !fields.prompt.trim() ||
                !fields.answer.trim()
              }
            >
              Save reviewed question as flashcard
            </button>
          </form>
        </>
      )}
    </section>
  );
});
