"use client";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  phishguardExample,
  phishguardResult,
  type PhishguardResult,
} from "@/lib/phishguard";
export const PhishguardPanel = memo(function PhishguardPanel() {
  const [headers, setHeaders] = useState(""),
    [body, setBody] = useState(""),
    [sanitized, setSanitized] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [result, setResult] = useState<PhishguardResult>();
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
    <section className="panel cve-panel" aria-labelledby="phishguard-title">
      <h2 id="phishguard-title">PhishGuard</h2>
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
        submitting. The selected text goes only to the local server.
        Inputs/results are temporary and are not written to the database,
        backups or application logs. They are lost when leaving this screen or
        reloading; browser and workstation memory may retain them.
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
          <p>
            Policy: {result.policy}. {result.indicators.length} configured
            review indicators matched. Counts are not weighted scores or a
            safety assessment.
          </p>
          <h4>Matched indicators and evidence</h4>
          {!result.indicators.length && (
            <p>
              No configured indicators matched. An unfamiliar, encoded or
              context-dependent threat may still be present.
            </p>
          )}
          <ul>
            {result.indicators.map((i) => (
              <li key={i.id}>
                <h5>{i.title}</h5>
                <p>Category: {i.category}</p>
                <p>
                  Matched excerpt: <code>{i.evidence}</code>
                </p>
                <p>{i.explanation}</p>
              </li>
            ))}
          </ul>
          <h4>Parsed identity hostnames</h4>
          <p>
            From: {result.identities.fromDomain ?? "Unavailable or ambiguous"}
          </p>
          <p>
            Reply-To:{" "}
            {result.identities.replyToDomain ?? "Not supplied or ambiguous"}
          </p>
          <h4>Reported authentication claims — not verified</h4>
          {!result.authentication.length && (
            <p>No supported authentication headers supplied.</p>
          )}
          <ul>
            {result.authentication.map((a, i) => (
              <li key={i}>
                <strong>{a.source}</strong>
                <p>
                  <code>{a.claim}</code>
                </p>
              </li>
            ))}
          </ul>
          <h4>Defanged URL candidates from pasted body</h4>
          <p>
            Text only; no click-through links. At most 20 candidates. URL labels
            and normalized hosts can differ. Decoding/inspection is
            intentionally limited.
          </p>
          <ol>
            {result.urls.map((u, i) => (
              <li key={i}>
                <code>{u.display}</code>
                <p>
                  Normalized hostname: <code>{u.host ?? "Unavailable"}</code>
                </p>
                <ul>
                  {u.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
          <h4>Unknowns and analysis limits</h4>
          <ul>
            {result.limitations.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
          <h4>Suggested next steps</h4>
          <ul>
            {result.nextSteps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </section>
      )}
      <p className="small muted">
        Saved history and private reports remain planned for GS-406; no email
        content is retained by this feature.
      </p>
    </section>
  );
});
