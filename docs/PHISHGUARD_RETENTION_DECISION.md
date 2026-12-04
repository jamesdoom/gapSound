# PhishGuard retention decision — GS-406

Status: the user selected the recommended scope on December 4, 2026: save only on request; retain reviewed sanitized headers/body, frozen result and private reports; allow JSON export; no automatic deletion. Temporary analysis remains available without saving.

The agreed [GS-406 roadmap](PHASE_4_ROADMAP.md) requires confirming retention behavior before implementation. A pasted email can contain private content even after sanitization; analysis excerpts, authentication claims and URLs may repeat it.

## Selected behavior

- Analysis stays temporary by default. Opening, analyzing, editing or previewing never saves automatically.
- A separate save action shows the exact retained payload and requires explicit renewed review. Titles and report notes are private content too.
- Selected scope: retain the selected sanitized headers/body and frozen result with its analysis-policy version, only when explicitly saved. This supports faithful later review and private JSON reports.
- Saved records/reports remain local in SQLite and existing **unencrypted** backups. JSON downloads are also unencrypted private files. No provider, upload, paid service or AI call is involved.
- No automatic expiry or deletion is included. Old records and exported/backed-up copies remain retained. Storage caps refuse new saves rather than silently erasing data. A future deletion workflow would not erase previous backups/exports or guarantee secure erasure.
- Saved analyses and reports are immutable; changed text is a new explicitly reviewed save. Historical policy/result snapshots remain readable without rerunning current rules.
- Explicit private JSON export includes exactly the reviewed saved content, policy, unknowns and report metadata; it does not include unrelated notebook/training/SOC records.

A decision to keep analysis temporary defers GS-406 persistence/reports. Existing GS-405 analysis continues to work.

## Implemented engineering direction

Bounded paginated history and immutable report snapshots; exact retry receipts; local origin/body guards; server-derived results rather than trusting client-supplied conclusions; preview/content fences and stale-response protection; a verified private backup before additive SQL migration; synthetic restart/backup/restore and privacy-boundary tests. Native acceptance stays GS-408 and native settings remain unchanged.

Implemented behavior and resource limits are documented in [PhishGuard history/reports](PHISHGUARD_HISTORY.md).
