# Defensive study connections — GS-407

Open **Learning connections** in the main navigation, or choose **Connect defensive work to learning** from SOC Simulator or PhishGuard. Navigation does not transfer unsaved editor content or select a source automatically. Save the desired defensive record first, then explicitly load and select a source in this flow.

## Eligible sources and assessment boundaries

| Source                          | Recorded context                                             | Assessment type                                             |
| ------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------- |
| Completed SOC case              | Frozen scenario ID/version, case revision and fingerprint    | Authored-key synthetic assessment; no score/key is copied   |
| Saved SOC investigation         | Current saved journal revision and case context at that save | Analyst judgment, not authored grading                      |
| Saved SOC private report        | Immutable report and its saved journal/context               | Analyst judgment, even if its case later completed          |
| Saved PhishGuard analysis       | Immutable saved analysis and heuristic policy                | Unverified heuristic concerns, not a safe/malicious verdict |
| Saved PhishGuard private report | Immutable report and heuristic policy                        | Heuristic context with analyst statements                   |

Active/ended SOC cases are not eligible as authored-key sources. Unsaved PhishGuard inputs/results and unsaved analyst journals are not sources. The source list returns titles/IDs only. A selected source is reconstructed and validated server-side before preview/save. Its body, email headers, evidence excerpts, answers, grades and analyst notes are not automatically projected into study content or provenance.

## Write and preview the study copy

Load sources explicitly, select one saved record, and write your own content:

- **Research Notebook note**: author a title, Markdown body and tags. Preview includes the complete new note and a generated plain-text citation containing source kind, ID, fingerprint and assessment type.
- **Manual concept review**: author a concept title and choose its local calendar due date. This creates a pending review in Daily Training. Source provenance is retained in the connection ledger; the short review title itself is not filled with source data. A matching source/concept cannot acquire another pending review through this flow; reschedule the existing review in Daily Training, or complete it before explicitly creating a later review.
- **CyberRecall card**: select an active deck and its current revision, author prompt/answer/explanation/tags, and review the complete card. The explanation receives the same visible metadata citation. It is a manually authored card, not an AI-generated answer, authored-key quiz or automatically correct answer.

No study text is prefilled from source payloads. You are responsible for the study content's accuracy and for not manually copying sensitive material unnecessarily. Preview the full target and metadata, then confirm **I reviewed this exact study content, destination and metadata-only provenance** before creating it. Titles/source metadata and manually authored content can be private; copies and provenance enter existing unencrypted backups.

Changing selection, destination, authored fields or chosen deck clears the preview/review. Source/deck changes between preview and save are rejected with the draft preserved. Source browsing, deck paging and inspecting an earlier connection do not overwrite the authored draft. Close/edit/navigation aborts and fences pending responses; an already accepted save is not undone by cancelling its response. Retry unchanged content after an uncertain response or inspect the saved ledger before intentionally creating another copy.

## Atomic creation and provenance

The target and immutable connection/receipt are saved in one transaction. Failure rolls back notebook tags and card content history too. Identical request IDs/content retry exactly without creating duplicate targets; conflicting reuse is refused. The flow creates new records only and cannot attach provenance retroactively to an unrelated existing manual target.

The provenance snapshot retains the selected source's kind/ID/title/version/assessment/fingerprint and the exact reviewed initial target. Source hashes detect context changes; they are not authentication or encryption. Later edits to the source or target do not rewrite the original connection. The ledger flags edited notes/cards, changed or archived card/deck context, and completed/rescheduled manual reviews. It displays the original reviewed copy separately from the current target status.

Notebook and card citations survive their ordinary existing exports while that content is retained; users may later edit/remove citations in those editors. The immutable connection keeps the initial copy and flags the later change. Concept-review provenance remains in the connection ledger. **Download private study provenance JSON** exports one frozen connection plus current-target availability/change status, not the current edited target body or original defensive payload. Keep these unencrypted downloads private.

The connection ledger stays readable from its metadata snapshot if the source later becomes unavailable/corrupt; a new preview of an invalid source fails clearly. No original source is repaired, updated or deleted by this flow.

## Training, bounds and persistence

Creating a note/review/card does not create or finish a training session, add study minutes, rate a card, alter existing schedules, submit a quiz, change a SOC score or infer mastery. New cards enter the existing CyberRecall workflow without an automatic rating; concept-review completion stays a manual self-report. Reusing source findings does not turn a heuristic or analyst judgment into a verified fact.

Reviewed migration 0029 adds one connection/receipt table, with no backfill or source rewrite. Up to 500 connections are retained; metadata lists use 20-row pages ordered by sequence for connection history. Existing notebook/review/card/deck/history limits still apply. Snapshots are capped at 64 KiB, individual authored targets at 24,000 serialized UTF-8 bytes and connection JSON responses/downloads at 72 KiB. Notebook input allows 10,000 authored characters before the generated citation; card explanation allows 3,000 before its citation. The existing 32 KiB/five-second JSON request guard applies. Caps refuse new writes without erasing history.

Source/deck lists are separately paginated (up to 50 pages); the connection ledger allows 25 pages. Literal IDs, strict contracts, local Host/Origin/Fetch Metadata guards, no-store responses, parameterized operations and inert Markdown/plain text preserve existing boundaries. Generated citations contain no external URL. No provider, AI, paid service, arbitrary URL/file fetch, executable content or native setting change is added.

A verified private backup preceded additive personal migration. Synthetic tests cover all five sources/three destinations, no payload/key leakage, no grading/time mutation, stale context, rollback, capacity, exports and restart/backup/restored continuation. [GS-408 defensive-tools acceptance](PHASE_4_ACCEPTANCE.md) is in progress, including native checks with permission. Narrator remains off; Phase 2 live-AI gates remain deferred/open.
