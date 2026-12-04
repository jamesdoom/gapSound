"use client";
import { memo, useEffect, useRef, useState } from "react";
import type { readAiStatus } from "@/services/ai/service";
import type { AiPolicy, AiResult } from "@/lib/ai/contracts";
type Status = Awaited<ReturnType<typeof readAiStatus>>;
export const AiPanel = memo(function AiPanel() {
  const [data, setData] = useState<Status>(),
    [draft, setDraft] = useState<AiPolicy>(),
    [pending, setPending] = useState(false),
    [diagnosticPending, setDiagnosticPending] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [result, setResult] = useState<AiResult>();
  const controller = useRef<AbortController | null>(null),
    version = useRef(0),
    heading = useRef<HTMLHeadingElement>(null);
  async function load(signal?: AbortSignal, replaceDraft = false) {
    const current = ++version.current;
    const response = await fetch("/api/ai", { signal });
    const body = await response.json();
    if (!response.ok) throw Error(body.error);
    if (current === version.current) {
      setData(body);
      setDraft((previous) =>
        replaceDraft || !previous ? body.policy : previous,
      );
      setError("");
    }
    return body as Status;
  }
  useEffect(() => {
    const abort = new AbortController();
    void load(abort.signal).catch((e) => {
      if (!abort.signal.aborted) setError(e.message);
    });
    return () => {
      abort.abort();
      controller.current?.abort();
    };
  }, []);
  async function send(diagnostic: boolean) {
    const abort = new AbortController();
    controller.current = abort;
    setPending(true);
    setDiagnosticPending(diagnostic);
    setError("");
    setMessage("");
    setResult(undefined);
    try {
      const response = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          diagnostic ? { action: "self-test" } : { action: "policy", ...draft },
        ),
        signal: abort.signal,
      });
      const body = await response.json();
      if (!response.ok) throw Error(body.error);
      if (diagnostic) {
        setResult(body);
        setMessage(
          body.status === "ok"
            ? "Local diagnostic completed. No AI model was contacted."
            : body.message,
        );
      } else {
        setMessage("AI limits saved. Live AI remains disabled.");
      }
      await load(undefined, !diagnostic);
      heading.current?.focus();
    } catch (e) {
      if (abort.signal.aborted) {
        setMessage(
          "Stopped waiting for the local diagnostic. It may already have finished; reload usage to check.",
        );
      } else {
        setError(
          e instanceof Error
            ? e.message
            : "AI settings update failed; your draft was preserved.",
        );
      }
    } finally {
      if (controller.current === abort) controller.current = null;
      setPending(false);
      setDiagnosticPending(false);
    }
  }
  const fields: {
    key: Exclude<keyof AiPolicy, "revision">;
    label: string;
    min: number;
    max: number;
  }[] = [
    {
      key: "maxInputTokens",
      label: "Input token limit per attempt",
      min: 256,
      max: 16000,
    },
    {
      key: "maxOutputTokens",
      label: "Output token limit per attempt",
      min: 128,
      max: 4000,
    },
    {
      key: "timeoutMs",
      label: "Total diagnostic timeout (milliseconds)",
      min: 100,
      max: 30000,
    },
    {
      key: "maxAttempts",
      label: "Maximum attempts per diagnostic",
      min: 1,
      max: 2,
    },
    {
      key: "dailyTokens",
      label: "Daily token budget (UTC)",
      min: 0,
      max: 1000000,
    },
    {
      key: "dailyRequests",
      label: "Daily diagnostic request limit (UTC)",
      min: 0,
      max: 1000,
    },
  ];
  return (
    <section
      className="panel cve-panel spaced-review"
      aria-labelledby="ai-settings-title"
    >
      <h2 id="ai-settings-title" ref={heading} tabIndex={-1}>
        Optional AI assistance
      </h2>
      <p>
        <strong>Live AI: disabled.</strong> No provider or model is connected.
        Research, training and deterministic briefings remain available without
        AI.
      </p>
      <p className="small muted">
        The local diagnostic uses fixed synthetic text and a mock response; it
        makes no external request and costs nothing. Its token units are
        simulated byte counts, not measured model tokens or a live billing
        guarantee. Provider/model, spending limits and exactly which selected
        data may leave this computer must be agreed before any live integration.
      </p>
      {error && <p role="alert">{error}</p>}
      <p role="status">{message}</p>
      {!draft && !error && <p>Loading AI limits…</p>}
      {draft && (
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            void send(false);
          }}
        >
          <div className="filter-grid">
            {fields.map((field) => (
              <label key={field.key}>
                {field.label}
                <input
                  type="number"
                  required
                  step={1}
                  min={field.min}
                  max={field.max}
                  disabled={pending}
                  value={Number.isNaN(draft[field.key]) ? "" : draft[field.key]}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      [field.key]:
                        event.target.value === ""
                          ? Number.NaN
                          : Number(event.target.value),
                    })
                  }
                />
              </label>
            ))}
          </div>
          <p className="small muted">
            Zero daily limits block diagnostics. Each request reserves the
            maximum input/output units for every permitted attempt; timeouts and
            uncertain usage are charged conservatively. Only transient failures
            can retry, at most once within the same total timeout.
          </p>
          <p className="small muted">
            Save limits before running a diagnostic; unsaved edits do not apply.
          </p>
          <div className="input-row">
            <button disabled={pending}>Save AI limits</button>
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                void load(undefined, true)
                  .then(() =>
                    setMessage("Latest AI limits loaded; draft discarded."),
                  )
                  .catch((e) => setError(e.message))
              }
            >
              Discard draft and reload AI limits
            </button>
          </div>
        </form>
      )}
      <div className="input-row">
        <button disabled={pending || !data} onClick={() => void send(true)}>
          Run local AI diagnostic
        </button>
        <button
          disabled={!pending || !diagnosticPending}
          onClick={() => controller.current?.abort()}
        >
          Cancel AI request
        </button>
        <button
          disabled={pending}
          onClick={() => void load().catch((e) => setError(e.message))}
        >
          Reload AI usage
        </button>
      </div>
      {data && (
        <>
          <p>Live provider requests: {data.liveRequests} · Live cost: $0.00</p>
          <p>
            Local simulated usage for {data.day} UTC: {data.usage.requests}{" "}
            requests · {data.usage.attempts} attempts ·{" "}
            {data.usage.chargedTokens} accounted token units ·{" "}
            {data.usage.reservedTokens} reserved.
          </p>
          <p className="small muted">
            Known simulated input/output: {data.usage.inputTokens} /{" "}
            {data.usage.outputTokens}. Accounted units also include conservative
            charges after failures or interruptions. Limits and usage metadata
            survive restart and backups; prompts, responses and credentials are
            not stored. Notebook content is not read by this diagnostic.
          </p>
          {data.diagnosticRunning && (
            <p>
              A local diagnostic is running. Reload usage after it finishes.
            </p>
          )}
          {data.interruptedReservation && (
            <p>
              An interrupted diagnostic has an expired reservation. A later
              admitted diagnostic or limits update will account for it
              conservatively; its budget is not silently refunded.
            </p>
          )}
        </>
      )}
      {result?.status === "ok" && (
        <div className="article">
          <h3>Simulated diagnostic result</h3>
          <p>{result.output.summary}</p>
          <p className="small muted">
            Local mock · {result.model} · Prompt {result.promptVersion} · Not
            live AI verification
          </p>
          <h4>Source-reported statements — not independently verified</h4>
          <ul>
            {result.output.reportedFacts.map((fact, index) => (
              <li key={index}>{fact.statement}</li>
            ))}
          </ul>
          <h4>Inferences</h4>
          <ul>
            {result.output.inferences.map((value, index) => (
              <li key={index}>{value}</li>
            ))}
          </ul>
          <h4>Unverified claims</h4>
          <ul>
            {result.output.unverifiedClaims.map((value, index) => (
              <li key={index}>{value}</li>
            ))}
          </ul>
          <h4>Missing information</h4>
          <ul>
            {result.output.missingInformation.map((value, index) => (
              <li key={index}>{value}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
});
