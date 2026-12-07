# VulnLab — static review foundation (GS-502)

VulnLab is an implemented local static learning module, not an executable lab. GS-503 adds six packaged versions across the five planned topics, with the original foundation retained. Its first original beginner case, **Invoice access: authentication versus ownership**, supplies two fictional code excerpts, a data model, requirements and four authored-choice questions. It distinguishes a session check from invoice ownership, a scoped remediation, meaningful regression coverage and the limits of static evidence. No production vulnerability or exploitation claim is made.

## Use and recovery

1. Open **VulnLab** in the main navigation. Read the retention notice, objectives and scope, then explicitly start the packaged version.
2. Review the source-labeled, line-numbered code as inert text and select answers. **Save VulnLab answers** keeps partial progress. Merely changing a selection does not save it.
3. Reload or restart the app to resume the one active VulnLab case. It is separate from the active SOC case and card/quiz sessions.
4. A stale save fails without replacing local selections. Reload loads current metadata; explicitly **Discard local selections and use loaded saved VulnLab progress** before adopting that state. Save before navigating to history/another screen; changing case identity or leaving discards unsaved selections.
5. Final submission requires every answer. It freezes the chosen answers and exposes the authored key, explanations and supporting evidence links. The count describes these four choices, not written reasoning, mastery or application security.
6. End without grading retains the last saved choices, not unsaved edits, and does not reveal keys. Completed/ended cases remain inspectable in paginated history. A new attempt never changes old results.

Starting explicitly stores an entire original scenario snapshot, including its private authored key. Partial saves replace the current saved selections; this foundation does not retain a version-by-version answer journal. Completed/ended attempts and action-retry metadata are retained locally, included in unencrypted database backups and have no automatic deletion or secure erasure. No standalone JSON export is added in GS-502; private reports/notes are planned for GS-504. No training session, time, review grade or schedule is created.

## Frozen cases and bounds

Policy `vulnlab-static-v1` and the packaged scenario version are captured at start. Reads and grading use that snapshot, never a later catalog replacement. A SHA-256 digest detects accidental snapshot changes; this is not encryption, a signature or protection against an attacker who controls the database. Completed results are validated against the frozen authored answers on reads. Invalid data fails explicitly and is not silently rewritten.

`/api/vulnlab` is a local/no-store GET and strict JSON POST under existing Host/Origin/Fetch Metadata and 32 KiB body/deadline guards. Inputs are known scenario/version, UUID action/case identities, revisions and bounded choice IDs, never executable code, URLs or client-supplied scores. SQL is parameterized. Scenario/key projections stay server-side until completion; client components import service types only. Displayed code/text is React-escaped; no eval, dynamic import, HTML rendering, URL fetch or shell path is exposed.

One active case, 200 retained cases, 20 rows per history page, ten pages, eight answers, 32 KiB snapshots, 2 KiB saved selections, 16 KiB results, 64 KiB responses and 10,000 action receipts bound resources. New starts and draft saves stop at the 9,800-action reserve boundary; draft saves also stop at revision 90, retaining room to submit/end. Exact request receipts canonicalize answer-key order and transactionally bind writes to retries. Revision checks reject stale updates; failed receipt writes roll back the case change. Final results cannot be edited.

Migration **0030** adds only `vulnlab_cases` and `vulnlab_actions`, with JSON/byte/status/revision constraints, foreign keys and a one-active-case unique index. No backfill, old-record rewrite or dependency is added. A verified private backup `data/backups/pre-vulnlab-0030` preceded the local migration. Other checkouts should run `npm run db:migrate` before using the new module.

## Future isolation design — not implemented

The present boundary is browser → fixed local API → inert packaged text/local database. There is no interpreter, container, shell bridge, writable source path, live target or provider. User selections can only save known choices or request deterministic grading.

Any future executable lab must be a separate approved design: an isolated disposable runtime, explicit resource/time limits, denied network and host-secret access, no user-workspace mounts, narrowly defined input/output and teardown/recovery checks. A hidden endpoint, command field or feature flag must not enable execution in this implementation. No such runtime is installed or delivered by GS-502. Running code, installing isolation infrastructure, live AI and external attacks remain unapproved.

## Verification and remaining work

Service/component tests cover projection privacy, frozen grading, exact retries, stale input, invalid references, atomic rollback, corrupt data, capacity/completion headroom, history paging, literal code rendering and preserved editor drafts. Browser tests cover the complete save/reload/stale/submit/history flow, HTTP bounds and local-origin rejection, three-width/three-palette axe/reflow, and an actual production restart plus restored-backup continuation. Native speech/zoom/Windows-theme acceptance for Phase 5 remains GS-508; browser emulation is not native certification.

GS-503's expanded exercise library, GS-504's findings/reports and GS-507's learning/analytics connections remain planned. See [the Phase 5 roadmap](PHASE_5_ROADMAP.md).

Final GS-502 local verification: all 429 unit/component tests and 179 browser/HTTP cases passed, including actual restart/restored-app continuation. Build, strict lint, standalone typecheck, redacted secret scanning, browser-chunk authored-answer probes and documentation checks passed. No fresh native or new hosted CI pass is claimed.

## GS-503 exercise library and retained hints

| Packaged case                                    | Version | Difficulty          | Hints                              |
| ------------------------------------------------ | ------- | ------------------- | ---------------------------------- |
| Invoice access: authentication versus ownership  | 1       | Beginner foundation | None; original bytes/key unchanged |
| Invoice access: scoped ownership review          | 2       | Beginner            | Three                              |
| Quantity validation: types and bounds            | 1       | Beginner            | Three                              |
| Product lookup: query text versus bound values   | 1       | Intermediate        | Three                              |
| Comment output: encode for the HTML text context | 1       | Intermediate        | Three                              |
| Diagnostic logging: minimize sensitive context   | 1       | Advanced            | Three                              |

All cases are original authored static examples. They cover accepted/rejected type and range boundaries, fixed SQL query text with bound values, trusted account ownership, context-specific HTML text encoding and minimal diagnostic logging. Each has four authored-choice questions with explanations for every option, source references and explicit unknowns about actual deployment or impact. No code, query, payload, real credential or browser exploit is run. Wrong choices have reproducible feedback; the result is not an assessment of written reasoning or real application protection.

Suggested progression is guidance only. All versions remain available without score locks. Catalog counts are per scenario/version and distinguish completed from ended attempts; they do not infer mastery, unassisted performance, time or adaptive review grades. The selected saved case is shown above the growing catalog. Objectives use native disclosures and the selected-case heading receives focus when case identity changes.

Use **Reveal next VulnLab hint** explicitly. Only the next of three hints can be revealed. Each is tied to source evidence; unrevealed text stays server-side. The third reveal moves focus to the hints heading when its button is removed. Reveals are independent of answer revisions and do not save, discard or grade local selections. Uncertain retries use the same action identity; a committed reveal cannot duplicate its tier. Reloading/returning preserves revealed hints through restart and backup/restore. Completed/ended cases retain prior reveals but cannot reveal new hints. Exact retries of previously committed reveals remain safe.

Hint use is retained as part of the same private local case policy, in unencrypted backups with no automatic deletion. Reveals store their tier/action receipt and UTC timestamp; text and source references come from that case's frozen snapshot, not a replacement catalog. Hints do not change authored-key scoring and do not represent an unassisted score. The legacy v1 snapshot is not retrofitted with v2 hints; its canonical SHA-256 remains `0b01d0362ec4ee92b6d6974bde1c78d2b6f2a80fe5339280d4bb579efdf066fe`.

Migration **0031** adds only `vulnlab_hint_reveals`, foreign keys, tier/identity checks and unique case/tier receipts. It does not rewrite or backfill old snapshots, answers, results or reveals. A verified private `data/backups/pre-vulnlab-hints-0031` checkpoint preceded the local migration. Other checkouts should migrate before using hints. `/api/vulnlab/hints` is strict local/no-store JSON POST under existing origin/body guards, accepting a UUID action/case, captured scenario version and tier only. At most three rows per retained case (600 at the existing 200-case bound) are possible. Skip/stale/duplicate-content requests fail explicitly and leave saved answers unchanged.

Verification includes every distractor in every packaged version, exact original hash, hidden keys/unrevealed text, frozen source references, independent revision/retry behavior, corrupted sequence/rollback checks, genuine pre-0031 upgrade preservation, real interrupted committed browser responses, all topic flows, reflow/axe and production restart/restored-backup hint continuation. Native Phase 5 acceptance remains GS-508. Findings/report authoring remains GS-504; execution and live AI remain unapproved.

Final GS-503 local checks passed: 435 unit/component tests, all 181 browser/HTTP cases, production build, strict lint, standalone typecheck, secret scanning and documentation checks. Browser probes confirmed final-hint heading focus and committed-response retry recovery. No new native speech/theme or hosted CI pass is claimed.

## GS-504 findings and remediation notebook — completed December 7

Open **Findings and remediation notebook** beneath the frozen evidence and hints. Record private notes, findings, proposed remediation and remaining unknowns. Proposed remediation is inert text: it is never applied, imported, executed or sent to a provider. Limited Markdown is available only when inspecting notes/findings/unknowns; raw HTML and remote images remain blocked by the existing safe renderer.

Use **Add VulnLab code reference** to select a frozen code snippet and an inclusive excerpt-relative start/end line range. Changing snippets resets the range to line 1. Reference notes are your annotations. Saves reconstruct excerpts server-side from the case snapshot, rejecting missing/non-code sources, foreign ranges and client-supplied replacement source text. Removing a local reference changes the draft only; previous saved versions retain it.

### Retention and review policy

This reuses the existing explicit-save private case/journal policy. Reads, typing and report previews do not save notebook content. **Save VulnLab notebook** retains a complete immutable notebook revision, including notes, proposed fix text, annotations and selected excerpts. Earlier text edited out and references removed from later revisions remain in history and unencrypted local database backups. There is no automatic deletion or secure erasure. Save before leaving, reloading the page or changing cases; unsaved drafts are not recoverable after navigation. Collapsing the disclosure preserves its mounted local draft.

Reloading context does not silently replace local edits. Stale writes fail without changing saved work. Explicitly discard the draft to use saved notes, or choose **Keep draft and use loaded notebook context** to retain the entire local draft against the loaded revision. That is an explicit replacement proposal, not an automatic merge; older saved notes remain inspectable. Case answer/status changes require a notebook save against the new context before report review. Hint reveals do not change that answer revision. Notebook operations do not alter cases, hints, authored grades, training sessions or schedules.

Reports capture only a reviewed saved notebook and its selected code excerpts. They exclude automatic copies of whole cases, authored keys, hints and scores; your manually entered notes may themselves quote private material. Report preview reconstructs content from the saved notebook, and saving requires its exact preview token plus explicit review. Title, notebook or case changes invalidate the preview. Unsaved editor text is never substituted for saved content by a report request. Saved reports are immutable; later edits, answers and context changes do not rewrite them.

Inspect a saved report and select **Download private VulnLab JSON report** for a bounded unencrypted local JSON attachment with a validated UUID filename. The editor first fetches bounded JSON and validates its identity before creating a local download; errors stay in the editor and preserve dirty text. This is an explicit export of that report, not a bulk notebook export or an upload. Keep backups and downloaded reports private. Exporting or changing future notes does not erase previous files/history. History inspection is read-only and does not replace the editor draft.

### Storage and trust boundaries

Migration **0032** is additive: notebook current state, immutable versions, reports and exact action receipts, with foreign keys, hashes, JSON/byte/revision checks and no backfill or old-case rewrite. A verified private `data/backups/pre-vulnlab-notebooks-0032` backup preceded successful local migration. Other checkouts must run `npm run db:migrate` before using the notebook. No new dependency, provider, file-upload facility, authentication system or executable lab is added.

`/api/vulnlab/notebook` uses the existing local Host/Origin/Fetch Metadata and bounded 32 KiB JSON/deadline guards. Queries reject unknown/duplicate fields and cross-case report/version identities. Parameterized reads and atomic writes enforce notebook and case revisions, frozen-source tokens, exact action retries and renewed report review. Source excerpts and report payloads are reconstructed server-side. SHA-256 checks detect accidental stored changes; they are integrity checks, not encryption, signatures or authorization against someone who controls the database.

Each document allows notes/remediation of 4,000 characters each, findings/unknowns of 2,000 each and ten annotated references. Referenced lines are 1–400 and must actually exist in that case's code. A combined 20,000-byte document limit and 32 KiB stored notebook bound also apply. Reports are bounded to 48 KiB; base/inspection/export responses to 64 KiB. Oversized content fails without truncation or partial persistence. There are at most 50 versions per case/1,000 total, 20 reports per case/500 total and 1,500 write receipts. Ten metadata rows are returned per page, with at most five version pages and two report pages per case. Capacity errors retain existing records.

Notebook/report data is separate from authored assessment and the Research Notebook module. Cross-module learning connections remain GS-507; native release acceptance remains GS-508. GS-504 does not enable execution or live AI.

Final GS-504 local verification passed: 446 unit/component tests across 81 files, all 183 browser/HTTP cases, production build, strict lint, standalone typecheck, redacted secret scanning and documentation checks. Production restart and restored-backup continuation retain notebooks and frozen reports; failed downloads preserve dirty drafts. Automated normal/forced-color reflow and axe checks passed and the final synthetic editor render was inspected. Fresh native speech/zoom/contrast acceptance remains GS-508; no new hosted CI result is claimed. GS-505 remains planned until requested.
