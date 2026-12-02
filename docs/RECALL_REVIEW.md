# Recoverable CyberRecall review — GS-304, December 2, 2026

CyberRecall now provides local self-rated spaced repetition with a saved queue and immutable review/correction events. It does not automatically grade reasoning, measure mastery, predict retention or add time to Daily Training. [Source drafts](QUESTION_DRAFTS.md) and [scenario quizzes](SCENARIO_QUIZZES.md) are implemented separately; [daily-learning/briefing integration](DAILY_LEARNING.md) is implemented in GS-307. No AI call, paid service, SDK or dependency was introduced.

## Policy: `gapsound-sm2-v1`

This is an original, explicitly adapted implementation based on the [original SM-2 description](https://super-memory.com/english/ol/sm2.htm), reviewed December 2. It is not a claim to implement an unchanged current SuperMemo product. The original describes initial easiness 2.5, first intervals 1/6 days, later interval multiplication with upward rounding, six self-grades and an easiness adjustment. GapSound pins the following exact behavior in every session/event:

| Grade | User assessment                   | Scheduling effect                        |
| ----- | --------------------------------- | ---------------------------------------- |
| 0     | No recall                         | Reset successful sequence; add one lapse |
| 1     | Incorrect, recognized the answer  | Same reset/lapse rule                    |
| 2     | Incorrect, answer seemed familiar | Same reset/lapse rule                    |
| 3     | Correct with serious difficulty   | Increment successful sequence            |
| 4     | Correct after hesitation          | Increment successful sequence            |
| 5     | Correct without difficulty        | Increment successful sequence            |

Start at easiness 2.5, interval 0, successful sequence 0, lapses 0 and no due instant. For **every** grade, including 0–2, compute `EF' = EF + 0.1 - (5-q) * (0.08 + (5-q)*0.02)`, round easiness to two decimals and clamp it to 1.3–3.0. A failed grade resets the successful sequence to zero and schedules one day later. Successful sequence 1 schedules one day, sequence 2 six days, and later successes use `ceil(previous interval * previous EF)`, capped at 3,650 days. Successful-sequence/lapse counters are capped at 1,000,000 (the event capacity is reached much earlier).

The due instant is the server's rating instant plus interval × 86,400,000 milliseconds. There is no local-midnight rounding, overdue bonus, elapsed-time inference or random jitter. Local display uses the browser timezone; a fixed UTC day can appear an hour later/earlier locally after a daylight-saving transition. UTC-day limits use 00:00–24:00 UTC and remain separate from local training dates.

Adaptations include the upper easiness/interval limits, failure treatment above, pinned UTC semantics and bounded practice. A grade below 4 appends exactly one **ungraded** practice repeat using the same frozen card version. Reveal it again and finish or skip it. Practice never increments repetitions/lapses, changes due dates, consumes another scheduled rating or repeats indefinitely. Unlike the original's repeat-until-success guidance, GapSound does not treat same-session practice as a second spaced review.

These are scheduling heuristics based on user ratings, not a validated cybersecurity mastery score. Editing a card does not reset its existing due date/easiness. A future eligible queue captures the edited version and carries its prior schedule forward; edit content carefully when changing its meaning. An already captured queue cannot rate changed card/deck versions or a changed schedule: skip that item and start a fresh queue with current content. Archive keeps schedules/history; an archived deck/card cannot start/be graded in a queue. Restoration changes content revisions, so an old captured queue still needs to skip those changed items.

## Start, reveal, resume and end

Open a deck under CyberRecall, then choose **Start bounded review for selected deck**. One active session is allowed globally. Reopening CyberRecall resumes that session automatically, even before selecting a deck. The active queue shows its saved deck title and card version. Selected-deck counts/history may refer to another selected deck; the active queue remains explicitly labeled.

The queue takes up to fifty eligible due cards, oldest due first with stable ID ties, then up to twenty eligible new cards ordered by creation/ID. Across **all decks**, at most twenty first-time card ratings and two hundred scheduled ratings are allowed per UTC day. Start and rate both enforce the limits. Skips and abandoned/ungraded cards do not consume a rating or acquire a schedule; starting another session cannot reset consumed limits. Queue selection and content/version IDs persist atomically. Newly added cards do not enter an existing queue.

GET reads never create schedules, reveal answers, grade or advance a queue. **Reveal review answer** is an explicit persisted action. Only then are self-rating controls available; the server also requires saved reveal state. Ratings atomically append an event, update/insert the schedule, append any bounded practice item and advance the session position. Reload or process restart retains the revealed answer and exact position. Completed sessions remain in storage and history. **End session** retains saved grades and leaves remaining schedules unchanged. **Skip** advances only the saved queue, without marking a card reviewed. Later sessions can select skipped cards again.

Current data changes, conflicts, failed writes and interrupted responses preserve stored progress. Exact request IDs plus normalized hashes make start/actions/corrections idempotent; reusing an ID for different contents fails. Session revision/current ordinal and schedule revision prevent stale tabs from double-rating or overwriting another action. The client retains an uncertain action's ID for an identical retry and offers explicit progress reload. No localStorage or background grading is used. A request already committed before navigation is not undone by leaving the page.

## Auditable rating corrections

Expand **Review event history**, choose **Correct latest rating**, select a replacement self-rating and save. Only the most recent scheduling event for that card can be corrected, using its exact schedule revision. The new event retains a reference to its predecessor and recomputes from the **original pre-rating state and original rating instant**. Original grades/corrections are never overwritten. A correction can make a due date already overdue; it does not pretend the correction was another learning attempt.

Corrections do not change the saved queue's order/position or retroactively add/remove practice repeats. They do not refund or add daily scheduled-rating counts. Correcting a card captured in an active graded queue makes that item's schedule revision stale, requiring skip/restart. Historical content revisions remain frozen. A later scheduling event blocks correction of older events. Correction drafts survive history reload/page changes and must be explicitly discarded before selecting another event.

## Clock and resource boundaries

Every new review mutation records a server UTC high-water clock instant. An earlier clock rejects writes without shifting existing dates or advancing work; reads and exact idempotent replays remain available. Restore the system clock or wait until it catches up, then reload progress. Forward jumps are accepted as wall time and can make more cards overdue, with queue/daily limits still applied. This local app cannot distinguish a legitimate offline gap from a manually advanced workstation clock. It does not claim a tamper-proof clock or automatic clock repair. Open queues do not silently expire or split at midnight.

| Boundary                  | Limit                                                                                        |
| ------------------------- | -------------------------------------------------------------------------------------------- |
| Active saved sessions     | One globally                                                                                 |
| Primary queue             | 50 due + up to 20 new, also limited by remaining UTC-day allowances                          |
| UTC-day scheduled ratings | 200 total / 20 first-time cards across all decks                                             |
| Practice                  | At most one ungraded repeat per primary item; queue maximum 140 items                        |
| Retained sessions         | 1,000; completed/abandoned sessions retained                                                 |
| Event history             | 50,000; corrections/start refuse before the final 300-event headroom reserved for completion |
| Session revision          | Up to 1,000; bounded queue needs fewer than 300 actions                                      |
| Event/history page        | Twenty events, at most 2,500 pages                                                           |
| Schedule / event JSON     | 1,000 / 2,500 UTF-8 bytes, SQL guards and strict parsed state                                |
| Mutation body             | Existing 32 KiB/five-second streamed JSON boundary                                           |

At most 140,000 queue items can be retained under the session/queue caps. Card/version limits remain those in [authoring](CYBERRECALL.md). Capacity refusals preserve existing data; no automatic erasure/reset is provided. Selection reads bounded metadata and references existing immutable content versions instead of copying entire decks into queues. Schedule, receipt and queue mutations share a parameterized write transaction. APIs require exact local Host/Origin/Fetch Metadata checks, strict fields and no-store responses. Callers cannot supply clocks, schedules, policy replacements or rendered HTML.

## Persistence and verification

Reviewed additive migration **0021** adds `recall_review_sessions`, `recall_review_items`, `recall_review_events`, `recall_schedules` and a singleton review clock. A verified private backup at `data/backups/pre-recall-reviews-0021` preceded personal migration. Existing authoring content, research, Academy records, sessions, manual scheduled reviews and saved briefings were not rewritten. Personal review grades, history, queues and linked private content are retained in unencrypted database backups. GS-303 card JSON exports remain authoring-only and do not export review history; use database backup/restore for complete recovery.

Tests exercise known algorithm sequences, caps/rounding/lapses, UTC/DST/midnight boundaries, new/due/daily limits, no-write reads, saved reveal, idempotency, stale source/schedule/session conflicts, bounded practice, audit corrections, clock rollback, atomic failure and history/session capacity. Browser checks include reveal before rating, reload resume, inert hostile text, 240px forced-color reflow/axe, correction and request boundaries. Actual restart and backup/restored-app tests preserve an existing grade, revealed next answer, subsequent schedule update and ungraded practice completion. Final executed results are recorded in HANDOFF.md. Native accessibility acceptance remains GS-308; Narrator stays off.
