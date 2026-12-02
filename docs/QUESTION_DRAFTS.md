# Deterministic source-to-question drafts — GS-305, December 2, 2026

Open a CyberRecall deck and use **Source-to-question drafts**. This is an editable local template builder, not AI generation or automatic fact verification. It makes one proposed card from one explicitly selected stored source. It never fetches a URL, refreshes a provider, crawls articles, scans an entire notebook or sends content outside the app. Publisher-news article extraction remains deferred; article IDs/URLs are not supported source kinds.

## Sources and preview

| Source                  | Eligible stored record / selected text                                                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| CVE                     | A validated matching PUBLISHED CVE snapshot; description only. Missing descriptions yield a missing answer. Rejected/mismatched/invalid records are refused. |
| CISA KEV                | An existing KEV entry; explicitly choose stored description or required action.                                                                              |
| Notebook                | One selected note; only its requested excerpt is projected. Metadata search lists titles/IDs, not bodies.                                                    |
| Completed objective     | One self-reported completed task's title/day/status.                                                                                                         |
| Completed study session | One existing completed session with valid past start/end times; records duration without asserting learning.                                                 |
| Completed manual review | One existing completed review's title/due/completion metadata; not independent proof of recall.                                                              |
| Topic                   | A topic you enter; no factual answer is supplied.                                                                                                            |

Use **Find local question sources**, choose a record, then specify a zero-based Unicode-character start and excerpt length. Search is literal over ID/title metadata (session start is its title); twenty rows per page. More than 10,000 matches requires refining the query. CVE lists identify stored records without pre-validating every snapshot; preview validates the selected record before use. Active sessions, unfinished tasks and pending manual reviews are excluded/refused. Existing CVE lookup/feed tools remain the separate way to refresh external research.

An excerpt is at most 2,000 Unicode characters and 6,000 UTF-8 bytes, shortened without splitting a Unicode character. The preview shows the actual character range, full source-text character count and whether selection was shortened by a byte/source boundary. Only the selected excerpt is retained when saved. A source fingerprint includes the full selected record's relevant stored data, so edits outside the excerpt can still make the preview stale. Notebook revisions, CVE update/retrieval dates, CISA import metadata or completed-record labels appear separately. Stored dates/content are not a guarantee of freshness or correctness.

## Templates and required review

- **Quote selected record** asks what the selected stored excerpt records. The proposed answer is that excerpt; it does not infer causes, mitigations or other absent facts. For a topic without source text, the answer remains blank.
- **Exact-phrase cloze** replaces one literal, case-sensitive phrase with `⟦missing⟧` and uses that exact phrase as the answer. The phrase must occur exactly once in the selected excerpt and be at most 200 characters. No regex/executable expressions are evaluated. To inspect unfamiliar text first, preview the quote template, then explicitly discard/change source to choose the cloze phrase.
- **Explanation outline** proposes a question and leaves the answer blank for you to author and verify. Missing-answer flags describe the original proposal; editing the answer satisfies the form's nonempty requirement without claiming an automatic fact check.

Edit the proposed question, answer, explanation, tags and provenance links. **I reviewed and corrected…** must be checked before saving; editing any card field clears the confirmation. The server also requires explicit confirmation and a nonempty validated question/answer. Supplied text, completion records and user review are not independently verified facts, mastery measurements or rights clearance. Review context and permission before retaining third-party material in personal notes/cards. No publisher-news bulk/article draft path is enabled.

Source controls are locked while a preview exists. **Discard edited question and rebuild selected source** explicitly replaces edited fields only after a successful new preview, and clears review confirmation. A failed rebuild preserves edits. **Discard question draft and change source** returns to source selection. Leaving/closing the deck or reloading loses unsaved previews/edits; there is no autosave/localStorage or background draft storage. Deck switching is blocked while a preview exists; explicit close discards it. A save already committed before navigation is not undone.

## Save, provenance and later corrections

Saving reconstructs the source and proposal server-side, checks the preview fingerprint and validates the active deck revision. A changed/missing/ineligible source, changed template or changed/archived deck rejects the save while preserving the editor. Explicitly rebuild/review changed sources; explicitly reload the deck context to acknowledge its parent revision. Request IDs and hashes make exact retries idempotent, including after later source edits. Reusing an ID for changed contents fails. An existing manually created card cannot have a source receipt attached retroactively.

One transaction creates the card, its initial immutable content version and an immutable origin receipt. Failure rolls back all three. The receipt records engine `local-question-template-v1`, selection parameters, source identity/version/full-record fingerprint, selected excerpt, applicable notices, original proposal, initial reviewed card, preview token and server review timestamp. **Saving retains the selected excerpt and original proposal even if you remove their text from your reviewed answer.** Nothing is saved by preview alone. No review event, scheduled interval, training time or manual review completion is created.

Open a card's **History**, then **Original source receipt for this card** to inspect captured provenance. Later source/card edits, archive/restore and user corrections to card content preserve that initial receipt and all normal card versions. The receipt is historical context, not a claim that a later edited answer was supported by the initial source or that the source is unchanged now. Full original proposal/reviewed content are also available in the deck JSON export and backups. No origin edit/delete or automatic erasure is provided.

## Export and persistence

Deck JSON exports now use **`gapsound-cyberrecall-v2`**. They retain deck/card snapshots and add `draftOrigins` for source-derived cards, including captured CVE/CISA notices. Manual cards have no inferred origins. Previously downloaded v1 files are untouched; this app still provides no JSON import. Export is a private content-sharing format, not a substitute for full database backup/restore.

Exports retain GS-303's fixed immutable version watermark and keyset cursor. Origin attachment occurs only atomically at card creation, so later source/card edits do not change an earlier export's captured set. Pages contain **up to twenty cards**, fewer when source receipts consume the byte allowance. Both response and compact downloaded JSON stay within **512 KiB**. Download every returned page; starting again intentionally captures a new watermark. Unsaved previews are excluded. Source excerpts, original proposals, edited answers and old private references may remain in receipts even when current card text omits them. Keep exports/backups private and unencrypted.

Reviewed additive migration **0022** creates `recall_draft_origins` with a card foreign key and 65,536-byte receipt bound. A verified private backup at `data/backups/pre-question-origins-0022` preceded personal migration. Existing content, notebook/research/training data, saved review queues/schedules and briefings are not rewritten. No personal source drafts were created by tests. New checkouts/restores must run all migrations before startup.

| Boundary                   | Limit                                                                                                                                                |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source selection           | One source; ID 64 characters, topic/query 200; known kind/field/template only                                                                        |
| Metadata choices           | Twenty rows/page, at most 10,000 matches/500 pages                                                                                                   |
| Excerpt                    | Start at most 20,000 Unicode characters; requested length 1–2,000; at most 6,000 UTF-8 bytes                                                         |
| Stored source reads        | Guarded CVE JSON 1 MiB (existing SQL CVE bound also applies); note body 100,000 bytes/20,000 characters; CISA description/action 65,536/16,384 bytes |
| Projected source / preview | 16,000 / 32,768 serialized UTF-8 bytes; notices are not silently dropped to fit                                                                      |
| Origin receipt             | 65,536 serialized UTF-8 bytes; one immutable receipt per saved source-derived card                                                                   |
| Reviewed card              | Existing authoring text/tag/link/24,000-byte document, record and history caps                                                                       |
| Mutation body              | Existing 32 KiB/five-second streamed JSON boundary; no client-supplied source snapshot/proposal/engine/notices                                       |
| Export                     | Up to twenty cards with origins per page; 512 KiB compact JSON                                                                                       |

The API uses exact local Host/Origin/Fetch Metadata validation, strict Zod fields, parameterized SQL, safe error responses and no-store reads. Markdown stays inert, images are omitted and links are validated again when parsing saved receipts. Source-choice/title reads and output sizes are bounded. Publisher notices are preserved for the selected permitted public data; no license grant or publisher-news reuse approval is inferred.

## Verification

Service/component tests cover no-write/no-fetch previews, unique literal cloze, unknown answers, required renewed review, full-record change fences, exact retry receipts, existing-card rejection, transaction rollback, completed-training eligibility, malformed/missing/rejected sources, SQL/UTF-8 bounds, metadata pagination beyond 100 and byte-bounded frozen origin exports. Browser/HTTP tests cover preview/edit/stale-source/rebuild/review/save/history/export, captured notices, omitted unselected private text, 240px forced-color reflow/axe and local-origin/body boundaries. Actual process restart and backup/restored-app comparisons include note/CISA receipts, full notices, original/edited cards and version-2 exports. Final executed results are in HANDOFF.md. Native acceptance remains GS-308; Narrator stays off. GS-306 quizzes are implemented; GS-307 daily learning is implemented; GS-308 acceptance remains next, and Phase 2 live-AI gates remain deferred/open.
