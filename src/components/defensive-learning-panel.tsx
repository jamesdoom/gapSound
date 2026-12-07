"use client";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { SafeMarkdown } from "./safe-markdown";
import {
  defensiveSourceLabels as sourceLabels,
  defensiveSnapshot,
  type DefensiveSelection,
  type DefensiveDraft,
} from "@/lib/defensive-learning";
import type {
  readDefensiveLearning,
  readDefensiveConnection,
} from "@/services/defensive-learning";
type Data = Awaited<ReturnType<typeof readDefensiveLearning>>;
type Connection = Awaited<ReturnType<typeof readDefensiveConnection>>;
type Preview = {
  snapshot: Connection["connection"]["snapshot"];
  previewHash: string;
};

export const DefensiveLearningPanel = memo(function DefensiveLearningPanel({
  onNotebook,
  onTraining,
  onRecall,
}: {
  onNotebook: () => void;
  onTraining: () => void;
  onRecall: () => void;
}) {
  const [data, setData] = useState<Data>(),
    [kind, setKind] = useState<DefensiveSelection["kind"]>("soc-case"),
    [selection, setSelection] = useState<
      (DefensiveSelection & { title: string }) | null
    >(null),
    [targetKind, setTargetKind] = useState<DefensiveDraft["kind"]>("notebook"),
    [title, setTitle] = useState(""),
    [body, setBody] = useState(""),
    [tags, setTags] = useState(""),
    [dueDay, setDueDay] = useState(""),
    [deck, setDeck] = useState<{
      id: string;
      revision: number;
      title: string;
    } | null>(null),
    [prompt, setPrompt] = useState(""),
    [answer, setAnswer] = useState(""),
    [explanation, setExplanation] = useState(""),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [preview, setPreview] = useState<Preview | null>(null),
    [reviewed, setReviewed] = useState(false),
    [inspection, setInspection] = useState<Connection | null>(null);
  const generation = useRef(0),
    alive = useRef(true),
    controller = useRef<AbortController | null>(null),
    receipt = useRef<{ key: string; id: string } | null>(null);
  const cancel = useCallback(() => {
    generation.current++;
    controller.current?.abort();
    controller.current = null;
  }, []);
  const dispose = useCallback(() => {
    alive.current = false;
    cancel();
  }, [cancel]);
  useEffect(() => {
    alive.current = true;
    return dispose;
  }, [dispose]);
  function edit() {
    cancel();
    setPending(false);
    setPreview(null);
    setReviewed(false);
    setError("");
    setMessage("");
  }
  async function run(
    url: string,
    payload: unknown | undefined,
    apply: (v: unknown) => void,
  ) {
    const token = ++generation.current;
    controller.current?.abort();
    const requestController = new AbortController();
    controller.current = requestController;
    setPending(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch(
        url,
        payload === undefined
          ? { signal: requestController.signal }
          : {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
              signal: requestController.signal,
            },
      );
      const value = await r.json();
      if (!r.ok) throw Error(value.error);
      if (alive.current && token === generation.current) apply(value);
    } catch (e) {
      if (alive.current && token === generation.current)
        setError(
          e instanceof Error
            ? e.message
            : "Study request failed. Your draft is preserved.",
        );
    } finally {
      if (alive.current && token === generation.current) {
        setPending(false);
        controller.current = null;
      }
    }
  }
  function load(page = 1, deckPage = 1, connectionPage = 1) {
    return run(
      "/api/defensive-learning?" +
        new URLSearchParams({
          kind,
          page: String(page),
          deckPage: String(deckPage),
          connectionPage: String(connectionPage),
        }),
      undefined,
      (v) => setData(v as Data),
    );
  }
  function draft(): DefensiveDraft {
    if (targetKind === "notebook")
      return { kind: "notebook", title, body, tags };
    if (targetKind === "review") return { kind: "review", title, dueDay };
    return {
      kind: "card",
      deckId: deck?.id ?? "",
      deckRevision: deck?.revision ?? 0,
      prompt,
      answer,
      explanation,
      tags: tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
    };
  }
  async function prepare() {
    if (!selection) return;
    setReviewed(false);
    await run(
      "/api/defensive-learning",
      {
        action: "preview",
        selection: { kind: selection.kind, id: selection.id },
        draft: draft(),
      },
      (raw) => {
        const v = raw as Preview;
        setPreview({
          snapshot: defensiveSnapshot.parse(v.snapshot),
          previewHash: v.previewHash,
        });
        setMessage(
          "Study preview ready. Review the exact authored content, destination and source metadata before creating it.",
        );
      },
    );
  }
  async function save() {
    if (!selection || !preview || !reviewed) return;
    const payload = {
      action: "save",
      selection: { kind: selection.kind, id: selection.id },
      draft: draft(),
      previewHash: preview.previewHash,
      reviewed: true,
    };
    const key = JSON.stringify(payload);
    if (!receipt.current || receipt.current.key !== key)
      receipt.current = { key, id: crypto.randomUUID() };
    await run(
      "/api/defensive-learning",
      { ...payload, id: receipt.current.id },
      (raw) => {
        const v = raw as { id: string };
        receipt.current = null;
        setPreview(null);
        setReviewed(false);
        setMessage(
          `Study record and immutable provenance saved as ${v.id}. Your authored fields are unchanged. Reload connections to inspect it.`,
        );
      },
    );
  }
  function inspect(id: string) {
    return run("/api/defensive-learning?id=" + id, undefined, (v) =>
      setInspection(v as Connection),
    );
  }
  function download() {
    if (!inspection) return;
    let url: string | undefined;
    try {
      const text = JSON.stringify(inspection);
      if (new TextEncoder().encode(text).length > 73728)
        throw Error("Connection export exceeds its byte bound.");
      url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const a = document.createElement("a");
      if (!/^[a-f0-9-]{36}$/i.test(inspection.connection.id))
        throw Error("Invalid connection ID.");
      a.download = `gapsound-defensive-study-${inspection.connection.id}.json`;
      a.href = url;
      a.click();
      setMessage(
        "Private study provenance JSON downloaded. Authored study content is included; original defensive source bodies are excluded.",
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Download unavailable. Saved records are preserved.",
      );
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }
  return (
    <section
      className="panel cve-panel defensive-learning-panel"
      aria-labelledby="defensive-learning-title"
    >
      <h2 id="defensive-learning-title">Learning connections</h2>
      <p>
        Create a reviewed notebook note, manual concept review or CyberRecall
        card from your defensive and static application/AI-security work. Select
        one saved source, write your own study content, then preview the exact
        copy and metadata provenance. No source email body, evidence text,
        answer key or analyst notes are copied automatically.
      </p>
      <p>
        Authored-choice results, analyst judgments, heuristic concerns and
        self-reported study ratings remain different evidence types. Creating a
        connection adds no grades, mastery, review rating, session or training
        minutes. Copies and immutable provenance remain in private unencrypted
        backups; editing the target does not rewrite the source or original
        connection.
      </p>
      <div className="stack">
        <button onClick={onNotebook}>Open Research Notebook</button>
        <button onClick={onTraining}>Open Daily Training</button>
        <button onClick={onRecall}>Open CyberRecall</button>
      </div>
      <section
        className="defensive-learning-step"
        aria-label="Choose a saved defensive source"
      >
        <h3>1. Choose a saved source</h3>
        <label>
          Defensive source type
          <select
            value={kind}
            onChange={(e) => {
              edit();
              setKind(e.target.value as DefensiveSelection["kind"]);
              setSelection(null);
            }}
          >
            {Object.entries(sourceLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button disabled={pending} onClick={() => void load()}>
          Load defensive sources and connections
        </button>
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
        {pending && (
          <p role="status">Reading or saving reviewed study content locally…</p>
        )}
        {data && (
          <>
            <h3>
              Available sources: {sourceLabels[data.sources.kind]} (
              {data.sources.pagination.total})
            </h3>
            <ul>
              {data.sources.items.map((s) => (
                <li key={s.id}>
                  <button
                    disabled={pending}
                    onClick={() => {
                      edit();
                      setSelection({
                        kind: data.sources.kind,
                        id: s.id,
                        title: s.title,
                      });
                    }}
                  >
                    Select defensive source {s.id}
                  </button>
                  <p>{s.title}</p>
                </li>
              ))}
            </ul>
            <button
              disabled={pending || data.sources.pagination.page <= 1}
              onClick={() =>
                void load(
                  data.sources.pagination.page - 1,
                  data.decks.pagination.page,
                  data.connections.pagination.page,
                )
              }
            >
              Previous defensive sources
            </button>
            <span>
              {" "}
              Source page {data.sources.pagination.page} of{" "}
              {data.sources.pagination.totalPages}{" "}
            </span>
            <button
              disabled={
                pending ||
                data.sources.pagination.page >=
                  data.sources.pagination.totalPages
              }
              onClick={() =>
                void load(
                  data.sources.pagination.page + 1,
                  data.decks.pagination.page,
                  data.connections.pagination.page,
                )
              }
            >
              Next defensive sources
            </button>
          </>
        )}
        <p>
          Selected source:{" "}
          {selection
            ? `${sourceLabels[selection.kind]} · ${selection.title} · ${selection.id}`
            : "None; select a saved record explicitly."}
        </p>
      </section>
      <section
        className="defensive-learning-step"
        aria-label="Author study content"
      >
        <h3>2. Write study content</h3>
        <label>
          Study destination
          <select
            value={targetKind}
            onChange={(e) => {
              edit();
              setTargetKind(e.target.value as DefensiveDraft["kind"]);
            }}
          >
            <option value="notebook">Research Notebook note</option>
            <option value="review">Manual concept review</option>
            <option value="card">CyberRecall card</option>
          </select>
        </label>
        {targetKind !== "card" && (
          <label>
            Study title
            <input
              value={title}
              maxLength={200}
              onChange={(e) => {
                edit();
                setTitle(e.target.value);
              }}
            />
          </label>
        )}
        {targetKind === "notebook" && (
          <label>
            Authored study note
            <textarea
              value={body}
              maxLength={10000}
              rows={7}
              onChange={(e) => {
                edit();
                setBody(e.target.value);
              }}
            />
          </label>
        )}
        {targetKind === "review" && (
          <>
            <label>
              Concept review due date
              <input
                type="date"
                value={dueDay}
                onChange={(e) => {
                  edit();
                  setDueDay(e.target.value);
                }}
              />
            </label>
            <p>
              This is a new pending manual concept review, not a completed
              exercise or an adaptive card rating. Its source provenance remains
              in the connection ledger.
            </p>
          </>
        )}
        {targetKind === "card" && (
          <>
            <h4>Select an active CyberRecall deck</h4>
            <p>
              Selected deck:{" "}
              {deck
                ? `${deck.title} · revision ${deck.revision}`
                : "None. Create a deck in CyberRecall if needed, then reload."}
            </p>
            <ul>
              {data?.decks.items.map((d) => (
                <li key={d.id}>
                  <button
                    disabled={pending}
                    onClick={() => {
                      edit();
                      setDeck(d);
                    }}
                  >
                    Choose study deck {d.id}
                  </button>
                  <span>
                    {" "}
                    {d.title} · revision {d.revision}
                  </span>
                </li>
              ))}
            </ul>
            {data && (
              <>
                <button
                  disabled={pending || data.decks.pagination.page <= 1}
                  onClick={() =>
                    void load(
                      data.sources.pagination.page,
                      data.decks.pagination.page - 1,
                      data.connections.pagination.page,
                    )
                  }
                >
                  Previous study decks
                </button>
                <button
                  disabled={
                    pending ||
                    data.decks.pagination.page >=
                      data.decks.pagination.totalPages
                  }
                  onClick={() =>
                    void load(
                      data.sources.pagination.page,
                      data.decks.pagination.page + 1,
                      data.connections.pagination.page,
                    )
                  }
                >
                  Next study decks
                </button>
              </>
            )}
            <label>
              Authored card prompt
              <textarea
                value={prompt}
                maxLength={4000}
                rows={4}
                onChange={(e) => {
                  edit();
                  setPrompt(e.target.value);
                }}
              />
            </label>
            <label>
              Authored card answer
              <textarea
                value={answer}
                maxLength={4000}
                rows={4}
                onChange={(e) => {
                  edit();
                  setAnswer(e.target.value);
                }}
              />
            </label>
            <label>
              Authored card explanation
              <textarea
                value={explanation}
                maxLength={3000}
                rows={4}
                onChange={(e) => {
                  edit();
                  setExplanation(e.target.value);
                }}
              />
            </label>
          </>
        )}
        {targetKind !== "review" && (
          <label>
            Study tags (comma separated)
            <input
              value={tags}
              maxLength={400}
              onChange={(e) => {
                edit();
                setTags(e.target.value);
              }}
            />
          </label>
        )}
        <button disabled={pending || !selection} onClick={() => void prepare()}>
          Preview reviewed study connection
        </button>
      </section>
      {preview && (
        <section
          className="defensive-learning-step"
          aria-label="Exact defensive study preview"
        >
          <h3>3. Review the study copy and provenance</h3>
          <p>
            Source: {preview.snapshot.source.title} ·{" "}
            {preview.snapshot.source.kind} · {preview.snapshot.source.id}
          </p>
          <p>
            Version: {preview.snapshot.source.version} · assessment type:{" "}
            {preview.snapshot.source.assessment}
          </p>
          <p>
            Source fingerprint:{" "}
            <code>{preview.snapshot.source.fingerprint}</code>
          </p>
          <StudyContent snapshot={preview.snapshot} />
          <p>{preview.snapshot.notice}</p>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={reviewed}
              onChange={(e) => setReviewed(e.target.checked)}
            />
            I reviewed this exact study content, destination and metadata-only
            provenance.
          </label>
          <button disabled={pending || !reviewed} onClick={() => void save()}>
            Create reviewed study record and provenance
          </button>
        </section>
      )}
      {data && (
        <>
          <h3>Saved study connections ({data.connections.pagination.total})</h3>
          <p>
            Newest saved sequence first. Reload after saving; browsing keeps
            your authored draft.
          </p>
          <ul>
            {data.connections.items.map((c) => (
              <li key={c.id}>
                <button disabled={pending} onClick={() => void inspect(c.id)}>
                  Inspect study connection {c.id}
                </button>
                <p>
                  {c.title} · {c.targetKind} · source {c.sourceKind}{" "}
                  {c.sourceId} · {new Date(c.createdAt).toLocaleString()}
                </p>
              </li>
            ))}
          </ul>
          <button
            disabled={pending || data.connections.pagination.page <= 1}
            onClick={() =>
              void load(
                data.sources.pagination.page,
                data.decks.pagination.page,
                data.connections.pagination.page - 1,
              )
            }
          >
            Previous study connections
          </button>
          <span>
            {" "}
            Connection page {data.connections.pagination.page} of{" "}
            {data.connections.pagination.totalPages}{" "}
          </span>
          <button
            disabled={
              pending ||
              data.connections.pagination.page >=
                data.connections.pagination.totalPages
            }
            onClick={() =>
              void load(
                data.sources.pagination.page,
                data.decks.pagination.page,
                data.connections.pagination.page + 1,
              )
            }
          >
            Next study connections
          </button>
        </>
      )}
      {inspection && (
        <section aria-label="Saved defensive study connection">
          <h3>Immutable connection {inspection.connection.id}</h3>
          <p>
            Source: {inspection.connection.snapshot.source.title} ·{" "}
            {inspection.connection.snapshot.source.kind} ·{" "}
            {inspection.connection.snapshot.source.version} ·{" "}
            {inspection.connection.snapshot.source.assessment}
          </p>
          <p>
            Frozen source fingerprint:{" "}
            <code>{inspection.connection.snapshot.source.fingerprint}</code>
          </p>
          <p>
            Current target: {inspection.current.state} ·{" "}
            {inspection.current.changed
              ? "changed since creation; the original copy below is retained"
              : "unchanged from the reviewed copy"}
            {!inspection.current.available ? "; unavailable" : ""}
          </p>
          {inspection.currentSource && (
            <p>
              Current source: {inspection.currentSource.state} ·{" "}
              {inspection.currentSource.available
                ? inspection.currentSource.changed
                  ? "changed since review; renew review for a new copy"
                  : "unchanged from reviewed source"
                : "unavailable; frozen provenance retained"}
            </p>
          )}
          <StudyContent snapshot={inspection.connection.snapshot} />
          <button disabled={pending} onClick={download}>
            Download private study provenance JSON
          </button>
          <button
            onClick={() => {
              cancel();
              setPending(false);
              setInspection(null);
            }}
          >
            Close study connection inspection
          </button>
        </section>
      )}
    </section>
  );
});
function StudyContent({
  snapshot,
}: {
  snapshot: Connection["connection"]["snapshot"];
}) {
  const target = snapshot.target;
  return target.kind === "notebook" ? (
    <>
      <h4>Notebook: {target.title}</h4>
      <p>Tags: {target.tags || "None"}</p>
      <SafeMarkdown body={target.body} />
    </>
  ) : target.kind === "review" ? (
    <>
      <h4>Manual concept: {target.title}</h4>
      <p>
        Due local calendar date: {target.dueDay}; at creation: pending,
        ungraded.
      </p>
    </>
  ) : (
    <>
      <h4>
        CyberRecall deck: {target.deckTitle} · revision {target.deckRevision}
      </h4>
      {target.document.kind === "card" && (
        <>
          <h5>Prompt</h5>
          <SafeMarkdown body={target.document.prompt} />
          <h5>Answer</h5>
          <SafeMarkdown body={target.document.answer} />
          <h5>Explanation and provenance</h5>
          <SafeMarkdown body={target.document.explanation} />
          <p>Tags: {target.document.tags.join(", ") || "None"}</p>
        </>
      )}
    </>
  );
}
