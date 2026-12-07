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

## GS-507 static application and AI-security connections — completed December 7

The same explicit preview/review workflow now accepts completed authored VulnLab cases, saved VulnLab findings notebooks/private reports, completed authored Sentinel cases and saved Sentinel evaluations. Sources are selected explicitly in Learning connections; module buttons navigate there without automatically selecting or copying a case. Study notes, concept titles/dates and flashcard prompts/answers remain manually authored. No source code, evidence, private notebook/evaluation text, authored key or score is copied automatically. Only source type/ID/title/version, assessment type and fingerprint enter provenance. Sentinel evaluations are labeled self-assessment, separate from authored-key results and ungraded analyst notes.

Source fingerprints are recomputed and validated inside the save transaction. Changing the saved notebook/evaluation or selected deck invalidates an old preview and requires renewed review; exact committed retries still recover their original receipt. Saved connection inspection shows current source availability/change independently of current target change. The immutable original provenance remains readable when a source is changed, missing or invalid. Existing copies are never rewritten by later source edits. Private authored study copies and metadata remain in unencrypted backups/explicit JSON exports under the existing save-on-request policy, with no automatic deletion. No new source-body retention or transmission policy is introduced.

Migration **0035** transactionally widens the existing ledger's source-kind constraint by copying all rows/IDs/sequences/hashes/receipts unchanged, preserving target foreign keys and the source index. Verified private backup `data/backups/pre-static-learning-0035` preceded successful local migration; other checkouts must run `npm run db:migrate`. Existing source, target, UTF-8, global 500-connection and paging guards remain in force. No dependency, model call, execution, provider, public hosting or additional training-time calculation is added.

Daily learning and Analytics now include read-only static activity counts. Retained cases include active/completed/ended cases and retakes; completed-case authored-choice scores include only completed cases and their submitted-choice denominator. Notebook versions/reports are record counts, not extra case completions. Sentinel written-rating counts use only each case's latest saved evaluation: four rubric criteria per evaluated case, including explicit not-reviewed entries. Earlier immutable versions do not add ratings. Connection totals are explicit copied records, grouped by source and destination; targets can subsequently change or become unavailable. These counts do not infer mastery or actual model protection and do not modify existing schedules, duplicate training minutes or add case bodies to saved briefings. Native acceptance remains GS-508.

GS-507 verification passed all 470 unit/component tests across 87 files and all 195 production browser/HTTP cases. New service tests cover all five sources × three destinations, unchanged private source state, no source-body/key copying, exact receipts, renewed review/current-source changes, corrupted source handling, read-only counts and latest-only rating/completed-choice denominators. A genuine pre-0035 fixture preserves every old ledger row/ID/sequence/hash/receipt and target foreign key through migration. Browser checks cover reviewed copies, actually committed interrupted responses, immutable exports after source changes, numeric progress, normal/forced-dark/light reflow/axe and real restart/restored-backup continued creation. Final rendering, build, strict lint, standalone typecheck, redacted secret scanning, documentation/formatting and browser-bundle probes passed. Native release acceptance remains GS-508; no new native speech/zoom/theme or hosted CI result is claimed.
