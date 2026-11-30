# Roadmap

- Phase 0 — Foundation: initial architecture, brand, local database, migrations, validation, tests and persistent documentation implemented; verification recorded in HANDOFF.md.
- Phase 1 — Functional MVP: **in progress**. Complete and harden intelligence, KEV research, training, research notebook, source health and deterministic briefings. See TASKS.md.
- Phase 2 — Intelligence and AI: ThreatLens, optional provider abstraction, EPSS, watchlists and ATT&CK. Requires explicit user approval to start.
- Phase 3 — Learning platform: Academy, CyberRecall, spaced repetition and quizzes.
- Phase 4 — Defensive tools: deterministic synthetic SOC simulator and PhishGuard.
- Phase 5 — Application/AI security labs: static review first, isolated execution only with approval.
- Phase 6 — Hardening and portfolio: accessibility/security review, backup verification, performance and deployment readiness.

Do not implement all future modules simultaneously or deploy publicly.

Phase 1 release safeguards now include consistent backups, non-overwriting restore verification, redacted history/workspace secret scanning and dependency review. This does not close outstanding Phase 1 acceptance gates; see docs/RELEASE_ACCEPTANCE.md.

GS-007 training/notebook workflows now include configurable ordered objective plans with explicit once-per-day application. Phase 1 acceptance still requires publisher notice/reuse work, native accessibility signoff and final reconciliation.

Publisher notice packaging now propagates full reviewed CVE/CISA notices through storage, API reads, new snapshots and backups. GS-003 still tracks unresolved broader publisher reuse permissions; no public deployment or redistribution is authorized.

Native accessibility review has produced focus, narrow-window reflow and forced-color progress fixes. Limited user-reported Narrator evidence and native Edge observations are recorded in docs/NATIVE_ACCESSIBILITY_2026-11-30.md; unchecked manual cases keep GS-002 open.

ESLint 10 tooling maintenance is implemented with strict lint and configuration integration probes. Upstream plugin peer metadata remains a tracked limitation; see docs/TOOLING.md. This does not close Phase 1 manual accessibility or publisher gates.

Release hardening now bounds JSON body reads by size and total time, handles aborts and closes rejected upload connections. This reduces the recorded streaming-deadline risk while leaving transport concurrency/write-rate and Phase 1 acceptance gates open.

Shared feed refresh ownership, interruption recovery and persisted add-only retry jitter are implemented in migration 0011. Remaining publisher permission and native accessibility gates still prevent full Phase 1 acceptance.

Expanded-content accessibility now has automated desktop/tablet/narrow and forced-palette regressions, plus objective focus-transition coverage. This improves GS-002 evidence while retaining the remaining native acceptance gate.
