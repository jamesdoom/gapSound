# CyberRecall authoring — GS-303, December 2, 2026

CyberRecall is a local manual deck and flashcard library. It provides authored prompts, answers, explanations, topic tags and user-entered provenance references. GS-304 now adds [recoverable spaced repetition and auditable self-ratings](RECALL_REVIEW.md). Deterministic drafts, quizzes and measured analytics remain GS-305–GS-307. There is no AI generation, automatic grading, mastery claim, synchronization, executable code or paid service.

## Authoring and history

Create a deck with a title and optional description, then select **Open deck** to author its cards. Each card requires a prompt and answer, with an optional explanation, tags and HTTPS references. References are not fetched, copied or independently verified. Do not paste credentials or private material you do not want retained locally. Answers/explanations in saved cards and old versions require an explicit disclosure. Editing an existing card intentionally exposes its authored answer in the editor. Limited Markdown escapes raw HTML, omits images and validates HTTPS links; code examples are inert text.

Search deck title/description or card prompt/answer/explanation literally. Filter cards by one exact normalized tag and select active, archived or all records. Searches do not include provenance URLs. List/history pages contain at most twenty records/versions. Reloading lists, filtering, viewing history and failed saves preserve editor drafts and their original record revisions. Dirty drafts must be saved or explicitly discarded before choosing another record or archiving. Leaving the module or reloading the browser discards unsaved work; there is no autosave/localStorage. Successful operations announce status and focus their library heading; closing the selected deck returns focus to the module heading.

Creates use a stable UUID and an exact normalized initial document/deck receipt; identical retries do not duplicate or overwrite later changes. Edits/archive/restore require the current record revision. Card writes also require the selected active parent deck's exact revision. A parent changed in another view is not silently acknowledged: explicitly reload its context. This preserves the card draft and acknowledges the new parent revision; a stale card still requires its own explicit latest-record reload. Delayed context responses cannot reopen a closed/replaced deck. Card type and parent deck are fixed; moving cards is outside this authoring slice.

Archive retains the record and immutable content versions. Restore reactivates it. Archiving a deck does not rewrite/archive its cards; they remain readable and become writable after restoring/reloading the deck. Close the selected deck before editing/restoring its own metadata. Archived cards must be restored before editing. There is no delete, automatic erasure or history pruning. Every current-state write and version insertion shares a transaction; a receipt failure rolls back the entire change. These are authored content versions, not evidence of completed reviews.

## Private paginated export

Open a deck and choose **Start deck JSON export**. Each JSON page contains the saved deck plus up to twenty cards, including archived cards and authored answers. Filters and unsaved drafts are excluded. **Download next deck export page** continues until the completion message. All pages belong to a fixed immutable version-sequence watermark. Later edits, archives and cards created between downloads do not change the captured set, even when timestamps match. Restart/backup restoration preserves versions and the ability to continue the cursor; this is tied to that database's history, not a transferable cursor to unrelated workspaces.

Export returns the latest version of each record as of the watermark, not every prior version. Each response is at most 512 KiB. Cursors are bounded, strictly parsed deck/watermark/last-ID metadata; they are not credentials or cryptographically authenticated receipts. They can be intentionally changed by the local caller to skip records. The normal UI preserves the returned cursor and advances only after successful download preparation. A failed request preserves the previous cursor; starting again intentionally begins a new watermark. Keep all downloaded pages private and unencrypted. JSON export is a content-sharing format, not an import feature or a replacement for database backups. Backup/restore retains all histories and other application data.

## Persistence and limits

Reviewed additive migration **0020** adds current `recall_records` and append-only `recall_versions`, with parent/version foreign keys, kind/parent/revision constraints and UTF-8 byte guards. It rewrites no existing research/training/Academy/briefing data. A verified private backup at `data/backups/pre-cyberrecall-0020` preceded personal migration. No personal decks/cards were created by tests. New checkouts must run all migrations before starting.

| Boundary                         | Limit                                                                                                                                   |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Decks / cards                    | 1,000 decks / 10,000 cards, including archived                                                                                          |
| Versions                         | 500 per record / 20,000 total, including archive/restore                                                                                |
| Deck title / description         | 200 / 2,000 characters                                                                                                                  |
| Prompt / answer / explanation    | 4,000 characters each; prompt and answer nonempty                                                                                       |
| Tags                             | Ten distinct lowercase normalized tags, 40 characters each; letters/numbers and space `. _ + # / -`                                     |
| Provenance                       | Five distinct HTTPS strings, 1,000 characters each; shared safe-link rules reject credentials, IP/private-host forms and unsafe schemes |
| Document / full version snapshot | 24,000 / 26,000 UTF-8 bytes                                                                                                             |
| List / history / export page     | Twenty rows; validated bounded page/cursor inputs                                                                                       |
| JSON mutation                    | Shared 32 KiB/five-second streaming boundary                                                                                            |
| Export page                      | 512 KiB, no bulk automatic download                                                                                                     |

Caps reject writes without deleting history; archiving does not free capacity. Query results and version reads are bounded and local. HTTP uses exact local Host/Origin/Fetch Metadata validation, strict Zod fields, no-store responses, parameterized SQL and safe error messages. All dates persist in UTC and display locally. Prompts, answers, explanations, provenance and previous versions are private retained material included in unencrypted backups/exports. No remote request, model call, source polling, SDK or dependency was added.

## Verification scope

Service/component tests cover create receipts, stale record/parent conflicts, immutable versions, archive/restore without cascade, safe references and forged fields, UTF-8 limits, history capacity, atomic rollback, literal/exact-tag queries, pagination beyond 100, watermark stability across same-time edits/new cards/archives, retained drafts and delayed closed-context responses. Browser/HTTP tests exercise authoring, disclosures, safe hostile Markdown, conflict recovery, archive/restore, two-page JSON downloads, narrow/forced-color reflow, axe and origin/body boundaries. Actual process restart and backup/restored-app comparisons include archived decks, card corrections, old versions and frozen exports.

Executed results are in HANDOFF.md. Automated accessibility checks do not claim new native screen-reader, zoom or Windows contrast acceptance. Focused native acceptance remains GS-308; Narrator stays off. Phase 2 live-AI gates remain deferred and open under the user's no-cost decision.
