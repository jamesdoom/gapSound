# Local Academy tracker — GS-301, December 2, 2026

Web Security Academy now opens a functional local companion tracker. It records manually entered lab titles, topics, official-domain references, optional difficulty and self-reported progress. It does not execute labs, synchronize an account, fetch a reference or verify completion. No paid service, AI call, key or dependency was added.

## Workflow

Expand **Official topic references** for the twelve reviewed topic links from the master specification. These are a small dated reference list, not a complete live catalog or progress denominator. Materials open in the user's browser; website content, proprietary hints/solutions and branding are not mirrored. The [website terms](https://portswigger.net/web-security/certification/terms-and-conditions/website-terms-of-use) were reviewed again December 2; no additional rights or affiliation is claimed.

Add a title, choose a topic and enter an HTTPS `portswigger.net/web-security/…` reference. Difficulty defaults to Unspecified. Progress is Not started, In progress or Completed, always self-reported. A custom path may not exist; saving does not check it remotely. Attempts, personal notes, hints and time/session associations remain GS-302 work, clearly labeled planned.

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
