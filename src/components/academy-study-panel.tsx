"use client";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { emptyJournal, type JournalDocument } from "@/lib/academy-study";
import type {
  readAcademyStudy,
  academyStudyOptions,
} from "@/services/academy-study";
import { SafeMarkdown } from "./safe-markdown";
type Data = Awaited<ReturnType<typeof readAcademyStudy>>;
type Options = Awaited<ReturnType<typeof academyStudyOptions>>;
type Notes = Extract<Options, { kind: "notes" }>;
type Sessions = Extract<Options, { kind: "sessions" }>;
const freshAttempt = () => ({
  id: crypto.randomUUID(),
  startedAt: "",
  endedAt: "",
  outcome: "not-solved",
  reflection: "",
  session: null as Extract<Sessions["items"][number], object> | null,
});
const freshReview = () => ({
  id: crypto.randomUUID(),
  concept: "",
  dueDay: "",
  journalRevision: 0,
});
function localInput(date: Date) {
  const n = (v: number) => String(v).padStart(2, "0");
  return `${date.getFullYear()}-${n(date.getMonth() + 1)}-${n(date.getDate())}T${n(date.getHours())}:${n(date.getMinutes())}`;
}
export const AcademyStudyPanel = memo(function AcademyStudyPanel({
  labId,
  onClose,
  onDirtyChange,
  onNotebook,
  onTraining,
}: {
  labId: string;
  onClose: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onNotebook?: (title: string) => void;
  onTraining?: () => void;
}) {
  const [data, setData] = useState<Data>();
  const [context, setContext] = useState<Data["lab"]>();
  const [journal, setJournal] = useState<JournalDocument>(emptyJournal);
  const [journalRevision, setJournalRevision] = useState(0);
  const [conceptText, setConceptText] = useState("");
  const [attempt, setAttempt] = useState(freshAttempt),
    [review, setReview] = useState(freshReview);
  const [journalDirty, setJournalDirty] = useState(false),
    [attemptDirty, setAttemptDirty] = useState(false),
    [reviewDirty, setReviewDirty] = useState(false);
  const [page, setPage] = useState(1),
    [historyPage, setHistoryPage] = useState(1),
    [reviewPage, setReviewPage] = useState(1);
  const [noteOptions, setNoteOptions] = useState<Notes>(),
    [sessionOptions, setSessionOptions] = useState<Sessions>();
  const [noteQuery, setNoteQuery] = useState(""),
    [sessionQuery, setSessionQuery] = useState("");
  const [pending, setPending] = useState(false),
    [optionsPending, setOptionsPending] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const alive = useRef(true),
    generation = useRef(0),
    initialized = useRef(false),
    heading = useRef<HTMLHeadingElement>(null);
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      invalidate();
    };
  }, [invalidate]);
  useEffect(() => {
    onDirtyChange(journalDirty || attemptDirty || reviewDirty);
  }, [journalDirty, attemptDirty, reviewDirty, onDirtyChange]);
  const load = useCallback(
    async (reset = false) => {
      const ticket = ++generation.current;
      try {
        const response = await fetch(
          "/api/academy-study?" +
            new URLSearchParams({
              labId,
              page: String(page),
              historyPage: String(historyPage),
              reviewPage: String(reviewPage),
            }),
        );
        const value: Data & { error?: string } = await response.json();
        if (!response.ok) throw Error(value.error);
        if (!alive.current || ticket !== generation.current) return;
        setData(value);
        if (reset || !initialized.current) {
          setContext(value.lab);
          setJournal(value.journal.document);
          setJournalRevision(value.journal.revision);
          setConceptText(value.journal.document.concepts.join("\n"));
          setJournalDirty(false);
          initialized.current = true;
          heading.current?.focus();
        }
      } catch (e) {
        if (alive.current && ticket === generation.current)
          setError(
            e instanceof Error
              ? e.message
              : "Study data unavailable; drafts preserved",
          );
      }
    },
    [labId, page, historyPage, reviewPage],
  );
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => {
      clearTimeout(timer);
      invalidate();
    };
  }, [load, invalidate]);
  async function options(kind: "notes" | "sessions", optionPage = 1) {
    setOptionsPending(true);
    setError("");
    try {
      const response = await fetch(
        "/api/academy-study?" +
          new URLSearchParams({
            labId,
            kind,
            q: kind === "notes" ? noteQuery : sessionQuery,
            page: String(optionPage),
          }),
      );
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (alive.current) {
        if (kind === "notes") setNoteOptions(value);
        else setSessionOptions(value);
      }
    } catch (e) {
      if (alive.current)
        setError(e instanceof Error ? e.message : "Link choices unavailable");
    } finally {
      if (alive.current) setOptionsPending(false);
    }
  }
  function changeJournal<K extends keyof JournalDocument>(
    key: K,
    value: JournalDocument[K],
  ) {
    setJournal((j) => ({ ...j, [key]: value }));
    setJournalDirty(true);
  }
  async function send(action: "journal" | "attempt" | "schedule-review") {
    if (!context) return;
    setPending(true);
    setError("");
    setMessage("");
    try {
      const body =
        action === "journal"
          ? {
              action,
              labId,
              labRevision: context.revision,
              revision: journalRevision,
              notes: journal.notes,
              hints: journal.hints,
              solution: journal.solution,
              concepts: conceptText
                .split("\n")
                .map((s) => s.trim())
                .filter(Boolean),
              notebookId: journal.notebook?.id ?? null,
              notebookRevision: journal.notebook?.revision ?? null,
            }
          : action === "attempt"
            ? {
                action,
                labId,
                labRevision: context.revision,
                id: attempt.id,
                startedAt: new Date(attempt.startedAt).toISOString(),
                endedAt: new Date(attempt.endedAt).toISOString(),
                outcome: attempt.outcome,
                reflection: attempt.reflection,
                sessionId: attempt.session?.id ?? null,
              }
            : { action, labId, labRevision: context.revision, ...review };
      const response = await fetch("/api/academy-study", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (!alive.current) return;
      if (action === "attempt") {
        setAttempt(freshAttempt());
        setAttemptDirty(false);
      }
      if (action === "schedule-review") {
        setReview(freshReview());
        setReviewDirty(false);
      }
      if (action === "journal") setJournalDirty(false);
      await load(action === "journal");
      if (alive.current) {
        setMessage(
          action === "journal"
            ? "Study journal saved locally. Prior versions are retained."
            : action === "attempt"
              ? "Attempt saved to permanent local history. Lab progress and training totals are unchanged."
              : "Concept review scheduled in Daily Training. No background notification was created.",
        );
        heading.current?.focus();
      }
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof Error
            ? e.message
            : "Save failed. Your drafts are preserved.",
        );
    } finally {
      if (alive.current) setPending(false);
    }
  }
  const dirty = journalDirty || attemptDirty || reviewDirty,
    archived = !!data?.lab.archivedAt;
  return (
    <section className="panel cve-panel" aria-labelledby="academy-study-title">
      <h3 id="academy-study-title" ref={heading} tabIndex={-1}>
        Academy study workspace{context ? `: ${context.title}` : ""}
      </h3>
      <p>
        Personal notes and final attempt records stay local. Hint guidance
        appears before optional solutions. Attempt outcomes are self-reported;
        they do not change lab completion. Leaving this workspace discards
        unsaved drafts.
      </p>
      <div className="input-row">
        <button disabled={pending || optionsPending} onClick={onClose}>
          Close study panel and discard drafts
        </button>
        <button
          disabled={pending || optionsPending}
          onClick={() => {
            setError("");
            void load(true);
          }}
        >
          Discard journal draft and reload study context
        </button>
        {onTraining && (
          <button disabled={pending || dirty} onClick={onTraining}>
            Open Daily Training for sessions and reviews
          </button>
        )}
      </div>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {!data && <p role="status">Loading study workspace…</p>}
      {data && context && (
        <>
          {archived && (
            <p>
              Archived lab: history is readable. Restore the lab before saving
              new study records.
            </p>
          )}
          {data.lab.revision !== context.revision && (
            <p role="alert">
              The lab changed. Explicitly reload study context before saving;
              other drafts are retained.
            </p>
          )}
          <h4>Saved personal notes</h4>
          {data.journal.document.notes ? (
            <SafeMarkdown body={data.journal.document.notes} />
          ) : (
            <p>No saved study notes.</p>
          )}
          <details>
            <summary>Read saved hints and guiding questions</summary>
            <SafeMarkdown
              body={data.journal.document.hints || "No saved hints."}
            />
          </details>
          <details>
            <summary>Reveal saved solution (spoilers)</summary>
            <SafeMarkdown
              body={data.journal.document.solution || "No saved solution."}
            />
          </details>
          {data.journal.document.notebook && (
            <p>
              Linked notebook: {data.journal.document.notebook.title} · captured
              revision {data.journal.document.notebook.revision}.{" "}
              {data.notebookState?.changed
                ? "Notebook changed since linking; journal history keeps the earlier reference."
                : "Notebook reference matches its captured revision."}{" "}
              {onNotebook && (
                <button
                  disabled={pending || dirty}
                  onClick={() =>
                    onNotebook(
                      data.notebookState?.current?.title ??
                        data.journal.document.notebook!.title,
                    )
                  }
                >
                  Find linked note in Research Notebook
                </button>
              )}
            </p>
          )}
          <details>
            <summary>Edit study journal (includes solution text)</summary>
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                void send("journal");
              }}
            >
              <label>
                Personal study notes
                <textarea
                  rows={4}
                  maxLength={4000}
                  value={journal.notes}
                  disabled={pending || archived}
                  onChange={(e) => changeJournal("notes", e.target.value)}
                />
              </label>
              <label>
                Hints and guiding questions
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={journal.hints}
                  disabled={pending || archived}
                  onChange={(e) => changeJournal("hints", e.target.value)}
                />
              </label>
              <label>
                Personal solution (spoilers)
                <textarea
                  rows={4}
                  maxLength={4000}
                  value={journal.solution}
                  disabled={pending || archived}
                  onChange={(e) => changeJournal("solution", e.target.value)}
                />
              </label>
              <label>
                Concepts to review (one per line)
                <textarea
                  rows={3}
                  maxLength={2010}
                  value={conceptText}
                  disabled={pending || archived}
                  onChange={(e) => {
                    setConceptText(e.target.value);
                    setJournalDirty(true);
                  }}
                />
              </label>
              <p className="small muted">
                Up to ten distinct 200-character concepts. A saved concept is
                scheduled only by your explicit action below. Journal history is
                retained; no data is sent to AI.
              </p>
              <label>
                Search notebook titles
                <input
                  maxLength={200}
                  value={noteQuery}
                  disabled={pending || optionsPending}
                  onChange={(e) => setNoteQuery(e.target.value)}
                />
              </label>
              <button
                type="button"
                disabled={pending || optionsPending}
                onClick={() => void options("notes")}
              >
                Find notebook records
              </button>
              <label>
                Linked notebook record
                <select
                  disabled={pending || optionsPending || archived}
                  value={journal.notebook?.id ?? ""}
                  onChange={(e) =>
                    changeJournal(
                      "notebook",
                      e.target.value
                        ? (noteOptions?.items.find(
                            (n) => n.id === e.target.value,
                          ) ?? journal.notebook)
                        : null,
                    )
                  }
                >
                  <option value="">No notebook link</option>
                  {journal.notebook && (
                    <option value={journal.notebook.id}>
                      Selected: {journal.notebook.title} · revision{" "}
                      {journal.notebook.revision}
                    </option>
                  )}
                  {noteOptions?.items
                    .filter((n) => n.id !== journal.notebook?.id)
                    .map((n) => (
                      <option value={n.id} key={n.id}>
                        {n.title} · revision {n.revision}
                      </option>
                    ))}
                </select>
              </label>
              {noteOptions && (
                <div className="input-row">
                  <button
                    type="button"
                    disabled={
                      pending || optionsPending || noteOptions.page <= 1
                    }
                    onClick={() => void options("notes", noteOptions.page - 1)}
                  >
                    Previous notebook choices
                  </button>
                  <span>
                    Page {noteOptions.page} of {noteOptions.totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={
                      pending ||
                      optionsPending ||
                      noteOptions.page >= noteOptions.totalPages
                    }
                    onClick={() => void options("notes", noteOptions.page + 1)}
                  >
                    Next notebook choices
                  </button>
                  <button
                    type="button"
                    disabled={
                      pending ||
                      optionsPending ||
                      !journal.notebook ||
                      !noteOptions.items.some(
                        (n) => n.id === journal.notebook?.id,
                      )
                    }
                    onClick={() =>
                      changeJournal(
                        "notebook",
                        noteOptions.items.find(
                          (n) => n.id === journal.notebook?.id,
                        )!,
                      )
                    }
                  >
                    Acknowledge refreshed notebook revision
                  </button>
                </div>
              )}
              <button disabled={pending || archived}>Save study journal</button>
            </form>
          </details>
          <h4>Record an attempt</h4>
          <p>
            Use a past window of at most 24 hours. Dates are entered in your
            browser timezone and saved in UTC. Check ambiguous daylight-saving
            times. This window is self-reported and never added to study totals.
          </p>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void send("attempt");
            }}
          >
            <button
              type="button"
              disabled={pending || archived}
              onClick={() => {
                const end = new Date();
                setAttempt((a) => ({
                  ...a,
                  startedAt: localInput(new Date(end.getTime() - 1800000)),
                  endedAt: localInput(end),
                }));
                setAttemptDirty(true);
              }}
            >
              Use last 30 minutes for attempt window
            </button>
            <label>
              Attempt start (local time)
              <input
                type="datetime-local"
                required
                value={attempt.startedAt}
                disabled={pending || archived}
                onChange={(e) => {
                  setAttempt((a) => ({ ...a, startedAt: e.target.value }));
                  setAttemptDirty(true);
                }}
              />
            </label>
            <label>
              Attempt end (local time)
              <input
                type="datetime-local"
                required
                value={attempt.endedAt}
                disabled={pending || archived}
                onChange={(e) => {
                  setAttempt((a) => ({ ...a, endedAt: e.target.value }));
                  setAttemptDirty(true);
                }}
              />
            </label>
            <label>
              Attempt outcome (self-reported)
              <select
                value={attempt.outcome}
                disabled={pending || archived}
                onChange={(e) => {
                  setAttempt((a) => ({ ...a, outcome: e.target.value }));
                  setAttemptDirty(true);
                }}
              >
                <option value="not-solved">Not solved</option>
                <option value="solved">Solved</option>
                <option value="paused">Paused</option>
              </select>
            </label>
            <label>
              Attempt reflection
              <textarea
                maxLength={2000}
                rows={3}
                value={attempt.reflection}
                disabled={pending || archived}
                onChange={(e) => {
                  setAttempt((a) => ({ ...a, reflection: e.target.value }));
                  setAttemptDirty(true);
                }}
              />
            </label>
            <label>
              Search completed sessions (UTC start date or ID)
              <input
                maxLength={200}
                value={sessionQuery}
                disabled={pending || optionsPending}
                onChange={(e) => setSessionQuery(e.target.value)}
              />
            </label>
            <button
              type="button"
              disabled={pending || optionsPending}
              onClick={() => void options("sessions")}
            >
              Find completed study sessions
            </button>
            <label>
              Linked completed study session
              <select
                value={attempt.session?.id ?? ""}
                disabled={pending || optionsPending || archived}
                onChange={(e) => {
                  setAttempt((a) => ({
                    ...a,
                    session: e.target.value
                      ? (sessionOptions?.items.find(
                          (s) => s.id === e.target.value,
                        ) ?? a.session)
                      : null,
                  }));
                  setAttemptDirty(true);
                }}
              >
                <option value="">No session link — time unrecorded here</option>
                {attempt.session && (
                  <option value={attempt.session.id}>
                    Selected:{" "}
                    {new Date(attempt.session.startedAt).toLocaleString()} ·{" "}
                    {attempt.session.seconds} seconds
                  </option>
                )}
                {sessionOptions?.items
                  .filter((s) => s.id !== attempt.session?.id)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {new Date(s.startedAt).toLocaleString()} · {s.seconds}{" "}
                      seconds · {s.id}
                    </option>
                  ))}
              </select>
            </label>
            {sessionOptions && (
              <div className="input-row">
                <button
                  type="button"
                  disabled={
                    pending || optionsPending || sessionOptions.page <= 1
                  }
                  onClick={() =>
                    void options("sessions", sessionOptions.page - 1)
                  }
                >
                  Previous session choices
                </button>
                <span>
                  Page {sessionOptions.page} of {sessionOptions.totalPages}
                </span>
                <button
                  type="button"
                  disabled={
                    pending ||
                    optionsPending ||
                    sessionOptions.page >= sessionOptions.totalPages
                  }
                  onClick={() =>
                    void options("sessions", sessionOptions.page + 1)
                  }
                >
                  Next session choices
                </button>
              </div>
            )}
            <p className="small muted">
              Only existing completed sessions can be linked. Shared session
              links are context, not additional study time. Saved attempts are
              permanent historical records; check the fields before saving.
            </p>
            <div className="input-row">
              <button disabled={pending || archived}>
                Save attempt to history
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setAttempt(freshAttempt());
                  setAttemptDirty(false);
                }}
              >
                Discard attempt draft
              </button>
            </div>
          </form>
          <h4>Saved attempt history ({data.attempts.total})</h4>
          {data.linkedTime.sessions ? (
            <p>
              Distinct linked completed-session context for this lab:{" "}
              {data.linkedTime.seconds} seconds across{" "}
              {data.linkedTime.sessions} sessions, already included in Daily
              Training. The same session is counted once here; do not sum these
              per-lab contexts across labs.
            </p>
          ) : (
            <p>
              No completed study sessions are linked. Actual study time is
              unknown here.
            </p>
          )}
          <ol>
            {data.attempts.items.map((a) => (
              <li key={a.id}>
                <p>
                  {a.outcome} (self-reported) ·{" "}
                  {new Date(a.startedAt).toLocaleString()} —{" "}
                  {new Date(a.endedAt).toLocaleString()}
                </p>
                <p>
                  Lab at attempt: {a.snapshot.lab.title} · version{" "}
                  {a.snapshot.lab.revision}. Linked session:{" "}
                  {a.snapshot.session
                    ? `${a.snapshot.session.seconds} seconds (already in training)`
                    : "None; study time unknown"}
                  .
                </p>
                <SafeMarkdown body={a.reflection} />
              </li>
            ))}
          </ol>
          <nav className="pagination" aria-label="Academy attempt pages">
            <button
              disabled={pending || data.attempts.page <= 1}
              onClick={() => setPage(data.attempts.page - 1)}
            >
              Previous attempts
            </button>
            <span>
              Page {data.attempts.page} of {data.attempts.totalPages}
            </span>
            <button
              disabled={
                pending || data.attempts.page >= data.attempts.totalPages
              }
              onClick={() => setPage(data.attempts.page + 1)}
            >
              Next attempts
            </button>
          </nav>
          <h4>Schedule a saved concept review</h4>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void send("schedule-review");
            }}
          >
            <label>
              Saved concept
              <select
                required
                value={review.concept}
                disabled={pending || archived || journalDirty}
                onChange={(e) => {
                  setReview((r) => ({
                    ...r,
                    concept: e.target.value,
                    journalRevision: data.journal.revision,
                  }));
                  setReviewDirty(true);
                }}
              >
                <option value="">Choose a saved concept</option>
                {review.concept &&
                  !data.journal.document.concepts.includes(review.concept) && (
                    <option value={review.concept}>
                      Draft: {review.concept} (source changed)
                    </option>
                  )}
                {data.journal.document.concepts.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Concept review due date
              <input
                required
                type="date"
                value={review.dueDay}
                disabled={pending || archived || journalDirty}
                onChange={(e) => {
                  setReview((r) => ({ ...r, dueDay: e.target.value }));
                  setReviewDirty(true);
                }}
              />
            </label>
            <div className="input-row">
              <button
                disabled={
                  pending ||
                  archived ||
                  journalDirty ||
                  !data.journal.document.concepts.length
                }
              >
                Schedule concept review
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setReview(freshReview());
                  setReviewDirty(false);
                }}
              >
                Discard review draft
              </button>
            </div>
          </form>
          <ul>
            {data.reviews.items.map((r) => (
              <li key={r.id}>
                {r.concept} · Current due {r.dueDay} ·{" "}
                {r.completedAt ? "Reviewed" : "Pending"} · Originally scheduled{" "}
                {r.scheduledDueDay}
              </li>
            ))}
          </ul>
          <nav className="pagination" aria-label="Academy linked review pages">
            <button
              disabled={pending || data.reviews.page <= 1}
              onClick={() => setReviewPage(data.reviews.page - 1)}
            >
              Previous linked reviews
            </button>
            <span>
              Page {data.reviews.page} of {data.reviews.totalPages}
            </span>
            <button
              disabled={pending || data.reviews.page >= data.reviews.totalPages}
              onClick={() => setReviewPage(data.reviews.page + 1)}
            >
              Next linked reviews
            </button>
          </nav>
          <details>
            <summary>Study journal version history</summary>
            <p>
              Versions retain notes, hints, solutions, concepts and the notebook
              reference captured at save time.
            </p>
            {data.history.items.map((v) => (
              <details key={v.revision}>
                <summary>
                  Journal version {v.revision} ·{" "}
                  {new Date(v.updatedAt).toLocaleString()}
                </summary>
                <SafeMarkdown body={v.document.notes} />
                <details>
                  <summary>Historical hints</summary>
                  <SafeMarkdown body={v.document.hints} />
                </details>
                <details>
                  <summary>Reveal historical solution</summary>
                  <SafeMarkdown body={v.document.solution} />
                </details>
                <p>
                  Concepts: {v.document.concepts.join(", ") || "None"}.
                  Notebook: {v.document.notebook?.title ?? "None"}.
                </p>
              </details>
            ))}
            <nav
              className="pagination"
              aria-label="Academy journal history pages"
            >
              <button
                disabled={pending || data.history.page <= 1}
                onClick={() => setHistoryPage(data.history.page - 1)}
              >
                Previous journal versions
              </button>
              <span>
                Page {data.history.page} of {data.history.totalPages}
              </span>
              <button
                disabled={
                  pending || data.history.page >= data.history.totalPages
                }
                onClick={() => setHistoryPage(data.history.page + 1)}
              >
                Next journal versions
              </button>
            </nav>
          </details>
        </>
      )}
    </section>
  );
});
