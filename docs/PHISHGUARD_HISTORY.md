# PhishGuard saved history and private reports — GS-406

The user selected [save-only-on-request retention](PHISHGUARD_RETENTION_DECISION.md): retain reviewed sanitized headers/body, the frozen result and private reports locally; allow JSON export; no automatic deletion. These records enter existing **unencrypted** database backups. Downloads are also unencrypted private files. The selection does not authorize provider calls, external uploads or paid services.

## Save an analysis explicitly

Open **PhishGuard**, review sanitized source text and analyze it using the existing temporary flow. Analysis alone still writes nothing. Enter **Saved PhishGuard analysis title**, then choose **Preview exact PhishGuard save**. Review the exact original sanitized source fields, server-derived result, title, policy and retention notice. Check the separate retention-review checkbox and choose **Save reviewed PhishGuard analysis**.

The backend recomputes the configured heuristic result from the selected input; a client cannot supply its own conclusions. A SHA-256 preview hash binds title, exact input, frozen result, policy and retention version. Changed content or rules require another preview. The hash is a content/context fence, not an authorization credential, encryption or protection against a malicious local process.

Previewing does not reserve space or create a record. Saving creates one immutable snapshot, UTC timestamp and exact request receipt in a single row/transaction. An identical uncertain retry returns that record without recalculating or saving twice. Conflicting reuse of its action ID is refused. An aborted/uncertain response cannot undo an already accepted save: retry unchanged content or load history before intentionally creating another record.

Changing source text clears the temporary result and invalidates pending/old save previews. Title changes require renewed preview/review. The source editor, save title and saved inspection are separate; browsing history does not replace unsaved editor fields. Original source is shown in read-only textareas as inert text; result URL candidates remain defanged. No HTML, remote image, attachment or destination is rendered or fetched.

## Inspect history and export

Choose **Load saved PhishGuard history** explicitly. Opening PhishGuard does not automatically fetch saved content. Analysis and report lists have independent 20-record pages ordered by saved database sequence, so clock changes do not reorder them. Inspect a saved analysis to view its original title, policy, source and result. Reads use stored snapshots, not the current analyzer; no recalculation or backfill is performed.

**Download private PhishGuard analysis JSON** exports that saved record, including its sanitized source, frozen result/policy, retention version, timestamp and hash. It omits unrelated notebook, training, SOC and other PhishGuard records. Filenames use a fixed kind and validated saved UUID rather than a user title.

The JSON includes original sanitized input and can therefore include literal source URLs and sensitive text the user failed to remove. It is not a redaction process or a safe-link format for another application. Keep exports private; the app's inert display does not control how other viewers handle files.

## Create an immutable private report

Inspect a saved analysis, enter **Private PhishGuard report title** and optional plain-text analyst notes, then choose **Preview exact private PhishGuard report**. Review its whole saved source/result and notes, renew the retention checkbox, and explicitly save it. The report embeds the selected saved analysis and its hash; current unsaved editor text is excluded. Analyst notes are statements, not independently verified findings.

Reports have separate immutable IDs/timestamps, their own paginated history and **Download private PhishGuard report JSON**. Changing notes, report title or selected source invalidates the old review. New reports do not rewrite earlier reports or analyses. A separately frozen report can remain readable if its original analysis later becomes corrupt; creating a new report from corrupt data fails clearly without repair or erasure.

## Retention, bounds and recovery

There is no deletion, expiry, archive-as-erasure or automatic purge. Clearing the temporary editor, leaving the screen or removing text from a new draft does not remove saved content, old backups or downloads. No secure erasure or encryption at rest is claimed. Failed reads preserve the loaded editor; failed saves preserve the draft/preview for review or retry. Preview and inspection responses are fenced against source edits and late responses.

Reviewed migration 0028 adds analyses and reports only, with no backfill or rewrites. Maximums are 200 analyses globally, 200 reports globally and 20 reports per analysis. Each retained snapshot is bounded to 128 KiB; report notes are limited to 2,000 characters/8,000 UTF-8 bytes, titles to 200 characters, downloads to 144 KiB and metadata responses to 64 KiB. Caps refuse new saves while preserving existing records; previews do not bypass caps. The original input limits and 32 KiB/five-second JSON read guard still apply to every submitted save/preview.

The same local Host/Origin/Fetch Metadata guards, no-store responses, strict contracts and parameterized database operations apply. No user regex, arbitrary URL fetch, filesystem upload, execution, model, provider or paid service is added. Inputs/results are not logged. A verified private backup preceded the additive personal migration; tests use disposable synthetic workspaces and cover restart, backup, restored reads and continued report creation.

The heuristic limits in [PhishGuard analysis](PHISHGUARD.md) remain in force: no safety verdict, trusted authentication result, verified sender or destination behavior is inferred. [GS-407 learning connections](DEFENSIVE_LEARNING.md) provide explicit authored study copies with metadata-only provenance. GS-408 native acceptance remains planned with permission. Narrator and Windows settings are unchanged. Phase 2 live AI remains deferred/open.
