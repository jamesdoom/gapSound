"use client";
import { memo, useEffect, useRef, useState } from "react";
import {
  briefingAnalysisPreview,
  type BriefingAnalysisPreview,
  type BriefingAnalysisDocument,
} from "@/lib/briefing-analysis";

export const BriefingAnalysis = memo(function BriefingAnalysis({
  id,
}: {
  id: string;
}) {
  const [includeTraining, setIncludeTraining] = useState(false);
  const [preview, setPreview] = useState<BriefingAnalysisPreview>();
  const [document, setDocument] = useState<BriefingAnalysisDocument>();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [],
  );
  async function run(action: "preview" | "review") {
    const current = new AbortController();
    controller.current = current;
    setPending(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/briefing-analysis", {
        method: "POST",
        signal: current.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          action === "preview"
            ? { action, id, includeTraining }
            : {
                action,
                id,
                includeTraining,
                previewToken: preview?.previewToken,
                engine: "local",
                confirmed: true,
              },
        ),
      });
      const value = await response.json();
      if (current.signal.aborted) return;
      if (!response.ok) throw new Error(value.error || "Analysis unavailable");
      if (action === "preview") {
        setPreview(briefingAnalysisPreview.parse(value));
        setDocument(undefined);
        setMessage(
          "Selected briefing material previewed locally. Nothing was sent or saved.",
        );
      } else if (value.status === "ok") {
        setDocument(value.document);
        setMessage(
          "Local checklist prepared. No AI was used; the saved briefing is unchanged.",
        );
      } else {
        setError(
          value.message ||
            "Analysis unavailable. The saved briefing is preserved.",
        );
      }
      heading.current?.focus();
    } catch (e) {
      if (!current.signal.aborted)
        setError(
          e instanceof Error
            ? e.message
            : "Analysis unavailable. The saved briefing is preserved.",
        );
    } finally {
      if (controller.current === current) {
        controller.current = null;
        setPending(false);
      }
    }
  }
  function cancel() {
    controller.current?.abort();
    controller.current = null;
    setPending(false);
    setMessage(
      "Review cancelled locally. The saved briefing is unchanged; existing preview and checklist are retained.",
    );
    heading.current?.focus();
  }
  return (
    <section aria-labelledby="briefing-analysis-title">
      <h3 id="briefing-analysis-title" ref={heading} tabIndex={-1}>
        Optional briefing analysis
      </h3>
      <p>
        Live AI is unavailable: no provider, model, outbound permission or
        monetary ceiling is configured. Prepare a local preview and static
        checklist without AI. Deterministic generation and history remain
        independent.
      </p>
      <p className="small muted">
        This temporary layer is not saved, exported or included in backups.
        Changing the selection, opening another snapshot or leaving this page
        discards it. Publisher news is always excluded.
      </p>
      <label>
        <input
          type="checkbox"
          checked={includeTraining}
          disabled={pending}
          onChange={(e) => {
            setIncludeTraining(e.target.checked);
            setPreview(undefined);
            setDocument(undefined);
            setError("");
            setMessage("Selection changed. Prepare a new preview.");
          }}
        />{" "}
        Include private study text from this snapshot
      </label>
      <div className="briefing-actions">
        <button disabled={pending} onClick={() => void run("preview")}>
          Preview briefing material
        </button>
        <button
          disabled={pending || !preview}
          onClick={() => void run("review")}
        >
          Prepare local briefing checklist
        </button>
        <button
          disabled
          title="Live AI requires separate provider, cost and data-sharing decisions"
        >
          Generate AI briefing analysis (unavailable)
        </button>
        {pending && <button onClick={cancel}>Cancel briefing review</button>}
      </div>
      {pending && <p role="status">Preparing briefing review…</p>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error} Your saved briefing is preserved.</p>}
      {preview && (
        <div>
          <h4>Selected snapshot projection</h4>
          <p>
            Day {preview.day} · Snapshot version {preview.snapshotVersion} ·
            Saved {new Date(preview.snapshotCreatedAt).toLocaleString()}
          </p>
          {preview.notices.map((n) => (
            <p className="small muted" key={n}>
              {n}
            </p>
          ))}
          {preview.evidence.map((e) => (
            <div key={e.id}>
              <h5>
                {e.id === "cisa_snapshot"
                  ? "CISA snapshot evidence"
                  : "Private training snapshot evidence"}
              </h5>
              <pre className="notice-text">{e.text}</pre>
            </div>
          ))}
        </div>
      )}
      {document && (
        <div>
          <h4>
            {document.engine === "local-checklist"
              ? "Local briefing checklist"
              : "Simulated model analysis — test fixture"}
          </h4>
          <p className="small muted">
            Prepared {new Date(document.createdAt).toLocaleString()} · Template{" "}
            {document.templateVersion} · Provider {document.provider ?? "none"}{" "}
            · Model {document.model ?? "none"}
          </p>
          <p>{document.output.summary}</p>
          <h5>Source-reported facts (unverified)</h5>
          <ul>
            {document.output.reportedFacts.map((f, i) => (
              <li key={i}>
                {f.statement} · {f.evidenceId}
              </li>
            ))}
          </ul>
          <h5>Defensive considerations for manual review</h5>
          <ul>
            {document.output.defensivePriorities.map((f, i) => (
              <li key={i}>
                {f.consideration}
                <p>
                  Missing evidence: {f.missingEvidence} · {f.evidenceId}
                </p>
              </li>
            ))}
          </ul>
          <h5>Learning focus</h5>
          {!document.output.learningFocus.length && (
            <p>No training text selected.</p>
          )}
          <ul>
            {document.output.learningFocus.map((f, i) => (
              <li key={i}>
                {f.statement} · {f.evidenceId}
              </li>
            ))}
          </ul>
          <h5>Inferences</h5>
          {!document.output.inferences.length && (
            <p>None produced by this local checklist.</p>
          )}
          <ul>
            {document.output.inferences.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
          <h5>Unsupported claims</h5>
          {!document.output.unverifiedClaims.length && (
            <p>None assessed by this local checklist.</p>
          )}
          <ul>
            {document.output.unverifiedClaims.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
          <h5>Missing information and limitations</h5>
          <ul>
            {document.output.missingInformation.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
});
