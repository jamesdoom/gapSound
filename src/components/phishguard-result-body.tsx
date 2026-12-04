import type { PhishguardResult } from "@/lib/phishguard";

export function PhishguardResultBody({ result }: { result: PhishguardResult }) {
  return (
    <>
      <p>
        Policy: {result.policy}. {result.indicators.length} configured review
        indicators matched. Counts are not weighted scores or a safety
        assessment.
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
      <p>From: {result.identities.fromDomain ?? "Unavailable or ambiguous"}</p>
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
        Text only; no click-through links. At most 20 candidates. URL labels and
        normalized hosts can differ. Decoding/inspection is intentionally
        limited.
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
    </>
  );
}
