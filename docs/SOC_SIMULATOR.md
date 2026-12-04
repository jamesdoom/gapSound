# SOC Simulator — GS-401

Open **SOC Simulator** in the main navigation and choose **Start scenario: A suspicious sign-in at Harbor Lantern**. The original beginner case provides three objectives, seven fixed evidence records and four single-choice investigation questions. Authentication failures/success, an account-holder report and an approved backup runbook illustrate suspicious activity, a benign comparison and missing telemetry. Everything is fictional: .example identities, documentation IPs and fixed UTC exercise times. Addresses are inert text, never visited or scanned.

GS-402 adds a separate **Harbor Lantern: multi-source log review** scenario with [captured synthetic log search](SOC_LOGS.md). Original scenarios/cases and their assessment keys remain unchanged.

## Authored versions and assessment

The packaged scenario `suspicious-sign-in`, version 1, pins `soc-evidence-v1`. Starting explicitly copies the complete scenario, evidence, key and explanations into a private case snapshot. Subsequent reads/grading use that snapshot, not a lookup of the current package. Changed authored content must receive a new packaged version; no scenario editor/import API is exposed by this slice. Applying migration 0024 seeds no personal cases.

Catalog metadata and active/ended case responses omit keys, choice explanations and the ground-truth narrative. Final submission requires one valid answer for every frozen question. The server compares exact authored choice IDs and atomically saves the result, each selected/correct explanation, supporting evidence IDs and the authored summary. Results are read from that stored result, never silently regraded on later reads. Three wrong alternatives are not a measure of incident-response proficiency: the displayed correct/total counts describe these four authored-key observations only. No written reasoning is automatically assessed.

Completed results/answers are immutable; start another case to answer again. Ending a case retains its last saved answers without grading or revealing the key. This is a trusted single-user study aid, not a cheating-resistant examination system: repository source contains the authored keys.

## Saved progress and concurrency

Use **Save SOC answers** for partial work. Unsaved selections are not automatically persisted and can be lost on navigation/reload. One active SOC case exists globally, independent of card/quiz queues. **Reload SOC cases** loads saved progress; same-case local selections keep their original revision until **Discard local selections and use loaded saved SOC progress** explicitly adopts the loaded state. A stale save is refused rather than overwriting another tab. If another tab ends/submits a case, its immutable saved terminal state takes precedence.

Stable action UUIDs plus normalized request hashes make identical uncertain retries idempotent, including final submission and start. Reusing an ID for different content fails. Case state/result and action receipt commit in one transaction, so a receipt failure cannot leave a half-saved case. Successful saves adopt the returned saved revision. Reads and navigation never start, grade or end a case.

History includes all retained active/completed/ended cases, twenty metadata rows per page, ordered by monotonically increasing start sequence. UTC saved timestamps display locally; no elapsed training minutes are inferred, and workstation-clock rollback does not reorder starts. Evidence keeps its fixed original UTC time with a local display equivalent. No card schedule, quiz attempt, manual due review, briefing or study-session record is modified.

## Retention, bounds and trust

Reviewed additive migration **0024_soc_foundation.sql** adds `soc_cases` and `soc_actions`. A verified private checkpoint `data/backups/pre-soc-foundation-0024` preceded personal migration. Existing learning/research/training records are preserved. Complete database backups retain scenario snapshots, last saved selections, terminal results and action receipts; there is no SOC JSON export, delete, case editor or automatic erasure in GS-401. Earlier partial-answer revisions are overwritten by later explicit saves; action receipts retain ID/hash/kind/time, not prior draft text. No personal SOC case is created automatically by migrations or tests.

| Boundary                   | Limit                                                                                                                                   |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Retained cases             | 200, including completed/ended cases; no automatic pruning                                                                              |
| Active cases               | One globally; database unique index also enforces this                                                                                  |
| Case history               | Twenty rows/page, page 1–10, clamped to available history                                                                               |
| Action receipts            | 10,000 globally; starts/draft saves stop at 9,800 to reserve completion headroom                                                        |
| Case revisions             | SQL 1–101; draft saves stop once the active revision reaches 90, retaining room to submit/end                                           |
| Frozen scenario JSON       | 32,768 UTF-8 bytes; service and SQL checks                                                                                              |
| Answers / result JSON      | 2,048 / 16,384 UTF-8 bytes; service and SQL checks                                                                                      |
| Scenario contract          | Up to twenty evidence records, eight questions, two–four choices/question, six objectives; unique IDs and valid key/evidence references |
| Read response / write body | 64 KiB response guard; existing 32 KiB/five-second JSON write bound                                                                     |

`GET/POST /api/soc` retain exact local Host/Origin/Fetch Metadata validation, no-store responses, strict action schemas, selected frozen-choice validation, parameterized SQLite transactions and fixed safe failure messages. UI text is escaped React text; no raw HTML, uploaded code, external request, shell operation, model call, SDK, paid service or dependency is introduced. Saved material is private and unencrypted at rest, including backups. Capacity refusal preserves existing records and exact retry receipts; it does not grant a way to erase history.

## Verification and later slices

Service/component regressions cover empty/no-write reads, hidden feedback, frozen-version grading, normalized exact retries, malformed/foreign choices, stale drafts, explicit saved-state adoption, atomic rollback, retained-case/action/revision limits, sequence ordering and SQL byte/integrity guards. Browser tests cover actual author-key feedback, reload/history, stale-tab conflict, local-origin/body boundaries and narrow forced-color reflow/axe. The full process restart/backup/restored-app regression compares the SOC snapshot/answers, continues a partial save after restart and submits the same case after restoration. Executed counts and hosted results are in HANDOFF.md.

[GS-402 captured log search](SOC_LOGS.md) is implemented in its separate scenario; [GS-403 investigation journals and private reports](SOC_INVESTIGATIONS.md) are implemented; [GS-404 intermediate/advanced cases and retained progressive hints](SOC_PROGRESSION.md) are implemented. GS-401 includes one original beginner case; it is not a live SOC, production detection engine or full log-search tool. Phase 4 native acceptance remains GS-408, with permission and setting restoration. Narrator stays off. Phase 2 live-AI requirements remain deferred/open.

[GS-407 learning connections](DEFENSIVE_LEARNING.md) support completed authored cases and saved analyst investigations/reports as metadata-only provenance for manually authored study copies. Scores/keys and evidence bodies are not copied automatically.
