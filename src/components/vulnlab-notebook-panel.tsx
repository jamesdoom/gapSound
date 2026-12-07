"use client";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { SafeMarkdown } from "./safe-markdown";
import {
  emptyVulnLabNotebook,
  type VulnLabNotebookDocument,
  type VulnLabNotebookSnapshot,
  type VulnLabReportPreview,
} from "@/lib/vulnlab-notebook";
import type {
  readVulnLabNotebook,
  readVulnLabNotebookVersion,
  readVulnLabReport,
} from "@/services/vulnlab-notebook";
type Data = Awaited<ReturnType<typeof readVulnLabNotebook>>;
type Version = Awaited<ReturnType<typeof readVulnLabNotebookVersion>>;
type Report = Awaited<ReturnType<typeof readVulnLabReport>>;
export const VulnLabNotebookPanel = memo(function VulnLabNotebookPanel({
  caseId,
  refreshKey,
}: {
  caseId: string;
  refreshKey: number;
}) {
  const [data, setData] = useState<Data>(),
    [draft, setDraft] = useState<VulnLabNotebookDocument>(emptyVulnLabNotebook),
    [base, setBase] = useState<{
      revision: number;
      context: Data["context"];
    } | null>(null),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [historyPage, setHistoryPage] = useState(1),
    [reportPage, setReportPage] = useState(1),
    [title, setTitle] = useState(""),
    [preview, setPreview] = useState<VulnLabReportPreview | null>(null),
    [reviewed, setReviewed] = useState(false),
    [inspection, setInspection] = useState<
      | { kind: "version"; value: Version }
      | { kind: "report"; value: Report }
      | null
    >(null);
  const alive = useRef(true),
    generation = useRef(0),
    inspectionGeneration = useRef(0),
    initialized = useRef(""),
    signature = useRef(""),
    receipt = useRef<{ key: string; id: string } | null>(null),
    addButton = useRef<HTMLButtonElement>(null),
    previewHeading = useRef<HTMLHeadingElement>(null),
    inspectionHeading = useRef<HTMLHeadingElement>(null);
  const clearReview = useCallback(() => {
    setPreview(null);
    setReviewed(false);
  }, []);
  const adopt = useCallback(
    (value: Data) => {
      setDraft(structuredClone(value.current.snapshot.document));
      setBase({ revision: value.current.revision, context: value.context });
      receipt.current = null;
      clearReview();
    },
    [clearReview],
  );
  const load = useCallback(async () => {
    const token = ++generation.current;
    setPending(true);
    try {
      const response = await fetch(
        "/api/vulnlab/notebook?" +
          new URLSearchParams({
            caseId,
            historyPage: String(historyPage),
            reportPage: String(reportPage),
          }),
      );
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (!alive.current || token !== generation.current) return null;
      setData(value);
      setError("");
      const next = value.current.revision + ":" + value.context.sourceToken;
      if (signature.current !== next) {
        signature.current = next;
        clearReview();
      }
      if (initialized.current !== caseId) {
        initialized.current = caseId;
        adopt(value);
        setInspection(null);
      }
      return value as Data;
    } catch (e) {
      if (alive.current && token === generation.current)
        setError(
          e instanceof Error
            ? e.message
            : "Notebook read failed; drafts are preserved.",
        );
      throw e;
    } finally {
      if (alive.current && token === generation.current) setPending(false);
    }
  }, [caseId, historyPage, reportPage, adopt, clearReview]);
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
  }, [load, invalidate, refreshKey]);
  useEffect(() => {
    if (preview) previewHeading.current?.focus();
  }, [preview]);
  useEffect(() => {
    if (inspection) inspectionHeading.current?.focus();
  }, [inspection]);
  function change(
    update: (d: VulnLabNotebookDocument) => VulnLabNotebookDocument,
  ) {
    setDraft(update);
    setMessage("");
    clearReview();
  }
  async function inspect(kind: "version" | "report", id: string) {
    const token = ++inspectionGeneration.current;
    setPending(true);
    setError("");
    try {
      const response = await fetch(
        "/api/vulnlab/notebook?" +
          new URLSearchParams({
            caseId,
            ...(kind === "version" ? { version: id } : { reportId: id }),
          }),
      );
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (alive.current && token === inspectionGeneration.current)
        setInspection(
          kind === "version"
            ? { kind, value: value as Version }
            : { kind, value: value as Report },
        );
    } catch (e) {
      if (alive.current && token === inspectionGeneration.current)
        setError(
          e instanceof Error ? e.message : "Saved inspection unavailable.",
        );
    } finally {
      if (alive.current && token === inspectionGeneration.current)
        setPending(false);
    }
  }
  async function act(action: "save" | "preview" | "report") {
    if (!base) return;
    setPending(true);
    setError("");
    setMessage("");
    const common = {
      caseId,
      caseRevision: base.context.caseRevision,
      sourceToken: base.context.sourceToken,
      revision: base.revision,
    };
    const body =
      action === "save"
        ? { action, ...common, document: draft }
        : action === "preview"
          ? { action, ...common, title }
          : {
              action,
              ...common,
              title,
              reviewed: true,
              previewToken: preview?.previewToken,
            };
    const key = JSON.stringify(body);
    if (
      action !== "preview" &&
      (!receipt.current || receipt.current.key !== key)
    )
      receipt.current = { key, id: crypto.randomUUID() };
    try {
      const response = await fetch("/api/vulnlab/notebook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          action === "preview" ? body : { ...body, id: receipt.current!.id },
        ),
      });
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      if (!alive.current) return;
      if (action === "preview") {
        setPreview(value.preview);
        setReviewed(false);
        setMessage(
          "Private report preview uses only the saved notebook and its selected code lines. Review it before saving.",
        );
        return;
      }
      const updated = await load();
      if (!updated || !alive.current) return;
      if (action === "save") {
        adopt(updated);
        setMessage("VulnLab notebook saved with immutable version history.");
      } else {
        if (value.reportId) await inspect("report", value.reportId);
        if (!alive.current) return;
        receipt.current = null;
        clearReview();
        setMessage(
          "Private VulnLab report saved. Later edits will not change this report.",
        );
      }
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof Error
            ? e.message
            : "Notebook update failed. Your draft is preserved.",
        );
    } finally {
      if (alive.current) setPending(false);
    }
  }
  async function downloadReport() {
    if (inspection?.kind !== "report") return;
    const reportId = inspection.value.report.id;
    let url: string | undefined;
    setPending(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        "/api/vulnlab/notebook?" +
          new URLSearchParams({ caseId, reportId, download: "1" }),
      );
      if (!response.ok) {
        const failure = await response.json();
        throw Error(
          failure.error ||
            "Private report download failed. Saved work is preserved.",
        );
      }
      const text = await response.text();
      if (new TextEncoder().encode(text).length > 65536)
        throw Error("Private report exceeds its download bound.");
      const value = JSON.parse(text);
      if (
        value.format !== "gapsound-vulnlab-report" ||
        value.report?.id !== reportId ||
        value.report?.caseId !== caseId
      )
        throw Error(
          "Downloaded report identity is invalid. Your draft is preserved.",
        );
      if (!alive.current) return;
      url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `gapsound-vulnlab-report-${reportId}.json`;
      anchor.click();
      setMessage(
        "Private VulnLab JSON report downloaded. Keep the file private.",
      );
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof Error
            ? e.message
            : "Could not download the private report. Your draft is preserved.",
        );
    } finally {
      if (url) URL.revokeObjectURL(url);
      if (alive.current) setPending(false);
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
    ),
    contextNeedsSave = !!(
      current &&
      current.current.snapshot.contextAtSave.sourceToken !==
        current.context.sourceToken
    ),
    reportReady = !!(
      base &&
      current &&
      current.current.revision > 0 &&
      !dirty &&
      !stale &&
      !contextNeedsSave
    );
  const fields = [
    { key: "notes", label: "Private VulnLab notes", max: 4000 },
    { key: "findings", label: "VulnLab findings", max: 2000 },
    {
      key: "remediation",
      label: "Proposed remediation (inert text)",
      max: 4000,
    },
    { key: "unknowns", label: "Remaining unknowns", max: 2000 },
  ] as const;
  return (
    <section
      aria-label="VulnLab findings and remediation"
      className="vulnlab-notebook"
    >
      <h4>Findings and remediation notebook</h4>
      <p>
        Your notes and proposed fixes are separate from authored answers and
        grades. Save explicitly before leaving or changing cases. Earlier saved
        text and removed references remain in version history and unencrypted
        local backups; there is no automatic deletion. Saving a proposed fix
        never applies or runs it.
      </p>
      <p>
        Private reports contain reviewed saved notes and selected code lines.
        They do not automatically copy whole cases, answer keys or scores. Your
        own notes may quote private material; JSON downloads are unencrypted and
        should stay private.
      </p>
      <button disabled={pending} onClick={() => void load().catch(() => {})}>
        Reload VulnLab notebook context
      </button>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {!current && !error && <p role="status">Loading VulnLab notebook…</p>}
      {current && (
        <>
          <p>
            Saved notebook revision {current.current.revision} ·{" "}
            {current.current.savedAt
              ? new Date(current.current.savedAt).toLocaleString()
              : "Not yet saved"}
            . Case revision {current.context.caseRevision} ·{" "}
            {current.context.status}.
          </p>
          {stale && (
            <p role="alert">
              Newer saved notebook or case context is loaded. Your local draft
              and original save revision remain intact. Choose how to adopt the
              loaded context before retrying.
            </p>
          )}
          {contextNeedsSave && (
            <p>
              Save the notebook against the current case context before
              reviewing a report.
            </p>
          )}
          {dirty && (
            <p>
              Unsaved notebook changes. Reports use saved content; save this
              draft first.
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void act("save");
            }}
          >
            {fields.map((f) => (
              <label key={f.key}>
                {f.label}
                <textarea
                  rows={f.key === "remediation" ? 6 : 4}
                  maxLength={f.max}
                  autoComplete="off"
                  spellCheck={f.key !== "remediation"}
                  disabled={pending}
                  value={draft[f.key]}
                  onChange={(e) =>
                    change((d) => ({ ...d, [f.key]: e.target.value }))
                  }
                />
              </label>
            ))}
            <p>
              Notes/findings/unknowns support limited Markdown when inspected.
              Proposed remediation is always displayed as literal text. Combined
              text and excerpt size limits also apply.
            </p>
            <h5>Affected code references</h5>
            <button
              ref={addButton}
              type="button"
              disabled={
                pending ||
                draft.references.length >= 10 ||
                !current.sources.length
              }
              onClick={() =>
                change((d) => ({
                  ...d,
                  references: [
                    ...d.references,
                    {
                      id: crypto.randomUUID(),
                      evidenceId: current.sources[0].id,
                      startLine: 1,
                      endLine: 1,
                      annotation: "",
                    },
                  ],
                }))
              }
            >
              Add VulnLab code reference
            </button>
            {draft.references.map((r, i) => {
              const source = current.sources.find((s) => s.id === r.evidenceId);
              return (
                <fieldset
                  key={r.id}
                  disabled={pending}
                  className="vulnlab-reference"
                >
                  <legend>Code reference {i + 1}</legend>
                  <label>
                    Source snippet for reference {i + 1}
                    <select
                      value={r.evidenceId}
                      onChange={(e) =>
                        change((d) => ({
                          ...d,
                          references: d.references.map((x) =>
                            x.id === r.id
                              ? {
                                  ...x,
                                  evidenceId: e.target.value,
                                  startLine: 1,
                                  endLine: 1,
                                }
                              : x,
                          ),
                        }))
                      }
                    >
                      {current.sources.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.source} ({s.lineCount} lines)
                        </option>
                      ))}
                    </select>
                  </label>
                  <p>Changing the snippet resets the selection to line 1.</p>
                  <div className="filter-grid">
                    {(["startLine", "endLine"] as const).map((key) => (
                      <label key={key}>
                        {key === "startLine" ? "Start" : "End"} line for
                        reference {i + 1}
                        <input
                          type="number"
                          required
                          min={1}
                          max={Math.min(source?.lineCount ?? 400, 400)}
                          step={1}
                          value={Number.isNaN(r[key]) ? "" : r[key]}
                          onChange={(e) =>
                            change((d) => ({
                              ...d,
                              references: d.references.map((x) =>
                                x.id === r.id
                                  ? {
                                      ...x,
                                      [key]:
                                        e.target.value === ""
                                          ? NaN
                                          : Number(e.target.value),
                                    }
                                  : x,
                              ),
                            }))
                          }
                        />
                      </label>
                    ))}
                  </div>
                  <label>
                    Reference note {i + 1}
                    <input
                      maxLength={300}
                      value={r.annotation}
                      onChange={(e) =>
                        change((d) => ({
                          ...d,
                          references: d.references.map((x) =>
                            x.id === r.id
                              ? { ...x, annotation: e.target.value }
                              : x,
                          ),
                        }))
                      }
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      change((d) => ({
                        ...d,
                        references: d.references.filter((x) => x.id !== r.id),
                      }));
                      addButton.current?.focus();
                    }}
                  >
                    Remove local code reference {i + 1}
                  </button>
                </fieldset>
              );
            })}
            <button disabled={pending || !base}>Save VulnLab notebook</button>
          </form>
          <div className="input-row">
            <button disabled={pending} onClick={() => adopt(current)}>
              Discard local notebook draft and use saved notes
            </button>
            {stale && (
              <button
                disabled={pending}
                onClick={() => {
                  setBase({
                    revision: current.current.revision,
                    context: current.context,
                  });
                  receipt.current = null;
                  clearReview();
                  setMessage(
                    "Loaded context adopted; your entire local draft is retained without merging other edits.",
                  );
                }}
              >
                Keep draft and use loaded notebook context
              </button>
            )}
          </div>
          <details>
            <summary>Saved VulnLab notebook content</summary>
            <SnapshotView snapshot={current.current.snapshot} />
          </details>
          <section aria-label="Create private VulnLab report">
            <h5>Review a private report</h5>
            <p>
              Save findings, proposed remediation, remaining unknowns and at
              least one code reference before previewing. Edits require a new
              preview and review.
            </p>
            <label>
              Private VulnLab report title
              <input
                maxLength={200}
                disabled={pending}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  clearReview();
                }}
              />
            </label>
            <button
              disabled={pending || !reportReady || !title.trim()}
              onClick={() => void act("preview")}
            >
              Preview saved VulnLab report
            </button>
            {preview && (
              <section aria-label="Private VulnLab report preview">
                <h5 ref={previewHeading} tabIndex={-1}>
                  Private report preview from saved revision{" "}
                  {preview.report.notebookRevision}
                </h5>
                <h5>{preview.report.title}</h5>
                <p>{preview.report.notice}</p>
                <SnapshotView snapshot={preview.report.notebook} />
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={reviewed}
                    disabled={pending}
                    onChange={(e) => setReviewed(e.target.checked)}
                  />
                  I reviewed this exact saved notebook and selected code for the
                  private report.
                </label>
                <button
                  disabled={pending || !reportReady || !reviewed}
                  onClick={() => void act("report")}
                >
                  Save reviewed VulnLab report
                </button>
              </section>
            )}
          </section>
          <details>
            <summary>
              VulnLab notebook version history (
              {current.history.pagination.total})
            </summary>
            <ul>
              {current.history.items.map((v) => (
                <li key={v.revision}>
                  <button
                    disabled={pending}
                    onClick={() => void inspect("version", String(v.revision))}
                  >
                    Inspect VulnLab notebook version {v.revision}
                  </button>
                  <p>{new Date(v.savedAt).toLocaleString()}</p>
                </li>
              ))}
            </ul>
            <div className="pagination">
              <button
                disabled={pending || historyPage <= 1}
                onClick={() => setHistoryPage((p) => p - 1)}
              >
                Previous notebook versions
              </button>
              <span>
                Notebook page {current.history.pagination.page} of{" "}
                {current.history.pagination.totalPages}
              </span>
              <button
                disabled={
                  pending ||
                  current.history.pagination.page >=
                    current.history.pagination.totalPages
                }
                onClick={() => setHistoryPage((p) => p + 1)}
              >
                Next notebook versions
              </button>
            </div>
          </details>
          <details>
            <summary>
              Private VulnLab reports ({current.reports.pagination.total})
            </summary>
            <ul>
              {current.reports.items.map((r) => (
                <li key={r.id}>
                  <strong>{r.title}</strong>
                  <p>
                    Saved notebook revision {r.notebookRevision} ·{" "}
                    {new Date(r.createdAt).toLocaleString()}
                  </p>
                  <button
                    disabled={pending}
                    onClick={() => void inspect("report", r.id)}
                  >
                    Inspect VulnLab report {r.id}
                  </button>
                </li>
              ))}
            </ul>
            <div className="pagination">
              <button
                disabled={pending || reportPage <= 1}
                onClick={() => setReportPage((p) => p - 1)}
              >
                Previous private reports
              </button>
              <span>
                Report page {current.reports.pagination.page} of{" "}
                {current.reports.pagination.totalPages}
              </span>
              <button
                disabled={
                  pending ||
                  current.reports.pagination.page >=
                    current.reports.pagination.totalPages
                }
                onClick={() => setReportPage((p) => p + 1)}
              >
                Next private reports
              </button>
            </div>
          </details>
          {inspection && (
            <section aria-label="Inspected VulnLab notebook or report">
              <h5 ref={inspectionHeading} tabIndex={-1}>
                {inspection.kind === "version"
                  ? `Saved notebook version ${inspection.value.revision}`
                  : inspection.value.report.title}
              </h5>
              {inspection.kind === "report" && (
                <>
                  <p>{inspection.value.report.snapshot.notice}</p>
                  <button
                    disabled={pending}
                    onClick={() => void downloadReport()}
                  >
                    Download private VulnLab JSON report
                  </button>
                </>
              )}
              <SnapshotView
                snapshot={
                  inspection.kind === "version"
                    ? inspection.value.snapshot
                    : inspection.value.report.snapshot.notebook
                }
              />
            </section>
          )}
        </>
      )}
    </section>
  );
});
function SnapshotView({ snapshot }: { snapshot: VulnLabNotebookSnapshot }) {
  const d = snapshot.document;
  return (
    <div className="vulnlab-notebook-snapshot">
      <p>
        Captured case {snapshot.contextAtSave.scenarioId} v
        {snapshot.contextAtSave.scenarioVersion} · case revision{" "}
        {snapshot.contextAtSave.caseRevision} · {snapshot.contextAtSave.status}.
      </p>
      <h5>Private notes</h5>
      <SafeMarkdown body={d.notes || "No notes saved."} />
      <h5>Findings — your assessment</h5>
      <SafeMarkdown body={d.findings || "No findings saved."} />
      <h5>Proposed remediation — not applied or executed</h5>
      <pre className="notice-text">
        <code>{d.remediation || "No remediation saved."}</code>
      </pre>
      <h5>Remaining unknowns</h5>
      <SafeMarkdown body={d.unknowns || "No unknowns saved."} />
      <h5>Selected frozen code lines</h5>
      {snapshot.excerpts.map((e) => (
        <section key={e.referenceId}>
          <h5>
            {e.source} · lines {e.startLine}–{e.endLine}
          </h5>
          <p>{d.references.find((r) => r.id === e.referenceId)?.annotation}</p>
          <pre className="notice-text">
            <code>{e.text}</code>
          </pre>
        </section>
      ))}
    </div>
  );
}
