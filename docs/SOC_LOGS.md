# Captured synthetic SOC logs — GS-402

Open **SOC Simulator → Start scenario: Harbor Lantern: multi-source log review**, then expand **Search captured synthetic logs (155 events)**. The original GS-401 beginner scenario stays available separately. Existing cases keep their original snapshot/answers/result; migration 0025 neither changes them nor attaches new evidence retroactively.

## Captured evidence and versions

The new scenario uses the original curated E1–E7 assessment evidence plus a separate original deterministic synthetic dataset. It captures 155 events: five authentication records and thirty each of DNS, HTTP, firewall, endpoint and cloud-audit context. The added context includes unrelated backup/health activity and failures; it is not complete coverage, a live feed or proof that an unobserved action did not happen. The original four-question authored assessment remains based on the curated evidence, not an invented score derived from log filters.

New case creation copies a validated `soc-normalized-v1` dataset into an immutable per-case row within the same transaction as the case and action receipt. Its ID/version/count/SHA-256 manifest is frozen in the scenario snapshot. Every log read checks the stored snapshot against that manifest, including evidence references; it does not substitute the current packaged dataset. A missing/corrupt/mismatched capture yields a clear unavailable response and preserves case answers/results. The digest checks local data consistency; it does not authenticate any real external event. There is no refresh-from-publisher, repair, import, upload or dataset-edit endpoint.

## Source formats and normalization

Packaged source records pass six strict schemas, reject unknown fields, and normalize explicit-offset timestamps into UTC ISO milliseconds. Timestamps without an offset or with more than millisecond precision are refused. Evidence IDs are linked only to the frozen scenario's curated records. Assets/DNS names use fictional .example names; IP fields are limited to the dataset's documentation IPv4 ranges. These addresses and record contents remain inert text.

| Source format  | Captured source fields                              | Normalized outcome/address semantics                                                           |
| -------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Authentication | Account, source IP, method, result, reason          | success/failure; address is source IP                                                          |
| DNS            | Actor, query, answer, response code                 | NOERROR → success with an answer; NXDOMAIN → failure with no answer; address is the DNS answer |
| HTTP access    | Actor, source IP, method, decoded path text, status | Status below 400 → success, otherwise failure; address is source IP                            |
| Firewall       | Source/destination IP, port, protocol, action       | allowed/blocked; address is source IP, with destination retained in details                    |
| Endpoint       | Actor, event, image text, result                    | observed/failure; no IP is inferred                                                            |
| Cloud audit    | Actor, source IP, operation, resource, result       | success/denied → success/failure; address is source IP                                         |

These are source-result categories, not risk ratings. For example, an NXDOMAIN or blocked flow is not automatically malicious. The display retains source-specific fields in disclosures; it does not execute process/image/path text or visit domain/IP strings.

## Search, filters and timeline

- Search is case-insensitive **literal substring** matching across ID, format/label, UTC time, asset, actor, normalized address/outcome, summary, curated evidence IDs and source-field values. There is no regex, SQL/query-language interpretation, shell or arbitrary URL fetch.
- Combine source format, exact captured asset and normalized outcome filters. Asset options/facets describe the full frozen capture, so narrowing one filter does not hide valid reset choices.
- From/to accept explicit UTC/offset ISO timestamps, such as `2026-01-07T09:06:00Z` or `2026-01-07T10:06:00+01:00`. Both boundaries are inclusive; reversed or ambiguous local-only ranges are rejected.
- Oldest/newest order uses normalized UTC instants. Equal instants use ascending event ID in both directions. Twenty-event pages cover every match, including records beyond 100, and clamp to available pages. Reads cannot add/reorder a frozen capture between pages.
- UTC/local display is a presentation choice only. Local display also shows the preserved UTC equivalent; switching it performs no fetch and never changes filter boundaries.
- **Apply log filters** applies draft controls and resets pagination to page one. **Reset log filters** restores the full capture. **Reload captured logs** reruns the applied read. Filters reset when leaving/remounting the case; they are not stored as investigation progress.

Loading/errors keep the last successful result for the same case, with its normalized successful filter snapshot labeled explicitly. They do not relabel old results as if a failed filter had succeeded. A case-identity/request-generation fence ignores delayed earlier-context responses. No-match results mean only that the selected captured records do not match these filters.

Filtering never starts/grades/ends a case or changes local answer selections. It never writes case revisions, action receipts, manual reviews, card/quiz schedules, study time, notes or briefings.

## Bounds, migration and privacy

Reviewed additive migration **0025_soc_log_snapshots.sql** adds only `soc_log_snapshots`, keyed by existing case identity. A verified private backup `data/backups/pre-soc-log-snapshots-0025` preceded personal application. Genuine pre-0025 cases, including active answers and completed results, are tested byte-for-byte through upgrade. Existing case/action limits from [the SOC foundation](SOC_SIMULATOR.md) remain unchanged.

| Boundary                  | Limit                                                                                                          |
| ------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Frozen dataset            | 500 distinct events, fifty distinct assets; actual packaged capture has 155 events                             |
| Serialized capture        | 262,144 UTF-8 bytes; service and SQL guards                                                                    |
| Dataset identity/version  | Slug ≤40 characters, version 1–100, pinned normalization policy and SHA-256 digest                             |
| Text search / exact asset | 120 characters each                                                                                            |
| Pages                     | Twenty events/page; request page 1–25, clamped to matches                                                      |
| Response                  | 64 KiB guard including bounded facets and applied-filter metadata                                              |
| Per event                 | Bounded typed fields; source detail keys/values limited to eight fields/200 characters per value; summary ≤600 |

`GET /api/soc/logs` retains exact local Host/Origin/Fetch Metadata validation and no-store responses. Known filter fields are strictly validated and database access is parameterized. No POST/import interface exists. Captures remain private unencrypted database-backup material; there is no automatic erasure or standalone log export in this slice. At the inherited 200-case ceiling there can be at most 200 capture rows. No dependency, SDK, paid service, model call, external request, live system connection or native setting is introduced.

Service/component tests cover deterministic six-format normalization, timestamp offset/DST boundaries, malformed fields/address/record/asset limits, literal wildcard/injection-looking text, inclusive filters, all-page ordering, immutable manifests, missing/corrupt/oversized captures, atomic capture rollback, genuine migration preservation, failed-read labeling, late-response fencing and inert HTML-looking source text. Browser tests cover preserved local/saved answers while filtering, reset/page/time display, no matches/failures, 240px forced-color reflow/axe and API origin/range/resource boundaries. Real process restart and backup/restored-app tests compare complete filtered results and the last capture page, then complete the same frozen assessment. Exact executed results are in HANDOFF.md.

[GS-403 analyst journals, bookmarks, annotated timelines, severity and private reports](SOC_INVESTIGATIONS.md) are implemented separately from this read-only source view. [GS-404 intermediate/advanced scenarios](SOC_PROGRESSION.md) are implemented with curated evidence and separate retained hints. Phase 4 native acceptance remains GS-408 with permission and setting restoration. Narrator stays off; Phase 2 live AI stays deferred/open.
