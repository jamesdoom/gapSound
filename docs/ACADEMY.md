# Local Academy tracker and study workspace — GS-301/302, December 2, 2026

Web Security Academy now opens a functional local companion tracker. It records manually entered lab titles, topics, official-domain references, optional difficulty and self-reported progress. It does not execute labs, synchronize an account, fetch a reference or verify completion. No paid service, AI call, key or dependency was added.

## Workflow

Expand **Official topic references** for the twelve reviewed topic links from the master specification. These are a small dated reference list, not a complete live catalog or progress denominator. Materials open in the user's browser; website content, proprietary hints/solutions and branding are not mirrored. The [website terms](https://portswigger.net/web-security/certification/terms-and-conditions/website-terms-of-use) were reviewed again December 2; no additional rights or affiliation is claimed.

Add a title, choose a topic and enter an HTTPS `portswigger.net/web-security/…` reference. Difficulty defaults to Unspecified. Progress is Not started, In progress or Completed, always self-reported. A custom path may not exist; saving does not check it remotely. Select **Study** for the local GS-302 workspace described below.

Search titles literally and filter by topic, status, difficulty and active/archived/all state. Results have twenty-row pages and a matching-record count, not a mastery percentage. Edit reloads a saved version into the form. Unsaved editor drafts survive list filters, history reads and failed/stale saves. Save or explicitly discard a dirty draft before selecting another record or archiving. Reload-latest explicitly discards the old draft only after a successful read. Navigating away loses unsaved drafts; no localStorage/autosave is used.

Archive preserves the record and all versions; Restore makes it active again. Archived records must be restored before editing. History retains the title, topic, reference, difficulty, status and UTC dates for each version, including archive/restoration. This is edit history, not a claim of lab-attempt tracking. Rendering uses escaped text; history URLs are plain text, and links are revalidated before display.

## Persistence and bounds

Reviewed additive migration **0018** creates `academy_labs` and `academy_lab_versions`; no old table/data is rewritten. A verified private backup at `data/backups/pre-academy-0018` preceded personal migration. Existing research, learning, mappings, briefings and AI-disabled configuration were preserved. Routine tests use isolated synthetic databases; no personal lab records were created by tests.

| Boundary               | Limit                                                                             |
| ---------------------- | --------------------------------------------------------------------------------- |
| Lab records            | 1,000, including archived                                                         |
| Total version receipts | 10,000                                                                            |
| Versions per lab       | 500                                                                               |
| Title / search         | 200 characters each; title is trimmed/nonempty                                    |
| Official reference     | 1,000 characters; fixed HTTPS host and bounded Academy path grammar               |
| List / history pages   | 20 rows; list input at most 1,000, history at most 25, clamped to available pages |
| Mutation body          | Existing 32 KiB/five-second streamed JSON limit                                   |

References reject credentials, nonstandard ports, unrelated hosts/paths, query/fragment, percent escapes, backslashes and whitespace. They are never fetched server-side. The packaged topic IDs and difficulty/status enums are validated on writes. URL validation identifies the allowed destination, not the existence or official classification of a user-entered lab.

Creates use a client UUID with an exact normalized initial-version receipt: retrying the same create returns its identifier without duplicating or overwriting later changes. Edits/archive/restore require the exact current revision. Current state and immutable version insertion share a write transaction; a history failure rolls back the state change. Caps refuse new writes without erasing history. GET list/detail/history is read-only; there is no delete action.

`/api/academy` uses exact local Host/Origin/Fetch Metadata validation, strict Zod mutation fields, parameterized operations, bounded filtering and no-store responses. Callers cannot set timestamps/revisions at creation or inject server fields. Invalid references are not rendered as links. UTC timestamps are displayed locally. Personal titles/references/history are retained in unencrypted local backups; no exports, private uploads, arbitrary execution or background polling were added.

## Verification

Unit/component regressions cover idempotent retries, stale edits, immutable snapshots, archive/restore, unsafe URLs/forged fields, pagination beyond 100, history paging, record/version caps, rollback and retained editor drafts. Browser checks cover create/edit/conflict/reload/history/archive/restore, literal hostile text, local-origin/body checks, status/focus and expanded narrow/forced-color axe/reflow. The actual process restart/backup/restored-app test compares complete archived lab/history state. New Academy navigation is included in the full accessibility suite.

Final executed results are in HANDOFF.md. Automated checks are not new native screen-reader/contrast signoff; focused Phase 3 native acceptance remains GS-308. CyberRecall and all later-phase modules remain planned. The user clarified that live AI is deferred to avoid all costs for now and may be revisited after the project is established.

## GS-302 study workspace

Save personal notes, hints/guiding questions, optional user-authored solutions and up to ten concepts. Saved hints appear before a separate collapsed solution disclosure; the editor and historical solutions also require opening their disclosures. Safe Markdown escapes HTML, omits images and validates links. These are personal entries, not copied Academy lessons or automatically generated answers.

Notebook links are explicit metadata references: choose a locally stored note's title and revision. The body is never copied into the study journal. Later source edits are flagged, while prior journal versions retain the captured reference. Search choices are paginated and loaded only on request. A changed source must be reselected/acknowledged before saving. **Find linked note** opens Research Notebook with its current title as a search, not an exact-identity editor.

Record an append-only attempt with self-reported outcome, reflection and past start/end dates. Browser-local date input is converted to UTC; confirm ambiguous daylight-saving times yourself. Windows are at most 24 hours. Attempts retain the lab identity/version/title/reference/status and optional completed-session snapshot. They never change lab progress, create a session or add duration to Daily Training. Only existing completed sessions can be selected; active, missing, invalid or future sessions are rejected. Linking the same session to several attempts counts its duration once in that lab's context summary. Do not sum contexts across labs. An unlinked attempt's actual training time is unknown; its entered window is not measured study time.

Save a concept in the journal, then explicitly choose it and a due date to schedule a normal Daily Training review. Saving notes never schedules anything. A pending review of that lab/concept must be rescheduled through Daily Training instead of duplicated. Completion permits explicitly creating a new review later. Linked history shows the original due date alongside the current due/completion state. No adaptive scheduler, notification or background action is introduced.

Journal edits require exact journal, lab and selected notebook revisions. Attempt/review UUIDs and normalized request hashes make exact retries idempotent; reused identifiers with different contents fail. A lab edit/archive makes unsent writes stale. Archived history stays readable, and restoring/reloading permits new records. Journal and history insertion, and review creation plus link insertion, each share one transaction. Failures preserve existing records and drafts. Close the study panel before editing/archiving the lab. In-panel pagination preserves unsaved drafts; reload explicitly discards the journal draft, while attempt/review drafts remain until saved or discarded. Leaving the workspace/navigation/reload loses unsaved drafts; saved records are persistent. Check permanent attempts before saving: no edit/delete action or automatic erasure is provided.

Reviewed additive migration **0019** introduces four study tables with foreign keys to existing labs, notes, sessions and manual reviews. Personal journals, hints/solutions, attempt reflections and links are private material included in unencrypted local backups. Existing note bodies, training sessions, lab history and briefing snapshots are not rewritten by this migration.

| Study boundary                   | Limit                                                                              |
| -------------------------------- | ---------------------------------------------------------------------------------- |
| Journal notes / hints / solution | 4,000 / 2,000 / 4,000 characters                                                   |
| Concepts                         | Ten distinct entries, 200 characters each                                          |
| Serialized journal               | 24,000 UTF-8 bytes (SQL and service guards)                                        |
| Journal history                  | 500 versions per lab / 10,000 total                                                |
| Attempts                         | 200 per lab / 10,000 total; 2,000-character reflection; 8,000-byte source snapshot |
| Linked reviews                   | 200 per lab / 10,000 total; shared manual-review limit 10,000                      |
| Detail/history/link choices      | 20 rows per page; choices refuse over 10,000 matches and require refined search    |
| Mutation                         | Strict same-origin fields, existing 32 KiB/five-second JSON boundary               |

Tests exercise immutable provenance, source/journal conflicts, retry receipts, duplicate-pending review prevention, time/session validation, UTF-8 caps, pagination beyond 100, atomic rollback, retained drafts and no session-time duplication. Browser tests cover the new flow, safe disclosures, explicit notebook/session links, normal/forced-color reflow through 240px, axe and request boundaries. Actual process restart and backup/restored-app comparisons include the complete archived study workspace. Native acceptance remains GS-308.
