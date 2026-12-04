"use client";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { PhishguardInput } from "@/lib/phishguard";
import {
  phishguardAnalysisSnapshot,
  phishguardReportDocument,
} from "@/lib/phishguard-history";
import { PhishguardResultBody } from "./phishguard-result-body";
import type {
  readPhishguardHistory,
  readPhishguardAnalysis,
  readPhishguardReport,
} from "@/services/phishguard-history";
type History = Awaited<ReturnType<typeof readPhishguardHistory>>;
type Analysis = Awaited<ReturnType<typeof readPhishguardAnalysis>>;
type Report = Awaited<ReturnType<typeof readPhishguardReport>>;
type Preview =
  | {
      kind: "analysis";
      snapshot: Analysis["analysis"]["snapshot"];
      previewHash: string;
    }
  | {
      kind: "report";
      snapshot: Report["report"]["snapshot"];
      previewHash: string;
    };
export const PhishguardHistoryPanel = memo(function PhishguardHistoryPanel({
  candidate,
  sourceRevision,
}: {
  candidate: PhishguardInput | null;
  sourceRevision: number;
}) {
  const [data, setData] = useState<History>(),
    [page, setPage] = useState(1),
    [reportPage, setReportPage] = useState(1),
    [title, setTitle] = useState(""),
    [reportTitle, setReportTitle] = useState(""),
    [notes, setNotes] = useState(""),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [pending, setPending] = useState<{ context: number; token: number } | null>(
      null,
    ),
    [inspection, setInspection] = useState<Analysis | Report | null>(null),
    [preview, setPreview] = useState<{ key: string; value: Preview } | null>(
      null,
    ),
    [reviewed, setReviewed] = useState("");
  const alive = useRef(true),
    generation = useRef(0),
    controller = useRef<AbortController | null>(null),
    receipt = useRef<{ key: string; id: string } | null>(null);
  const cancelRequests = useCallback(() => {
    generation.current++;
    controller.current?.abort();
    controller.current = null;
  }, []);
  const dispose = useCallback(() => {
    alive.current = false;
    cancelRequests();
  }, [cancelRequests]);
  useEffect(() => {
    alive.current = true;
    return dispose;
  }, [dispose]);
  useEffect(() => cancelRequests, [sourceRevision, cancelRequests]);
  const busy = pending?.context === sourceRevision;
  const analysisKey = JSON.stringify({ candidate, sourceRevision, title });
  const selectedAnalysis =
    inspection?.format === "gapsound-phishguard-analysis"
      ? inspection.analysis
      : null;
  const reportKey = JSON.stringify({
    analysis: selectedAnalysis?.id,
    hash: selectedAnalysis?.snapshotHash,
    reportTitle,
    notes,
  });
  const currentPreview =
    preview &&
    (preview.value.kind === "analysis"
      ? !!candidate && preview.key === analysisKey
      : !!selectedAnalysis && preview.key === reportKey)
      ? preview.value
      : null;
  const reviewKey = currentPreview
    ? preview!.key + ":" + currentPreview.previewHash
    : "";
  function edit() {
    cancelRequests();
    setPending(null);
    setReviewed("");
    setError("");
    setMessage("");
  }
  async function run(
    url: string,
    body: unknown | undefined,
    apply: (value: unknown) => Promise<void> | void,
  ) {
    const token = ++generation.current;
    controller.current?.abort();
    const requestController = new AbortController();
    controller.current = requestController;
    setPending({ context: sourceRevision, token });
    setError("");
    setMessage("");
    try {
      const r = await fetch(
        url,
        body === undefined
          ? { signal: requestController.signal }
          : {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
              signal: requestController.signal,
            },
      );
      const value = await r.json();
      if (!r.ok) throw Error(value.error);
      if (alive.current && token === generation.current) await apply(value);
    } catch (e) {
      if (alive.current && token === generation.current)
        setError(
          e instanceof Error
            ? e.message
            : "PhishGuard history request failed; your draft is preserved.",
        );
    } finally {
      if (alive.current && token === generation.current) {
        setPending(null);
        controller.current = null;
      }
    }
  }
  function load(nextPage = page, nextReport = reportPage) {
    return run(
      `/api/phishguard/history?page=${nextPage}&reportPage=${nextReport}`,
      undefined,
      (value) => {
        setData(value as History);
        setPage(nextPage);
        setReportPage(nextReport);
      },
    );
  }
  function inspect(kind: "analysis" | "report", id: string) {
    setReviewed("");
    return run(
      "/api/phishguard/history?" +
        new URLSearchParams(kind === "analysis" ? { id } : { reportId: id }),
      undefined,
      (value) => {
        setInspection(value as Analysis | Report);
      },
    );
  }
  async function previewSave(kind: "analysis" | "report") {
    setReviewed("");
    const key = kind === "analysis" ? analysisKey : reportKey;
    const payload =
      kind === "analysis"
        ? { action: "preview", title, input: candidate }
        : {
            action: "report-preview",
            title: reportTitle,
            notes,
            analysisId: selectedAnalysis?.id,
          };
    await run("/api/phishguard/history", payload, (raw) => {
      const value = raw as Preview;
      const snapshot =
        value.kind === "analysis"
          ? phishguardAnalysisSnapshot.parse(value.snapshot)
          : phishguardReportDocument.parse(value.snapshot);
      setPreview({ key, value: { ...value, snapshot } as Preview });
      setMessage(
        "Exact retained content preview ready. Review the source, result and retention notice before confirming save.",
      );
    });
  }
  async function save() {
    if (!currentPreview || reviewed !== reviewKey) return;
    const value = currentPreview;
    const payload =
      value.kind === "analysis"
        ? {
            action: "save",
            title: value.snapshot.title,
            input: value.snapshot.input,
            previewHash: value.previewHash,
            reviewed: true,
          }
        : {
            action: "report",
            title: value.snapshot.title,
            notes: value.snapshot.notes,
            analysisId: value.snapshot.analysisId,
            previewHash: value.previewHash,
            reviewed: true,
          };
    const key = JSON.stringify(payload);
    if (!receipt.current || receipt.current.key !== key)
      receipt.current = { key, id: crypto.randomUUID() };
    await run(
      "/api/phishguard/history",
      { ...payload, id: receipt.current.id },
      async (raw) => {
        const response = raw as { kind: "analysis" | "report"; id: string };
        receipt.current = null;
        setReviewed("");
        setPreview(null);
        // The successful save itself remains valid if a subsequent read fails. Keep its ID visible.
        setMessage(
          `Saved immutable PhishGuard ${response.kind} ${response.id}. Reload saved history to inspect it; editor fields are unchanged.`,
        );
      },
    );
  }
  function download(value: Analysis | Report) {
    let url: string | undefined;
    try {
      const text = JSON.stringify(value);
      if (new TextEncoder().encode(text).length > 147456)
        throw Error(
          "Private JSON exceeds its download bound. Saved content is preserved.",
        );
      url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const a = document.createElement("a");
      const kind =
          value.format === "gapsound-phishguard-analysis"
            ? "analysis"
            : "report",
        id =
          value.format === "gapsound-phishguard-analysis"
            ? value.analysis.id
            : value.report.id;
      if (!/^[a-f0-9-]{36}$/.test(id)) throw Error("Invalid saved identifier.");
      a.download = `gapsound-phishguard-${kind}-${id}.json`;
      a.href = url;
      a.click();
      setMessage(
        "Private PhishGuard JSON downloaded. It includes retained sanitized source text and excerpts; keep it private.",
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Private download failed; saved content is preserved.",
      );
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }
  const snapshot =
    inspection?.format === "gapsound-phishguard-analysis"
      ? inspection.analysis.snapshot
      : inspection?.report.snapshot.analysis;
  return (
    <section aria-labelledby="phishguard-history-title">
      <h3 id="phishguard-history-title">
        Saved PhishGuard history and private reports
      </h3>
      <p>
        Save only on request. Reviewed sanitized headers/body, result excerpts,
        URLs, titles and report notes are retained locally in unencrypted
        database backups and JSON exports. No automatic deletion or secure
        erasure is provided. Clearing the temporary editor does not remove saved
        records.
      </p>
      {candidate && (
        <div>
          <h4>Save this analyzed input</h4>
          <label>
            Saved PhishGuard analysis title
            <input
              value={title}
              maxLength={200}
              onChange={(e) => {
                edit();
                setTitle(e.target.value);
              }}
            />
          </label>
          <button
            disabled={busy || !title.trim()}
            onClick={() => void previewSave("analysis")}
          >
            Preview exact PhishGuard save
          </button>
        </div>
      )}
      <button disabled={busy} onClick={() => void load()}>
        Load saved PhishGuard history
      </button>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {busy && (
        <p role="status">
          Reading or saving reviewed PhishGuard content locally…
        </p>
      )}
      {currentPreview && (
        <section aria-label="Exact PhishGuard retained-content preview">
          <h4>
            {currentPreview.kind === "analysis"
              ? "Analysis save preview"
              : "Private report save preview"}
          </h4>
          <p>Title: {currentPreview.snapshot.title}</p>
          {currentPreview.kind === "report" && (
            <>
              <p>Saved analysis: {currentPreview.snapshot.analysisId}</p>
              <p style={{ whiteSpace: "pre-wrap" }}>
                Analyst report notes: {currentPreview.snapshot.notes || "None"}
              </p>
            </>
          )}
          <SavedSource
            snapshot={
              currentPreview.kind === "analysis"
                ? currentPreview.snapshot
                : currentPreview.snapshot.analysis
            }
          />
          <h5>Exact result to retain</h5>
          <PhishguardResultBody
            result={
              currentPreview.kind === "analysis"
                ? currentPreview.snapshot.result
                : currentPreview.snapshot.analysis.result
            }
          />
          <label className="checkbox">
            <input
              type="checkbox"
              checked={reviewed === reviewKey}
              onChange={(e) => setReviewed(e.target.checked ? reviewKey : "")}
            />
            I reviewed this exact retained content and its unencrypted
            backup/export retention; save only this preview.
          </label>
          <button
            disabled={busy || reviewed !== reviewKey}
            onClick={() => void save()}
          >
            Save reviewed PhishGuard {currentPreview.kind}
          </button>
        </section>
      )}
      {data && (
        <>
          <h4>Saved analyses ({data.analyses.pagination.total})</h4>
          <p>
            Newest saved sequence first; changes to workstation time do not
            reorder history.
          </p>
          <ul>
            {data.analyses.items.map((a) => (
              <li key={a.id}>
                <button
                  disabled={busy}
                  onClick={() => void inspect("analysis", a.id)}
                >
                  Inspect saved PhishGuard analysis {a.id}
                </button>
                <p>
                  {a.title} · {a.policy} · {a.indicatorCount} review indicators
                  · {new Date(a.createdAt).toLocaleString()}
                </p>
              </li>
            ))}
          </ul>
          <button
            disabled={busy || data.analyses.pagination.page <= 1}
            onClick={() =>
              void load(data.analyses.pagination.page - 1, reportPage)
            }
          >
            Previous saved PhishGuard analyses
          </button>
          <span>
            {" "}
            Analysis page {data.analyses.pagination.page} of{" "}
            {data.analyses.pagination.totalPages}{" "}
          </span>
          <button
            disabled={
              busy ||
              data.analyses.pagination.page >=
                data.analyses.pagination.totalPages
            }
            onClick={() =>
              void load(data.analyses.pagination.page + 1, reportPage)
            }
          >
            Next saved PhishGuard analyses
          </button>
          <h4>Private PhishGuard reports ({data.reports.pagination.total})</h4>
          <ul>
            {data.reports.items.map((r) => (
              <li key={r.id}>
                <button
                  disabled={busy}
                  onClick={() => void inspect("report", r.id)}
                >
                  Inspect private PhishGuard report {r.id}
                </button>
                <p>
                  {r.title} · {new Date(r.createdAt).toLocaleString()} ·
                  analysis {r.analysisId}
                </p>
              </li>
            ))}
          </ul>
          <button
            disabled={busy || data.reports.pagination.page <= 1}
            onClick={() => void load(page, data.reports.pagination.page - 1)}
          >
            Previous private PhishGuard reports
          </button>
          <span>
            {" "}
            Report page {data.reports.pagination.page} of{" "}
            {data.reports.pagination.totalPages}{" "}
          </span>
          <button
            disabled={
              busy ||
              data.reports.pagination.page >= data.reports.pagination.totalPages
            }
            onClick={() => void load(page, data.reports.pagination.page + 1)}
          >
            Next private PhishGuard reports
          </button>
        </>
      )}
      {inspection && snapshot && (
        <section aria-label="Saved PhishGuard inspection">
          <button
            disabled={busy}
            onClick={() => {
              edit();
              setInspection(null);
            }}
          >
            Close saved PhishGuard inspection
          </button>
          <h4>
            {inspection.format === "gapsound-phishguard-analysis"
              ? inspection.analysis.title
              : inspection.report.title}{" "}
            · immutable saved{" "}
            {inspection.format === "gapsound-phishguard-analysis"
              ? "analysis"
              : "report"}
          </h4>
          <p>
            Saved{" "}
            {new Date(
              inspection.format === "gapsound-phishguard-analysis"
                ? inspection.analysis.createdAt
                : inspection.report.createdAt,
            ).toLocaleString()}
          </p>
          {inspection.format === "gapsound-phishguard-report" && (
            <p style={{ whiteSpace: "pre-wrap" }}>
              Analyst report notes: {inspection.report.snapshot.notes || "None"}
              . These notes are analyst statements, not independently verified
              findings.
            </p>
          )}
          <SavedSource snapshot={snapshot} />
          <PhishguardResultBody result={snapshot.result} />
          <button disabled={busy} onClick={() => download(inspection)}>
            Download private PhishGuard{" "}
            {inspection.format === "gapsound-phishguard-analysis"
              ? "analysis"
              : "report"}{" "}
            JSON
          </button>
          {selectedAnalysis && (
            <>
              <h4>Prepare a private report from this saved analysis</h4>
              <p>
                The report retains the entire saved sanitized source and frozen
                result; current unsaved editor text is excluded.
              </p>
              <label>
                Private PhishGuard report title
                <input
                  value={reportTitle}
                  maxLength={200}
                  onChange={(e) => {
                    edit();
                    setReportTitle(e.target.value);
                  }}
                />
              </label>
              <label>
                Private PhishGuard report notes
                <textarea
                  value={notes}
                  maxLength={2000}
                  rows={4}
                  onChange={(e) => {
                    edit();
                    setNotes(e.target.value);
                  }}
                />
              </label>
              <button
                disabled={busy || !reportTitle.trim()}
                onClick={() => void previewSave("report")}
              >
                Preview exact private PhishGuard report
              </button>
            </>
          )}
        </section>
      )}
    </section>
  );
});
function SavedSource({
  snapshot,
}: {
  snapshot: Analysis["analysis"]["snapshot"];
}) {
  return (
    <div>
      <p>
        Retention: {snapshot.retention} · frozen policy:{" "}
        {snapshot.result.policy}. Source fields below show the exact retained
        sanitized text as inert input; result URLs remain defanged.
      </p>
      <label>
        Retained sanitized headers (read only)
        <textarea
          readOnly
          value={snapshot.input.headers}
          rows={4}
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <label>
        Retained sanitized body (read only)
        <textarea
          readOnly
          value={snapshot.input.body}
          rows={5}
          autoComplete="off"
          spellCheck={false}
        />
      </label>
    </div>
  );
}
