"use client";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { readQuizAttempts } from "@/services/quizzes";
import { SafeMarkdown } from "./safe-markdown";
type Data = Awaited<ReturnType<typeof readQuizAttempts>>;
type Active = NonNullable<Data["active"]>;
type AttemptPoster = (
  fields: Record<string, unknown>,
) => Promise<Data | undefined>;
function Score({ score }: { score: Active["score"] }) {
  return (
    <>
      <p>
        Authored-key multiple choice: {score.choice.correct} correct of{" "}
        {score.choice.answered} submitted answers · {score.choice.total} total
        multiple-choice questions in this frozen quiz · {score.choice.skipped}{" "}
        skipped. Unanswered/skipped questions are excluded from the
        submitted-answer denominator. This is not a mastery score.
      </p>
      <p>
        Written responses: {score.written.submitted} submitted of{" "}
        {score.written.total}; {score.written.selfAssessed} self-assessed. Needs
        work: {score.written.needsWork}; partial: {score.written.partial};
        confident: {score.written.confident}. These self-reports are not
        objective grades.
      </p>
    </>
  );
}
function Question({ q }: { q: NonNullable<Active["current"]>["question"] }) {
  return (
    <>
      <SafeMarkdown body={q.prompt} />
      {q.code && (
        <>
          <p>Static pseudocode/text only. Nothing executes.</p>
          <pre className="notice-text">
            <code>{q.code}</code>
          </pre>
        </>
      )}
    </>
  );
}
function Feedback({ current }: { current: NonNullable<Active["current"]> }) {
  return current.question.guide ? (
    <section aria-label="Saved quiz answer feedback">
      <h5>
        {current.question.kind === "choice"
          ? "Authored-key answer feedback"
          : "Answer guide for self-assessment"}
      </h5>
      {current.question.kind === "choice" && (
        <p>
          {current.answer?.correct
            ? "Correct against the frozen authored key."
            : "Incorrect against the frozen authored key."}
        </p>
      )}
      <SafeMarkdown body={current.question.guide} />
      {current.question.choices.map((c) => (
        <div key={c.id}>
          <p>
            {c.id === current.question.correctChoiceId
              ? "Keyed choice: "
              : "Choice: "}
            {c.text}
          </p>
          <SafeMarkdown body={c.explanation ?? ""} />
        </div>
      ))}
    </section>
  ) : null;
}
export const QuizAttemptPanel = memo(function QuizAttemptPanel({
  refreshKey,
}: {
  refreshKey: number;
}) {
  const [data, setData] = useState<Data>(),
    [page, setPage] = useState(1),
    [selected, setSelected] = useState<string>(),
    [eventPage, setEventPage] = useState(1),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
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
        "/api/quizzes?" +
          new URLSearchParams({
            mode: "attempts",
            page: String(page),
            eventPage: String(eventPage),
            ...(selected ? { attemptId: selected } : {}),
          }),
      );
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (!alive.current || ticket !== generation.current) return;
      setData(value);
      return value as Data;
    } catch (e) {
      if (alive.current && ticket === generation.current)
        setError(
          e instanceof Error ? e.message : "Saved quiz progress unavailable",
        );
    }
  }, [page, eventPage, selected]);
  const latestLoad = useRef(load);
  useEffect(() => {
    latestLoad.current = load;
    const timer = setTimeout(() => void load(), 0);
    return () => {
      clearTimeout(timer);
      invalidate();
    };
  }, [load, invalidate, refreshKey]);
  const post: AttemptPoster = async (fields) => {
    const key = JSON.stringify(fields);
    if (receipt.current?.key !== key)
      receipt.current = { key, id: crypto.randomUUID() };
    setPending(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "attempt",
          payload: { ...fields, id: receipt.current.id },
        }),
      });
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (!alive.current) return;
      receipt.current = undefined;
      const next = await latestLoad.current();
      if (alive.current) {
        setMessage(
          fields.action === "save-answer"
            ? "Answer draft saved locally. It will resume after reload or restart."
            : fields.action === "submit"
              ? "Final answer saved. Feedback uses the frozen authored key or a self-assessment guide."
              : fields.action === "assess"
                ? "Self-assessment saved separately from objective multiple-choice scores."
                : fields.action === "skip"
                  ? "Question skipped without a grade."
                  : fields.action === "abandon"
                    ? "Attempt ended. Saved answers and events remain in history."
                    : "Saved quiz position advanced.",
        );
        heading.current?.focus();
      }
      return next;
    } catch (e) {
      if (alive.current)
        setError(
          (e instanceof Error ? e.message : "Quiz action failed") +
            " Local edits are preserved. Reload saved progress before retrying uncertain work.",
        );
    } finally {
      if (alive.current) setPending(false);
    }
  };
  return (
    <section
      className="panel cve-panel spaced-review"
      aria-labelledby="quiz-attempt-title"
    >
      <h4 id="quiz-attempt-title" ref={heading} tabIndex={-1}>
        Saved quiz attempts
      </h4>
      <p>
        One active quiz attempt resumes automatically. Explicitly save an answer
        draft or submit it before leaving/reloading; unsaved local edits are
        lost on navigation. Submitted answers are final. Retake a quiz for
        another answer; previous attempts remain intact. Card review schedules
        and training minutes are unchanged.
      </p>
      <p>
        Saved answer drafts, submissions and earlier text later edited out
        remain in action history and unencrypted local backups. There is no
        automatic erasure. Save or copy local edits before reloading progress if
        another tab may have advanced the question.
      </p>
      <button
        disabled={pending}
        onClick={() => {
          setError("");
          void load();
        }}
      >
        Reload saved quiz progress
      </button>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {!data && <p role="status">Loading saved quiz attempts…</p>}
      {data?.active ? (
        <>
          <h4>Active quiz: {data.active.title}</h4>
          <p>
            Frozen quiz version {data.active.quizRevision} · Grading policy{" "}
            {data.active.policy} · Question {data.active.position + 1} of{" "}
            {data.active.total}.
          </p>
          {data.active.sourceChanged && (
            <p>
              The quiz was edited or archived after this attempt started.
              Continue with its frozen original prompts/key; results describe
              that version.
            </p>
          )}
          <Score score={data.active.score} />
          <AttemptAnswer
            key={data.active.id + ":" + data.active.position}
            active={data.active}
            pending={pending}
            post={post}
          />
        </>
      ) : (
        data && (
          <p>
            No active quiz attempt. Start a saved quiz from the library below.
          </p>
        )
      )}
      {data && (
        <details>
          <summary>Quiz attempt history ({data.history.total})</summary>
          <ol>
            {data.history.items.map((a) => (
              <li key={a.id}>
                <p>
                  {a.status} · Quiz {a.quizId} version {a.quizRevision} ·
                  Started {new Date(a.createdAt).toLocaleString()}
                </p>
                <button
                  disabled={pending}
                  onClick={() => {
                    setSelected(a.id);
                    setEventPage(1);
                  }}
                >
                  Inspect quiz attempt {a.id}
                </button>
              </li>
            ))}
          </ol>
          <nav className="pagination" aria-label="Quiz attempt history pages">
            <button
              disabled={pending || data.history.page <= 1}
              onClick={() => setPage(data.history.page - 1)}
            >
              Previous quiz attempts
            </button>
            <span>
              Page {data.history.page} of {data.history.totalPages}
            </span>
            <button
              disabled={pending || data.history.page >= data.history.totalPages}
              onClick={() => setPage(data.history.page + 1)}
            >
              Next quiz attempts
            </button>
          </nav>
        </details>
      )}
      {data?.detail && (
        <section aria-label="Selected quiz attempt history">
          <h4>Frozen attempt: {data.detail.attempt.title}</h4>
          <p>
            {data.detail.attempt.status} · Quiz version{" "}
            {data.detail.attempt.quizRevision} · {data.detail.attempt.policy}.
            Event sequences, not clock duration, preserve action order.
          </p>
          <Score score={data.detail.attempt.score} />
          {data.detail.questions.map((item) => (
            <details key={item.question.id}>
              <summary>
                Question {item.ordinal + 1} · {item.question.kind} ·{" "}
                {item.answer?.status ?? "unanswered"}
              </summary>
              <Question q={item.question} />
              {item.answer && (
                <>
                  <p>
                    Saved selected choice ID:{" "}
                    {item.answer.answer.choiceId ?? "None"}; self-assessment:{" "}
                    {item.answer.selfRating ?? "None"}.
                  </p>
                  <SafeMarkdown body={item.answer.answer.text} />
                </>
              )}
              <Feedback current={item} />
            </details>
          ))}
          <details>
            <summary>
              Immutable quiz action events ({data.detail.events.total})
            </summary>
            <ol>
              {data.detail.events.items.map((e) => (
                <li key={e.id}>
                  Sequence {e.seq} · {e.kind} · Question {e.ordinal + 1} ·{" "}
                  {new Date(e.createdAt).toLocaleString()}
                  <details>
                    <summary>Saved answer transition</summary>
                    <pre className="notice-text">
                      {JSON.stringify(e.payload, null, 2)}
                    </pre>
                  </details>
                </li>
              ))}
            </ol>
            <nav className="pagination" aria-label="Quiz action event pages">
              <button
                disabled={pending || data.detail.events.page <= 1}
                onClick={() => setEventPage(data.detail!.events.page - 1)}
              >
                Previous quiz action events
              </button>
              <span>
                Page {data.detail.events.page} of{" "}
                {data.detail.events.totalPages}
              </span>
              <button
                disabled={
                  pending ||
                  data.detail.events.page >= data.detail.events.totalPages
                }
                onClick={() => setEventPage(data.detail!.events.page + 1)}
              >
                Next quiz action events
              </button>
            </nav>
          </details>
        </section>
      )}
    </section>
  );
});
function AttemptAnswer({
  active,
  pending,
  post,
}: {
  active: Active;
  pending: boolean;
  post: AttemptPoster;
}) {
  const initial = active.current!,
    [answer, setAnswer] = useState(
      () =>
        initial.answer?.answer ?? { choiceId: null as string | null, text: "" },
    ),
    [baseRevision, setBaseRevision] = useState(active.revision),
    [dirty, setDirty] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const current = active.current!,
    submitted = !!current.answer && current.answer.status !== "draft";
  async function act(action: string, extra: Record<string, unknown> = {}) {
    const next = await post({
      action,
      attemptId: active.id,
      revision: baseRevision,
      ordinal: active.position,
      ...extra,
    });
    if (!alive.current) return;
    if (
      next?.active?.id === active.id &&
      next.active.position === active.position
    ) {
      setBaseRevision(next.active.revision);
      setAnswer(
        next.active.current?.answer?.answer ?? { choiceId: null, text: "" },
      );
      setDirty(false);
    }
  }
  return (
    <section aria-label="Current quiz question">
      <p>
        {current.question.kind} · Question identity {current.question.id} at
        quiz version {active.quizRevision}.{" "}
        {dirty
          ? "Local answer edits are not yet saved."
          : "Loaded saved answer state."}
      </p>
      {baseRevision !== active.revision && (
        <p role="alert">
          Saved progress changed. Local answer edits remain; explicitly discard
          them to use the loaded saved state.
        </p>
      )}
      <Question q={current.question} />
      {!submitted && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void act("submit", { answer });
          }}
        >
          {current.question.kind === "choice" ? (
            <fieldset>
              <legend>Select one answer for this question</legend>
              {current.question.choices.map((choice) => (
                <label key={choice.id}>
                  <input
                    type="radio"
                    name={"quiz-choice-" + current.question.id}
                    checked={answer.choiceId === choice.id}
                    disabled={pending}
                    onChange={() => {
                      setAnswer({ choiceId: choice.id, text: "" });
                      setDirty(true);
                    }}
                  />
                  {choice.text}
                </label>
              ))}
            </fieldset>
          ) : (
            <label>
              Your written quiz response
              <textarea
                rows={5}
                maxLength={4000}
                value={answer.text}
                disabled={pending}
                onChange={(e) => {
                  setAnswer({ choiceId: null, text: e.target.value });
                  setDirty(true);
                }}
              />
            </label>
          )}
          <div className="input-row">
            <button
              type="button"
              disabled={pending}
              onClick={() => void act("save-answer", { answer })}
            >
              Save quiz answer draft
            </button>
            <button
              disabled={
                pending ||
                (current.question.kind === "choice"
                  ? !answer.choiceId
                  : !answer.text.trim())
              }
            >
              Submit final quiz answer and reveal feedback
            </button>
          </div>
        </form>
      )}
      <button
        disabled={pending}
        onClick={() => {
          setAnswer(current.answer?.answer ?? { choiceId: null, text: "" });
          setBaseRevision(active.revision);
          setDirty(false);
        }}
      >
        Discard local answer and use loaded saved progress
      </button>
      <Feedback current={current} />
      {current.question.kind !== "choice" &&
        current.answer?.status === "submitted" && (
          <fieldset>
            <legend>
              After comparing your response with the guide, self-assess it
            </legend>
            <p>No automatic free-text understanding or grade is claimed.</p>
            <div className="input-row">
              {(
                [
                  ["needs-work", "Needs work"],
                  ["partial", "Partial"],
                  ["confident", "Confident"],
                ] as const
              ).map(([rating, label]) => (
                <button
                  key={rating}
                  disabled={pending}
                  onClick={() => void act("assess", { rating })}
                >
                  Self-assess: {label}
                </button>
              ))}
            </div>
          </fieldset>
        )}
      {current.answer?.selfRating && (
        <p>
          Recorded self-assessment: {current.answer.selfRating}; objective
          grade: none.
        </p>
      )}
      <div className="input-row">
        {submitted ? (
          <button
            disabled={
              pending ||
              (current.question.kind !== "choice" &&
                current.answer?.status !== "assessed")
            }
            onClick={() => void act("advance")}
          >
            {active.position + 1 === active.total
              ? "Finish quiz attempt"
              : "Next quiz question"}
          </button>
        ) : (
          <button disabled={pending} onClick={() => void act("skip")}>
            Skip quiz question without grade
          </button>
        )}
        <button disabled={pending} onClick={() => void act("abandon")}>
          End quiz attempt and retain saved answers
        </button>
      </div>
    </section>
  );
}
