# PhishGuard local analysis — GS-405

Open **PhishGuard** in the main navigation. Paste sanitized email headers and body into the separate text fields, review the text and confirm that sensitive information has been removed, then choose **Analyze sanitized email locally**. The confirmation is a user review step, not an automatic redaction or secret scanner. Do not paste credentials, tokens, personal data or confidential message content.

An original fictional sample is available only when both fields are empty. It is not a live email, threat report or external source. Loading it makes no request and requires the same review confirmation.

## Explainable review

Policy `phishguard-heuristics-v1` returns matched indicators with bounded source excerpts, explanations, parsed identity hostnames, quoted authentication claims, defanged URL candidates, explicit unknowns and suggested verification steps. It does not produce a probability, weighted risk score, safe verdict or validated maliciousness determination. A no-match result means only that the configured rules did not match.

Configured rules cover repeated/ambiguous sender fields; exact From/Reply-To hostname differences; reported authentication failures/errors; limited English urgency, credential/code, payment and authority/secrecy wording; user-info before a URL's actual host; plaintext HTTP; numeric IP destinations; internationalized/non-ASCII URL text; exact sender/link hostname differences; narrow static HTML URL-label/target differences; and invisible/bidirectional formatting characters.

Rules are context-blind. Legitimate messages can match; other languages, indirect wording, omitted content and new tactics can evade them. Display names, organizational identity, reputation and actual destination behavior are not verified. Exact hostname differences can be explained by subdomains, aliases or delegated services; they are not organizational-domain or DMARC alignment checks.

## Authentication and parsing limits

Pasted `Authentication-Results` and `Received-SPF` are quoted **unverified claims**, including pass results. The analyzer does not establish the receiving system's trust boundary, perform DNS/signature checks or independently verify SPF, DKIM, DMARC, sender authorization or delivery. Multiple claims are not resolved into a trusted winner. This follows the trust-boundary concern described in [RFC 8601](https://www.rfc-editor.org/rfc/rfc8601.html); PhishGuard is not an implementation of an email authentication verifier.

This is a bounded text heuristic, not a complete RFC/MIME parser. Header names are matched case-insensitively and supported folded lines are joined. Identity extraction supports one ordinary ASCII mailbox, optionally inside angle brackets. Duplicate, group, comment or otherwise unsupported identities are labeled unavailable/ambiguous. Header lines after a blank separator are not interpreted; paste message content into the body field.

The body scanner recognizes literal HTTP/HTTPS, hxxp/hxxps and www candidates, including `[.]` defanging. It performs local URL parsing only, displays a normalized hostname where available and trims common trailing punctuation. It does not resolve shortened links, redirects, relative destinations, entity/percent-encoded whole URLs, MIME/base64 bodies, nested markup, attachments or remote content. At most 20 narrow quoted `<a href>` forms with literal absolute URL labels are compared without creating a DOM; later anchor comparisons are outside this policy’s coverage. All HTML/script/image text remains inert. Internationalized names are review cues, not homograph/brand verdicts.

URLs are non-clickable code text; schemes/dots are defanged and invisible/bidirectional output characters are escaped. Already defanged text remains defanged. Host normalization can reveal user-info, punycode or numeric-address notation, but performs no ownership or reputation lookup. Inspect the explicit omission/unsupported-content notices; an extracted candidate inventory is not complete email coverage.

## Temporary content and resource limits

The temporary analysis endpoint still performs no database write. [GS-406 saved history and private reports](PHISHGUARD_HISTORY.md) add separate explicit preview/review/save actions; analyzing alone does not save. Only the explicitly submitted fields go to the same local server, with no DNS, external provider, mailbox, reputation, AI or destination request. The analyzer has no database, filesystem or network dependency and does not log input/results. Results can contain excerpts of the submitted text and exist temporarily in request/response and browser/server memory.

Navigating away or reloading loses unsaved fields and temporary results. Explicitly saved GS-406 records remain in history and private backups. **Clear PhishGuard fields and result** discards the temporary editor/result and cancels/ignores outstanding responses; it does not securely erase browser or workstation memory. Editing content immediately removes its old result, renews the sanitization confirmation and fences delayed responses. Failed analysis preserves the draft and provides a payload-free error.

Limits: 6,000 header characters, 12,000 body characters, 24,000 combined UTF-8 content bytes and the existing 32 KiB JSON request/five-second body-read boundary. Headers allow 80 physical lines and 2,048 characters per physical/unfolded line. Unsupported control characters are rejected. Output includes at most four authentication claims, 20 unique URL candidates and 20 indicators; overlong URL candidates are excerpted without inspection, long defanged displays/excerpts are labeled, and serialized results are capped at 64 KiB. No user-supplied regex, shell command, URL fetch, file upload or execution is accepted.

Use a known contact or portal independently of the message to verify a request, and follow an established reporting process when concerned. No local heuristic can guarantee that a message is safe.

[GS-406 saved history/reports](PHISHGUARD_HISTORY.md) are implemented under the [selected retention decision](PHISHGUARD_RETENTION_DECISION.md): reviewed sanitized input/result only on explicit save, private JSON export and no automatic deletion. [GS-407 learning connections](DEFENSIVE_LEARNING.md) support explicitly saved sources only; temporary inputs/results are excluded. GS-408 native acceptance remains planned. Narrator and Windows settings stay unchanged; Phase 2 live AI remains deferred/open.
