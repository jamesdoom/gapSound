# Technology watchlists and stored CVE monitoring

Implemented in Phase 2 update 1 (GS-201), December 1, 2026. The feature uses only existing stored CVE Program and CISA KEV metadata. It does not scan installed software, evaluate version ranges, discover every relevant CVE, poll providers or send notifications.

## Use

1. Open **CVE Watchtower → Technology watchlist monitoring → Manage technology watchlists**.
2. Create or edit a named watchlist, enter 1–10 literal terms (one per line), enable **Monitor stored CVEs** and choose vendor only, product only, or identifier/title/description/vendor/product fields. Existing article watchlists also remain available in Threat Intelligence; CVE settings do not change their article matching.
3. After your normal source refresh or manual CVE lookup, select **Check stored CVEs**. This explicitly builds an atomic local snapshot; it makes no source request. The displayed check time is not a provider freshness timestamp. Research the original stored record to inspect its source dates and notices.
4. Select a technology watchlist, inspect each matched term and source field, then **Mark reviewed**. The default filter shows new-to-review records, changed records or records whose matching rules changed. Clear it to include reviewed records. **Research CVE-…** filters the existing research view and moves focus to its heading; it does not perform a lookup.

“New to review” means no review exists for this watchlist and checked identifier, not newly published. Matching is a relevance hint, never evidence that the user's installation is affected. Missing CVE metadata, versions, exposure and exploitation status remain unknown. A checked KEV match is separately identified; absence from the checked catalog is not evidence of safety.

## Matching and change semantics

- Reuse the existing maximum 50 watchlists, 10 terms each, 60 characters per term. Literal substring matching folds English/ASCII case; SQL wildcards, regex and URLs are never executed. Matches are within individual source fields, not across concatenated field boundaries. References, JSON keys, copyright notices and affected-version expressions are not searched.
- Each result explains the term and matching CVE/KEV field names. Vendor/product matching is based on supplied metadata, including CVE affected entries; it does not infer installed versions or resolve aliases. Rejected CVE states stay visible rather than becoming current published vulnerabilities.
- The check hashes the validated normalized CVE snapshot (excluding publisher notices) and KEV facts (excluding ingestion time). Changes in descriptions, state, scores, versions, references, source modification dates, KEV membership or required action can reopen review. An identical successful refetch, a changed local error, or a later ingestion timestamp alone does not.
- Reviews also hash sorted matching terms and the selected field. Rule edits reopen matching records; renaming alone does not. Disabling monitoring preserves reviews; re-enabling identical rules can reuse them. Removing a watchlist removes only its terms/reviews, preserving source research and other watchlists.
- Each review POST carries the displayed content and rule hashes. A changed checked record or rules causes 409 rather than silently acknowledging unseen data. The acknowledgement concerns the checked snapshot; source changes after that snapshot require another explicit check. Only the latest check and review receipt are retained, not a full historical change log or diff.
- Check again to notice records removed from the local source tables. Their derived entries/reviews are removed, without altering the source tables. If an identifier later returns it is new to review. Invalid CVE portions are excluded; valid KEV portions can remain. The invalid-source count is reported. Failed lookups without a stored snapshot are unavailable, not corrupt or safe.

## Persistence, bounds and safety

Reviewed additive migration 0012 adds opt-in CVE settings to watchlists plus `cve_monitor_records`, `cve_monitor_state` and `cve_monitor_reviews`. Existing lists default to monitoring off. No personal source records, notes, saved vulnerabilities or briefing history are rewritten. A verified private backup preceded the local migration at `data/backups/pre-cve-monitoring-0012`.

An explicit check supports up to 10,000 distinct stored identifiers, processes batches of 20, and bounds a stored CVE snapshot to 1,048,576 characters before validation. Oversized/malformed/mismatched snapshots are excluded, never rendered raw. The count limit aborts atomically before changing the previous check/reviews. The check holds a local transaction while rebuilding; it can briefly block other local writes and has no new wall-clock deadline. There is no network transaction or background job. GET is read-only; results/counts share a consistent transaction and paginate in stable CVE-ID order, 20 per page.

`/api/monitoring` validates local Host/Origin/Fetch Metadata, bounded JSON and Zod actions/filters. SQL uses parameters; output is escaped React text. Reads include the existing publisher-notice bundle, and CVE Watchtower retains its attribution disclosures. Derived data remains within the existing backup/notice boundary. No publisher-news briefing policy, credentials, AI dependency or public hosting change is included.

The index contains derived public metadata, and review receipts/watchlist interests are private local study data. Backups include them. No automatic personal-data cleanup or encryption was added.

## Verification

Service tests cover real SQLite migration preservation, field-specific literal matching, no metadata-key/reference matching, corrupt/unknown states, pagination beyond 100, stale content/rule acknowledgements, KEV changes versus ingestion timestamps, deletion boundaries and atomic overflow preservation. Component tests cover unsaved editor preservation and stale response isolation. Browser tests cover the user flow, keyboard focus, narrow-layout/axe checks, API rejection boundaries and publisher notices. The existing process-restart/backup/restore scenario now verifies the checked snapshot and reviewed receipt survive both restart and restored-app use. Full executed results are recorded in HANDOFF.md; no new native speech/theme result is inferred from automation.
