"use client";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { RecallDocument, RecallRecord } from "@/lib/recall";
import type { listRecall, readRecall, exportRecall } from "@/services/recall";
import { safeUrl } from "@/lib/security";
import { SafeMarkdown } from "./safe-markdown";
import { RecallReviewPanel } from "./recall-review-panel";
import { QuestionDraftPanel } from "./question-draft-panel";
import { DraftOrigin } from "./draft-origin";
import { QuizPanel } from "./quiz-panel";
type Kind = "deck" | "card";
const fresh = (kind: Kind) => ({
  id: crypto.randomUUID(),
  revision: 0,
  title: "",
  description: "",
  prompt: "",
  answer: "",
  explanation: "",
  tags: "",
  provenance: "",
  kind,
});
function Content({ record }: { record: RecallRecord }) {
  const d = record.document;
  return d.kind === "deck" ? (
    <>
      <strong>{d.title}</strong>
      <SafeMarkdown body={d.description} />
    </>
  ) : (
    <>
      <SafeMarkdown body={d.prompt} />
      <details>
        <summary>Reveal authored answer and explanation</summary>
        <SafeMarkdown body={d.answer} />
        <SafeMarkdown body={d.explanation} />
      </details>
      <p>
        Tags: {d.tags.join(", ") || "None"}. Provenance is user-entered, not
        independently verified.
      </p>
      <ul>
        {d.provenance.map((url, i) => (
          <li key={i}>
            {safeUrl(url) ? (
              <a href={safeUrl(url)!} target="_blank" rel="noopener noreferrer">
                Reference {i + 1}: {url}
              </a>
            ) : (
              "Unsafe stored reference omitted"
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
export const RecallPanel = memo(function RecallPanel() {
  const [deck, setDeck] = useState<RecallRecord>(),
    [cardDirty, setCardDirty] = useState(false);
  const [draftDirty, setDraftDirty] = useState(false),
    [cardsReload, setCardsReload] = useState(0);
  const draftSaved = useCallback(() => setCardsReload((n) => n + 1), []);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const contextGeneration = useRef(0),
    alive = useRef(true);
  const invalidateContext = useCallback(() => {
    contextGeneration.current++;
  }, []);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      invalidateContext();
    };
  }, [invalidateContext]);
  const open = useCallback(
    (r: RecallRecord) => {
      invalidateContext();
      setDeck(r);
      setCardDirty(false);
      setDraftDirty(false);
      setError("");
    },
    [invalidateContext],
  );
  async function reload() {
    const ticket = ++contextGeneration.current;
    try {
      const response = await fetch("/api/recall?id=" + deck!.id);
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (!alive.current || ticket !== contextGeneration.current) return;
      setDeck(value.record);
      setError("");
    } catch (e) {
      if (alive.current && ticket === contextGeneration.current)
        setError(e instanceof Error ? e.message : "Deck context unavailable");
    }
  }
  return (
    <section
      className="panel cve-panel spaced-review recall-authoring"
      aria-labelledby="recall-title"
    >
      <h2 id="recall-title" ref={heading} tabIndex={-1}>
        CyberRecall authoring
      </h2>
      <p>
        Manual local decks and flashcards. Prompts, answers and explanations are
        your authored content. Spaced repetition uses explicit self-ratings;
        quizzes separate authored-key multiple-choice scores from written
        self-assessment. No mastery or automatic free-text grading is claimed.
        Nothing is sent to AI.
      </p>
      <p>
        Saved versions and archived records are retained in unencrypted local
        backups. Leaving this module discards unsaved drafts.
      </p>
      {error && <p role="alert">{error}</p>}
      <QuizPanel />
      <RecallReviewPanel
        deckId={deck?.id}
        deckRevision={deck?.revision}
        archived={!!deck?.archivedAt}
      />
      <Collection
        kind="deck"
        onOpen={open}
        locked={!!deck}
        blockOpen={cardDirty || draftDirty}
      />
      {deck && (
        <section aria-labelledby="recall-deck-title">
          <h3 id="recall-deck-title">
            Selected deck:{" "}
            {deck.document.kind === "deck" ? deck.document.title : "Unknown"}
          </h3>
          <p>
            Deck context version {deck.revision}
            {deck.archivedAt ? " · Archived; cards are read-only" : ""}.
          </p>
          <div className="input-row">
            <button
              onClick={() => {
                invalidateContext();
                setDeck(undefined);
                setCardDirty(false);
                setDraftDirty(false);
                heading.current?.focus();
              }}
            >
              Close deck and discard card drafts
            </button>
            <button onClick={() => void reload()}>
              Reload deck context and acknowledge its latest version
            </button>
          </div>
          <p>
            Reloading deck context preserves card drafts and acknowledges the
            new parent version. It does not replace a stale card revision. Close
            this deck before editing or restoring the deck itself.
          </p>
          <Collection
            key={deck.id}
            kind="card"
            parent={deck}
            onDirty={setCardDirty}
            reloadKey={cardsReload}
          />
          <QuestionDraftPanel
            key={deck.id + "-draft"}
            deckId={deck.id}
            deckRevision={deck.revision}
            archived={!!deck.archivedAt}
            onDirty={setDraftDirty}
            onSaved={draftSaved}
          />
          <RecallExport key={deck.id} deckId={deck.id} />
        </section>
      )}
    </section>
  );
});
const Collection = memo(function Collection({
  kind,
  parent,
  onOpen,
  onDirty,
  locked = false,
  blockOpen = false,
  reloadKey = 0,
}: {
  kind: Kind;
  parent?: RecallRecord;
  onOpen?: (r: RecallRecord) => void;
  onDirty?: (d: boolean) => void;
  locked?: boolean;
  blockOpen?: boolean;
  reloadKey?: number;
}) {
  const [data, setData] = useState<Awaited<ReturnType<typeof listRecall>>>(),
    [history, setHistory] = useState<Awaited<ReturnType<typeof readRecall>>>();
  const [draft, setDraft] = useState(() => fresh(kind)),
    [dirty, setDirty] = useState(false),
    [query, setQuery] = useState(""),
    [tag, setTag] = useState(""),
    [state, setState] = useState("active"),
    [page, setPage] = useState(1),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const alive = useRef(true),
    generation = useRef(0),
    historyGeneration = useRef(0),
    heading = useRef<HTMLHeadingElement>(null);
  const invalidate = useCallback(() => {
    generation.current++;
    historyGeneration.current++;
  }, []);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      invalidate();
    };
  }, [invalidate]);
  useEffect(() => {
    onDirty?.(dirty);
  }, [dirty, onDirty]);
  const load = useCallback(async () => {
    const ticket = ++generation.current;
    try {
      const response = await fetch(
        "/api/recall?" +
          new URLSearchParams({
            kind,
            ...(parent ? { deckId: parent.id } : {}),
            q: query,
            tag,
            state,
            page: String(page),
          }),
      );
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (alive.current && ticket === generation.current) setData(value);
    } catch (e) {
      if (alive.current && ticket === generation.current)
        setError(
          e instanceof Error
            ? e.message
            : "Records unavailable; drafts preserved",
        );
    }
  }, [kind, parent, query, tag, state, page]);
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => {
      clearTimeout(timer);
      invalidate();
    };
  }, [load, invalidate, reloadKey]);
  function edit(r: RecallRecord) {
    const d = r.document;
    setDraft({
      ...fresh(kind),
      id: r.id,
      revision: r.revision,
      ...(d.kind === "deck"
        ? { title: d.title, description: d.description }
        : {
            prompt: d.prompt,
            answer: d.answer,
            explanation: d.explanation,
            tags: d.tags.join(", "),
            provenance: d.provenance.join("\n"),
          }),
    });
    setDirty(false);
    setError("");
    heading.current?.focus();
  }
  async function read(id: string, historyPage = 1, reload = false) {
    const ticket = ++historyGeneration.current;
    setPending(true);
    setError("");
    try {
      const response = await fetch(
        "/api/recall?" + new URLSearchParams({ id, page: String(historyPage) }),
      );
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (alive.current && ticket === historyGeneration.current) {
        setHistory(value);
        if (reload) {
          edit(value.record);
          setMessage("Latest record loaded. Previous editor draft discarded.");
        }
      }
    } catch (e) {
      if (alive.current && ticket === historyGeneration.current)
        setError(
          e instanceof Error
            ? e.message
            : "History unavailable; draft preserved",
        );
    } finally {
      if (alive.current) setPending(false);
    }
  }
  async function mutate(
    action: "save" | "archive" | "restore",
    row?: RecallRecord,
  ) {
    setPending(true);
    setError("");
    setMessage("");
    try {
      const document: RecallDocument =
        kind === "deck"
          ? { kind, title: draft.title, description: draft.description }
          : {
              kind,
              prompt: draft.prompt,
              answer: draft.answer,
              explanation: draft.explanation,
              tags: draft.tags
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
              provenance: draft.provenance
                .split("\n")
                .map((s) => s.trim())
                .filter(Boolean),
            };
      const body = {
        action:
          action === "save" ? (draft.revision ? "edit" : "create") : action,
        id: row?.id ?? draft.id,
        deckId: parent?.id ?? null,
        deckRevision: parent?.revision ?? null,
        ...(action === "save"
          ? {
              document,
              ...(draft.revision ? { revision: draft.revision } : {}),
            }
          : { revision: row!.revision }),
      };
      const response = await fetch("/api/recall", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (!alive.current) return;
      if (action === "save") {
        setDraft(fresh(kind));
        setDirty(false);
      }
      await load();
      if (alive.current) {
        setMessage(
          action === "save"
            ? "Content saved locally. Prior versions are retained."
            : "Archive state saved. Content and history are retained.",
        );
        heading.current?.focus();
      }
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof Error ? e.message : "Save failed. Draft preserved.",
        );
    } finally {
      if (alive.current) setPending(false);
    }
  }
  const readonly = locked || !!parent?.archivedAt;
  return (
    <section aria-labelledby={`recall-${kind}-heading`}>
      <h3 id={`recall-${kind}-heading`} ref={heading} tabIndex={-1}>
        {kind === "deck" ? "Deck library" : "Flashcard library"}
      </h3>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void mutate("save");
        }}
      >
        <p>
          {draft.revision ? `Editing version ${draft.revision}` : `New ${kind}`}{" "}
          · Fields use limited Markdown where shown; HTML and images remain
          inert.
        </p>
        {kind === "deck" ? (
          <>
            <label>
              Deck title
              <input
                required
                maxLength={200}
                value={draft.title}
                disabled={pending || readonly}
                onChange={(e) => {
                  setDraft((d) => ({ ...d, title: e.target.value }));
                  setDirty(true);
                }}
              />
            </label>
            <label>
              Deck description
              <textarea
                maxLength={2000}
                value={draft.description}
                disabled={pending || readonly}
                onChange={(e) => {
                  setDraft((d) => ({ ...d, description: e.target.value }));
                  setDirty(true);
                }}
              />
            </label>
          </>
        ) : (
          <>
            {(
              [
                ["prompt", "Card prompt"],
                ["answer", "Card answer"],
                ["explanation", "Card explanation"],
              ] as const
            ).map(([key, label]) => (
              <label key={key}>
                {label}
                <textarea
                  required={key !== "explanation"}
                  rows={3}
                  maxLength={4000}
                  value={draft[key]}
                  disabled={pending || readonly}
                  onChange={(e) => {
                    setDraft((d) => ({ ...d, [key]: e.target.value }));
                    setDirty(true);
                  }}
                />
              </label>
            ))}
            <label>
              Card topic tags (comma-separated)
              <input
                maxLength={409}
                value={draft.tags}
                disabled={pending || readonly}
                onChange={(e) => {
                  setDraft((d) => ({ ...d, tags: e.target.value }));
                  setDirty(true);
                }}
              />
            </label>
            <label>
              Card provenance HTTPS links (one per line)
              <textarea
                rows={3}
                maxLength={5004}
                value={draft.provenance}
                disabled={pending || readonly}
                onChange={(e) => {
                  setDraft((d) => ({ ...d, provenance: e.target.value }));
                  setDirty(true);
                }}
              />
            </label>
            <p>
              Up to ten distinct 40-character tags (letters, numbers, spaces, .
              _ + # / -), and five distinct 1,000-character HTTPS links.
              References are not fetched or verified.
            </p>
          </>
        )}
        <div className="input-row">
          <button disabled={pending || readonly}>Save {kind}</button>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setDraft(fresh(kind));
              setDirty(false);
              setError("");
              heading.current?.focus();
            }}
          >
            Discard {kind} draft and start new
          </button>
          {draft.revision > 0 && (
            <button
              type="button"
              disabled={pending}
              onClick={() => void read(draft.id, 1, true)}
            >
              Discard draft and load latest {kind}
            </button>
          )}
        </div>
      </form>
      <div className="input-row">
        <label>
          Search {kind} content
          <input
            maxLength={200}
            value={query}
            disabled={pending}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </label>
        {kind === "card" && (
          <label>
            Filter exact card tag
            <input
              maxLength={40}
              value={tag}
              disabled={pending}
              onChange={(e) => {
                setTag(e.target.value);
                setPage(1);
              }}
            />
          </label>
        )}
        <label>
          {kind} archive filter
          <select
            value={state}
            disabled={pending}
            onChange={(e) => {
              setState(e.target.value);
              setPage(1);
            }}
          >
            <option value="active">Active</option>
            <option value="archived">Archived</option>
            <option value="all">All</option>
          </select>
        </label>
        <button disabled={pending} onClick={() => void load()}>
          Reload {kind} list
        </button>
      </div>
      {!data ? (
        <p role="status">Loading {kind} records…</p>
      ) : (
        <>
          <p>
            {data.total} matching {kind} records
          </p>
          <ol>
            {data.items.map((r) => (
              <li key={r.id}>
                <Content record={r} />
                <p>
                  Version {r.revision} · {r.archivedAt ? "Archived" : "Active"}{" "}
                  · Updated {new Date(r.updatedAt).toLocaleString()}
                </p>
                <div className="input-row">
                  <button
                    disabled={pending || dirty || readonly || !!r.archivedAt}
                    onClick={() => edit(r)}
                  >
                    Edit {kind}{" "}
                    {r.document.kind === "deck"
                      ? r.document.title
                      : r.document.prompt.slice(0, 80)}
                  </button>
                  <button
                    disabled={pending || dirty || readonly}
                    onClick={() =>
                      void mutate(r.archivedAt ? "restore" : "archive", r)
                    }
                  >
                    {r.archivedAt ? "Restore" : "Archive"} {kind}{" "}
                    {r.document.kind === "deck"
                      ? r.document.title
                      : r.document.prompt.slice(0, 80)}
                  </button>
                  <button disabled={pending} onClick={() => void read(r.id)}>
                    History for {kind} {r.id}
                  </button>
                  {onOpen && (
                    <button
                      disabled={pending || dirty || blockOpen}
                      onClick={() => onOpen(r)}
                    >
                      Open deck{" "}
                      {r.document.kind === "deck" ? r.document.title : r.id}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ol>
          <nav className="pagination" aria-label={`${kind} pages`}>
            <button
              disabled={pending || data.page <= 1}
              onClick={() => setPage(data.page - 1)}
            >
              Previous {kind} records
            </button>
            <span>
              Page {data.page} of {data.totalPages}
            </span>
            <button
              disabled={pending || data.page >= data.totalPages}
              onClick={() => setPage(data.page + 1)}
            >
              Next {kind} records
            </button>
          </nav>
        </>
      )}
      {history && (
        <details open>
          <summary>
            {kind} version history for {history.record.id}
          </summary>
          {history.origin && (
            <DraftOrigin origin={history.origin} cardId={history.record.id} />
          )}
          {history.history.map((v) => (
            <details key={v.seq}>
              <summary>
                Version {v.record.revision} ·{" "}
                {v.record.archivedAt ? "Archived" : "Active"} ·{" "}
                {new Date(v.record.updatedAt).toLocaleString()}
              </summary>
              <Content record={v.record} />
            </details>
          ))}
          <nav className="pagination" aria-label={`${kind} history pages`}>
            <button
              disabled={pending || history.page <= 1}
              onClick={() => void read(history.record.id, history.page - 1)}
            >
              Previous {kind} versions
            </button>
            <span>
              Page {history.page} of {history.totalPages}
            </span>
            <button
              disabled={pending || history.page >= history.totalPages}
              onClick={() => void read(history.record.id, history.page + 1)}
            >
              Next {kind} versions
            </button>
          </nav>
        </details>
      )}
    </section>
  );
});
function RecallExport({ deckId }: { deckId: string }) {
  const [next, setNext] = useState<string | null>(null),
    [pending, setPending] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function download(cursor?: string) {
    setPending(true);
    setError("");
    try {
      const response = await fetch(
        "/api/recall?" +
          new URLSearchParams({
            export: "1",
            deckId,
            ...(cursor ? { cursor } : {}),
          }),
      );
      const value: Awaited<ReturnType<typeof exportRecall>> & {
        error?: string;
      } = await response.json();
      if (!response.ok) throw Error(value.error);
      if (!alive.current) return;
      const url = URL.createObjectURL(
          new Blob([JSON.stringify(value)], {
            type: "application/json",
          }),
        ),
        a = document.createElement("a");
      a.href = url;
      a.download = `gapsound-cyberrecall-${deckId}-${value.watermark}-${cursor ? "continued" : "start"}.json`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNext(value.nextCursor);
      setMessage(
        `Export page downloaded at watermark ${value.watermark}. ${value.nextCursor ? "More pages remain; download the next page." : "Export complete. Keep all downloaded pages private."}`,
      );
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof Error
            ? e.message
            : "Export unavailable; cursor preserved",
        );
    } finally {
      if (alive.current) setPending(false);
    }
  }
  return (
    <section aria-labelledby="recall-export-title">
      <h4 id="recall-export-title">Private deck export</h4>
      <p>
        Includes this deck and all its cards, including archived records and
        answers, as of a fixed saved-version watermark. Filters and unsaved
        drafts are excluded. Up to twenty cards per JSON page, fewer when
        original source receipts need space; at most 512 KiB. Format v2 includes
        immutable draft origins and applicable captured notices. Download every
        page for the complete set. This is not a backup or an import file; prior
        content versions remain in database backups.
      </p>
      <div className="input-row">
        <button disabled={pending} onClick={() => void download()}>
          Start deck JSON export
        </button>
        <button
          disabled={pending || !next}
          onClick={() => void download(next!)}
        >
          Download next deck export page
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
