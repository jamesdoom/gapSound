"use client";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { SocWorkspacePanel } from "./soc-workspace-panel";
import { SocLogPanel } from "./soc-log-panel";
import type { readSoc } from "@/services/soc";
type Data = Awaited<ReturnType<typeof readSoc>>;
type View = NonNullable<Data["view"]>;
export const SocPanel = memo(function SocPanel({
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
          "/api/soc?" +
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
          setError(e instanceof Error ? e.message : "SOC cases unavailable");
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
  async function perform(
    payload: unknown,
    feedback: string,
    endpoint = "/api/soc",
  ) {
    setPending(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch(endpoint, {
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
            : "SOC update failed. Saved cases are preserved.",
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
      "SOC case started. Its authored scenario version is frozen.",
    );
    if (result) startRequest.current = null;
  }
  return (
    <section className="panel cve-panel" aria-labelledby="soc-title">
      <div className="panel-heading">
        <h2 id="soc-title">SOC Simulator</h2>
        <button disabled={pending} onClick={() => void load().catch(() => {})}>
          Reload SOC cases
        </button>
      </div>
      <p>
        Local synthetic investigations with fixed authored evidence and
        reproducible answer keys. No live logs, scanning, attacks, AI calls or
        executable code. Captured multi-source log search is available in the
        log review scenario; analyst work and private reports are separate from
        authored assessment.
      </p>
      <p className="small muted">
        Only explicit saved answers survive navigation/restart. One active case
        is retained globally. Submitted results are final; start another attempt
        to answer again. Cases and saved answers remain in private unencrypted
        database backups, with no automatic deletion. No training time is
        inferred.
      </p>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {!data && !error && <p role="status">Loading SOC scenarios…</p>}
      {data && (
        <>
          {onLearning && (
            <button onClick={onLearning}>
              Connect defensive work to learning
            </button>
          )}
          <h3>Scenario catalog</h3>
          <p>
            Suggested study order: beginner, intermediate, then advanced. All
            scenarios are available without score-based locks. Counts below
            cover completed or ended attempts for the listed version, not
            mastery or training time.
          </p>
          <p>
            Suggested next uncompleted scenario:{" "}
            {data.catalog.find((s) => !s.progress?.completed)?.title ??
              "All listed versions have a completed attempt; choose any scenario for further practice."}
          </p>
          <ul>
            {data.catalog.map((s) => (
              <li key={s.id}>
                <h4>{s.title}</h4>
                <p>
                  {s.difficulty} · Version {s.version} · {s.evidenceCount}{" "}
                  evidence records · {s.questions} questions
                </p>
                <p>{s.description}</p>
                <p>
                  {s.progress?.completed ?? 0} completed attempts ·{" "}
                  {s.progress?.ended ?? 0} ended without grading ·{" "}
                  {s.hints ?? 0} progressive hints.
                </p>
                {s.logs > 0 && <p>{s.logs} captured synthetic log events.</p>}
                <ul>
                  {s.objectives.map((o) => (
                    <li key={o}>{o}</li>
                  ))}
                </ul>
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
              Resume active SOC case
            </button>
          )}
          {data.view && (
            <SocCase
              key={data.view.id}
              view={data.view}
              pending={pending}
              perform={perform}
            />
          )}
          <details>
            <summary>SOC case history ({data.pagination.total})</summary>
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
                    Inspect SOC case {c.id}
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
                Previous SOC cases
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
                Next SOC cases
              </button>
            </div>
          </details>
        </>
      )}
    </section>
  );
});
function SocCase({
  view,
  pending,
  perform,
}: {
  view: View;
  pending: boolean;
  perform: (
    payload: unknown,
    feedback: string,
    endpoint?: string,
  ) => Promise<View | null>;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>(() => ({
      ...view.answers,
    })),
    [revision, setRevision] = useState(view.revision);
  const [workspaceOpened, setWorkspaceOpened] = useState(false);
  const receipt = useRef<{ key: string; id: string } | null>(null),
    heading = useRef<HTMLHeadingElement>(null);
  const active = view.status === "active";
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
        ? "SOC answers saved. The case can resume after restart."
        : action === "submit"
          ? "SOC case submitted. Authored feedback is available."
          : "SOC case ended without grading. Previously saved answers are retained.",
    );
    if (next) {
      receipt.current = null;
      setAnswers({ ...next.answers });
      setRevision(next.revision);
      if (action === "submit") heading.current?.focus();
    }
  }
  return (
    <section aria-labelledby="soc-case-title">
      <h3 id="soc-case-title" ref={heading} tabIndex={-1}>
        {view.scenario.title} · {view.status}
      </h3>
      <p>
        Frozen version {view.scenarioVersion} · Policy {view.scenario.policy} ·
        Saved revision {view.revision}
      </p>
      <p>{view.scenario.scope}</p>
      <h4>Exercise evidence</h4>
      <p className="small muted">
        UTC timestamps are preserved below; local equivalents are shown for
        display. The documentation IP addresses and .example names are inert
        text.
      </p>
      <ul>
        {view.scenario.evidence.map((e) => (
          <li key={e.id} id={`soc-evidence-${view.id}-${e.id}`}>
            <strong>
              {e.id.toUpperCase()} · {e.source}
            </strong>
            <p>
              <code>{e.at}</code> · Local:{" "}
              <time dateTime={e.at}>{new Date(e.at).toLocaleString()}</time>
            </p>
            <p>{e.text}</p>
          </li>
        ))}
      </ul>
      {view.scenario.logDataset ? (
        <details>
          <summary>
            Search captured synthetic logs ({view.scenario.logDataset.total}{" "}
            events)
          </summary>
          <SocLogPanel caseId={view.id} />
        </details>
      ) : (
        <p className="small muted">
          This original frozen case has no additional captured log dataset. Its
          curated evidence remains unchanged.
        </p>
      )}
      <details
        onToggle={(e) => {
          if (e.currentTarget.open) setWorkspaceOpened(true);
        }}
      >
        <summary>Open analyst investigation workspace</summary>
        {workspaceOpened && (
          <SocWorkspacePanel key={view.id} caseId={view.id} />
        )}
      </details>
      {view.hints && (
        <SocHints
          key={view.id}
          view={view}
          pending={pending}
          perform={perform}
        />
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
              Save SOC answers
            </button>
            <button
              type="button"
              disabled={
                pending || view.scenario.questions.some((q) => !answers[q.id])
              }
              onClick={() => void send("submit")}
            >
              Submit final SOC answers and reveal feedback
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
              Discard local selections and use loaded saved SOC progress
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
              End SOC case without grading
            </button>
          </div>
        )}
      </form>
      {view.result && (
        <section aria-label="Authored SOC feedback">
          <h4>Authored feedback</h4>
          <p>
            {view.result.correct} of {view.result.total} authored-key answers
            correct. This is one synthetic scenario, not a proficiency score.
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
                      <a href={`#soc-evidence-${view.id}-${id}`}>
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

function SocHints({
  view,
  pending,
  perform,
}: {
  view: View;
  pending: boolean;
  perform: (
    payload: unknown,
    feedback: string,
    endpoint?: string,
  ) => Promise<View | null>;
}) {
  const receipt = useRef<{ key: string; id: string } | null>(null);
  const hints = view.hints;
  if (!hints.total)
    return (
      <p>
        This frozen case has no progressive hints; its original assessment
        remains unchanged.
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
      "Progressive hint saved. Local answer selections are unchanged.",
      "/api/soc/hints",
    );
    if (next) receipt.current = null;
  }
  return (
    <section aria-label="Progressive SOC hints">
      <h4>Progressive hints</h4>
      <p>
        Reveal one authored hint at a time. Reveals are retained with this case
        across restart and backups. They do not change your answers or deduct
        points; the authored-key score is not an independent or unassisted
        proficiency measure.
      </p>
      <p>
        {hints.revealed.length} of {hints.total} hints revealed.
      </p>
      <ol>
        {hints.revealed.map((h) => (
          <li key={h.tier}>
            <strong>Hint {h.tier}</strong>
            <p>{h.text}</p>
            <p>
              Review evidence:{" "}
              {h.evidenceIds.map((id, i) => (
                <span key={id}>
                  {i > 0 ? ", " : ""}
                  <a href={`#soc-evidence-${view.id}-${id}`}>
                    {id.toUpperCase()}
                  </a>
                </span>
              ))}
            </p>
          </li>
        ))}
      </ol>
      {view.status === "active" && (
        <button
          disabled={pending || hints.revealed.length >= hints.total}
          onClick={() => void reveal()}
        >
          Reveal next SOC hint
        </button>
      )}
      {view.status !== "active" && (
        <p>
          Closed cases retain previously revealed hints. Start a new attempt to
          reveal more.
        </p>
      )}
    </section>
  );
}
