"use client";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { SafeMarkdown } from "./safe-markdown";
import {
  emptySocWorkspace,
  evidenceKey,
  investigationTimeline,
  type SocWorkspaceDocument,
  type SocWorkspaceSnapshot,
  type SocEvidenceSummary,
} from "@/lib/soc-workspace";
import type {
  readSocWorkspace,
  readSocWorkspaceVersion,
  readSocReport,
} from "@/services/soc-workspace";
type Data = Awaited<ReturnType<typeof readSocWorkspace>>;
type Report = Awaited<ReturnType<typeof readSocReport>>;
type Version = Awaited<ReturnType<typeof readSocWorkspaceVersion>>;
export const SocWorkspacePanel = memo(function SocWorkspacePanel({
  caseId,
}: {
  caseId: string;
}) {
  const [data, setData] = useState<Data>(),
    [draft, setDraft] = useState<SocWorkspaceDocument>(emptySocWorkspace),
    [base, setBase] = useState<{
      revision: number;
      context: Data["context"];
    } | null>(null),
    [sources, setSources] = useState<Record<string, SocEvidenceSummary>>({}),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [query, setQuery] = useState(""),
    [params, setParams] = useState({
      query: "",
      source: "curated",
      sourcePage: 1,
      historyPage: 1,
      reportPage: 1,
    }),
    [title, setTitle] = useState(""),
    [reviewed, setReviewed] = useState(false),
    [inspection, setInspection] = useState<
      | { kind: "report"; value: Report }
      | { kind: "version"; value: Version }
      | null
    >(null);
  const alive = useRef(true),
    generation = useRef(0),
    inspectionGeneration = useRef(0),
    initialized = useRef(""),
    loadedSignature = useRef(""),
    receipt = useRef<{ key: string; id: string } | null>(null);
  const adopt = useCallback((value: Data) => {
    setDraft(structuredClone(value.current.snapshot.document));
    setSources(
      Object.fromEntries(
        value.current.snapshot.evidence.map((e) => [evidenceKey(e), e]),
      ),
    );
    setBase({ revision: value.current.revision, context: value.context });
    setReviewed(false);
    receipt.current = null;
  }, []);
  const load = useCallback(async () => {
    const token = ++generation.current;
    setPending(true);
    try {
      const response = await fetch(
        "/api/soc/workspace?" +
          new URLSearchParams({
            caseId,
            q: params.query,
            source: params.source,
            sourcePage: String(params.sourcePage),
            historyPage: String(params.historyPage),
            reportPage: String(params.reportPage),
          }),
      );
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (!alive.current || token !== generation.current) return null;
      setData(value);
      setError("");
      const signature =
        value.current.revision + ":" + value.context.sourceToken;
      if (signature !== loadedSignature.current) {
        setReviewed(false);
        loadedSignature.current = signature;
      }
      if (initialized.current !== caseId) {
        initialized.current = caseId;
        setInspection(null);
        adopt(value);
      }
      return value as Data;
    } catch (e) {
      if (alive.current && token === generation.current)
        setError(e instanceof Error ? e.message : "Investigation read failed");
      throw e;
    } finally {
      if (alive.current && token === generation.current) setPending(false);
    }
  }, [caseId, params, adopt]);
  const invalidate = useCallback(() => {
    alive.current = false;
    generation.current++;
    inspectionGeneration.current++;
  }, []);
  useEffect(() => {
    alive.current = true;
    const timer = setTimeout(() => void load().catch(() => {}), 0);
    return () => {
      clearTimeout(timer);
      invalidate();
    };
  }, [load, invalidate]);
  function change(
    update: (value: SocWorkspaceDocument) => SocWorkspaceDocument,
  ) {
    setDraft(update);
    setReviewed(false);
  }
  async function inspect(kind: "report" | "version", id: string) {
    const token = ++inspectionGeneration.current;
    setPending(true);
    setError("");
    try {
      const response = await fetch(
        "/api/soc/workspace?" +
          new URLSearchParams({
            caseId,
            ...(kind === "report" ? { reportId: id } : { version: id }),
          }),
      );
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (alive.current && token === inspectionGeneration.current)
        setInspection(
          kind === "report"
            ? { kind, value: value as Report }
            : { kind, value: value as Version },
        );
    } catch (e) {
      if (alive.current && token === inspectionGeneration.current)
        setError(e instanceof Error ? e.message : "Saved snapshot unavailable");
    } finally {
      if (alive.current && token === inspectionGeneration.current)
        setPending(false);
    }
  }
  async function save(action: "save" | "report") {
    if (!base) return;
    const body = {
      action,
      caseId,
      revision: base.revision,
      caseRevision: base.context.caseRevision,
      sourceToken: base.context.sourceToken,
      ...(action === "save" ? { document: draft } : { title, reviewed }),
    };
    const key = JSON.stringify(body);
    if (!receipt.current || receipt.current.key !== key)
      receipt.current = { key, id: crypto.randomUUID() };
    setPending(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/soc/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, id: receipt.current.id }),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error);
      if (!alive.current) return;
      const updated = await load();
      if (!updated || !alive.current) return;
      if (action === "save") adopt(updated);
      else {
        receipt.current = null;
        setReviewed(false);
        if (result.reportId) await inspect("report", result.reportId);
      }
      if (alive.current)
        setMessage(
          action === "save"
            ? "Investigation saved with immutable revision history."
            : "Private SOC report saved. Its snapshot will not change when notes or case progress change.",
        );
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof Error
            ? e.message
            : "Investigation update failed. Your draft is preserved.",
        );
    } finally {
      if (alive.current) setPending(false);
    }
  }
  async function download() {
    if (inspection?.kind !== "report") return;
    let url: string | undefined;
    try {
      const text = JSON.stringify(inspection.value);
      if (new TextEncoder().encode(text).length > 131072)
        throw new Error(
          "Report exceeds download bound. Saved report is preserved.",
        );
      url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `gapsound-soc-report-${inspection.value.report.id}.json`;
      anchor.click();
      setMessage("Private SOC report JSON downloaded. Keep the file private.");
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not download private report. Its saved snapshot is preserved.",
      );
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }
  const current = data?.context.caseId === caseId ? data : undefined,
    stale = !!(
      base &&
      current &&
      (base.revision !== current.current.revision ||
        base.context.sourceToken !== current.context.sourceToken)
    ),
    dirty = !!(
      current &&
      JSON.stringify(draft) !==
        JSON.stringify(current.current.snapshot.document)
    );
  function bookmark(e: SocEvidenceSummary) {
    change((d) =>
      d.bookmarks.some((b) => evidenceKey(b) === evidenceKey(e))
        ? d
        : {
            ...d,
            bookmarks: [...d.bookmarks, { kind: e.kind, id: e.id, note: "" }],
          },
    );
    setSources((s) => ({ ...s, [evidenceKey(e)]: e }));
  }
  return (
    <section aria-labelledby="soc-workspace-title">
      <h4 id="soc-workspace-title">Analyst investigation workspace</h4>
      <p>
        Notes, severity, findings and timeline annotations are your assessments,
        not authored-key grades. Explicit saves retain private immutable
        revisions; unsaved drafts are lost on navigation/reload. Removed
        text/selections remain in earlier saved versions and unencrypted
        backups. Reports capture only reviewed saved work and selected evidence
        summaries; full source logs remain in the case capture.
      </p>
      <button disabled={pending} onClick={() => void load().catch(() => {})}>
        Reload investigation context
      </button>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {!current && !error && (
        <p role="status">Loading investigation workspace…</p>
      )}
      {current && base && (
        <>
          <p>
            Saved investigation revision {current.current.revision}; loaded case
            progress revision {current.context.caseRevision}. No study time or
            case score is changed here.
          </p>
          {stale && (
            <p role="alert">
              Newer investigation or case context is loaded. Your draft and
              original revisions remain held until explicit adoption.
            </p>
          )}
          <button disabled={pending} onClick={() => adopt(current)}>
            Discard investigation draft and adopt loaded saved context
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save("save");
            }}
          >
            <div className="stack">
              <label>
                Analyst notes
                <textarea
                  disabled={pending}
                  maxLength={4000}
                  value={draft.notes}
                  onChange={(e) =>
                    change((d) => ({ ...d, notes: e.target.value }))
                  }
                />
              </label>
              <label>
                Analyst severity (self-assessed)
                <select
                  disabled={pending}
                  value={draft.severity}
                  onChange={(e) =>
                    change((d) => ({
                      ...d,
                      severity: e.target
                        .value as SocWorkspaceDocument["severity"],
                    }))
                  }
                >
                  {[
                    "unassessed",
                    "informational",
                    "low",
                    "medium",
                    "high",
                    "critical",
                  ].map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Severity rationale
                <textarea
                  disabled={pending}
                  maxLength={1000}
                  required={draft.severity !== "unassessed"}
                  value={draft.severityReason}
                  onChange={(e) =>
                    change((d) => ({ ...d, severityReason: e.target.value }))
                  }
                />
              </label>
              <label>
                Analyst findings
                <textarea
                  disabled={pending}
                  maxLength={2000}
                  value={draft.findings}
                  onChange={(e) =>
                    change((d) => ({ ...d, findings: e.target.value }))
                  }
                />
              </label>
              <label>
                Remaining unknowns and limitations
                <textarea
                  disabled={pending}
                  maxLength={2000}
                  value={draft.unknowns}
                  onChange={(e) =>
                    change((d) => ({ ...d, unknowns: e.target.value }))
                  }
                />
              </label>
              <label>
                Recommended next steps
                <textarea
                  disabled={pending}
                  maxLength={2000}
                  value={draft.nextSteps}
                  onChange={(e) =>
                    change((d) => ({ ...d, nextSteps: e.target.value }))
                  }
                />
              </label>
              <h5>Selected evidence bookmarks ({draft.bookmarks.length}/20)</h5>
              <ul>
                {draft.bookmarks.map((b) => {
                  const key = evidenceKey(b),
                    e = sources[key];
                  return (
                    <li key={key}>
                      <strong>{key}</strong>
                      <p>
                        {e?.summary ??
                          "Summary not loaded; adopt saved context to reload."}
                      </p>
                      <label>
                        Bookmark note for {key}
                        <input
                          disabled={pending}
                          maxLength={300}
                          value={b.note}
                          onChange={(event) =>
                            change((d) => ({
                              ...d,
                              bookmarks: d.bookmarks.map((x) =>
                                evidenceKey(x) === key
                                  ? { ...x, note: event.target.value }
                                  : x,
                              ),
                            }))
                          }
                        />
                      </label>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() =>
                          change((d) => ({
                            ...d,
                            bookmarks: d.bookmarks.filter(
                              (x) => evidenceKey(x) !== key,
                            ),
                            timeline: d.timeline.filter(
                              (x) => evidenceKey(x.reference) !== key,
                            ),
                          }))
                        }
                      >
                        Remove bookmark {key}
                      </button>
                      <button
                        type="button"
                        disabled={
                          pending ||
                          draft.timeline.length >= 20 ||
                          draft.timeline.some(
                            (t) => evidenceKey(t.reference) === key,
                          )
                        }
                        onClick={() =>
                          change((d) => ({
                            ...d,
                            timeline: [
                              ...d.timeline,
                              {
                                id: crypto.randomUUID(),
                                reference: { kind: b.kind, id: b.id },
                                annotation: "",
                              },
                            ],
                          }))
                        }
                      >
                        Add {key} to investigation timeline
                      </button>
                    </li>
                  );
                })}
              </ul>
              <h5>
                Constructed investigation timeline ({draft.timeline.length}/20)
              </h5>
              <p>
                Each entry uses its source timestamp. Saved/report timelines
                sort chronologically, with stable entry IDs breaking ties;
                annotations are analyst claims.
              </p>
              <ul>
                {draft.timeline.map((t) => {
                  const key = evidenceKey(t.reference),
                    e = sources[key];
                  return (
                    <li key={t.id}>
                      <p>
                        {key} · {e?.at ?? "Timestamp unavailable"} ·{" "}
                        {e?.summary}
                      </p>
                      <label>
                        Timeline annotation for {key}
                        <textarea
                          disabled={pending}
                          maxLength={600}
                          value={t.annotation}
                          onChange={(event) =>
                            change((d) => ({
                              ...d,
                              timeline: d.timeline.map((x) =>
                                x.id === t.id
                                  ? { ...x, annotation: event.target.value }
                                  : x,
                              ),
                            }))
                          }
                        />
                      </label>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() =>
                          change((d) => ({
                            ...d,
                            timeline: d.timeline.filter((x) => x.id !== t.id),
                          }))
                        }
                      >
                        Remove timeline entry {key}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <button disabled={pending} type="submit">
                Save investigation revision
              </button>
            </div>
          </form>
          <h5>Find frozen case evidence</h5>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setParams((p) => ({ ...p, query, sourcePage: 1 }));
            }}
          >
            <label>
              Search investigation evidence
              <input
                disabled={pending}
                maxLength={120}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <label>
              Investigation evidence source
              <select
                disabled={pending}
                value={params.source}
                onChange={(e) =>
                  setParams((p) => ({
                    ...p,
                    source: e.target.value,
                    sourcePage: 1,
                  }))
                }
              >
                <option value="curated">Curated evidence</option>
                <option value="log">Captured logs</option>
              </select>
            </label>
            <button disabled={pending} type="submit">
              Find investigation evidence
            </button>
          </form>
          {!current.candidates.available && (
            <p>
              This frozen case has no captured logs; choose curated evidence.
            </p>
          )}
          <p>
            Showing {current.candidates.pagination.total} matching evidence
            summaries; page {current.candidates.pagination.page} of{" "}
            {current.candidates.pagination.totalPages}. Search/paging preserves
            your investigation draft.
          </p>
          <ul>
            {current.candidates.items.map((e) => (
              <li key={evidenceKey(e)}>
                <strong>
                  {evidenceKey(e)} · {e.source}
                </strong>
                <p>
                  {e.at} · {e.summary}
                </p>
                <button
                  disabled={
                    pending ||
                    draft.bookmarks.length >= 20 ||
                    draft.bookmarks.some(
                      (b) => evidenceKey(b) === evidenceKey(e),
                    )
                  }
                  onClick={() => bookmark(e)}
                >
                  Bookmark {evidenceKey(e)}
                </button>
              </li>
            ))}
          </ul>
          <div className="pagination">
            <button
              disabled={pending || current.candidates.pagination.page <= 1}
              onClick={() =>
                setParams((p) => ({
                  ...p,
                  sourcePage: current.candidates.pagination.page - 1,
                }))
              }
            >
              Previous investigation evidence
            </button>
            <button
              disabled={
                pending ||
                current.candidates.pagination.page >=
                  current.candidates.pagination.totalPages
              }
              onClick={() =>
                setParams((p) => ({
                  ...p,
                  sourcePage: current.candidates.pagination.page + 1,
                }))
              }
            >
              Next investigation evidence
            </button>
          </div>
          <details>
            <summary>Preview saved investigation for report</summary>
            <WorkspaceSnapshotView snapshot={current.current.snapshot} />
          </details>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save("report");
            }}
          >
            <h5>Create a private report</h5>
            <p>
              Save findings and remaining unknowns before reporting. This
              captures saved investigation revision {current.current.revision}{" "}
              with case status {current.context.status}, not unsaved edits or an
              authored answer key. The preview above shows the saved content;
              report/export files and retained history are private and
              unencrypted.
            </p>
            <label>
              Private SOC report title
              <input
                disabled={pending}
                required
                maxLength={200}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setReviewed(false);
                }}
              />
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                disabled={pending || dirty || stale}
                checked={reviewed}
                onChange={(e) => setReviewed(e.target.checked)}
              />
              I reviewed the saved notes, severity and selected evidence for
              this private report.
            </label>
            <button
              type="submit"
              disabled={
                pending ||
                dirty ||
                stale ||
                !current.current.revision ||
                !current.current.snapshot.document.findings.trim() ||
                !current.current.snapshot.document.unknowns.trim() ||
                !reviewed ||
                !title.trim()
              }
            >
              Save reviewed private SOC report
            </button>
            {dirty && (
              <p>
                Unsaved investigation changes must be saved or explicitly
                discarded before reporting.
              </p>
            )}
          </form>
          <details>
            <summary>
              Investigation version history ({current.history.pagination.total})
            </summary>
            <ul>
              {current.history.items.map((v) => (
                <li key={v.revision}>
                  <button
                    disabled={pending}
                    onClick={() => void inspect("version", String(v.revision))}
                  >
                    Inspect investigation revision {v.revision}
                  </button>{" "}
                  · {new Date(v.savedAt).toLocaleString()}
                </li>
              ))}
            </ul>
            <button
              disabled={pending || current.history.pagination.page <= 1}
              onClick={() =>
                setParams((p) => ({
                  ...p,
                  historyPage: current.history.pagination.page - 1,
                }))
              }
            >
              Previous investigation versions
            </button>
            <button
              disabled={
                pending ||
                current.history.pagination.page >=
                  current.history.pagination.totalPages
              }
              onClick={() =>
                setParams((p) => ({
                  ...p,
                  historyPage: current.history.pagination.page + 1,
                }))
              }
            >
              Next investigation versions
            </button>
          </details>
          <details>
            <summary>
              Private SOC report history ({current.reports.pagination.total})
            </summary>
            <ul>
              {current.reports.items.map((r) => (
                <li key={r.id}>
                  <button
                    disabled={pending}
                    onClick={() => void inspect("report", r.id)}
                  >
                    Inspect report {r.id}
                  </button>{" "}
                  · {r.title} · investigation revision {r.workspaceRevision} ·{" "}
                  {new Date(r.createdAt).toLocaleString()}
                </li>
              ))}
            </ul>
            <button
              disabled={pending || current.reports.pagination.page <= 1}
              onClick={() =>
                setParams((p) => ({
                  ...p,
                  reportPage: current.reports.pagination.page - 1,
                }))
              }
            >
              Previous SOC reports
            </button>
            <button
              disabled={
                pending ||
                current.reports.pagination.page >=
                  current.reports.pagination.totalPages
              }
              onClick={() =>
                setParams((p) => ({
                  ...p,
                  reportPage: current.reports.pagination.page + 1,
                }))
              }
            >
              Next SOC reports
            </button>
          </details>
          {inspection && (
            <section aria-label="Saved investigation inspection">
              <button
                disabled={pending}
                onClick={() => {
                  inspectionGeneration.current++;
                  setInspection(null);
                }}
              >
                Close investigation inspection
              </button>
              {inspection.kind === "version" ? (
                <>
                  <h5>
                    Investigation revision {inspection.value.revision} · read
                    only
                  </h5>
                  <WorkspaceSnapshotView snapshot={inspection.value.snapshot} />
                </>
              ) : (
                <>
                  <h5>{inspection.value.report.title} · immutable report</h5>
                  <p>
                    Captured{" "}
                    {new Date(
                      inspection.value.report.createdAt,
                    ).toLocaleString()}{" "}
                    · case progress{" "}
                    {inspection.value.report.snapshot.context.caseRevision} (
                    {inspection.value.report.snapshot.context.status}) ·
                    investigation revision{" "}
                    {inspection.value.report.workspaceRevision}
                  </p>
                  <WorkspaceSnapshotView
                    snapshot={inspection.value.report.snapshot.investigation}
                  />
                  <button disabled={pending} onClick={() => void download()}>
                    Download private SOC report JSON
                  </button>
                </>
              )}
            </section>
          )}
        </>
      )}
    </section>
  );
});
function WorkspaceSnapshotView({
  snapshot,
}: {
  snapshot: SocWorkspaceSnapshot;
}) {
  const d = snapshot.document,
    timeline = investigationTimeline(snapshot);
  return (
    <div>
      <p>
        Analyst severity: {d.severity}. Investigation saved against case
        progress {snapshot.contextAtSave.caseRevision}; no authored-key grade is
        included.
      </p>
      {(
        [
          ["Analyst notes", d.notes],
          ["Severity rationale", d.severityReason],
          ["Analyst findings", d.findings],
          ["Remaining unknowns", d.unknowns],
          ["Recommended next steps", d.nextSteps],
        ] as const
      ).map(([label, text]) => (
        <div key={label}>
          <h5>{label}</h5>
          {text ? <SafeMarkdown body={text} /> : <p>Not recorded.</p>}
        </div>
      ))}
      <h5>Captured selected evidence summaries</h5>
      <ul>
        {snapshot.evidence.map((e) => (
          <li key={evidenceKey(e)}>
            <strong>{evidenceKey(e)}</strong> · {e.at}
            <p>{e.summary}</p>
            <p>
              Analyst bookmark note:{" "}
              {d.bookmarks.find((b) => evidenceKey(b) === evidenceKey(e))
                ?.note || "Not recorded."}
            </p>
          </li>
        ))}
      </ul>
      <h5>Saved chronological investigation timeline</h5>
      <ol>
        {timeline.map((t) => (
          <li key={t.entryId}>
            {t.at} · {evidenceKey(t.reference)}
            <p>{t.summary}</p>
            <p>Analyst annotation: {t.annotation || "Not recorded."}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
