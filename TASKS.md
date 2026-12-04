# Prioritized backlog

| ID     | Description                                  | Priority | Dependencies          | Acceptance criteria                                                                                                                                                     | Status                                                                                                                                                                                          |
| ------ | -------------------------------------------- | -------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GS-001 | Foundation and first persisted workspace     | P0       | None                  | Local startup, migrations, brand shell, article ingestion/search/bookmarks, KEV search, tasks/sessions/notes/settings, trust-boundary tests, build and docs             | Completed; committed and pushed                                                                                                                                                                 |
| GS-002 | End-to-end and component regression coverage | P0       | GS-001                | Playwright critical workflows; RTL loading/error forms; test restart persistence and malicious content; browser accessibility/mobile review                             | Completed: 187 unit/component tests, 83 browser/HTTP cases, restart/restore, expanded-state accessibility and user-confirmed representative native N01/N02; final application hosted CI passed. |
| GS-003 | Ingestion hardening and provider contracts   | P0       | GS-001                | DNS resolution pinning/private-IP checks, atomic catalog import, deterministic provider failure/429 tests, retry-after/backoff, retention policy, verified source terms | Completed: engineering verified; user-approved D02 excludes publisher news from new briefings and preserves history. Broader rights remain outside local Phase 1 scope                          |
| GS-004 | Complete intelligence discovery              | P1       | GS-001                | Pagination, date filters, related CVEs, user watchlists and feed-specific normalization                                                                                 | Completed: paging, UTC filters, CVE mentions, watchlists and bounded feed normalization verified                                                                                                |
| GS-005 | Complete deterministic daily briefing        | P1       | GS-004                | Persist/archive/regenerate, freshness-aware recent news and KEV selection, linked investigation/topic/quiz/objectives/reviews                                           | Completed with approved scope adjustment: version-3 snapshots exclude publisher news; KEV, source freshness, learning, objectives/reviews and history remain                                    |
| GS-006 | Expand basic vulnerability research          | P1       | GS-003                | Verified CVE Program or NVD lookup, severity/vendor filters, saved vulnerabilities, unknown-data handling                                                               | Completed: authoritative CVE Program lookup, severity/vendor filters, local saves, unknown/failure handling and pagination verified                                                             |
| GS-007 | Complete training and notebook workflows     | P1       | GS-001                | Session recovery/day rollover, configurable objectives, note editing, tag organization, export pagination and safe Markdown renderer                                    | Completed: scheduled reviews, session recovery/day rollover, notebook workflows and configurable ordered objective plans with explicit daily application verified                               |
| GS-008 | Phase 1 release acceptance                   | P0       | GS-002 through GS-007 | Full critical workflow tests, security/accessibility review, backup/restore test, secret scanning and dependency review                                                 | Completed: N01/N02, D01/D02 and final security/workflow/backup review reconciled; hosted CI passed for dfda524; Phase 1 closed at the user’s request. See docs/PHASE_1_ACCEPTANCE.md.           |

Phase 1 is closed. The user authorized Phase 2 updates 1–8 on December 1. See [docs/PHASE_2_ROADMAP.md](docs/PHASE_2_ROADMAP.md) for GS-201–GS-208, dependencies and acceptance criteria. GS-201 technology watchlists and stored CVE monitoring is complete. GS-202 EPSS enrichment is complete; GS-203 transparent prioritization is complete; GS-204 ATT&CK catalog is complete; GS-205 optional AI foundation is complete with live execution disabled; GS-206 local/mocked ThreatLens slice is implemented; live analysis and model-result persistence remain unconfigured; GS-207 local/mocked briefing analysis is implemented; live generation remains unavailable; GS-208 review is complete for the implemented local/mocked scope; full Phase 2 remains open for live-AI gates. Live AI requests, paid services and outbound data scope still require their specific decisions.

## Phase 2 backlog

December 2 continuation: Update 1's [decision record](docs/LIVE_AI_DECISION.md) is complete: the user chose to keep live AI disabled and expressed a public-CVE/CISA-only preference for future reconsideration. No provider/spending or transmission is approved. Updates 2–5 in the [continuation roadmap](docs/NEXT_SESSION_ROADMAP.md) are deferred. The user authorized planning local Academy/CyberRecall next; the subsequent no-cost proceed instruction authorized GS-301. Full Phase 2 remains open.

## Phase 3 — local learning platform

The user authorized the [local learning-platform plan](docs/PHASE_3_ROADMAP.md) on December 2. The user authorized GS-301 through GS-308 as separate implementation updates under the standing no-cost constraint. GS-301–GS-307 are implemented and verified; GS-308 acceptance is complete for the approved local roadmap. See docs/PHASE_3_ACCEPTANCE.md. Phase 2's deferred live-AI gates remain tracked separately.

| ID     | Planned update                                             | Status                                                                                                                                                        |
| ------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GS-301 | Academy topic and lab tracker                              | Completed: local manual tracker/history; migration/backup, 296 tests and 114 browser cases verified; see docs/ACADEMY.md                                      |
| GS-302 | Academy attempts, notes and study connections              | Completed: bounded attempts, versioned journals, explicit notebook/session/review links; migration 0019 and restart/restore verified                          |
| GS-303 | CyberRecall decks and flashcard authoring                  | Completed: local authoring/history/archive and frozen paginated exports; see docs/CYBERRECALL.md                                                              |
| GS-304 | Adaptive spaced repetition and recoverable review sessions | Completed: pinned policy, saved queues, auditable corrections and UTC/resource fences; see docs/RECALL_REVIEW.md                                              |
| GS-305 | Deterministic source-to-question drafts                    | Completed: explicit local templates, reviewed saves, immutable origins and export v2; see docs/QUESTION_DRAFTS.md                                             |
| GS-306 | Scenario quizzes, feedback and attempt history             | Completed: frozen authored keys, written self-assessment, saved drafts and immutable attempts; see docs/SCENARIO_QUIZZES.md                                   |
| GS-307 | Daily learning integration and measured analytics          | Completed: read-only learning queues, measured analytics and count-only briefing v4; see docs/DAILY_LEARNING.md                                               |
| GS-308 | Learning-platform acceptance                               | Completed: 350 tests, 134 browser checks, restart/restore, user-reported native acceptance and exact implementation CI passed; see docs/PHASE_3_ACCEPTANCE.md |

## Phase 4 — local defensive tools

The user requested the [eight-update roadmap](docs/PHASE_4_ROADMAP.md), then explicitly authorized GS-401 and then GS-402, GS-403, GS-404, GS-405, GS-406 and GS-407. All eight are completed within their documented local scope. GS-408 includes corrected screenshot-driven layouts, user-confirmed representative native checks/settings restoration and successful exact final-runtime CI. No later slice, live AI, paid service, real infrastructure connection or executable lab is authorized.

| ID     | Update                                          | Status                                                                                                                                                                     |
| ------ | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GS-401 | SOC foundation and first beginner investigation | Completed: frozen original scenario/evidence, saved answers, deterministic final assessment and case history; see docs/SOC_SIMULATOR.md                                    |
| GS-402 | Searchable synthetic security logs              | Completed: six typed formats, immutable captures, literal filters, UTC/local timeline and paginated read-only results; see docs/SOC_LOGS.md                                |
| GS-403 | Investigation workspace and reports             | Completed: versioned journals, selected evidence/timelines, reviewed immutable reports and private JSON; see docs/SOC_INVESTIGATIONS.md                                    |
| GS-404 | Scenario progression and feedback               | Completed: intermediate/advanced original cases, retained progressive hints, exact-version attempt counts and evidence-linked explanations; see docs/SOC_PROGRESSION.md    |
| GS-405 | PhishGuard local analysis                       | Completed: temporary sanitized text/header heuristics, defanged URL evidence and explicit unverified authentication/unknowns; see docs/PHISHGUARD.md                       |
| GS-406 | PhishGuard history and reports                  | Completed: user-selected explicit retention, exact-content previews, immutable saved analyses/reports and bounded private JSON; see docs/PHISHGUARD_HISTORY.md             |
| GS-407 | Training and learning connections               | Completed: reviewed metadata-only source provenance, authored notebook/concept/card copies, atomic receipts and no duplicated grading/time; see docs/DEFENSIVE_LEARNING.md |
| GS-408 | Defensive-tools acceptance                      | Completed December 4: release/security/recovery checks, corrected layouts, user-reported native N41/N42 and exact runtime CI passed; see docs/PHASE_4_ACCEPTANCE.md        |

## Phase 2 implementation record

| ID     | Update                                          | Status                                                                                                                                                                                      |
| ------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GS-201 | Technology watchlists and stored CVE monitoring | Completed December 1: migration/backup, 196 unit tests, 85 browser/HTTP cases, typecheck/lint/build, audit and secret scan verified; commit/push tracked in handoff                         |
| GS-202 | FIRST EPSS enrichment                           | Completed December 1: FIRST contract/notice review, verified backup/migration 0013, cache/lease/backoff, 221 unit tests and 86 browser/HTTP cases; no automatic polling                     |
| GS-203 | Transparent vulnerability prioritization        | Completed December 1: policy v1, bounded global sort, revision-checked private assessments; 242 unit/component tests, 87 browser/HTTP cases covered, backup/migration verified              |
| GS-204 | MITRE ATT&CK reference catalog                  | Completed December 1: pinned Enterprise 20.1 import/catalog, confirmed CVE/note links, license/provenance, backup/migration; 254 unit tests and all 95 browser/HTTP cases passed            |
| GS-205 | Optional AI service foundation                  | Completed December 1: disabled live gate, fixed local diagnostic, revisioned policy/accounting, bounded execution; 272 unit tests and 96 browser/HTTP cases passed; live decisions separate |
| GS-206 | ThreatLens structured analysis and follow-up    | Local/mocked slice implemented: worksheet/history/export and full mocked contract; live analysis and model-result persistence remain unconfigured                                           |
| GS-207 | Optional AI-enhanced daily briefings            | Local/mocked slice implemented: temporary preview/checklist and full mocked contract; publisher news excluded; live generation remains unavailable                                          |
| GS-208 | Phase 2 acceptance                              | Review complete for local/mocked scope; user-operated native checks passed; live-AI gates remain open. See docs/PHASE_2_ACCEPTANCE.md.                                                      |

CI repair: fix Settings cleanup state loss under delayed initial preferences; upgrade and SHA-pin official Node 24 actions; preserve failed browser diagnostics. Completed with deterministic regression coverage and successful hosted verification (run 45652241919; zero annotations). See HANDOFF.md.

Dependency maintenance: upgraded unsupported ESLint 9.39.5 to pinned 10.16.0 with lint-rule integration probes and zero-warning lint enforcement. Upstream React/import/JSX plugin peer ranges still exclude 10; clean npm ci succeeds with warnings and npm ls reports the mismatch. Track metadata compatibility; see docs/TOOLING.md.

Current acceptance source of truth: [docs/PHASE_1_ACCEPTANCE.md](docs/PHASE_1_ACCEPTANCE.md). Completed core features do not imply acceptance, public-use permission or approval to begin Phase 2.

Current Phase 2 review: [acceptance evidence and remaining gates](docs/PHASE_2_ACCEPTANCE.md). Next session: [December 2 roadmap](docs/NEXT_SESSION_ROADMAP.md).

## Phase 5 — planned local static learning updates

The user requested this roadmap after Phase 4 acceptance, including disclosure-arrow styling in the next update. [Detailed sequence and acceptance checks](docs/PHASE_5_ROADMAP.md). Planning is approved; no implementation has begun. Each update requires the user's proceed instruction. Live AI and executable labs remain deferred and unapproved.

| ID     | Planned update                               | Status        |
| ------ | -------------------------------------------- | ------------- |
| GS-501 | Disclosure visibility and interaction polish | Planned; next |
| GS-502 | VulnLab static foundation                    | Planned       |
| GS-503 | Secure coding exercise library               | Planned       |
| GS-504 | VulnLab findings and remediation notebook    | Planned       |
| GS-505 | LLM Sentinel static foundation               | Planned       |
| GS-506 | Evidence-based AI security evaluations       | Planned       |
| GS-507 | Learning connections and measured progress   | Planned       |
| GS-508 | Phase 5 release acceptance                   | Planned       |
