# SOC investigations and private reports — GS-403

Open **SOC Simulator → open or resume a case → Open analyst investigation workspace**. Both original and log-enabled cases support explicit local journal saves. Opening the workspace creates no saved record.

## Analyst workflow

Write notes, select severity with a supporting rationale, and record findings, unknowns and next steps. Severity and reasoning are analyst judgments, separate from the authored question assessment. Neither journal saves nor reports change answers, grades, training minutes or learning schedules.

Search curated evidence or the case’s captured logs with literal text and paginated results. Bookmark up to 20 namespaced source references, add private bookmark notes, and select bookmarked items for an annotated timeline. Timeline timestamps come from frozen source records and sort chronologically; analyst annotations do not rewrite source data. The original scenario has curated evidence only.

Local unsaved drafts survive filtering, paging, collapsing the workspace and inspecting history. They do not survive a page close or application restart. Reloading saved state preserves the draft and its original revision/context until explicitly discarded and adopted. Concurrent journal saves or case progress changes require that explicit reconciliation. Identical uncertain retries reuse their action ID; conflicting reuse is rejected.

## Saved history and reports

Each successful journal save stores a new immutable version, selected source summaries and the case context at save time. Removed text and bookmarks remain in older versions and unencrypted backups. Histories are paginated; no deletion or automatic expiry is provided.

Reports require saved findings and unknowns, a title, a saved-content preview and explicit review confirmation. Save any draft changes first. A report freezes the saved journal, selected evidence summaries, chronological timeline, journal revision and current case status/version. The journal’s earlier context remains visible separately. Reports can describe active, completed or ended cases; they are private analyst records, not validated incident determinations.

Download an individual report as bounded JSON using its report identifier. It contains retained private notes, source summaries and annotations; review before sharing. It excludes whole captured datasets, unselected evidence, authored answer keys and unrelated notebook/training content. No automatic export, upload or model call occurs. Markdown preview renders text safely without raw HTML or remote media.

Saved versions/reports remain readable from their frozen summaries if the original log capture later becomes unavailable. New saves selecting log references must still pass capture integrity checks; the application does not repair or replace corrupted source data.

## Bounds and persistence

Migration 0026 adds current journals, immutable journal versions, reports and exact action receipts without rewriting existing cases. Saves and receipts are transactional. Maximums: 100 versions and 100 reports per case; 1,000 of each globally; 2,000 action receipts. Fields, evidence selections, request bodies and serialized snapshots have explicit UTF-8 byte/count bounds. Reaching a limit preserves existing records and returns a clear refusal.

The API uses existing local Host/Origin/Fetch Metadata guards, no-store responses, strict input validation and bounded request reads. All persistence stays server-side in local SQLite and existing private backups. Restart/backup/restored-app tests cover both original reports and continued journal/report work after restoration.

[GS-404 scenario progression](SOC_PROGRESSION.md) adds intermediate/advanced curated cases and separately retained hints without changing journal revisions. Source times retain their recorded meanings; in the advanced case A1 uses ingestion time, and its quoted device time has explicit clock uncertainty. Native Phase 4 acceptance remains GS-408; Narrator and Windows settings are unchanged. Live AI and paid services remain disabled.
