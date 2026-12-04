import {
  phishguardInput,
  phishguardResult,
  phishguardPolicy,
  type PhishguardResult,
} from "../lib/phishguard";
export class PhishguardError extends Error {}
// This module intentionally has no database, filesystem, DNS, fetch, AI or MIME decoder.
function refang(text: string) {
  return text
    .replace(/hxxps?:\/\//gi, (s) => s.toLowerCase().replace("hxxp", "http"))
    .replace(/\[\.\]/g, ".");
}
export function defangPhishguard(text: string): string {
  return text
    .replace(
      /[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,
      (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
    )
    .replace(/https?:\/\//gi, (s) => s.toLowerCase().replace("http", "hxxp"))
    .replace(/\[\.\]/g, ".")
    .replace(/\./g, "[.]");
}
const excerpt = (text: string) => {
  const safe = defangPhishguard(text.slice(0, 260));
  return (
    safe.slice(0, 350) +
    (text.length > 260 || safe.length > 350 ? "… [excerpt]" : "")
  );
};
const LIMITATIONS = [
  "Heuristics cannot guarantee that an email is safe or establish malicious intent. No indicator match is not a safety verdict.",
  "Pasted headers are untrusted claims. SPF, DKIM, DMARC, header provenance, domain ownership and delivery were not independently verified. No DNS or signature checks were run.",
  "No URL, redirect, domain, mailbox, image or attachment was contacted, loaded or executed. Reputation and destination behavior remain unknown.",
  "Only the pasted text is examined. Full message structure, attachments, encoded content, images and omitted context may change the assessment. This is not a complete RFC/MIME email parser.",
  "Exact hostname comparisons are not organizational-domain or DMARC alignment checks. Subdomains, aliases, mailing services and forwarding can explain differences; matching names do not prove authorization.",
  "English phrase rules are limited and context-blind. Novel, other-language or indirect social engineering may not match; legitimate messages can match too.",
];
function fields(headers: string, limitations: string[]) {
  const lines = headers.replace(/\r\n?/g, "\n").split("\n");
  if (lines.length > 80 || lines.some((l) => l.length > 2048))
    throw new PhishguardError(
      "Headers exceed 80 lines or a 2,048-character line. Shorten the sanitized excerpt.",
    );
  const entries: { name: string; value: string }[] = [];
  let gap = false,
    malformed = false;
  for (const line of lines) {
    if (!line.trim()) {
      if (entries.length) gap = true;
      continue;
    }
    if (gap) {
      malformed = true;
      continue;
    }
    if (/^[ \t]/.test(line)) {
      const previous = entries.at(-1);
      if (!previous) {
        malformed = true;
        continue;
      }
      previous.value += " " + line.trim();
      if (previous.value.length > 2048)
        throw new PhishguardError(
          "An unfolded header exceeds 2,048 characters. Shorten the sanitized excerpt.",
        );
      continue;
    }
    const m = /^([A-Za-z0-9-]{1,78}):[ \t]*(.*)$/.exec(line);
    if (!m) {
      malformed = true;
      continue;
    }
    entries.push({ name: m[1].toLowerCase(), value: m[2] });
  }
  if (malformed)
    limitations.push(
      "Some header lines were malformed, misplaced after a blank separator or unsupported and were not interpreted. Paste the body separately; parsed fields may be incomplete.",
    );
  return (name: string) =>
    entries.filter((e) => e.name === name).map((e) => e.value);
}
// Deliberately narrow: one ordinary ASCII mailbox, optionally in angle brackets.
function mailboxDomain(values: string[]): string | null {
  if (values.length !== 1) return null;
  const text = values[0].trim();
  const m =
    /^(?:[^<>@,;()\r\n]*<([A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+)@([A-Za-z0-9.-]+)>|([A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+)@([A-Za-z0-9.-]+))$/.exec(
      text,
    );
  if (!m) return null;
  const domain = (m[2] ?? m[4]).toLowerCase();
  if (
    domain.length > 253 ||
    !domain.includes(".") ||
    domain
      .split(".")
      .some(
        (l) =>
          !l || l.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(l),
      )
  )
    return null;
  return domain;
}
function hostOf(text: string) {
  try {
    return new URL(refang(text)).hostname.toLowerCase();
  } catch {
    return null;
  }
}
export function analyzePhishguard(input: unknown): PhishguardResult {
  const value = phishguardInput.parse(input);
  if (Buffer.byteLength(value.headers) + Buffer.byteLength(value.body) > 24000)
    throw new PhishguardError(
      "Pasted content exceeds the 24,000-byte analysis bound. Shorten the sanitized excerpt.",
    );
  const limitations = [...LIMITATIONS],
    get = fields(value.headers, limitations);
  const indicators: PhishguardResult["indicators"] = [];
  function add(
    id: string,
    title: string,
    category: PhishguardResult["indicators"][number]["category"],
    evidence: string,
    explanation: string,
  ) {
    if (!indicators.some((i) => i.id === id) && indicators.length < 20)
      indicators.push({
        id,
        title,
        category,
        evidence: excerpt(evidence),
        explanation,
      });
  }
  const from = get("from"),
    reply = get("reply-to"),
    fromDomain = mailboxDomain(from),
    replyToDomain = mailboxDomain(reply);
  if (!fromDomain)
    limitations.push(
      "From identity is missing, duplicated or outside the supported single-ASCII-mailbox format. Sender-domain comparison is unavailable.",
    );
  if (reply.length && !replyToDomain)
    limitations.push(
      "Reply-To is duplicated or outside the supported single-ASCII-mailbox format. Reply-domain comparison is unavailable.",
    );
  if (from.length > 1 || reply.length > 1)
    add(
      "duplicate-identity",
      "Repeated sender or reply fields",
      "identity",
      `From count: ${from.length}; Reply-To count: ${reply.length}`,
      "Ambiguous identity fields need review; the tool does not choose a trusted winner.",
    );
  if (fromDomain && replyToDomain && fromDomain !== replyToDomain)
    add(
      "reply-domain",
      "Different From and Reply-To hostnames",
      "identity",
      `${fromDomain} → ${replyToDomain}`,
      "The exact hostnames differ. This may be legitimate delegated mail or redirection; verify through an established channel rather than assuming impersonation.",
    );
  const auth = [
    ...get("authentication-results").map((claim) => ({
      source: "Authentication-Results",
      claim,
    })),
    ...get("received-spf").map((claim) => ({ source: "Received-SPF", claim })),
  ];
  if (auth.length > 4)
    limitations.push(
      "Only the first four authentication-header claims are displayed. Additional claims were omitted; none was treated as trusted.",
    );
  if (!auth.length)
    limitations.push(
      "No supported Authentication-Results or Received-SPF header was supplied. Authentication status is unknown, not pass or fail.",
    );
  if (auth.length > 1)
    limitations.push(
      "Multiple authentication claims are present. Their provenance/order is unverified; no result is selected as authoritative.",
    );
  for (const a of auth.slice(0, 4))
    if (
      /(?:^|[;\s])(?:spf|dkim|dmarc)\s*=\s*(?:fail|softfail|permerror|temperror)\b/i.test(
        a.claim,
      ) ||
      (a.source === "Received-SPF" &&
        /^\s*(?:fail|softfail|permerror|temperror)\b/i.test(a.claim))
    )
      add(
        "reported-auth-concern",
        "Pasted authentication claim reports a failure or error",
        "authentication",
        a.claim,
        "This is a quoted, unverified header claim, not a verification performed by GapSound. A pasted pass elsewhere cannot establish safety either.",
      );
  const text = get("subject").join("\n") + "\n" + value.body;
  const language: [string, string, RegExp, string][] = [
    [
      "urgency",
      "Urgency or account-pressure wording",
      /\b(?:urgent|immediately|within 24 hours|act now|suspended today|account (?:will be )?(?:suspended|closed))\b/i,
      "Time pressure can discourage verification. Legitimate notices may use similar language; context remains unverified.",
    ],
    [
      "credentials",
      "Credential or verification-code wording",
      /\b(?:password|one[- ]time code|verification code|verify your account|sign in to verify|confirm your login|recovery phrase)\b/i,
      "Credential-related requests deserve independent verification. The phrase alone does not establish harvesting or prove that a destination contains a form.",
    ],
    [
      "payment",
      "Payment or transfer wording",
      /\b(?:wire transfer|gift cards?|bank details|change (?:our|the) bank|urgent payment|cryptocurrency)\b/i,
      "Payment redirection and unusual payment methods can be social engineering. No transaction or sender intent is verified.",
    ],
    [
      "authority",
      "Authority or secrecy wording",
      /\b(?:chief executive|ceo|it support|account desk|do not (?:contact|tell)|keep (?:this )?confidential)\b/i,
      "Claimed authority or discouraging normal verification may warrant review. Roles and sender authorization are not authenticated.",
    ],
  ];
  for (const [id, title, pattern, explanation] of language) {
    const match = pattern.exec(text);
    if (match)
      add(
        id,
        title,
        "language",
        text.slice(
          Math.max(0, match.index - 40),
          match.index + match[0].length + 80,
        ),
        explanation,
      );
  }
  if (
    /[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(value.headers + value.body)
  )
    add(
      "invisible-text",
      "Invisible or bidirectional formatting characters",
      "format",
      "Invisible/bidirectional characters are escaped in analysis output.",
      "These characters can alter visual interpretation; legitimate international text can also contain them. This is not a full confusable-character analysis.",
    );
  if (
    /(?:content-transfer-encoding:\s*(?:base64|quoted-printable)|content-type:\s*multipart|=\?[^?]+\?[bq]\?)/i.test(
      value.headers,
    ) ||
    /\b(?:data|javascript):/i.test(value.body)
  )
    limitations.push(
      "Encoded/MIME content or an unsupported URL scheme is present. It was not decoded, rendered or executed; hidden content and destinations remain unknown.",
    );
  const urls: PhishguardResult["urls"] = [],
    seen = new Set<string>();
  // Bounded input and a linear character class. No regex or fetch is supplied by the user.
  const pattern = /(?:https?:\/\/|hxxps?:\/\/|www(?:\.|\[\.\]))[^\s<>"']+/gi;
  let match: RegExpExecArray | null,
    omitted = false;
  while ((match = pattern.exec(value.body)) !== null) {
    const raw = match[0].replace(/[),;.!?]+$/g, "");
    if (seen.has(raw)) continue;
    seen.add(raw);
    if (urls.length >= 20) {
      omitted = true;
      break;
    }
    const notes: string[] = [];
    if (raw.length > 2048) {
      urls.push({
        display: excerpt(raw),
        host: null,
        notes: [
          "URL exceeds the 2,048-character inspection limit; only an excerpt is shown.",
        ],
      });
      limitations.push(
        "An overlong URL was not inspected. Its destination remains unknown.",
      );
      continue;
    }
    const normalized = refang(raw),
      candidate = /^www\./i.test(normalized)
        ? "https://" + normalized
        : normalized;
    let url: URL | undefined;
    try {
      url = new URL(candidate);
    } catch {}
    const parsedHost = url?.hostname.toLowerCase() ?? null;
    const host = parsedHost && parsedHost.length <= 253 ? parsedHost : null;
    if (!url || !host || !["http:", "https:"].includes(url.protocol)) {
      notes.push("Unsupported or malformed destination; not inspected.");
    } else {
      if (url.username || url.password) {
        notes.push("User-info before @ can disguise the actual hostname.");
        add(
          "url-userinfo",
          "URL contains user-info before its actual host",
          "links",
          raw,
          "In this URL syntax, text before @ is not the destination hostname. Review the separately displayed host; no destination was visited.",
        );
      }
      if (url.protocol === "http:") {
        notes.push("Uses plaintext HTTP.");
        add(
          "url-http",
          "Plaintext HTTP destination",
          "links",
          raw,
          "HTTP does not provide HTTPS transport protection. HTTPS alone would not prove the sender or page is trustworthy.",
        );
      }
      if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host) || host.includes(":")) {
        notes.push("Numeric IP destination.");
        add(
          "url-ip",
          "Numeric IP URL destination",
          "links",
          raw,
          "A numeric destination can obscure expected organizational naming. Numeric addresses can also be legitimate; no ownership or reputation lookup was performed.",
        );
      }
      if (/(?:^|\.)xn--/.test(host) || /[^\x00-\x7f]/.test(raw)) {
        notes.push(
          "Internationalized or non-ASCII URL text; normalized host shown.",
        );
        add(
          "url-unicode",
          "Internationalized or non-ASCII URL text",
          "links",
          raw,
          "Unicode and punycode can represent legitimate names or visually confusing ones. No brand comparison or homograph verdict is made.",
        );
      }
      if (fromDomain && host !== fromDomain)
        notes.push(
          "Hostname differs exactly from the parsed From domain; this is not a DMARC or organizational-domain comparison.",
        );
    }
    const safeDisplay = defangPhishguard(raw);
    if (safeDisplay.length > 2100)
      notes.push(
        "Defanged URL display is shortened; normalized hostname is listed separately.",
      );
    urls.push({
      display:
        safeDisplay.length > 2100
          ? safeDisplay.slice(0, 2100) + "… [display excerpt]"
          : safeDisplay,
      host: host ? defangPhishguard(host) : null,
      notes,
    });
  }
  if (omitted)
    limitations.push(
      "URL output is capped at 20 unique candidates. Additional candidates were not inspected; this is an incomplete URL inventory.",
    );
  if (!urls.length)
    limitations.push(
      "No supported literal HTTP/HTTPS, hxxp/hxxps or www URL candidate was found in the pasted body. Encoded, hidden or omitted destinations may still exist.",
    );
  if (urls.some((u) => u.notes.some((n) => n.startsWith("Hostname differs"))))
    add(
      "sender-link-host",
      "URL hostname differs from the parsed From domain",
      "links",
      "At least one inspected URL has a different exact hostname.",
      "Third-party links and subdomains are common in legitimate mail. A difference is a review cue, not proof of spoofing, phishing or failed authentication.",
    );
  // Only a narrow quoted static <a href> form is compared. No DOM is created.
  const anchors =
    /<a\b[^>]{0,2048}\bhref\s*=\s*(["'])([^"']{1,2048})\1[^>]{0,2048}>([^<>]{1,2048})<\/a\s*>/gi;
  let checked = 0;
  while ((match = anchors.exec(value.body)) !== null && checked++ < 20) {
    const target = hostOf(match[2]),
      label = hostOf(match[3].trim());
    if (target && label && target !== label)
      add(
        "label-target",
        "Visible URL label and href hostname differ",
        "links",
        `${match[3].trim()} → ${match[2]}`,
        "A supported static HTML anchor names different exact hosts in its label and target. HTML was inspected only as text. Other markup/encodings are not covered.",
      );
  }
  if (/<[^>]+>/.test(value.body))
    limitations.push(
      "HTML-looking text was not rendered. Only literal URL candidates and a narrow quoted anchor form are inspected; entity-encoded, relative, CSS or nested-markup destinations are not resolved.",
    );
  const result = phishguardResult.parse({
    policy: phishguardPolicy,
    summary: indicators.length
      ? "Review indicators found"
      : "No configured indicators matched",
    indicators,
    identities: {
      fromDomain: fromDomain ? defangPhishguard(fromDomain) : null,
      replyToDomain: replyToDomain ? defangPhishguard(replyToDomain) : null,
    },
    authentication: auth
      .slice(0, 4)
      .map((a) => ({ source: a.source, claim: excerpt(a.claim) })),
    urls,
    limitations: [...new Set(limitations)],
    nextSteps: [
      "Verify the sender/request through a contact or portal you already trust, independently of the pasted message.",
      "Do not provide credentials, verification codes or payments based only on this analysis. Use your established reporting process when concerned.",
      "If investigation is needed, preserve the original message privately and ask an authorized responder to review trusted delivery evidence and missing context.",
    ],
  });
  if (Buffer.byteLength(JSON.stringify(result)) > 65536)
    throw new PhishguardError(
      "Analysis exceeds its output bound. Shorten the sanitized excerpt.",
    );
  return result;
}
