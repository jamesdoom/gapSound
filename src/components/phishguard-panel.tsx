"use client";
import { PhishguardResultBody } from "./phishguard-result-body";
import { PhishguardHistoryPanel } from "./phishguard-history-panel";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  phishguardExample,
  phishguardResult,
  type PhishguardResult,
} from "@/lib/phishguard";
export const PhishguardPanel = memo(function PhishguardPanel({
  onLearning,
}: {
  onLearning?: () => void;
}) {
  const [headers, setHeaders] = useState(""),
    [body, setBody] = useState(""),
    [sanitized, setSanitized] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [result, setResult] = useState<PhishguardResult>(),
    [sourceRevision, setSourceRevision] = useState(0);
  const generation = useRef(0),
    alive = useRef(true),
    controller = useRef<AbortController | null>(null),
    heading = useRef<HTMLHeadingElement>(null);
  const dispose = useCallback(() => {
    alive.current = false;
    generation.current++;
    controller.current?.abort();
  }, []);
  useEffect(() => {
    alive.current = true;
    return dispose;
  }, [dispose]);
  useEffect(() => {
    if (result) heading.current?.focus();
  }, [result]);
  function invalidate() {
    setSourceRevision((v) => v + 1);
    generation.current++;
    controller.current?.abort();
    controller.current = null;
    setResult(undefined);
    setPending(false);
    setError("");
    setMessage("");
    setSanitized(false);
  }
  function clear() {
    invalidate();
    setHeaders("");
    setBody("");
    setMessage(
      "PhishGuard fields and temporary result cleared. This does not erase browser or workstation memory.",
    );
  }
  async function analyze() {
    setSourceRevision((v) => v + 1);
    const token = ++generation.current;
    controller.current?.abort();
    const requestController = new AbortController();
    controller.current = requestController;
    setPending(true);
    setError("");
    setMessage("");
    setResult(undefined);
    try {
      const response = await fetch("/api/phishguard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ headers, body, sanitized }),
        signal: requestController.signal,
      });
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      const parsed = phishguardResult.parse(value);
      if (alive.current && token === generation.current) {
        setResult(parsed);
        setMessage(
          "Local heuristic analysis complete. Review indicators and unknowns; no safety guarantee is provided.",
        );
      }
    } catch (e) {
      if (alive.current && token === generation.current)
        setError(
          e instanceof Error && !(e instanceof TypeError)
            ? e.message
            : "Local analysis failed. Your pasted draft is preserved.",
        );
    } finally {
      if (alive.current && token === generation.current) {
        setPending(false);
        controller.current = null;
      }
    }
  }
  return (
    <section
      className="panel cve-panel spaced-review"
      aria-labelledby="phishguard-title"
    >
      <h2 id="phishguard-title">PhishGuard</h2>
      {onLearning && (
        <button onClick={onLearning}>Connect defensive work to learning</button>
      )}
      <p>
        Local, deterministic review of sanitized email text and headers.
        Indicators are explainable review cues, not a phishing probability or a
        guarantee that a message is safe.
      </p>
      <p>
        No links, images or attachments are opened. No mailbox, DNS, reputation
        service or AI provider is contacted. Pasted authentication results are
        unverified claims.
      </p>
      <p>
        Remove personal data, credentials, tokens and sensitive content before
        submitting. The selected text goes only to the local server. Analysis is
        temporary until you separately preview and explicitly save it. Saved
        sanitized text/results and private reports remain local in unencrypted
        backups with no automatic deletion. Unsaved fields/results are lost when
        leaving this screen or reloading; browser and workstation memory may
        retain them. Input and results are not written to application logs.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void analyze();
        }}
      >
        <label>
          Sanitized email headers (up to 6,000 characters)
          <textarea
            value={headers}
            maxLength={6000}
            rows={7}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => {
              invalidate();
              setHeaders(e.target.value);
            }}
          />
        </label>
        <label>
          Sanitized email body (up to 12,000 characters)
          <textarea
            value={body}
            maxLength={12000}
            rows={9}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => {
              invalidate();
              setBody(e.target.value);
            }}
          />
        </label>
        <p className="small muted">
          Combined UTF-8 content limit: 24,000 bytes; request limit: 32 KiB.
          Headers: at most 80 lines and 2,048 characters per physical/unfolded
          line. Paste only text, not files or attachments.
        </p>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={sanitized}
            onChange={(e) => setSanitized(e.target.checked)}
          />
          I removed sensitive information and reviewed this sanitized text for
          local analysis.
        </label>
        <div className="stack">
          <button
            disabled={pending || !sanitized || !(headers.trim() || body.trim())}
            type="submit"
          >
            Analyze sanitized email locally
          </button>
          <button type="button" onClick={clear}>
            Clear PhishGuard fields and result
          </button>
          <button
            type="button"
            disabled={!!(headers || body) || pending}
            onClick={() => {
              invalidate();
              setHeaders(phishguardExample.headers);
              setBody(phishguardExample.body);
              setMessage(
                "Original fictional sample loaded. Review the text and confirm sanitization before analysis.",
              );
            }}
          >
            Load fictional PhishGuard sample into empty fields
          </button>
        </div>
      </form>
      {pending && <p role="status">Analyzing the submitted text locally…</p>}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {result && (
        <section aria-labelledby="phishguard-result-title">
          <h3 id="phishguard-result-title" ref={heading} tabIndex={-1}>
            {result.summary}
          </h3>
          <PhishguardResultBody result={result} />
        </section>
      )}
      <PhishguardHistoryPanel
        sourceRevision={sourceRevision}
        candidate={result ? { headers, body, sanitized: true } : null}
      />
    </section>
  );
});
