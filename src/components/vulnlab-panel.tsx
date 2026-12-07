"use client";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { VulnLabNotebookPanel } from "./vulnlab-notebook-panel";
import type { readVulnLab } from "@/services/vulnlab";
type Data = Awaited<ReturnType<typeof readVulnLab>>;
type View = NonNullable<Data["view"]>;
export const VulnLabPanel = memo(function VulnLabPanel({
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
          "/api/vulnlab?" +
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
            e instanceof Error ? e.message : "VulnLab cases unavailable",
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
      const r = await fetch(hint ? "/api/vulnlab/hints" : "/api/vulnlab", {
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
            : "VulnLab update failed. Saved cases are preserved.",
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
      "VulnLab case started. Its authored scenario version is frozen.",
    );
    if (result) startRequest.current = null;
  }
  return (
    <section
      className="panel cve-panel spaced-review vulnlab-panel"
      aria-labelledby="vulnlab-title"
    >
      <div className="panel-heading">
        <h2 id="vulnlab-title">VulnLab</h2>
        <button disabled={pending} onClick={() => void load().catch(() => {})}>
          Reload VulnLab cases
        </button>
      </div>
      {onLearning && (
        <button onClick={onLearning}>Connect VulnLab work to learning</button>
      )}
      <p>
        Static secure-code learning with original fictional snippets and fixed
        authored feedback. No code execution, uploads, live targets, AI calls or
        network labs. Exercises use fixed packaged versions; executable labs are
        unavailable.
      </p>
      <p className="small muted">
        Only explicit saved answers survive navigation/restart. One active
        VulnLab case is retained. Submitted results are final; start another
        attempt to answer again. Cases and saved answers remain in private
        unencrypted database backups, with no automatic deletion. Earlier
        partial saves are replaced by the latest saved selections;
        completed/ended cases remain in history. Private notebook reports
        provide selected-content JSON export. No training time is inferred.
      </p>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {!data && !error && <p role="status">Loading VulnLab scenarios…</p>}
      {data && (
        <>
          {data.view && (
            <VulnLabCase
              key={data.view.id}
              view={data.view}
              pending={pending}
              perform={perform}
            />
          )}
          <h3>Static review catalog</h3>
          <p>
            Suggested progression: begin with the foundation or quantity
            validation, then query binding and HTML output, and finish with
            diagnostic redaction. All versions remain available without score
            locks. Counts describe attempts, not mastery or recorded training
            time.
          </p>
          <ul className="vulnlab-catalog">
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
                  {s.progress?.ended ?? 0} ended without grading ·{" "}
                  {s.hints ?? 0} available hints.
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
              Resume active VulnLab case
            </button>
          )}
          <details>
            <summary>VulnLab case history ({data.pagination.total})</summary>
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
                    Inspect VulnLab case {c.id}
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
                Previous VulnLab cases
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
                Next VulnLab cases
              </button>
            </div>
          </details>
        </>
      )}
    </section>
  );
});
function VulnLabCase({
  view,
  pending,
  perform,
}: {
  view: View;
  pending: boolean;
  perform: (payload: unknown, feedback: string) => Promise<View | null>;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>(() => ({
      ...view.answers,
    })),
    [revision, setRevision] = useState(view.revision);
  const receipt = useRef<{ key: string; id: string } | null>(null),
    heading = useRef<HTMLHeadingElement>(null);
  const [notebookOpened, setNotebookOpened] = useState(false);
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
        ? "VulnLab answers saved. The case can resume after restart."
        : action === "submit"
          ? "VulnLab case submitted. Authored feedback is available."
          : "VulnLab case ended without grading. Previously saved answers are retained.",
    );
    if (next) {
      receipt.current = null;
      setAnswers({ ...next.answers });
      setRevision(next.revision);
      if (action === "submit") heading.current?.focus();
    }
  }
  return (
    <section aria-labelledby="vulnlab-case-title">
      <h3 id="vulnlab-case-title" ref={heading} tabIndex={-1}>
        {view.scenario.title} · {view.status}
      </h3>
      <p>
        Frozen version {view.scenarioVersion} · Policy {view.scenario.policy} ·
        Saved revision {view.revision}
      </p>
      <p>{view.scenario.scope}</p>
      <h4>Exercise evidence</h4>
      <p className="small muted">
        Original fictional code and requirements; line numbers refer only to
        these supplied excerpts. Code is displayed as text and cannot be
        executed here.
      </p>
      <ul className="vulnlab-evidence">
        {view.scenario.evidence.map((e) => (
          <li key={e.id} id={`vulnlab-evidence-${view.id}-${e.id}`}>
            <strong>
              {e.id.toUpperCase()} · {e.source}
            </strong>
            {e.kind === "code" ? (
              <pre className="notice-text">
                <code>{e.text}</code>
              </pre>
            ) : (
              <p>{e.text}</p>
            )}
          </li>
        ))}
      </ul>
      <VulnLabHints view={view} pending={pending} perform={perform} />
      <details
        onToggle={(e) => {
          if (e.currentTarget.open) setNotebookOpened(true);
        }}
      >
        <summary>Findings and remediation notebook</summary>
        {notebookOpened && (
          <VulnLabNotebookPanel caseId={view.id} refreshKey={view.revision} />
        )}
      </details>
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
              Save VulnLab answers
            </button>
            <button
              type="button"
              disabled={
                pending || view.scenario.questions.some((q) => !answers[q.id])
              }
              onClick={() => void send("submit")}
            >
              Submit final VulnLab answers and reveal feedback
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
              Discard local selections and use loaded saved VulnLab progress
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
              End VulnLab case without grading
            </button>
          </div>
        )}
      </form>
      {view.result && (
        <section aria-label="Authored VulnLab feedback">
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
                      <a href={`#vulnlab-evidence-${view.id}-${id}`}>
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

function VulnLabHints({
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
      "VulnLab hint revealed. Your local answer selections are unchanged.",
      true,
    );
    if (next) {
      receipt.current = null;
      if (next.hints.revealed.length === next.hints.total)
        heading.current?.focus();
    }
  }
  return (
    <section aria-label="VulnLab hints">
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
                  <a href={`#vulnlab-evidence-${view.id}-${id}`}>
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
          Reveal next VulnLab hint
        </button>
      )}
    </section>
  );
}
