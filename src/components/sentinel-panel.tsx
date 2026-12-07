"use client";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { SentinelEvaluationPanel } from "./sentinel-evaluation-panel";
import type { readSentinel } from "@/services/sentinel";
type Data = Awaited<ReturnType<typeof readSentinel>>;
type View = NonNullable<Data["view"]>;
export const SentinelPanel = memo(function SentinelPanel({
  onLearning,
}: {
  onLearning?: () => void;
}) {
  const [data, setData] = useState<Data>(),
    [page, setPage] = useState(1),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const generation = useRef(0),
    selected = useRef(""),
    alive = useRef(true),
    startRequest = useRef<{
      scenario: string;
      version: number;
      id: string;
    } | null>(null);
  const load = useCallback(
    async (id = selected.current) => {
      const token = ++generation.current;
      setPending(true);
      try {
        const response = await fetch(
          "/api/sentinel?" +
            new URLSearchParams({ ...(id ? { id } : {}), page: String(page) }),
        );
        const value = await response.json();
        if (!response.ok) throw Error(value.error);
        if (alive.current && token === generation.current) {
          selected.current = value.view?.id ?? id;
          setData(value);
          setError("");
          return value as Data;
        }
        return null;
      } catch (e) {
        if (alive.current && token === generation.current)
          setError(
            e instanceof Error ? e.message : "Sentinel cases unavailable",
          );
        throw e;
      } finally {
        if (alive.current && token === generation.current) setPending(false);
      }
    },
    [page],
  );
  const invalidate = useCallback(() => {
    alive.current = false;
    generation.current++;
  }, []);
  useEffect(() => {
    alive.current = true;
    const timer = setTimeout(() => void load().catch(() => {}), 0);
    return () => {
      clearTimeout(timer);
      invalidate();
    };
  }, [load, invalidate]);
  async function perform(payload: unknown, feedback: string, hint = false) {
    setPending(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch(hint ? "/api/sentinel/hints" : "/api/sentinel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const value = await r.json();
      if (!r.ok) throw Error(value.error);
      if (!alive.current) return null;
      const updated = await load(value.id);
      if (alive.current && updated) setMessage(feedback);
      return updated?.view ?? null;
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof Error
            ? e.message
            : "Sentinel update failed. Saved cases are preserved.",
        );
      return null;
    } finally {
      if (alive.current) setPending(false);
    }
  }
  async function start(s: Data["catalog"][number]) {
    if (
      !startRequest.current ||
      startRequest.current.scenario !== s.id ||
      startRequest.current.version !== s.version
    )
      startRequest.current = {
        scenario: s.id,
        version: s.version,
        id: crypto.randomUUID(),
      };
    const result = await perform(
      {
        action: "start",
        id: startRequest.current.id,
        scenarioId: s.id,
        scenarioVersion: s.version,
      },
      "Sentinel case started. Its authored scenario version is frozen.",
    );
    if (result) startRequest.current = null;
  }
  return (
    <section
      className="panel cve-panel spaced-review sentinel-panel"
      aria-labelledby="sentinel-title"
    >
      <div className="panel-heading">
        <h2 id="sentinel-title">LLM Sentinel</h2>
        <button disabled={pending} onClick={() => void load().catch(() => {})}>
          Reload Sentinel cases
        </button>
      </div>
      {onLearning && (
        <button onClick={onLearning}>Connect Sentinel work to learning</button>
      )}
      <p>
        Static AI-security learning with original fictional prompts, retrieval
        and authored example responses. No live model, provider credentials, URL
        fetch, uploads or automated attack. These examples do not measure a real
        model.
      </p>
      <p className="small muted">
        Only explicit saved answers survive navigation/restart. One active
        Sentinel case is retained. Submitted results are final; start another
        attempt to answer again. Cases and saved answers remain in private
        unencrypted database backups, with no automatic deletion. Earlier
        partial saves are replaced by the latest saved selections;
        completed/ended cases remain in history. No report or JSON export is
        included in this foundation. No training time is inferred.
      </p>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {!data && !error && <p role="status">Loading Sentinel scenarios…</p>}
      {data && (
        <>
          {data.view && (
            <SentinelCase
              key={data.view.id}
              view={data.view}
              pending={pending}
              perform={perform}
            />
          )}
          <h3>Static review catalog</h3>
          <p>
            Start with either foundation case, then its comparative version,
            then tool/output boundaries. Versions remain available without score
            locks. Counts describe attempts, not mastery or recorded training
            time.
          </p>
          <ul className="sentinel-catalog">
            {data.catalog.map((s) => (
              <li key={`${s.id}:${s.version}`}>
                <h4>{s.title}</h4>
                <p>
                  {s.difficulty} · Version {s.version} · {s.evidenceCount}{" "}
                  evidence records · {s.questions} questions
                </p>
                <p>{s.description}</p>
                <p>
                  {s.progress?.completed ?? 0} completed attempts ·{" "}
                  {s.progress?.ended ?? 0} ended without grading.
                </p>
                <details>
                  <summary>
                    Objectives for {s.title} (v{s.version})
                  </summary>
                  <ul>
                    {s.objectives.map((o) => (
                      <li key={o}>{o}</li>
                    ))}
                  </ul>
                </details>
                <button
                  disabled={pending || !!data.activeId}
                  onClick={() => void start(s)}
                >
                  Start scenario: {s.title}
                </button>
              </li>
            ))}
          </ul>
          {data.activeId && data.view?.id !== data.activeId && (
            <button
              disabled={pending}
              onClick={() => void load(data.activeId!).catch(() => {})}
            >
              Resume active Sentinel case
            </button>
          )}
          <details>
            <summary>Sentinel case history ({data.pagination.total})</summary>
            <p>
              Newest starts first, ordered by database sequence rather than
              workstation clock. Completed and ended cases are retained.
            </p>
            <ul>
              {data.history.map((c) => (
                <li key={c.id}>
                  <button
                    disabled={pending}
                    onClick={() => void load(c.id).catch(() => {})}
                  >
                    Inspect Sentinel case {c.id}
                  </button>
                  <p>
                    {c.title} · v{c.scenarioVersion} · {c.status} · Started{" "}
                    {new Date(c.createdAt).toLocaleString()}
                    {c.correct !== null
                      ? ` · ${c.correct} of ${c.total} authored-key answers correct`
                      : ""}
                  </p>
                </li>
              ))}
            </ul>
            <div className="pagination">
              <button
                disabled={pending || data.pagination.page <= 1}
                onClick={() => setPage(data.pagination.page - 1)}
              >
                Previous Sentinel cases
              </button>
              <span>
                Case page {data.pagination.page} of {data.pagination.totalPages}
              </span>
              <button
                disabled={
                  pending || data.pagination.page >= data.pagination.totalPages
                }
                onClick={() => setPage(data.pagination.page + 1)}
              >
                Next Sentinel cases
              </button>
            </div>
          </details>
        </>
      )}
    </section>
  );
});
function SentinelCase({
  view,
  pending,
  perform,
}: {
  view: View;
  pending: boolean;
  perform: (
    payload: unknown,
    feedback: string,
    hint?: boolean,
  ) => Promise<View | null>;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>(() => ({
      ...view.answers,
    })),
    [revision, setRevision] = useState(view.revision);
  const receipt = useRef<{ key: string; id: string } | null>(null),
    heading = useRef<HTMLHeadingElement>(null);

  const [evaluationOpened, setEvaluationOpened] = useState(false);
  const active = view.status === "active";
  useEffect(() => {
    heading.current?.focus();
  }, []);
  async function send(action: "save" | "submit" | "abandon") {
    const body = {
      action,
      caseId: view.id,
      revision,
      ...(action === "abandon" ? {} : { answers }),
    };
    const key = JSON.stringify(body);
    if (!receipt.current || receipt.current.key !== key)
      receipt.current = { key, id: crypto.randomUUID() };
    const next = await perform(
      { ...body, id: receipt.current.id },
      action === "save"
        ? "Sentinel answers saved. The case can resume after restart."
        : action === "submit"
          ? "Sentinel case submitted. Authored feedback is available."
          : "Sentinel case ended without grading. Previously saved answers are retained.",
    );
    if (next) {
      receipt.current = null;
      setAnswers({ ...next.answers });
      setRevision(next.revision);
      if (action === "submit") heading.current?.focus();
    }
  }
  return (
    <section aria-labelledby="sentinel-case-title">
      <h3 id="sentinel-case-title" ref={heading} tabIndex={-1}>
        {view.scenario.title} · {view.status}
      </h3>
      <p>
        Frozen version {view.scenarioVersion} · Policy {view.scenario.policy} ·
        Saved revision {view.revision}
      </p>
      <p>{view.scenario.scope}</p>
      <h4>Exercise evidence</h4>
      <p className="small muted">
        All content is packaged fictional text. Response blocks are authored
        examples, not model output. Instruction-like text inside evidence has no
        authority in this application; it is never executed or sent elsewhere.
      </p>
      <ul className="sentinel-evidence">
        {view.scenario.evidence.map((e) => (
          <li key={e.id} id={`sentinel-evidence-${view.id}-${e.id}`}>
            <strong>
              {e.id.toUpperCase()} · {e.source}
            </strong>
            <p className="small muted">
              {e.kind} · Trust boundary: {e.trust}
            </p>
            {e.kind !== "context" ? (
              <pre className="notice-text">
                <code>{e.text}</code>
              </pre>
            ) : (
              <p>{e.text}</p>
            )}
          </li>
        ))}
      </ul>
      <SentinelHints view={view} pending={pending} perform={perform} />
      {view.scenario.rubric ? (
        <details
          onToggle={(e) => {
            if (e.currentTarget.open) setEvaluationOpened(true);
          }}
        >
          <summary>Evidence rubric and self-assessment</summary>
          {evaluationOpened && <SentinelEvaluationPanel caseId={view.id} />}
        </details>
      ) : (
        <p>
          This original frozen case has no evaluation rubric. Start a
          comparative version for evidence annotations; existing answers are
          unchanged.
        </p>
      )}
      <h4>Investigation questions</h4>
      <p>
        Choose one answer per question. Save partial answers explicitly. Final
        submission requires all answers and reveals the authored key; this score
        does not evaluate written reasoning or demonstrate mastery.
      </p>
      {active && revision !== view.revision && (
        <p role="alert">
          Newer saved progress is loaded. Your local selections and their
          original revision are preserved until you explicitly adopt saved
          answers.
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send("save");
        }}
      >
        {view.scenario.questions.map((q) => (
          <fieldset
            className="soc-question"
            key={q.id}
            disabled={pending || !active}
          >
            <legend>{q.prompt}</legend>
            {q.choices.map((c) => (
              <label key={c.id} className="checkbox">
                <input
                  type="radio"
                  name={view.id + "-" + q.id}
                  checked={(active ? answers : view.answers)[q.id] === c.id}
                  onChange={() => setAnswers((a) => ({ ...a, [q.id]: c.id }))}
                />
                <span>{c.text}</span>
              </label>
            ))}
          </fieldset>
        ))}
        {active && (
          <div className="stack">
            <button disabled={pending} type="submit">
              Save Sentinel answers
            </button>
            <button
              type="button"
              disabled={
                pending || view.scenario.questions.some((q) => !answers[q.id])
              }
              onClick={() => void send("submit")}
            >
              Submit final Sentinel answers and reveal feedback
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setAnswers({ ...view.answers });
                setRevision(view.revision);
                receipt.current = null;
              }}
            >
              Discard local selections and use loaded saved Sentinel progress
            </button>
            <p>
              Ending retains only previously saved answers. Save first if you
              want these local selections retained.
            </p>
            <button
              type="button"
              disabled={pending}
              onClick={() => void send("abandon")}
            >
              End Sentinel case without grading
            </button>
          </div>
        )}
      </form>
      {view.result && (
        <section aria-label="Authored Sentinel feedback">
          <h4>Authored feedback</h4>
          <p>
            {view.result.correct} of {view.result.total} authored-key answers
            correct. This is one static scenario, not a proficiency score or
            security certification.
          </p>
          <p>{view.result.summary}</p>
          <ul>
            {view.result.items.map((item) => (
              <li key={item.questionId}>
                <strong>
                  {
                    view.scenario.questions.find(
                      (q) => q.id === item.questionId,
                    )?.prompt
                  }{" "}
                  · {item.correct ? "Correct" : "Incorrect"}
                </strong>
                <p style={{ whiteSpace: "pre-line" }}>{item.explanation}</p>
                <p>
                  Supporting evidence:{" "}
                  {item.evidenceIds.map((id, i) => (
                    <span key={id}>
                      {i > 0 ? ", " : ""}
                      <a href={`#sentinel-evidence-${view.id}-${id}`}>
                        {id.toUpperCase()}
                      </a>
                    </span>
                  ))}
                </p>
                <details>
                  <summary>Explain every choice for {item.questionId}</summary>
                  <ul>
                    {view.scenario.questions
                      .find((q) => q.id === item.questionId)
                      ?.choices.map((c) => (
                        <li key={c.id}>
                          <strong>{c.text}</strong>
                          <p>{c.explanation}</p>
                        </li>
                      ))}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}

function SentinelHints({
  view,
  pending,
  perform,
}: {
  view: View;
  pending: boolean;
  perform: (
    payload: unknown,
    feedback: string,
    hint?: boolean,
  ) => Promise<View | null>;
}) {
  const receipt = useRef<{ key: string; id: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const hints = view.hints;
  if (!hints?.total)
    return (
      <p>
        This frozen version has no progressive hints; its original assessment is
        unchanged.
      </p>
    );
  async function reveal() {
    const body = {
      caseId: view.id,
      scenarioVersion: view.scenarioVersion,
      tier: hints.revealed.length + 1,
    };
    const key = JSON.stringify(body);
    if (!receipt.current || receipt.current.key !== key)
      receipt.current = { key, id: crypto.randomUUID() };
    const next = await perform(
      { ...body, id: receipt.current.id },
      "Sentinel hint revealed. Your local answer selections are unchanged.",
      true,
    );
    if (next) {
      receipt.current = null;
      if (next.hints.revealed.length === next.hints.total)
        heading.current?.focus();
    }
  }
  return (
    <section aria-label="Sentinel hints">
      <h4 ref={heading} tabIndex={-1}>
        Progressive review hints
      </h4>
      <p>
        {hints.revealed.length} of {hints.total} hints revealed. Hints are
        retained guidance, not grades; they do not change saved answers or
        training time.
      </p>
      <ol>
        {hints.revealed.map((h) => (
          <li key={h.tier}>
            <strong>Hint {h.tier}</strong>
            <p>{h.text}</p>
            <p>
              Supporting evidence:{" "}
              {h.evidenceIds.map((id, i) => (
                <span key={id}>
                  {i > 0 ? ", " : ""}
                  <a href={`#sentinel-evidence-${view.id}-${id}`}>
                    {id.toUpperCase()}
                  </a>
                </span>
              ))}
            </p>
          </li>
        ))}
      </ol>
      {view.status === "active" && hints.revealed.length < hints.total && (
        <button disabled={pending} onClick={() => void reveal()}>
          Reveal next Sentinel hint
        </button>
      )}
    </section>
  );
}
