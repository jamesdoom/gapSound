# Daily learning and measured analytics — GS-307

Open **Daily Training → Your learning queues** for card due/new counts, manual-review counts, active quizzes and saved queue positions. **Open CyberRecall queues and quizzes** resumes study in the existing workspace. **Analytics** is now an active navigation entry, also available from Daily Training. Reads and navigation never start/grade a review, complete a manual task or rewrite a schedule. Refresh explicitly after study actions; returning to the panel reloads it. Counts are labeled with their server read time, and failed refreshes preserve previously loaded counts with an error.

## Queue definitions

- Active cards belong to an unarchived card and unarchived parent deck. New means no saved adaptive schedule. Due means a saved due instant at or before the read's UTC instant; strictly overdue means earlier than that instant. Archived records leave active counts, but remain in history. Edits may require an explicit skip/fresh queue in CyberRecall. Counts do not override existing session/new-card/UTC-day ceilings.
- Active authored quizzes are unarchived quiz definitions. The one unfinished saved attempt is independent of those definitions and remains resumable from its frozen revision after edits/archive. Quizzes have no automatic due schedule. Saved queue positions count questions/positions advanced, not grades or mastery.
- Manual reviews retain their local calendar due day. Due includes dates on or before the browser-supplied selected day; overdue means an earlier day. They remain separate from adaptive UTC card schedules. No review or task is created automatically.
- Deck metadata pages contain twenty rows, ordered by stable ID, with clamped pages. Opening a deck still uses CyberRecall's normal explicit start/resume controls.

## Analytics definitions and denominators

Card rating counts cover all retained graded reviews, including now archived cards. A correction replaces its superseded rating in the distribution and topic observations; chained corrections still contribute one effective rating. Corrections and ungraded practice have separate event counts and do not add a graded review. Self-ratings 0–2 are labeled as self-ratings below 3, not machine-verified incorrect reasoning.

Quiz attempt counts separate completed, active and ended-early attempts. Submitted answers from all three states count; a retake is another observation. Multiple-choice correct/submitted uses the immutable authored key. Draft/unanswered answers receive no correctness score; skips are reported separately across question types. Written submitted/assessed counts and needs-work/partial/confident self-ratings never enter authored-key correctness totals. The attempt history retains full frozen question denominators; these analytics explicitly describe submitted observations rather than a final examination percentage.

Topic rows use frozen authoring tags from the card version studied or quiz version captured at start. Later edits/archive do not relabel history. A multi-tag observation contributes once to each tag; untagged observations have no topic row. Card self-ratings, wrong authored choices and written needs-work counts each show their own denominator and remain separate. Rows are alphabetically ordered, twenty per page. They are not an inferred topic weakness score, mastery percentage, forecast or retention estimate.

Academy attempts include all retained attempts. Completed/active tracked labs uses the current unarchived local set and explicit self-reported status. This does not claim publisher verification or coverage of a full external catalog.

Completed study minutes cover a rolling seven-day UTC interval ending at read time. Completed session overlaps are clipped at both window boundaries; milliseconds are summed before flooring to minutes. Active timers are excluded. Academy-linked sessions are not added again; card/quiz activity adds no inferred duration. Workstation timestamps remain the source of timing truth, not a verified measure of attention.

## Saved briefing version 4

Explicit generation now stores version 4 with six numeric learning counts at generation time: active/new/due/strictly-overdue cards, active quiz definitions and unfinished quiz attempts. It keeps version 3's publisher-news exclusion. No private card prompt/answer, quiz response, notebook excerpt, deck title or topic tag is added to the snapshot. Existing objectives/manual-review titles retain their earlier documented behavior.

Version 1–3 snapshots stay readable without content rewrites; regeneration archives the old snapshot and creates a new one. Counts remain fixed after later study actions. Refresh/generate a new snapshot to capture current counts. Briefing analysis accepts version 4 metadata but its existing evidence allowlist omits these new learning fields; no additional outbound scope or AI approval is inferred.

## Trust, bounds and persistence

`GET /api/learning` uses the existing exact local Host/Origin/Fetch Metadata boundary and no-store responses. Strict date/page validation, parameterized SQL, existing record/history ceilings and a 64 KiB response guard bound the projection. Deck pages accept 1–500 and topic pages 1–50,000, then clamp to available pages. Metadata aggregates run in one read transaction; no notebook bodies, card answers or quiz response text are selected into the result. SQL materializes correction identities before joining, avoiding a correction-history lookup per retained event. UI titles/tags remain escaped text.

No new table/migration, dependency, background polling, external request, paid service or AI call is introduced. Verified private backup `data/backups/pre-daily-learning-307` preceded completion; the personal database reports up to date. Database backup/restore already retains the source records and immutable briefing snapshots.

Service/component tests cover empty counts, no-write reads, exact UTC due boundaries, parent archive, frozen tags, correction chains, separate written assessment, draft exclusion, clipped study time, full topic/deck pagination, private-text exclusion, saved count snapshots, failed refresh and late response fencing. Browser tests cover navigation, hostile titles, 240px forced-color reflow/axe, origin/date/page guards, briefing-analysis compatibility and real process restart plus backup/restored metadata equality. See HANDOFF.md for executed results. Native speech/zoom/contrast and full Phase 3 acceptance remain GS-308. Phase 2 live AI remains deferred/open; Narrator stays off.
