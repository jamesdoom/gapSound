# Optional AI service foundation — GS-205

**Live AI remains disabled.** No provider/model is connected, no SDK or paid integration was installed and no environment variable or browser setting enables live traffic. Existing local research, training, notebook, vulnerability prioritization and deterministic briefings remain usable. ThreatLens and AI-enhanced briefings remain planned for GS-206/207.

Open **Settings → Optional AI assistance** to edit limits or run a **local AI diagnostic**. The diagnostic uses fixed synthetic server-owned text and a fixed mock response. It is not a live model, an analysis of the user's research or live-provider acceptance. Its cost is zero. The public endpoint rejects replacement text, credentials, URLs, provider/model choices and other extra fields.

## Server-side contract and prompts

`src/services/ai/provider.ts` defines a provider/model interface with input accounting, a bounded generation request, usage receipt and AbortSignal. `configuredAiProvider()` returns null. The central runner also rejects any adapter classified as live; only an explicitly injected local mock is executable. Calling the default service returns an honest unavailable result before reading or sending evidence. Server-only diagnostic routing injects the known mock and fixed fixture. No client imports provider/service values; client type imports erase at build time.

The provider contract isolates future implementation choices without installing a provider SDK now. The AI SDK skill was reviewed; no SDK APIs/model IDs were assumed from memory. A future adapter still requires version-matched documentation, explicit live-provider decisions and a reviewed configuration/secret boundary. Adding keys or setting a provider-looking environment variable does nothing in this release.

Prompts live separately in `src/lib/ai/prompts.ts`; the current version is **foundation-review-v1**. System instructions and evidence are separate messages, and evidence is JSON-delimited data. The prompt requests source-reported statements, inferences, unverified claims and missing information. A prompt is not a security boundary: the runner has no tools, URL-fetch, shell or privileged-action interface, and treats output as untrusted data. No prompt-injection detector or verified factual correctness is claimed.

Input permits at most four distinct evidence IDs, 8,000 characters per item and 12,000 UTF-8 bytes in the complete serialized evidence envelope. This internal contract is not a public free-text endpoint in GS-205. Output has a strict version-1 schema: summary, evidence-linked source-reported statements, inferences, unverified claims and missing information. Arrays are bounded to eight; strings to 1,000 characters; complete output to 32 KiB before parsing. Unknown fields (including action/tool fields), unsupported evidence IDs, malformed JSON and invalid usage receipts are discarded. Facts are source-reported, not independently verified; schema/ID checks cannot establish semantic truth. Successful results identify provider/model, prompt version and simulated status. Text is React-escaped, never interpreted as HTML, links or executable instructions.

## Limits and accounting

Policy defaults and hard ranges:

| Setting                                 | Default  | Allowed range |
| --------------------------------------- | -------- | ------------- |
| Input token units per attempt           | 4,096    | 256–16,000    |
| Output token units per attempt          | 1,024    | 128–4,000     |
| Total generation/retry timeout          | 5,000 ms | 100–30,000 ms |
| Maximum attempts per request            | 1        | 1–2           |
| Daily token units, UTC                  | 50,000   | 0–1,000,000   |
| Daily admitted diagnostic requests, UTC | 20       | 0–1,000       |

**Mock units are conservative UTF-8 byte counts, not measured model tokens or a currency budget.** The built-in mock counts serialized messages as input units and serialized output as output units. Its independently bounded test fixtures can supply known simulated receipts. Live request count/cost are zero because no live adapter exists, not because estimated token usage has been converted to dollars. An approved future adapter needs a reviewed tokenizer/conservative bound, enforced remote output ceiling, trustworthy accounting, provider pricing and a separately approved monetary budget. This release does not enforce or claim a real-provider billing guarantee.

Before dispatch, a local transaction reserves `(input units + maximum output units) × maximum attempts` and consumes one admitted-request allowance. Policy/request/token checks and the global claim are atomic across processes. A single persisted owner lease allows one diagnostic at a time; limit updates wait for an active diagnostic. The lease covers the generation timeout plus five seconds for settlement. No database transaction stays open during provider work.

Known successful usage reconciles the reservation and releases unused units. An uncertain attempt (provider exception, invalid accounting, timeout or cancellation) charges its maximum units conservatively. A response with valid accounting but invalid content still consumes its known units. Abandoned/expired execution charges the entire reserved maximum before later admission; an expired worker cannot write results or release a newer owner's reservation. Recovery remains committed even if the next request is budget-blocked. Interrupted work does not silently refund budget. Attempts/known input/output reflect receipts settled by a live process; crash recovery cannot reconstruct those details and records a conservative charge instead.

Daily buckets are UTC and survive browser/app restart. Earlier days remain accounted separately. Lowering limits does not erase prior usage; setting a daily limit to zero blocks admission. At most 3,660 daily usage buckets are retained, after which new-day admission stops for an explicit retention review. No automatic usage/data deletion or reset endpoint exists. GET is read-only and does not create buckets or recover abandoned reservations. Status marks an expired reservation until a subsequent diagnostic attempt or limits mutation can reconcile it.

The timeout covers generation and retry delay after reservation, not database queue/header/read time. Cancellation is forwarded to the adapter, while an independent abort race stops waiting even if an adapter ignores the signal. Late fulfillment/rejection cannot alter settled output/accounting. Timer/listener cleanup is tested. A future non-cooperative remote provider might continue billing after local cancellation; this release cannot claim otherwise. Only explicitly classified transient errors retry, at most once with a bounded 100 ms delay within the same total deadline. Invalid output, normal errors, timeout and cancellation do not retry. A future SDK adapter must not hide additional unaccounted retries or fallbacks.

## Settings, privacy and persistence

Settings changes use exact revisions; stale views retain their drafts and require an explicit reload. Reloading usage preserves an unsaved policy draft. **Discard draft and reload AI limits** explicitly replaces it. Unsaved edits do not affect diagnostics. A completed settings update/diagnostic announces status and focuses the stable AI heading. Cancellation stops the browser's wait; the UI accurately says the operation may already have finished and asks the user to reload usage rather than promising that server work was undone. Navigating away aborts the client request. No draft is stored in localStorage.

Reviewed additive migration **0016** creates only `ai_policy`, `ai_usage` and `ai_run_state`. It preserves all source records, notes, research mappings, saved vulnerabilities and existing snapshots. A verified private backup at `data/backups/pre-ai-foundation-0016` preceded local migration. Defaults leave live AI disabled; implementation diagnostics ran only against isolated test databases.

Only numeric policy, UTC timestamps, coordination and aggregate usage metadata persist. **Prompts, evidence text, generated outputs, error bodies, API keys and credentials are not stored or logged.** Complete private database backups/restores include policy/accounting; existing note exports do not add AI content. Diagnostics are synthetic, so this adds no retention of real analysis inputs/outputs; those future GS-206 retention/export decisions remain open. Error responses are fixed safe messages, never raw provider errors.

GET/POST `/api/ai` retain exact local Host/Origin/Fetch Metadata validation and no-store reads. POST accepts only a strict numeric `policy` action or the fixed `self-test` action, with shared 32 KiB/five-second JSON bounds and connection cleanup on parse rejection. Diagnostic outcomes use a structured status envelope (`ok`, `limited`, `timeout`, `cancelled`, `invalid_output`, `unavailable`, `error`); malformed requests and stale policy writes use ordinary HTTP errors. No arbitrary URLs, paid service, authentication, privileged tool, background AI request or key-entry UI was introduced.

## Verification and future activation gate

Synthetic unit/component tests cover disabled defaults even with environment flags, fixed diagnostic input, input/output/receipt/schema bounds, evidence references, escaped malicious text, stale policy/draft recovery, atomic budget reservation, retry ceilings, concurrent work/limit edits, total timeout, non-cooperative cancellation, timer cleanup, late-worker fencing, abandoned recovery, UTC rollover, metadata-only persistence and the history cap. Browser checks cover disabled state, success/timeout/zero-budget behavior, stale drafts, status/focus, narrow/axe layout and origin/body validation. The actual process restart/backup/restored-app test preserves policy and usage alongside existing records. Routine tests make no live AI requests. Existing deterministic briefing/workflow tests remain part of the full regression suite. Native Phase 2 listening/theme acceptance stays in GS-208.

Before a live adapter or request is added, agree on the provider/model, maximum request/session spending, exact selected outbound data and consent preview, secret configuration, provider terms/retention and analysis retention/export behavior. Then implement/review that adapter, tokenizer/currency accounting, provider-specific retry/cancellation semantics and actual live acceptance separately. Current mock success is not evidence that a live service works. Response caching is optional and intentionally absent to avoid retaining content before those decisions.
