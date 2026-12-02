# Live AI decision record — December 2, 2026

User clarification: AI is welcome for future consideration, but avoid all costs now and revisit it once the project is up and running. The disabled state is a current cost constraint, not categorical opposition to AI. No model request or spending is approved by that clarification.

**Decision: keep live AI disabled.** The user declined the proposed provider/spending package and selected public CVE/CISA only as an initial data preference. That preference is not authorization to transmit public or private content now. No provider, paid test allowance or proposed spending cap was approved. No SDK, adapter, model request or private upload was added. L01–L05 in [Phase 2 acceptance](PHASE_2_ACCEPTANCE.md) remain deferred, and full Phase 2 is not closed.

The user separately authorized **planning** the local Academy/CyberRecall phase next. This does not waive Phase 2's live requirements or authorize Phase 3 implementation. The reviewed proposal below is retained as decision context, not an active configuration; re-review it if live AI is reconsidered.

## Reviewed pilot proposal and alternatives — not approved

The reviewed proposal recommended the first-party **OpenAI API**, model **`gpt-6.2-sol`**, standard synchronous text generation through `/v1/responses`, with structured JSON output. The official model page lists structured-output support. This was a starting integration choice, not a measured claim of superior security-analysis accuracy. GapSound-specific quality, account access and actual API behavior remain untested. [Model](https://developers.openai.com/api/docs/models/gpt-6.2-sol), [structured output contract](https://developers.openai.com/api/docs/guides/structured-outputs).

Reviewed public standard text rates, USD per million tokens, December 2:

| Candidate                   | Input | Output | Decision relevance                                                                       |
| --------------------------- | ----- | ------ | ---------------------------------------------------------------------------------------- |
| OpenAI GPT-6.2 Sol          | $2.00 | $10.00 | Recommended initial pilot; structured output is documented.                              |
| OpenAI GPT-6 Luna           | $0.10 | $0.50  | Lower-cost alternative; structured output is documented, but task quality is unmeasured. |
| Anthropic Claude Sonnet 5.5 | $2.00 | $10.00 | Alternative provider requiring its own endpoint/model/retention approval.                |

Sources: [OpenAI pricing](https://developers.openai.com/api/docs/pricing), [Luna model](https://developers.openai.com/api/docs/models/gpt-6-luna), [Claude models/pricing](https://platform.claude.com/docs/en/models/overview). Google also offers paid API tiers; its free/paid data-use distinction needs explicit review before private content is considered. It is not a fallback in this proposal. [Google terms](https://aistudio.google.com/docs/terms).

Use only the approved first-party endpoint and model. No gateway, automatic provider/model fallback, web search, file upload, hosted tools, executable actions or background generation is included. Model names do not prove immutable weights: record both requested and returned model identity; re-review retirement, aliases and rate changes rather than silently substituting a model.

## Proposed spending and execution limits

| Limit                                          | Proposal                                                                                                                          |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Logical user request, all attempts combined    | $0.10 maximum reserved inference cost                                                                                             |
| Explicit application AI session                | $0.50; persisted session, not a browser-tab lifetime                                                                              |
| UTC calendar day                               | $1.00                                                                                                                             |
| Entire pilot across days/restarts              | $5.00; no automatic reset/top-up                                                                                                  |
| Synthetic implementation/live acceptance tests | At most $0.10 combined, within all limits above; no personal content                                                              |
| Complete model input                           | At most 16,000 accounted tokens, including prompts, selected metadata/history, JSON schema and framing                            |
| Output allowance                               | At most 4,000 billed output tokens; verify reasoning-token behavior before enabling                                               |
| Attempts                                       | One by default; no hidden SDK retries. Any later retry must reserve its full possible cost inside the same logical-request limit. |
| Generation deadline                            | 30 seconds total; cancellation stops local waiting without promising provider billing rollback                                    |

At reviewed rates, 8,000 input plus 4,000 output tokens costs $0.056; the 16,000/4,000 maximum costs $0.072. These are calculations, not live usage observations. Ignore cache discounts when reserving; use reviewed standard rates and integer currency units with upward rounding. If pricing, model identity, token accounting or billing receipts cannot be bounded, refuse the request. Incomplete/refused/invalid output is not automatically retried or saved.

Admission must atomically reserve the worst case against request/session/day/pilot budgets and reconcile actual known usage. Unknown delivery or usage retains a conservative charge. Sessions must survive restart and cannot be reset by refreshing a tab; the pilot cap bounds creation of new sessions. Local app limits cover GapSound requests, not unrelated clients, taxes, exchange rates or the provider's entire invoice. Provider account funding, auto-recharge, billing changes and purchases are not authorized by this proposal.

## Exact proposed outbound scope

Destination: **OpenAI API at `api.openai.com`**, server-side HTTPS only. Every real analysis remains an explicit user action after reviewing its complete, bounded outbound payload and estimated maximum charge. A key or environment flag alone cannot authorize transmission.

The complete preview must show system instructions, structured-output schema, audience level, selected source text and metadata, selected question/answer history, provider/model, rates and limits. Review reconstructs the approved payload and rejects stale consent rather than silently adding or clipping content after confirmation.

Allowed categories, only when explicitly selected and previewed:

1. ThreatLens stored public CVE/CISA projections: selected identifier/title, source state/dates, descriptions, affected-technology/CVSS/CWE fields, KEV guidance and approved source references already held locally. No source URL is fetched on the model's behalf.
2. User-supplied **sanitized text and title**, supplied specifically for that analysis. No implicit notebook attachment or full article retrieval.
3. The selected analysis's bounded follow-up questions and relevant previous answers, including text they quote, and its explanation level. No other saved analyses/history.
4. Briefing CISA/CVE evidence from the selected saved snapshot and its generation/freshness metadata. Publisher news remains excluded even from legacy snapshots.
5. Private briefing study titles, completion/due dates and learning prompts **only with the separate study-text checkbox enabled and visible in that request's preview**.

Excluded: bulk notebook content/tags, unrelated watchlists or assessments, other snapshots/history, publisher-news articles, full database/backups, local paths, files/images/audio, GapSound/browser/provider account identifiers, keys and other secrets. Credentials go only in the provider authentication header, never model input, client bundles, database exports or logs. Block recognized secret patterns and require sanitized selections; this cannot identify every possible secret. Selecting text is not a grant of third-party rights.

Proposed initial scope choices: **A — all selected categories above**, or **B — public CVE/CISA evidence only**, with pasted/private study text disabled for live submission. Choosing neither leaves live execution disabled.

## Provider retention, terms and secrets

OpenAI says API content is not used for training by default unless opted in. Standard abuse monitoring may retain content for up to 30 days, subject to documented exceptions. Request `store: false`; this does not grant Zero Data Retention. Prompt-cache tensors may remain for up to 24 hours. Account-specific controls must be checked before live use. [Data controls](https://developers.openai.com/api/docs/guides/your-data), [prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching).

Review the applicable [Services Agreement](https://openai.com/policies/services-agreement/) and account terms. No training opt-in, assumed ZDR eligibility or promise of instant provider deletion is included. The user creates/configures the provider key locally and supplies it through an ignored server-only environment file; do not paste a key in this chat. Do not inspect or print its value. No account, key, funding or billing setting will be created/changed automatically. [Official onboarding](https://developers.openai.com/api/docs/quickstart).

The approved local ThreatLens rule remains on-request saving of selected input/result/follow-ups, JSON export and no automatic deletion; backups are unencrypted. Generated briefings remain temporary. Provider retention is distinct from local saving and cannot be undone by local cancellation/deletion.

## Requirements if live AI is reconsidered

Any future approval must identify the provider/model, spending package, permitted scope and acceptance of the stated provider handling. The reviewed proposal included bounded synthetic live validation within a $0.10 test allowance; that allowance was not approved. Actual data requests would still require per-request consent in the app. Do not request or activate a key while the current disabled decision stands.

After approval, complete the adapter and its reviewed version-specific SDK/HTTP/token/currency behavior, strict model-output contract, complete outbound consent UI and persistence changes before any real feature is marked enabled. Keep local/mock behavior usable. Run synthetic failure/cancellation/budget/security tests first, then the approved bounded live smoke test. Preserve data and back up before reviewed migrations. No automatic deployment or native-setting change is included.
