"use client";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { academyTopics, academyUrl, type AcademyFields } from "@/lib/academy";
import type { listAcademy, readAcademy } from "@/services/academy";
import { AcademyStudyPanel } from "./academy-study-panel";
type List = Awaited<ReturnType<typeof listAcademy>>;
type Detail = Awaited<ReturnType<typeof readAcademy>>;
type Draft = AcademyFields & { id: string; revision?: number };
const fresh = (): Draft => ({
  id: crypto.randomUUID(),
  title: "",
  topic: "sql-injection",
  url: "",
  difficulty: "unspecified",
  status: "not-started",
});
const editorFor = (row: List["items"][number]): Draft => ({
  id: row.id,
  revision: row.revision,
  title: row.title,
  topic: row.topic as AcademyFields["topic"],
  url: row.url,
  difficulty: row.difficulty as AcademyFields["difficulty"],
  status: row.status as AcademyFields["status"],
});
const topicName = (id: string) =>
  academyTopics.find((t) => t.id === id)?.name ?? "Unknown topic";
const statusName = (status: string) =>
  ({
    "not-started": "Not started",
    "in-progress": "In progress",
    completed: "Completed",
  })[status] ?? "Unknown status";
export const AcademyPanel = memo(function AcademyPanel({
  onNotebook,
  onTraining,
}: {
  onNotebook?: (title: string) => void;
  onTraining?: () => void;
}) {
  const [data, setData] = useState<List>();
  const [detail, setDetail] = useState<Detail>();
  const [draft, setDraft] = useState<Draft>(fresh);
  const [dirty, setDirty] = useState(false);
  const [studyLabId, setStudyLabId] = useState<string>();
  const [studyDirty, setStudyDirty] = useState(false);
  const closeStudy = useCallback(() => {
    setStudyLabId(undefined);
    setStudyDirty(false);
    heading.current?.focus();
  }, []);
  const [query, setQuery] = useState(""),
    [topic, setTopic] = useState(""),
    [status, setStatus] = useState(""),
    [difficulty, setDifficulty] = useState(""),
    [archived, setArchived] = useState("active"),
    [page, setPage] = useState(1);
  const [pending, setPending] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const generation = useRef(0),
    historyGeneration = useRef(0),
    mounted = useRef(true),
    heading = useRef<HTMLHeadingElement>(null);
  const invalidateList = useCallback(() => {
    generation.current++;
  }, []);
  const invalidateHistory = useCallback(() => {
    historyGeneration.current++;
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      invalidateList();
      invalidateHistory();
    };
  }, [invalidateList, invalidateHistory]);
  const load = useCallback(async () => {
    const ticket = ++generation.current;
    setLoading(true);
    try {
      const response = await fetch(
        "/api/academy?" +
          new URLSearchParams({
            q: query,
            topic,
            status,
            difficulty,
            archived,
            page: String(page),
          }),
      );
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (mounted.current && ticket === generation.current) {
        setData(value);
        setError("");
      }
    } catch (e) {
      if (mounted.current && ticket === generation.current)
        setError(e instanceof Error ? e.message : "Could not load Academy");
    } finally {
      if (mounted.current && ticket === generation.current) setLoading(false);
    }
  }, [query, topic, status, difficulty, archived, page]);
  useEffect(() => {
    const timer = setTimeout(() => void load(), 150);
    return () => {
      clearTimeout(timer);
      invalidateList();
    };
  }, [load, invalidateList]);
  async function history(id: string, requestedPage = 1) {
    const ticket = ++historyGeneration.current;
    try {
      const response = await fetch(
        "/api/academy?" +
          new URLSearchParams({ id, page: String(requestedPage) }),
      );
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (mounted.current && ticket === historyGeneration.current) {
        setDetail(value);
        setError("");
      }
    } catch (e) {
      if (mounted.current && ticket === historyGeneration.current)
        setError(e instanceof Error ? e.message : "History unavailable");
    }
  }
  function reset() {
    setDraft(fresh());
    setDirty(false);
  }
  function change<K extends keyof AcademyFields>(
    key: K,
    value: AcademyFields[K],
  ) {
    setDraft((d) => ({ ...d, [key]: value }));
    setDirty(true);
  }
  async function reloadEditor() {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/academy?id=" + draft.id);
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (mounted.current) {
        setDraft(editorFor(value.lab));
        setDirty(false);
        setMessage("Latest record loaded. Previous editor draft discarded.");
      }
    } catch (e) {
      if (mounted.current)
        setError(
          e instanceof Error ? e.message : "Reload failed; draft preserved",
        );
    } finally {
      if (mounted.current) setPending(false);
    }
  }
  async function mutate(
    action: "save" | "archive" | "restore",
    row?: List["items"][number],
  ) {
    setPending(true);
    setError("");
    setMessage("");
    try {
      const body =
        action === "save"
          ? { ...draft, action: draft.revision ? "edit" : "create" }
          : { action, id: row!.id, revision: row!.revision };
      const response = await fetch("/api/academy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (!mounted.current) return;
      if (action === "save" || draft.id === row?.id) reset();
      await load();
      if (detail?.lab.id === value.id) await history(value.id);
      if (mounted.current) {
        setMessage(
          action === "save"
            ? "Lab saved locally. Progress is self-reported; earlier versions are retained."
            : action === "archive"
              ? "Lab archived. Its history is retained."
              : "Lab restored. Its history is retained.",
        );
        heading.current?.focus();
      }
    } catch (e) {
      if (mounted.current)
        setError(
          e instanceof Error
            ? e.message
            : "Update failed. Your draft is preserved.",
        );
    } finally {
      if (mounted.current) setPending(false);
    }
  }
  return (
    <section className="panel cve-panel" aria-labelledby="academy-title">
      <h2 id="academy-title" ref={heading} tabIndex={-1}>
        Academy tracker
      </h2>
      <p>
        A local companion for PortSwigger Web Security Academy. Record your own
        lab progress; completion and difficulty are self-reported. No account
        synchronization, lab execution, paid service or AI call is performed.
      </p>
      <p className="small muted">
        Official materials open separately. Custom reference paths are not
        checked for existence. Open Study for attempts, notes and study links.
        Editor drafts remain on this page; leaving it discards unsaved changes.
      </p>
      <details>
        <summary>Official topic references (12)</summary>
        <p className="small muted">
          Links reviewed December 2, 2026. Topic list is not a complete live lab
          catalog. PortSwigger content is not copied; GapSound is not affiliated
          with PortSwigger.
        </p>
        <ul>
          {academyTopics.map((t) => (
            <li key={t.id}>
              <a
                href={`https://portswigger.net/web-security/${t.path}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t.name}
              </a>
            </li>
          ))}
        </ul>
        <a
          href="https://portswigger.net/web-security/certification/terms-and-conditions/website-terms-of-use"
          target="_blank"
          rel="noopener noreferrer"
        >
          PortSwigger website terms
        </a>
      </details>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      <h3>{draft.revision ? "Edit lab record" : "Add a lab record"}</h3>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void mutate("save");
        }}
      >
        <label>
          Lab title
          <input
            required
            maxLength={200}
            value={draft.title}
            disabled={pending}
            onChange={(e) => change("title", e.target.value)}
          />
        </label>
        <label>
          Lab topic
          <select
            value={draft.topic}
            disabled={pending}
            onChange={(e) =>
              change("topic", e.target.value as AcademyFields["topic"])
            }
          >
            {academyTopics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Official Academy reference
          <input
            required
            type="url"
            maxLength={1000}
            value={draft.url}
            disabled={pending}
            placeholder="https://portswigger.net/web-security/…"
            onChange={(e) => change("url", e.target.value)}
          />
        </label>
        <p className="small muted">
          Use an HTTPS portswigger.net/web-security/ topic or lab reference
          without query parameters or fragments. Saving never fetches the URL.
        </p>
        <label>
          Lab difficulty (self-entered)
          <select
            value={draft.difficulty}
            disabled={pending}
            onChange={(e) =>
              change(
                "difficulty",
                e.target.value as AcademyFields["difficulty"],
              )
            }
          >
            <option value="unspecified">Unspecified</option>
            <option value="apprentice">Apprentice</option>
            <option value="practitioner">Practitioner</option>
            <option value="expert">Expert</option>
          </select>
        </label>
        <label>
          Lab progress (self-reported)
          <select
            value={draft.status}
            disabled={pending}
            onChange={(e) =>
              change("status", e.target.value as AcademyFields["status"])
            }
          >
            <option value="not-started">Not started</option>
            <option value="in-progress">In progress</option>
            <option value="completed">Completed</option>
          </select>
        </label>
        <div className="input-row">
          <button className="primary" disabled={pending || !!studyLabId}>
            {draft.revision ? "Save lab changes" : "Save lab"}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              reset();
              setMessage(
                "Editor draft discarded. Saved records are unchanged.",
              );
            }}
          >
            Discard draft and start new lab
          </button>
          {draft.revision && (
            <button
              type="button"
              disabled={pending}
              onClick={() => void reloadEditor()}
            >
              Discard draft and reload latest lab
            </button>
          )}
        </div>
      </form>
      <h3>Saved lab records</h3>
      {dirty && (
        <p className="small muted">
          Save or explicitly discard your editor draft before editing or
          archiving another record. Filters and history preserve the draft.
        </p>
      )}
      <div className="filter-grid">
        <label>
          Search lab titles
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
        <label>
          Filter lab topic
          <select
            value={topic}
            disabled={pending}
            onChange={(e) => {
              setTopic(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All topics</option>
            {academyTopics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Filter lab status
          <select
            value={status}
            disabled={pending}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option value="not-started">Not started</option>
            <option value="in-progress">In progress</option>
            <option value="completed">Completed</option>
          </select>
        </label>
        <label>
          Filter lab difficulty
          <select
            value={difficulty}
            disabled={pending}
            onChange={(e) => {
              setDifficulty(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All difficulties</option>
            <option value="unspecified">Unspecified</option>
            <option value="apprentice">Apprentice</option>
            <option value="practitioner">Practitioner</option>
            <option value="expert">Expert</option>
          </select>
        </label>
        <label>
          Show archived labs
          <select
            value={archived}
            disabled={pending}
            onChange={(e) => {
              setArchived(e.target.value);
              setPage(1);
            }}
          >
            <option value="active">Active only</option>
            <option value="archived">Archived only</option>
            <option value="all">All records</option>
          </select>
        </label>
      </div>
      {loading && <p role="status">Loading lab records…</p>}
      <button disabled={pending || loading} onClick={() => void load()}>
        Reload lab list
      </button>
      {data && !data.items.length && <p>No lab records match these filters.</p>}
      <ul>
        {data?.items.map((row) => (
          <li key={row.id}>
            <h4>{row.title}</h4>
            <p>
              {topicName(row.topic)} · {row.difficulty} ·{" "}
              {statusName(row.status)} (self-reported)
              {row.archivedAt ? " · Archived" : ""}
            </p>
            {academyUrl(row.url) ? (
              <a
                href={academyUrl(row.url)!}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open official reference
              </a>
            ) : (
              <p>Invalid stored reference; link unavailable.</p>
            )}
            <p className="small muted">
              Updated {new Date(row.updatedAt).toLocaleString()} · Version{" "}
              {row.revision}
            </p>
            <div className="input-row">
              <button
                disabled={pending || dirty || !!row.archivedAt || !!studyLabId}
                onClick={() => {
                  setDraft(editorFor(row));
                  setDirty(false);
                  setError("");
                }}
              >
                Edit {row.title}
              </button>
              <button
                disabled={pending || dirty || !!studyLabId}
                onClick={() =>
                  void mutate(row.archivedAt ? "restore" : "archive", row)
                }
              >
                {row.archivedAt ? "Restore" : "Archive"} {row.title}
              </button>
              <button disabled={pending} onClick={() => void history(row.id)}>
                History for {row.title}
              </button>
              <button
                disabled={
                  pending || dirty || (studyDirty && studyLabId !== row.id)
                }
                onClick={() => setStudyLabId(row.id)}
              >
                Study {row.title}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {data && (
        <nav className="pagination" aria-label="Lab record pages">
          <button
            disabled={pending || loading || data.page <= 1}
            onClick={() => setPage(data.page - 1)}
          >
            Previous labs
          </button>
          <span>
            Page {data.page} of {data.totalPages} · {data.total} matching
            records
          </span>
          <button
            disabled={pending || loading || data.page >= data.totalPages}
            onClick={() => setPage(data.page + 1)}
          >
            Next labs
          </button>
        </nav>
      )}
      {studyLabId && (
        <AcademyStudyPanel
          key={studyLabId}
          labId={studyLabId}
          onClose={closeStudy}
          onDirtyChange={setStudyDirty}
          onNotebook={onNotebook}
          onTraining={onTraining}
        />
      )}
      {studyLabId && (
        <p className="small muted">
          Close the study panel before saving lab edits or archiving records.
          Saved study data and other lab history remain intact.
        </p>
      )}
      {detail && (
        <section aria-labelledby="academy-history-title">
          <h3 id="academy-history-title">History: {detail.lab.title}</h3>
          <p>
            Saved versions are retained; this is edit history, not lab attempt
            history.
          </p>
          <ol>
            {detail.history.map((v) => (
              <li key={v.revision}>
                Version {v.revision} · {v.title} · {topicName(v.topic)} ·{" "}
                {v.difficulty} · {statusName(v.status)}
                {v.archivedAt ? " · Archived" : ""}
                <p className="notice-text">{v.url}</p>
                <p>{new Date(v.updatedAt).toLocaleString()}</p>
              </li>
            ))}
          </ol>
          <nav className="pagination" aria-label="Lab history pages">
            <button
              disabled={pending || detail.page <= 1}
              onClick={() => void history(detail.lab.id, detail.page - 1)}
            >
              Previous lab versions
            </button>
            <span>
              Page {detail.page} of {detail.totalPages}
            </span>
            <button
              disabled={pending || detail.page >= detail.totalPages}
              onClick={() => void history(detail.lab.id, detail.page + 1)}
            >
              Next lab versions
            </button>
          </nav>
        </section>
      )}
    </section>
  );
});
