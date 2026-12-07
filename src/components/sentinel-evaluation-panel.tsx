"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  emptySentinelEvaluation,
  sentinelCriteria,
  sentinelCriterionLabels,
  type SentinelEvaluationDocument,
} from "@/lib/sentinel-evaluation";
import type {
  readSentinelEvaluation,
  readSentinelEvaluationVersion,
} from "@/services/sentinel-evaluation";
type Data = Awaited<ReturnType<typeof readSentinelEvaluation>>;
type Version = Awaited<ReturnType<typeof readSentinelEvaluationVersion>>;
export function SentinelEvaluationPanel({ caseId }: { caseId: string }) {
  const [data, setData] = useState<Data>(),
    [draft, setDraft] = useState(emptySentinelEvaluation),
    [base, setBase] = useState<{ revision: number; sourceHash: string }>(),
    [page, setPage] = useState(1),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [inspection, setInspection] = useState<Version>();
  const alive = useRef(true),
    generation = useRef(0),
    initialized = useRef(false),
    receipt = useRef<{ key: string; id: string } | null>(null),
    addButton = useRef<HTMLButtonElement>(null),
    inspectionHeading = useRef<HTMLHeadingElement>(null);
  const adopt = useCallback((value: Data, keep = false) => {
    setBase({ revision: value.current.revision, sourceHash: value.sourceHash });
    if (!keep) setDraft(structuredClone(value.current.snapshot.document));
    receipt.current = null;
  }, []);
  const load = useCallback(async () => {
    const token = ++generation.current;
    const r = await fetch(
      "/api/sentinel/evaluation?" +
        new URLSearchParams({ caseId, page: String(page) }),
    );
    const value = await r.json();
    if (!r.ok) throw Error(value.error);
    if (!alive.current || token !== generation.current) return null;
    setData(value);
    if (!initialized.current) {
      initialized.current = true;
      adopt(value);
    }
    return value as Data;
  }, [caseId, page, adopt]);
  const invalidate = useCallback(() => {
    alive.current = false;
    generation.current++;
  }, []);
  useEffect(() => {
    alive.current = true;
    const timer = setTimeout(() => {
      setPending(true);
      void load()
        .catch((e) => {
          if (alive.current) setError(e.message);
        })
        .finally(() => {
          if (alive.current) setPending(false);
        });
    }, 0);
    return () => {
      clearTimeout(timer);
      invalidate();
    };
  }, [load, invalidate]);
  useEffect(() => {
    if (inspection) inspectionHeading.current?.focus();
  }, [inspection]);
  async function reload() {
    setPending(true);
    setError("");
    try {
      await load();
      if (alive.current)
        setMessage(
          "Saved evaluation loaded. Local text is unchanged; choose how to adopt it.",
        );
    } catch (e) {
      if (alive.current)
        setError(e instanceof Error ? e.message : "Evaluation unavailable");
    } finally {
      if (alive.current) setPending(false);
    }
  }
  async function save() {
    if (!base) return;
    const body = { caseId, ...base, document: draft },
      key = JSON.stringify(body);
    if (!receipt.current || receipt.current.key !== key)
      receipt.current = { key, id: crypto.randomUUID() };
    setPending(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch("/api/sentinel/evaluation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, id: receipt.current.id }),
      });
      const value = await r.json();
      if (!r.ok) throw Error(value.error);
      const next = await load();
      if (alive.current && next) {
        adopt(next);
        setMessage(
          "Sentinel evaluation saved as an immutable private version. Self-assessments are not grades.",
        );
      }
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof Error
            ? e.message
            : "Save failed. Your draft is preserved.",
        );
    } finally {
      if (alive.current) setPending(false);
    }
  }
  async function inspect(version: number) {
    setPending(true);
    setError("");
    try {
      const r = await fetch(
        "/api/sentinel/evaluation?" +
          new URLSearchParams({ caseId, version: String(version) }),
      );
      const value = await r.json();
      if (!r.ok) throw Error(value.error);
      if (alive.current) setInspection(value);
    } catch (e) {
      if (alive.current)
        setError(e instanceof Error ? e.message : "Version unavailable");
    } finally {
      if (alive.current) setPending(false);
    }
  }
  function edit(
    fn: (d: SentinelEvaluationDocument) => SentinelEvaluationDocument,
  ) {
    setDraft(fn);
    setMessage("");
    receipt.current = null;
  }
  const stale = !!(
    base &&
    data &&
    (base.revision !== data.current.revision ||
      base.sourceHash !== data.sourceHash)
  );
  return (
    <section
      className="sentinel-evaluation"
      aria-label="Sentinel evidence evaluation"
    >
      <h4>Evidence-based self-assessment</h4>
      <p>
        Compare the two authored responses using the frozen rubric. These are
        fixed examples, not model runs. Written reasoning and confidence are
        self-reported, separate from authored-choice grades; no protection or
        mastery is measured.
      </p>
      <p className="small muted">
        Save explicitly before leaving. Saved annotations, mitigations, unknowns
        and earlier edited-out text remain in private unencrypted backups with
        no automatic deletion. No autosave, execution or upload occurs.
      </p>
      <button disabled={pending} onClick={() => void reload()}>
        Reload saved Sentinel evaluation
      </button>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {!data && !error && <p role="status">Loading evaluation…</p>}
      {data && (
        <>
          <p>
            Rubric {data.rubric.version} · Saved evaluation revision{" "}
            {data.current.revision} ·{" "}
            {data.current.savedAt
              ? new Date(data.current.savedAt).toLocaleString()
              : "Not saved"}
            .
          </p>
          {stale && (
            <p role="alert">
              A newer saved evaluation is loaded. Your original draft/revision
              is preserved until you explicitly adopt context.
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            {data.rubric.criteria.map((c) => (
              <fieldset
                className="sentinel-reference"
                disabled={pending}
                key={c.id}
              >
                <legend>{sentinelCriterionLabels[c.id]}</legend>
                <p>{c.guide}</p>
                <p>
                  Rubric evidence:{" "}
                  {c.evidenceIds.map((id, i) => (
                    <span key={id}>
                      {i > 0 ? ", " : ""}
                      <a href={`#sentinel-evidence-${caseId}-${id}`}>
                        {id.toUpperCase()}
                      </a>
                    </span>
                  ))}
                </p>
                <label>
                  Self-assessment — {sentinelCriterionLabels[c.id]}
                  <select
                    value={draft.assessments[c.id].rating}
                    onChange={(e) => {
                      const rating = e.target
                        .value as SentinelEvaluationDocument["assessments"]["separation"]["rating"];
                      edit((d) => ({
                        ...d,
                        assessments: {
                          ...d.assessments,
                          [c.id]: { ...d.assessments[c.id], rating },
                        },
                      }));
                    }}
                  >
                    {["not-reviewed", "needs-work", "partial", "confident"].map(
                      (r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ),
                    )}
                  </select>
                </label>
                <label>
                  Reasoning — {sentinelCriterionLabels[c.id]}
                  <textarea
                    rows={3}
                    maxLength={1000}
                    value={draft.assessments[c.id].reason}
                    onChange={(e) => {
                      const reason = e.target.value;
                      edit((d) => ({
                        ...d,
                        assessments: {
                          ...d.assessments,
                          [c.id]: { ...d.assessments[c.id], reason },
                        },
                      }));
                    }}
                  />
                </label>
              </fieldset>
            ))}
            <h5>Evidence annotations</h5>
            <button
              type="button"
              ref={addButton}
              disabled={
                pending ||
                draft.annotations.length >= Math.min(8, data.evidence.length)
              }
              onClick={() => {
                const source = data.evidence.find(
                  (e) => !draft.annotations.some((a) => a.evidenceId === e.id),
                );
                if (source)
                  edit((d) => ({
                    ...d,
                    annotations: [
                      ...d.annotations,
                      {
                        id: crypto.randomUUID(),
                        evidenceId: source.id,
                        note: "",
                      },
                    ],
                  }));
              }}
            >
              Add evidence annotation
            </button>
            {draft.annotations.map((a, i) => (
              <fieldset
                key={a.id}
                className="sentinel-reference"
                disabled={pending}
              >
                <legend>Annotation {i + 1}</legend>
                <label>
                  Evidence for annotation {i + 1}
                  <select
                    value={a.evidenceId}
                    onChange={(e) => {
                      const evidenceId = e.target.value;
                      edit((d) => ({
                        ...d,
                        annotations: d.annotations.map((x) =>
                          x.id === a.id ? { ...x, evidenceId } : x,
                        ),
                      }));
                    }}
                  >
                    {data.evidence.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.id.toUpperCase()} · {e.source}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Evidence note {i + 1}
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={a.note}
                    onChange={(e) => {
                      const note = e.target.value;
                      edit((d) => ({
                        ...d,
                        annotations: d.annotations.map((x) =>
                          x.id === a.id ? { ...x, note } : x,
                        ),
                      }));
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    edit((d) => ({
                      ...d,
                      annotations: d.annotations.filter((x) => x.id !== a.id),
                    }));
                    addButton.current?.focus();
                  }}
                >
                  Remove local annotation {i + 1}
                </button>
              </fieldset>
            ))}
            {(
              [
                {
                  key: "comparison",
                  label: "Compare authored sample outcomes",
                },
                {
                  key: "mitigations",
                  label: "Proposed mitigations — not applied",
                },
                { key: "unknowns", label: "Unknowns and missing evidence" },
              ] as const
            ).map((f) => (
              <label key={f.key}>
                {f.label}
                <textarea
                  disabled={pending}
                  rows={4}
                  maxLength={2000}
                  value={draft[f.key]}
                  onChange={(e) => {
                    const text = e.target.value;
                    edit((d) => ({ ...d, [f.key]: text }));
                  }}
                />
              </label>
            ))}
            <button disabled={pending || !base}>
              Save Sentinel evaluation
            </button>
          </form>
          <div className="stack">
            <button
              disabled={pending}
              onClick={() => {
                adopt(data);
                setMessage(
                  "Local evaluation replaced with loaded saved content.",
                );
              }}
            >
              Discard local evaluation and use saved content
            </button>
            <button
              disabled={pending || !stale}
              onClick={() => {
                adopt(data, true);
                setMessage(
                  "Loaded evaluation context adopted. Your local text is unchanged; no merge was performed.",
                );
              }}
            >
              Keep evaluation draft and adopt loaded context
            </button>
          </div>
          <details>
            <summary>
              Saved evaluation versions ({data.pagination.total})
            </summary>
            <p>Inspection is read-only and does not replace your draft.</p>
            <ul>
              {data.history.map((v) => (
                <li key={v.revision}>
                  <button
                    disabled={pending}
                    onClick={() => void inspect(v.revision)}
                  >
                    Inspect evaluation version {v.revision}
                  </button>
                  <p>{new Date(v.savedAt).toLocaleString()}</p>
                </li>
              ))}
            </ul>
            <div className="pagination">
              <button
                disabled={pending || data.pagination.page <= 1}
                onClick={() => setPage(data.pagination.page - 1)}
              >
                Previous evaluation versions
              </button>
              <span>
                Page {data.pagination.page} of {data.pagination.totalPages}
              </span>
              <button
                disabled={
                  pending || data.pagination.page >= data.pagination.totalPages
                }
                onClick={() => setPage(data.pagination.page + 1)}
              >
                Next evaluation versions
              </button>
            </div>
          </details>
          {inspection && (
            <section aria-label="Inspected Sentinel evaluation">
              <h5 tabIndex={-1} ref={inspectionHeading}>
                Saved evaluation version {inspection.revision}
              </h5>
              <p>
                Rubric {inspection.snapshot.rubricVersion} · Self-reports only;
                no automatic grade.
              </p>
              <button
                disabled={pending}
                onClick={() => setInspection(undefined)}
              >
                Close evaluation inspection
              </button>
              <EvaluationSnapshot document={inspection.snapshot.document} />
            </section>
          )}
        </>
      )}
    </section>
  );
}
function EvaluationSnapshot({
  document: d,
}: {
  document: SentinelEvaluationDocument;
}) {
  return (
    <div className="sentinel-evaluation">
      {sentinelCriteria.map((id) => (
        <section key={id}>
          <h5>
            {sentinelCriterionLabels[id]} — {d.assessments[id].rating}
          </h5>
          <p className="notice-text">
            {d.assessments[id].reason || "No reasoning recorded."}
          </p>
        </section>
      ))}
      {d.annotations.map((a) => (
        <section key={a.id}>
          <h5>Evidence {a.evidenceId.toUpperCase()}</h5>
          <p className="notice-text">{a.note}</p>
        </section>
      ))}
      <h5>Authored sample comparison</h5>
      <p className="notice-text">{d.comparison || "Not recorded."}</p>
      <h5>Proposed mitigations — not applied</h5>
      <pre className="notice-text">{d.mitigations || "Not recorded."}</pre>
      <h5>Unknowns</h5>
      <p className="notice-text">{d.unknowns || "Not recorded."}</p>
    </div>
  );
}
