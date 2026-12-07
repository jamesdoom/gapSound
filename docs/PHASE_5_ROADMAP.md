# Phase 5 — application and AI security learning roadmap

Planned December 4, 2026 after scoped local Phase 4 acceptance. The user requested a next-update roadmap with disclosure-arrow styling included. The roadmap request authorized planning only. The user subsequently authorized GS-501 through GS-507 on December 7; later implementation updates start only when requested. Phase 2 live AI remains disabled/deferred/open. All proposed implementation slices below are local and require no paid service or model calls.

## Update sequence

| Update | Slice                                        | Result and acceptance                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------ | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GS-501 | Disclosure visibility and interaction polish | Style native details/summary controls consistently across the app: padded whole-label hit area, subtle border/background, larger visible marker, clear open/closed state, hover and keyboard-focus cues. Preserve native Enter/Space behavior, accessible names, focus order and expansion state. Check long labels, nested disclosures, narrow screens, forced colors and existing forms; do not turn every content section into a disclosure.  |
| GS-502 | VulnLab static foundation                    | One complete original beginner secure-code review: packaged inert code snippets, evidence, objectives, explicit saved answers, resume/history and versioned authored feedback. Keep unfinished answer keys server-side. Document isolation trust boundaries and the future execution gate; no code runner, shell, container or vulnerable server. Preserve existing data with reviewed additive migrations and a verified backup if needed.      |
| GS-503 | Secure coding exercise library               | Expand original static cases covering input validation, parameterized queries, access control, output encoding and secret handling. Add bounded hints and evidence-linked explanations for distractors and remediation choices. Retain frozen case/key versions; deterministic checks evaluate authored choices, while written reasoning remains self-assessed. No exploit execution or external target.                                         |
| GS-504 | VulnLab findings and remediation notebook    | Explicitly saved findings, affected snippet/line references, proposed remediation, unknowns and a reviewed private report/export. Use revision fences and recoverable drafts. Clearly distinguish authored feedback from the user's proposed fix; a saved patch is inert text and is never applied or run. Document private backup/export retention before persistence; resolve any new retention-policy choice before implementing it.          |
| GS-505 | LLM Sentinel static foundation               | Original packaged AI-security case studies: fictional prompts, retrieved text, fixed sample responses and declared trust boundaries. Start with prompt injection and sensitive-data disclosure. One recoverable local review flow with frozen evidence and explicit saves. Every response is labeled as an authored example; no live model, provider credential, URL fetch or automated attack.                                                  |
| GS-506 | Evidence-based AI security evaluations       | Versioned authored rubrics for instruction/data separation, tool authorization, output handling and data exposure. Users annotate fixed evidence, compare sample outcomes and record mitigations/unknowns. Separate authored-key checks from self-assessment; do not present these exercises as measured protection of a real model. Include reproducible explanations and bounded progression/hints.                                            |
| GS-507 | Learning connections and measured progress   | Reuse explicit reviewed metadata-only links to notebook notes, concept reviews and CyberRecall cards for both modules. Add read-only counts and clear denominators to learning/analytics. Do not auto-copy sensitive case text, infer mastery, change existing schedules or duplicate training minutes. Source/version changes remain visible and study content stays manually authored.                                                         |
| GS-508 | Phase 5 release acceptance                   | Verify complete restart and backup/restore continuation, frozen cases/results/reports, stale-tab handling, input/privacy/resource boundaries, inert rendering, secret/dependency review and exact implementation CI. Check disclosures and new flows with automated accessibility plus representative native speech/zoom/contrast, with permission when needed and explicit settings restoration. Close only the implemented static/local scope. |

## Delivery rules

Each implementation update is a complete vertical slice with relevant meaningful tests, typecheck, strict lint, production build, updated backlog/handoff and a commit/push. Use controlled synthetic fixtures; personal data and the user's development process remain preserved. New schema changes need reviewed migrations and a verified private backup. New retained content must have a clear local retention/export policy; existing unencrypted backups are not secure erasure.

GS-501 is first because the user identified disclosure arrows as difficult to recognize. Keep native details/summary semantics rather than replacing them with custom clickable divs. Add geometry/interaction/reflow checks that verify usable target size, visible keyboard focus and unchanged content access in normal and Windows contrast palettes. Native checks remain separate from browser emulation.

## Explicitly deferred

Running code, installing sandbox/container infrastructure, starting vulnerable targets, uploading real logs/mail/files, testing external systems, connecting live models, purchasing services and public deployment are outside this roadmap's implementation scope. The isolated-lab architecture is documented as a future design, not delivered execution. Any later execution or live integration requires a separate concrete proposal and approval. No account funding or automatic spending is planned.

Phase 4 remains completed under its [acceptance record](PHASE_4_ACCEPTANCE.md). This roadmap does not close the deferred [Phase 2 live-AI gates](PHASE_2_ACCEPTANCE.md), authorize Phase 6 or broaden the local single-user trust boundary.

## GS-501 implementation record

Completed December 7: shared CSS preserves native details/summary markers, semantic names and keyboard toggling while adding padded bordered rows, larger markers, hover/open cues and visible focus. Existing disclosures and content remain in place; no custom expand handler or new component is introduced. Verification and limitations are recorded in HANDOFF.md and [accessibility notes](ACCESSIBILITY.md).

GS-501 local verification passed: 420 unit/component tests, all 177 browser/HTTP cases, typecheck, strict lint, production build, redacted secret scan and documentation checks. The nine disclosure regressions archive their own synthetic quiz fixtures; an initial shared-fixture collision was corrected without changing product behavior or weakening assertions. No fresh native speech/theme certification or new hosted CI result is claimed. GS-502 was subsequently authorized and completed as recorded below.

## GS-502 implementation record

Completed December 7: [VulnLab static foundation](VULNLAB.md), one original invoice-ownership review with frozen evidence/key, explicit saved answers, recovery/history and authored feedback. Future isolation is a documented design only; no executable lab or provider is added. Detailed verification is in HANDOFF.md.

GS-502 final local checks passed: 429 unit/component tests, 179 browser/HTTP cases, production build, strict lint, standalone typecheck, redacted secret scan and documentation checks. A verified private backup preceded additive migration 0030; actual restart/restored-app continuation passed. GS-503 was subsequently authorized and completed as recorded below.

## GS-503 implementation record

Completed December 7: [the static library](VULNLAB.md) now covers all five planned topics in six packaged versions, retaining the original foundation v1 unchanged. New versions have three bounded evidence-linked hints, all-option feedback and independent per-version attempt counts. Saved case/hint recovery and explicit limits remain local; execution, models and paid services are unchanged/unavailable. Verification is in HANDOFF.md.

GS-503 final local verification passed: all 435 unit/component tests and 181 browser/HTTP cases, production build, strict lint, standalone typecheck, secret scan and documentation checks. Foundation v1 bytes are unchanged; genuine old-case migration and production restart/restored hint retention passed. Native release acceptance remains GS-508. GS-504 was subsequently authorized and completed December 7.

## GS-504 implementation record

Completed December 7: [private VulnLab findings and remediation](VULNLAB.md) with explicit saved/versioned notes, frozen snippet/line references, saved-only report previews, renewed exact review and immutable private JSON reports. Existing explicit-save unencrypted backup retention is reused; no automatic source/key/score copying, code execution or provider is added. Verification is in HANDOFF.md.

## GS-505 implementation record

Completed December 7: [LLM Sentinel static foundation](LLM_SENTINEL.md), two original fictional cases with labeled trust boundaries and authored example responses. Explicit retained selections, frozen feedback, independent case history and bounded retries/revisions reuse the existing private unencrypted backup policy. No live model, provider, URL fetch or execution. GS-506 remains planned.

Final GS-505 local checks passed: 457 unit/component tests across 84 files, 192 browser/HTTP cases, production build, strict lint, standalone typecheck, redacted secret scan and documentation checks. Actual restart/restore and uncertain committed start/save/submit recovery passed. Native release acceptance remains GS-508; no new hosted CI result is claimed. GS-506 remains planned until requested.

## GS-506 implementation record

Completed December 7: original comparative rubric versions and an intermediate tool/output case, four evidence-linked rubric areas, private explicit immutable self-assessment/annotation versions and three ordered hints. Foundation v1 cases remain unchanged. Written self-reports are separate from authored-choice grades; no real model protection is measured. Retention, limits and boundaries are documented in LLM_SENTINEL.md. GS-507 remains planned.

Final GS-506 local verification passed: all 466 unit/component tests across 86 files and all 194 browser/HTTP cases, production build, strict lint, standalone typecheck, redacted secret scan and documentation checks. Both original foundation hashes are unchanged; actual restart/restored-backup evaluation/hint continuation passed. Native acceptance remains GS-508 and no fresh hosted CI result is claimed. GS-507 remains planned until requested.

## GS-507 implementation record

Completed December 7: reuse reviewed metadata-only learning connections for five saved VulnLab/Sentinel source types, with validated source fingerprints/current-source status and manually authored notebook/concept/card content. Read-only activity counts separate completed authored-key scores, latest written self-reports and record/connection counts. Retention follows the existing private explicit-save policy. No body/key/score copying, grading, schedule mutation, inferred minutes or live provider is added. GS-508 remains planned.

Final GS-507 local verification passed: 470 unit/component tests across 87 files, all 195 browser/HTTP cases, final production build, strict lint, standalone typecheck, redacted secret scan and documentation checks. Old ledger rows/receipts and sequence order were preserved by migration; actual restart/restore continued new copies with unchanged frozen provenance. Native and exact release CI acceptance remain GS-508; no new native or hosted CI pass is claimed. GS-508 remains planned until requested.
