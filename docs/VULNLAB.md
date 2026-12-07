# VulnLab — static review foundation (GS-502)

VulnLab is an implemented local static learning module, not an executable lab. Its first original beginner case, **Invoice access: authentication versus ownership**, supplies two fictional code excerpts, a data model, requirements and four authored-choice questions. It distinguishes a session check from invoice ownership, a scoped remediation, meaningful regression coverage and the limits of static evidence. No production vulnerability or exploitation claim is made.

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
