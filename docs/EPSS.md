# FIRST EPSS enrichment — Phase 2 update 2

Implemented for GS-202, December 1, 2026. EPSS is stored separately from CVSS, CISA KEV and technology-monitoring review fingerprints. This update supplies enrichment; deterministic prioritization remains GS-203.

## Use and interpretation

Open CVE Watchtower and use **Look up EPSS** on a stored CVE Program record or KEV entry. Only that public CVE identifier is sent to FIRST. Browsing, filtering and monitoring checks never fetch EPSS. **Refresh EPSS** explicitly requests another lookup, subject to persisted cooldowns. No key, paid service, bulk synchronization, historical time series or background EPSS polling is included.

The [FIRST FAQ](https://www.first.org/epss/faq) distinguishes the estimated chance of observed exploitation over the coming 30 days from the percentile's relative ordering. Neither describes this user's exposure or replaces direct exploitation evidence. UI labels show the probability, percentile rank, source score date, separate local retrieval timestamp and API version. The endpoint does not supply a model-version field; the app does not infer one from the API version. Real zero stays zero; missing, malformed or unavailable data stays unknown. Very small positive probabilities and near-one values use display bounds rather than rounding to zero or exactly 100%.

Scores are marked stale when their UTC date is earlier than yesterday or retrieval is at least 48 hours old. This is GapSound's conservative display policy, not a FIRST publication guarantee. Staleness is recalculated on local reads; reload a view left open overnight. A recent fetch may return an older dated score; both dates remain visible. A failure or empty response preserves last-good values and labels the failed/unavailable attempt. No prior score means unknown, never an implicit zero.

## Source contract review — December 1

- [FIRST data guidance](https://www.first.org/epss/data) offers daily, free data without registration and directs on-demand/small-batch lookup to the API; bulk synchronization belongs to its CSV/repository options. GapSound implements only one-identifier lookups.
- [EPSS API documentation](https://api.first.org/epss/) identifies `https://api.first.org/data/v1/epss`, the CVE filter and dated probability/percentile response. [General API documentation](https://api.first.org/) publishes 1,000 public requests/minute and calls for restrained, nonconcurrent access. The endpoint is labeled beta.
- The [Services Terms](https://www.first.org/about/policies/terms) permit scoped preventative-cybersecurity use while requiring proprietary notices to remain intact. GapSound retains FIRST copyright/trademark attribution and links the terms. Its notice is a dated summary, not a substitute license or permission for other uses. Public hosting remains outside approved scope.

The only outbound URL is constructed from a validated CVE ID with `limit=1`; no caller can choose a host, path or arbitrary filter. The application uses its DNS-pinned public-address-only HTTPS transport, rejects redirects and unsupported compression, and limits each response to 128 KiB and 15 seconds. Source errors are fixed local messages, not raw provider content. Routine tests use injected/mocked sources.

## Cache, coordination and failure behavior

- A validated last-good lookup is reused for 24 hours unless the user selects explicit refresh. Refresh has a one-hour per-identifier floor, even after restart. A successful empty response holds that identifier for 24 hours.
- A single persisted owner-token lease serializes provider access across updated processes. Lease lifetime is 30 seconds; successful provider requests are spaced by at least six seconds. This conservative app policy is much lower than the provider's published ceiling.
- Failures persist exponential provider backoff, initially 15 minutes and locally capped at 24 hours. Longer valid Retry-After values win. The per-record floor also applies. There are no in-request retry loops.
- Network calls run outside database transactions. Completion must still own an unexpired lease before it can write scores or clear provider state. Late/expired responses cannot overwrite another worker's result. A crashed request can leave a pending receipt; reads explain that state and preserve prior data. Clock changes or suspension can affect wall-clock cooldown/lease eligibility.
- Regressing source dates, future/impossible dates, mismatched IDs, duplicate/oversized results, incomplete envelopes and invalid numeric values reject the response while preserving prior scores. The local receipt cap is 10,000 identifiers. Lookups require a stored CVE/KEV identity; no arbitrary identifier discovery is performed.

## Persistence and notices

Reviewed additive migration 0013 creates `epss_records` and `epss_lookup_state` and appends the FIRST entry to the current dataset-notice bundle. It does not rewrite existing CVE snapshots or saved briefing JSON. The notice schema accepts both historical five-entry and new six-entry bundles. Current API reads, new snapshots/notice downloads and verified backups carry the reviewed bundle; the CVE/CISA legal-text fingerprints remain unchanged. Stored FIRST URLs are validated against the canonical endpoint before display.

A verified private backup preceded the local migration at `data/backups/pre-epss-0013`. Scores, dates, provenance, attempt receipts, cooldowns and the coordination row survive actual restart and backup/restored-app use. EPSS changes alone do not reopen GS-201 content reviews, which concern the checked CVE/KEV facts and watchlist rules. No dependency, key, AI call, existing source cadence or publisher-news briefing policy changed.

## Executed verification

Synthetic service tests cover zero/one and missing values, invalid probabilities/dates/IDs/envelopes, fixed transport bounds, cache/floors, failure/Retry-After retention, concurrency fencing, regressing dates, invalid stored provenance, staleness and receipt limits. Component/browser checks cover labels, cache/cooldown messages, unknown data, provenance, 320px reflow/axe, local-origin/JSON rejection and unchanged research filters. The existing restart/restore workflow now checks EPSS receipts and values as well.

One separate read-only production-transport smoke lookup for public CVE-2021-44228 successfully validated a response dated November 30, 2026. It did not write to the user database and is not a recurring test or availability guarantee. Final suite results are recorded in HANDOFF.md; no new native speech/theme signoff is inferred from automation.
