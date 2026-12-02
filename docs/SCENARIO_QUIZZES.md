# Scenario quizzes — GS-306

CyberRecall → Scenario quizzes supports manually authored multiple-choice, short-answer, interview and static code-review questions. Expand **Quiz authoring library**, then choose **New manual quiz** or explicitly **Create original starter quiz**. The sampler contains four original fictional defensive questions. Nothing is seeded automatically; no code executes and no model or paid service is used.

## Authoring and feedback

Review every prompt, key, guide and choice explanation before saving. Each edit/archive/restore creates an immutable version. Stale edits require explicit latest-record adoption; local edits remain available after rejected saves. Search covers literal title, description, tags and prompts. References are validated HTTPS links and are never fetched by this feature.

An attempt freezes the quiz revision, question order and `authored-key-v1` policy. Choice grading compares the selected option identity with the frozen authored key. Every choice has authored feedback. Keys, explanations and answer guides stay hidden in attempt responses until that question is submitted; explicit authoring views can inspect them. This is a single-user study aid, not an examination security boundary.

Written responses reveal an answer guide after submission and require an explicit needs-work, partial or confident self-assessment before advancing. They receive no automatic correctness score. Multiple-choice correct/answered/total/skipped counts and written submitted/self-assessed/rating counts remain separate. Skipped/unanswered items are visible denominators, never silently correct. These results do not establish mastery or retention.

## Recovery, privacy and history

Use **Save draft** to persist an unfinished response. Unsaved keystrokes are not automatically recovered. One active quiz attempt is allowed globally; an independent card-review session may coexist. Exact action receipts make uncertain retries idempotent. Revision and question-position checks reject stale writes. Same-question reloads preserve local edits until explicit adoption; if another tab advances the question, save or copy unsaved text before reloading progress.

Submitted answers and completed attempts cannot be rewritten or regraded; start another attempt instead. Editing or archiving the source does not change or prevent continuation of an existing frozen attempt. Skip and end retain already saved work. History exposes frozen questions, saved answers, separate scores and paginated action transitions. Earlier saved drafts remain in events even if their text was subsequently removed. There is no automatic deletion. Private, unencrypted database backups include all retained versions, answers and event history; existing deck JSON exports do not export quizzes.

Question/attempt identity and monotonically increasing database sequences establish order across backward workstation-clock changes. UTC timestamps display locally; elapsed study time is not inferred. Quiz actions never modify card schedules, manual reviews, training time or saved briefings.

## Bounds and storage

Reviewed additive migration `0023_scenario_quizzes.sql` creates five tables: current quizzes, immutable versions, attempts, saved answers and events. A private backup at `data/backups/pre-scenario-quizzes-0023` preceded personal migration. Existing records are preserved.

Limits: 1,000 quizzes, 500 versions per quiz, 10,000 versions globally; 1–20 questions per quiz; 2–6 choices; ten tags and five references. Titles allow 200 characters, descriptions/prompts/guides 2,000, choices 400, explanations 600, code/response text 4,000. Serialized documents are bounded to 24,000 UTF-8 bytes and answers to 8,000. There are at most 1,000 retained attempts, 50,000 events and 201 attempt revisions. Starting requires 100 events of completion headroom; draft saves stop at the reserved event/revision threshold. Lists/history use twenty-item pages, with bounded page ranges and a 1 MiB response cap. Writes have strict same-origin checks and a 32 KiB/five-second body bound. Transactions retain answer/event/progress consistency on failure.

The sampler's original guides reference the official [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) and [SQL injection prevention guidance](https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html), reviewed December 2, 2026. External references do not imply affiliation or copied course content.

## Verification and remaining work

Service/component tests cover frozen grading, key privacy, explicit written self-assessment, recovery, exact retries, stale writes, rollback, limits and sequence ordering. Browser tests cover authored quizzes, the original sampler, inert hostile Markdown/code, narrow/forced-color reflow, axe, origin/body guards, and full restart plus backup/restored-attempt continuation. Executed results are recorded in HANDOFF.md. Native speech/zoom/contrast acceptance remains GS-308; Narrator stays off. [Daily learning and measured analytics](DAILY_LEARNING.md) are implemented in GS-307. Phase 2 live AI remains deferred.
