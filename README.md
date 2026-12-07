# GAPSOUND

[Phase 3 acceptance](docs/PHASE_3_ACCEPTANCE.md) is complete for the approved local roadmap: automated checks, user-reported representative native checks and exact implementation CI passed. Phase 2 live AI remains deferred/open.

[Daily learning and Analytics](docs/DAILY_LEARNING.md) now show current queues, recorded ratings/attempts, frozen-tag observations and completed seven-day study time. New version-4 briefings retain learning counts; earlier snapshots are preserved.

**Know the threat. Protect the gap.**

A local cybersecurity intelligence and training workspace. The name reflects defensive discipline: understand threats, account for responsibilities and close vulnerabilities. Phase 1 is complete within the [local-MVP acceptance scope](docs/PHASE_1_ACCEPTANCE.md). Phase 2 is underway: technology watchlists/stored CVE review, on-demand FIRST EPSS enrichment, transparent review priorities and a MITRE ATT&CK® reference catalog are implemented. See TASKS.md.

## Available now

- [SOC Simulator](docs/SOC_SIMULATOR.md) provides one original beginner investigation, saved answers, frozen scenario versions, deterministic feedback and case history. [Captured log search](docs/SOC_LOGS.md) adds a separate multi-source scenario with filters and UTC/local timelines. [Versioned investigation journals and private reports](docs/SOC_INVESTIGATIONS.md) add selected evidence, analyst timelines and reviewed JSON downloads. [Scenario progression](docs/SOC_PROGRESSION.md) adds original intermediate/advanced cases, retained hints and evidence-linked explanations.
- [PhishGuard](docs/PHISHGUARD.md) reviews explicitly submitted sanitized email text/headers locally, with explainable indicators, defanged URL evidence and clear unknowns. Analysis stays temporary unless explicitly previewed and saved. [Private history/reports](docs/PHISHGUARD_HISTORY.md) retain reviewed sanitized source and frozen results locally, with JSON export and no automatic deletion.
- [Learning connections](docs/DEFENSIVE_LEARNING.md) explicitly connect saved SOC/PhishGuard work to authored notebook notes, pending concept reviews and CyberRecall cards, with reviewed metadata provenance and no automatic grades or training minutes.

- Web Security Academy offers manual lab/topic tracking, revision history, archive/restore, personal study journals, immutable attempts, explicit notebook/completed-session links and concept reviews. Twelve official topic references are packaged; there is no account sync or lab runner. [Behavior and limits](docs/ACADEMY.md).

CyberRecall supports manual decks/cards, content history, archive/restore and private paginated JSON export. [Authoring limits](docs/CYBERRECALL.md). Its [spaced-repetition policy](docs/RECALL_REVIEW.md) adds recoverable review queues, self-ratings and auditable corrections. [Local source-to-question drafts](docs/QUESTION_DRAFTS.md) provide editable quote/cloze/outline templates with required review and frozen source receipts. [Scenario quizzes](docs/SCENARIO_QUIZZES.md) add frozen authored keys, written self-assessment and recoverable attempts.

Live AI remains disabled to avoid costs for now and can be revisited after the project is established. The [local Academy/CyberRecall roadmap](docs/PHASE_3_ROADMAP.md) is accepted. The [defensive-tools roadmap](docs/PHASE_4_ROADMAP.md) now begins with GS-401; later slices remain planned.

Phase 2's local/mocked acceptance review and representative user-operated native checks are recorded in [the acceptance matrix](docs/PHASE_2_ACCEPTANCE.md). Full Phase 2 remains open for live-AI work; see [the next-session roadmap](docs/NEXT_SESSION_ROADMAP.md).

- Saved briefings include an optional explicit preview and temporary local review checklist. Private study text is opt-in; publisher news is excluded even from legacy analysis projections. The structured AI contract is mock-tested, while live generation remains unavailable. See [optional briefing analysis](docs/BRIEFING_ANALYSIS.md).

- Command Center daily briefings are saved snapshots with generation, regeneration, archiving and history. New briefings include KEV additions, source freshness, recorded objectives and rule-based learning/review prompts. Publisher news is excluded from new snapshots pending reuse permission; existing history remains readable. Article filters do not change saved content. See [daily briefing behavior and limits](docs/DAILY_BRIEFINGS.md). No AI key is required.

- Hardened RSS/Atom/RDF metadata normalization with source-shape fixtures, entity decoding, safe-link deduplication and explicit publication dates. Full article bodies are not copied. See [normalization contracts and limits](docs/FEED_NORMALIZATION.md).

- Article CVE mentions link to the CVE Program. A mention is not proof of a valid record or exploitation; matches in the imported CISA KEV catalog are separately labeled. Only stored title/summary metadata is scanned, not full articles. No extra network lookup is performed.
- Threat Intelligence watchlists persist up to 50 named lists, each with 1–10 terms (60 characters each). Matches use any literal term in title/summary; English case is ignored. Use the watchlist filter to see matching articles and matched terms. Lists can be edited or removed with confirmation; article data is preserved. There are no automatic alerts or notifications.

- Dark responsive command center with actual persisted counts and persisted rule-based daily briefings.
- RSS metadata from SANS ISC, KrebsOnSecurity and BleepingComputer, plus CISA KEV catalog ingestion.
- Article search, source/category filters, bookmarks, read state and source refresh health.
- KEV search by CVE, vendor and product, with remediation and provenance. CVE Program CVSS assessments are available; on-demand FIRST EPSS enrichment is available.
- Daily training objectives, persistent session start/stop and rolling seven-day study totals.
- Research notes with tags, text search and Markdown/JSON exports.
- Persisted study goals and refresh interval. Future modules are labeled planned.

## Install and run

Requires Node.js 22.18+ and npm. ESLint 10 tooling and known upstream install warnings are documented in [docs/TOOLING.md](docs/TOOLING.md). On Windows, use PowerShell. No API key or paid account is required.

```powershell
npm ci
npm run db:migrate
npm run dev
```

Open http://127.0.0.1:3000. Click **Refresh sources** to populate intelligence; a clean install contains no demonstration telemetry. Refresh runs automatically at the configured interval while the browser workspace remains open. SANS has a 60-minute minimum cooldown; other feeds have a 15-minute minimum. Consecutive failures double from each source floor, with 0–10% add-only jitter capped at 24 hours. HTTP 429/503 Retry-After delays take precedence when longer; waiting periods survive restarts. Refresh is attempted at the next manual or automatic refresh after eligibility, not by a background timer. No background daemon runs after the workspace closes.

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm start
```

SQLite lives in ignored `data/gapsound.db`. Migrations are transactional and version tracked. `.env.example` describes the credential-free initial configuration. Stack: Next.js App Router, React, TypeScript, Tailwind, Lucide, Zod, Drizzle, local libSQL/SQLite, Vitest, ESLint and Prettier. Lockfile records exact dependency versions. Local libSQL avoids requiring a Windows C++ build toolchain; it is not a hosted database subscription. shadcn, Recharts and TanStack Table are deferred until a feature needs them.

## Backup and restore

Settings → **Feed data retention** previews unbookmarked article metadata ingested more than 90 days ago. Nothing is deleted until you confirm removal. Cleanup processes at most 400 previewed records and rechecks bookmarks before deletion. A preview expires after 15 minutes. Notes, bookmarks, study records, sources and KEV records are preserved. Cleanup removes the selected article records and their read status; there is no undo. Source feeds can reintroduce removed articles during a later refresh. No automatic retention job runs.

Stop GapSound before backup or restore. Copy the entire `data` directory to a private backup location. To restore, stop the app, retain a copy of current data, then replace `data` with the backup and run `npm run db:migrate`. Notes can also be exported individually as Markdown or as JSON for the current search view (up to 100 results). Automated restore testing remains pending.

## Troubleshooting and limitations

- Standard `npm` works in the VS Code terminal. A restricted agent environment may need the bundled CLI path; this does not indicate a broken local npm installation.
- Database setup errors: stop the server and run `npm run db:migrate` from the repository root.
- Keep port 3000 and localhost defaults. Host/origin checks intentionally reject other ports/hosts.
- Source failures show a retry-eligible timestamp and failure count in Command Center. Manual refresh respects the same waiting period; do not bypass source access restrictions.
- Feed availability and terms can change. See docs/INTEGRATIONS.md for verification status.
- Article browsing uses 25-record pages with matching counts and inclusive UTC publication-date filters. Unknown publication dates are excluded when a date filter is active. Search/source/category/saved/date changes return to page one. Page requests are bounded at 10,000 (250,000 accessible matches); cursor pagination remains a future scalability improvement.
- CVE and notebook results are paginated. Daily Training supports manually scheduled due reviews, rescheduling and retained completion history. New briefings capture due reviews; adaptive spaced repetition remains planned.
- Notes currently display Markdown as safe plain text. Editing/deleting notes is pending.
- Local workspace has no authentication, encryption at rest or public hosting support. Browser tabs may share the same database. Do not place sensitive incident data here.
- Source fetching validates and pins DNS answers to public addresses. See SECURITY.md for remaining platform and local-process risks.
- Browser tests cover persisted workflows, malicious note content, mobile overflow and API security boundaries. Full Next.js process-restart, reflow and forced-colors regressions are included. Native screen-reader/zoom/contrast-theme signoff remains pending after a Computer Use safety block; see docs/ACCESSIBILITY.md.

See HANDOFF.md for current results and next work. Desktop/mobile screenshots were reviewed as local test artifacts; they contain synthetic test records and are not live intelligence screenshots.

## Browser regression tests

The browser suite includes axe scans and keyboard/reflow checks for implemented screens. Review scope and remaining manual checks are documented in [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md); passing automation is not a conformance claim.

```powershell
npm run build
npx playwright install chromium
npm run test:e2e
```

Tests start their own isolated production server on port 3100; your development server can stay on port 3000. Each invocation uses a new temporary database and labeled synthetic fixtures, with no public feed requests. Test directories are retained for debugging; remove only known `gapsound-e2e-*` folders from your OS temporary directory when no tests are running. To use installed Chrome on Windows:

```powershell
$env:PLAYWRIGHT_CHANNEL='chrome'
npm run test:e2e
```

`GAPSOUND_DATA_DIR` can override the normal data directory. Browser tests always override it with a fresh temporary directory.

Daily Training includes an editable, ordered reusable objective plan. Save it and apply it explicitly once per local day; existing checklists, completions and saved briefings are preserved. Migration 0009 is required for updated checkouts. Daily Training preserves unfinished sessions across restarts and midnight. Use **Recover a forgotten session** to record an actual local end time; daily objectives refresh at local midnight without deleting yesterday’s plan. See [training behavior](docs/TRAINING.md).

Research Notebook supports revision-checked editing, normalized tag filters, safe Markdown/preview and paginated JSON/Markdown exports. See [notebook behavior and limits](docs/NOTEBOOK.md).

CVE Watchtower supports manual authoritative CVE Program lookup, provenance-labeled CVSS v3/v4 assessments, vendor/severity filters, saved vulnerabilities and explicit unknown/unavailable states. See [CVE research behavior and limits](docs/CVE_RESEARCH.md). No API key is required.

Publisher policies are documented in [the dated review register](docs/SOURCE_POLICIES.md) and shown in Settings. SANS requests are limited to once per hour even with faster settings/manual refresh; other feeds retain a 15-minute app floor. This local reader is not cleared for public redistribution; broader publisher reuse permissions remain restricted; the approved local retained-news policy is documented in the review register.

Full application restart and forced-colors/reflow regressions run with npm run test:e2e. For the remaining native manual checks, npm run test:a11y:manual starts an isolated synthetic workspace on 127.0.0.1:3102 with publisher requests held by cooldowns. See [review evidence and the manual checklist](docs/ACCESSIBILITY.md); automated reflow and emulation do not replace screen-reader/native zoom/theme signoff.

Consistent SQLite backup and non-overwriting restore are available through `npm run db:backup -- <new-bundle-directory>` and `npm run db:restore -- <bundle-directory> <new-data-directory>`. Run `npm run security:secrets` for pinned, redacted history/workspace scanning. Read [release evidence and recovery instructions](docs/RELEASE_ACCEPTANCE.md) before recovery; backups contain private data.

Settings → Publisher attribution and license notices provides the full reviewed CVE/CISA notices and a local JSON download. Article notices, new CVE/briefing snapshots and new backups retain applicable notice metadata. Run all migrations (currently through 0022) for updated checkouts. See [notice propagation and remaining permission gates](docs/PUBLISHER_NOTICES.md).

Feed refresh coordination (migration 0011) uses a shared expiring database lease and fences late writes. Restart all GapSound processes after updating so they participate; old processes do not observe the lease. See [coordination and recovery limits](docs/FEED_COORDINATION.md).

Technology watchlists can now opt into CVE Watchtower monitoring by vendor, product or descriptive fields. An explicit local check provides paginated, explainable matches and persistent review receipts; it does not refresh sources or infer exposure. See [monitoring behavior and limits](docs/CVE_MONITORING.md).

CVE Watchtower now offers explicit FIRST EPSS lookup/refresh, with separate score/retrieval dates, percentile rank, attribution, cooldowns and last-good retention. Missing data is unknown; EPSS does not estimate compromise of your own system. See [EPSS behavior and provider review](docs/EPSS.md).

CVE Watchtower supports transparent review priorities and optional local exposure/remediation assessments. Choose **CVE order → Review priority**, optionally select **Technology relevance**, then open **Why this priority?** on a record. See [the versioned policy, unknowns and local limits](docs/VULNERABILITY_PRIORITY.md).

The **MITRE ATT&CK®** navigation tab provides explicit import of the pinned Enterprise 20.1 catalog, local search and source provenance. Open **ATT&CK research links** on CVE cards or saved notebook notes to confirm a hypothesis or user evidence-backed assessment. No mappings are inferred. See [catalog/source review, limits and mapping behavior](docs/ATTACK_CATALOG.md).

**Settings → Optional AI assistance** now provides saved limits, metadata-only usage accounting and a fixed local mock diagnostic. Live AI remains disabled; no provider/model, paid request or research upload is enabled. See [foundation behavior and the live activation gate](docs/AI_FOUNDATION.md).

**ThreatLens** now supports selected-source previews, a clearly labeled local review worksheet, three explanation levels, bounded local follow-up checklists, explicit save-on-request history and JSON exports. Live AI analysis is unavailable; the structured model contract is verified with mocks. See [retention, evidence validation and current limits](docs/THREATLENS.md).

Scoped local Phase 4 acceptance is complete December 4; evidence is tracked in [defensive-tools acceptance](docs/PHASE_4_ACCEPTANCE.md), with [representative native checks](docs/NATIVE_ACCESSIBILITY_PHASE_4_2026-12-04.md) recorded separately from automated accessibility. The manual fixture now includes populated defensive workflows; personal data is untouched.

GS-502 adds [VulnLab static review](docs/VULNLAB.md): original inert code evidence, explicitly saved/recoverable cases and versioned authored feedback. Run `npm run db:migrate` before using it after updating. Executable labs and live AI remain unavailable.

GS-503 expands the [static VulnLab library](docs/VULNLAB.md) across input validation, query binding, access control, output encoding and secret handling, with bounded retained hints and unchanged historical versions. Run `npm run db:migrate` after updating for migration 0031.

GS-504 adds [private VulnLab findings/remediation notebooks](docs/VULNLAB.md), selected frozen code-line references, immutable saved versions and reviewed JSON reports. Proposed fixes remain inert. Run `npm run db:migrate` after updating for migration 0032.

[LLM Sentinel](docs/LLM_SENTINEL.md) provides local static AI-security cases with authored example responses, explicit saved reviews and frozen feedback. No real model is tested or called. Run `npm run db:migrate` for migration 0033 before using it.

GS-506 adds [comparative Sentinel rubrics and private self-assessments](docs/LLM_SENTINEL.md#gs-506-comparative-evaluations), independent hints and immutable annotation history. Run `npm run db:migrate` for additive migration 0034. Fixed authored examples do not evaluate a real model.

GS-507 extends [reviewed learning connections](docs/DEFENSIVE_LEARNING.md) to saved VulnLab/Sentinel work and adds count-only activity views in daily learning/Analytics. Study content remains manually authored; run `npm run db:migrate` for migration 0035.
