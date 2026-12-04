"use client";
import { memo, useState, useEffect, useCallback, useRef } from "react";
import type { readReview } from "@/services/recall-review";
import { ratingLabels } from "@/lib/recall-review";
import { SafeMarkdown } from "./safe-markdown";
type Data = Awaited<ReturnType<typeof readReview>>;
export const RecallReviewPanel = memo(function RecallReviewPanel({
  deckId,
  deckRevision,
  archived,
}: {
  deckId?: string;
  deckRevision?: number;
  archived: boolean;
}) {
  const [data, setData] = useState<Data>(),
    [page, setPage] = useState(1),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [correction, setCorrection] = useState<{
    eventId: string;
    scheduleRevision: number;
    q: number;
  } | null>(null);
  const alive = useRef(true),
    generation = useRef(0),
    heading = useRef<HTMLHeadingElement>(null),
    receipt = useRef<{ key: string; id: string } | undefined>(undefined);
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
  const load = useCallback(async () => {
    const ticket = ++generation.current;
    try {
      const response = await fetch(
        "/api/recall-review?" +
          new URLSearchParams({
            ...(deckId ? { deckId } : {}),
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
            : "Review unavailable. Saved progress is preserved.",
        );
    }
  }, [deckId, page]);
  const latestLoad = useRef(load);
  useEffect(() => {
    latestLoad.current = load;
    const timer = setTimeout(() => void load(), 0);
    return () => {
      clearTimeout(timer);
      invalidate();
    };
  }, [load, invalidate, deckRevision]);
  async function send(fields: Record<string, unknown>) {
    const key = JSON.stringify(fields);
    if (receipt.current?.key !== key)
      receipt.current = { key, id: crypto.randomUUID() };
    setPending(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/recall-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...fields, id: receipt.current.id }),
      });
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (!alive.current) return;
      receipt.current = undefined;
      if (fields.action === "correct") setCorrection(null);
      await latestLoad.current();
      if (alive.current) {
        setMessage(
          fields.action === "rate"
            ? "Self-rating and schedule saved atomically. Check the history for the next due time."
            : fields.action === "correct"
              ? "Rating correction saved as a new event. Original events remain unchanged."
              : fields.action === "reveal"
                ? "Answer revealed. Compare your recall before selecting a self-rating."
                : fields.action === "practice"
                  ? "Practice finished. The schedule was not advanced again."
                  : fields.action === "skip"
                    ? "Card skipped. Its schedule was not changed."
                    : fields.action === "abandon"
                      ? "Session ended. Saved ratings remain; unrated cards keep their previous schedules."
                      : "Review queue saved. You can resume it after reload or restart.",
        );
        heading.current?.focus();
      }
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof Error
            ? e.message
            : "Action failed. Reload saved progress before retrying uncertain work.",
        );
    } finally {
      if (alive.current) setPending(false);
    }
  }
  const active = data?.active,
    current = active?.current;
  const act = (action: string, q?: number) => {
    if (active)
      void send({
        action,
        sessionId: active.id,
        revision: active.revision,
        ordinal: active.position,
        ...(q !== undefined ? { q } : {}),
      });
  };
  return (
    <section
      className="panel cve-panel spaced-review"
      aria-labelledby="recall-review-title"
    >
      <h3 id="recall-review-title" ref={heading} tabIndex={-1}>
        Spaced repetition review
      </h3>
      <p>
        GapSound SM-2 adaptation v1 uses self-rated recall, not automatic
        grading or measured mastery. Reveal the saved answer before rating.
        Grades 0–2 reset the successful sequence; grades 3–5 progress through 1
        day, 6 days, then an easiness-based interval. Due instants use fixed
        24-hour UTC days and display in your timezone.
      </p>
      <p>
        One saved global session, at most 50 due cards plus 20 new cards per
        queue. Across all decks: 20 new cards and 200 scheduled ratings per UTC
        day. Grades below 4 append one ungraded practice repeat; practice does
        not advance the schedule. No study-session time is added.
      </p>
      <button
        disabled={pending}
        onClick={() => {
          setError("");
          void load();
        }}
      >
        Reload saved review progress and counts
      </button>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {!data && <p role="status">Loading saved review progress…</p>}
      {data?.clockBlocked && (
        <p role="alert">
          The system clock is earlier than the last review action. Reads remain
          available; restore the clock or wait before writing. Saved progress is
          preserved.
        </p>
      )}
      {data?.availability && (
        <>
          <p>
            Selected deck: {data.availability.due} due now;{" "}
            {data.availability.new} new. UTC {data.availability.day.day}:{" "}
            {data.availability.newRemaining} new-card ratings and{" "}
            {data.availability.reviewsRemaining} total ratings remain today.
            Archived decks cannot start reviews.
          </p>
          <button
            disabled={
              pending ||
              !!active ||
              archived ||
              data.availability.archived ||
              data.clockBlocked
            }
            onClick={() => void send({ action: "start", deckId, deckRevision })}
          >
            Start bounded review for selected deck
          </button>
        </>
      )}
      {!deckId && (
        <p>
          Open a deck below to start a new queue. Any existing active queue
          resumes here automatically.
        </p>
      )}
      {active && current ? (
        <section aria-labelledby="recall-current-title">
          <h4 id="recall-current-title">Saved queue: {active.deckTitle}</h4>
          <p>
            Item {active.position + 1} of {active.total} ·{" "}
            {current.round === "practice"
              ? "Ungraded practice repeat"
              : "Scheduled self-rating"}{" "}
            · Card version {current.cardRevision}. Policy: {active.policy}.
          </p>
          {(current.sourceChanged || current.scheduleChanged) && (
            <p role="alert">
              Card, deck or schedule changed since this queue was captured. This
              is the historical prompt. Skip it before starting a queue with
              current content; scheduled ratings are blocked.
            </p>
          )}
          <SafeMarkdown body={current.prompt} />
          <p>Topic tags: {current.tags.join(", ") || "None"}.</p>
          {!current.revealed ? (
            <button
              disabled={pending || data.clockBlocked}
              onClick={() => act("reveal")}
            >
              Reveal review answer
            </button>
          ) : (
            <>
              <h4>Saved answer and explanation</h4>
              <SafeMarkdown body={current.answer ?? ""} />
              <SafeMarkdown body={current.explanation ?? ""} />
              {current.provenance.length > 0 && (
                <p>Source references are user-entered and unverified.</p>
              )}
              {current.provenance.map((url, i) => (
                <p key={i}>
                  <a href={url} target="_blank" rel="noopener noreferrer">
                    Authored reference {i + 1}
                  </a>
                </p>
              ))}
              {current.round === "practice" ? (
                <button
                  disabled={pending || data.clockBlocked}
                  onClick={() => act("practice")}
                >
                  Finish ungraded practice
                </button>
              ) : (
                <div className="input-row">
                  {ratingLabels.map((label, q) => (
                    <button
                      key={q}
                      disabled={
                        pending ||
                        data.clockBlocked ||
                        current.sourceChanged ||
                        current.scheduleChanged
                      }
                      onClick={() => act("rate", q)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          <div className="input-row">
            <button
              disabled={pending || data.clockBlocked}
              onClick={() => act("skip")}
            >
              Skip current card without rescheduling
            </button>
            <button
              disabled={pending || data.clockBlocked}
              onClick={() => act("abandon")}
            >
              End session and retain saved ratings
            </button>
          </div>
        </section>
      ) : (
        data && (
          <p>
            No active saved review session. New sessions include only currently
            due or eligible new cards.
          </p>
        )
      )}
      {correction && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void send({ action: "correct", ...correction });
          }}
        >
          <h4>Correct a latest self-rating</h4>
          <p>
            Event {correction.eventId}. This appends an audit event and
            recalculates from the original pre-rating state and original grading
            instant. It does not rewrite content, move the saved queue or
            add/remove practice repeats. A later rating/correction makes this
            draft stale.
          </p>
          <label>
            Corrected self-rating
            <select
              disabled={pending}
              value={correction.q}
              onChange={(e) =>
                setCorrection((c) =>
                  c ? { ...c, q: Number(e.target.value) } : null,
                )
              }
            >
              {ratingLabels.map((label, q) => (
                <option key={q} value={q}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <div className="input-row">
            <button disabled={pending || data?.clockBlocked}>
              Save auditable rating correction
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setCorrection(null)}
            >
              Discard correction draft
            </button>
          </div>
        </form>
      )}
      {data && (
        <details>
          <summary>
            Review event history ({data.history.total})
            {deckId ? " for selected deck" : " across decks"}
          </summary>
          <ol>
            {data.history.items.map((e) => (
              <li key={e.id}>
                <p>
                  {e.kind} · {new Date(e.createdAt).toLocaleString()} · Card
                  version {e.cardRevision ?? "unavailable"}
                </p>
                {e.prompt && <p>{e.prompt}</p>}
                {e.payload.q !== null && (
                  <p>
                    Self-rating {e.payload.q}. Interval{" "}
                    {e.payload.after?.intervalDays} days; easiness{" "}
                    {e.payload.after?.ease}; successful sequence{" "}
                    {e.payload.after?.repetitions}; lapses{" "}
                    {e.payload.after?.lapses}. Next due{" "}
                    {e.payload.after?.dueAt
                      ? new Date(e.payload.after.dueAt).toLocaleString()
                      : "Unknown"}
                    . UTC {e.payload.after?.dueAt}. Policy {e.policy}.
                  </p>
                )}
                {e.payload.baseEventId && (
                  <p>
                    Correction of event {e.payload.baseEventId}; original
                    grading instant {e.payload.anchor}.
                  </p>
                )}
                {e.canCorrect && (
                  <button
                    disabled={pending || !!correction || data.clockBlocked}
                    onClick={() =>
                      setCorrection({
                        eventId: e.id,
                        scheduleRevision: e.scheduleRevision!,
                        q: e.payload.q!,
                      })
                    }
                  >
                    Correct latest rating {e.id}
                  </button>
                )}
              </li>
            ))}
          </ol>
          <nav className="pagination" aria-label="Review event history pages">
            <button
              disabled={pending || data.history.page <= 1}
              onClick={() => setPage(data.history.page - 1)}
            >
              Previous review events
            </button>
            <span>
              Page {data.history.page} of {data.history.totalPages}
            </span>
            <button
              disabled={pending || data.history.page >= data.history.totalPages}
              onClick={() => setPage(data.history.page + 1)}
            >
              Next review events
            </button>
          </nav>
        </details>
      )}
    </section>
  );
});
