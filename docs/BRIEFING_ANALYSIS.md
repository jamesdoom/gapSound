# Optional briefing analysis — Update 7

## Implemented scope

GS-207 provides a local review workflow and a mock-tested structured model contract. It does **not** enable live AI or claim live AI-enhanced briefings are complete. The Command Center's deterministic generation, regeneration, archive and history continue to work independently. Snapshot versions 1–3 are unchanged; no migration or personal database write was required.

Open a saved briefing, then **Preview briefing material**. Only an allowlisted projection of that exact snapshot is selected. **Prepare local briefing checklist** produces a static checklist labeled as non-AI, with preparation time, template version, source identity and explicit unknowns. It performs no interpretation, risk ranking or source refresh. The AI-generation control is disabled with a visible explanation. No provider, model, key, SDK, paid service or outbound permission was added.

The analysis layer is temporary React memory. Nothing is generated automatically. Previews and checklist results are not persisted, exported, cached in localStorage or included in backups. Existing saved briefing content remains in its normal database/backup locations. Changing the training selection clears the temporary layer; opening another snapshot, navigating away or reloading discards it. Failed/cancelled review retains the preceding preview/checklist and never edits or archives the deterministic briefing.

## Selection and provenance

- CISA evidence contains snapshot generation/window dates, up to three KEV IDs, names, addition dates, required actions and the saved CISA source-health entry. The official CISA catalog URL is a reference, not a fetched resource.
- Private study text is excluded by default. Explicit selection adds the saved learning topic/question/answer, up to ten objectives, ten due reviews and three review prompts. Counts distinguish the slice from saved totals. Version 1 has unknown scheduled-review data, not zero due reviews.
- Publisher news, article titles, summaries, URLs, captured publisher notices and unrelated feed metadata are excluded even from legacy versions 1/2. Stored JSON remains unchanged. The approved exclusion of publisher news from new version-3/4 snapshots still applies. Version 4 learning counts are omitted from the analysis evidence allowlist.
- Independent CVE records, current EPSS values, technology matches and prioritization assessments are not silently joined into historical evidence. KEV CVE identifiers remain source-reported; local applicability, installed versions, compromise and remediation remain unknown.
- Visible JSON is the exact evidence projection passed to the mock-tested model contract. SHA-256 binds the saved snapshot JSON, identifier, training choice and projection. Review reconstructs it server-side and rejects stale tokens or selection changes. Archived snapshots remain eligible historical sources; later generation creates a different identifier.

Source text remains untrusted and may contain malicious instructions. The UI renders escaped plain text, never HTML/Markdown, executable actions or clickable generated links. No pasted URL is fetched. Freshness and study completion describe snapshot time, not current conditions. Notices identify clipping/omissions; a truncated action is not complete remediation guidance.

## Bounds and contract

The reader accepts one existing UUID and retrieves at most 512 KiB of saved JSON with a SQL byte guard before parsing the established schema. The existing snapshot constraint remains 200,000 stored characters. Projections clip at Unicode code-point boundaries: KEV name/action 200/800 UTF-8 bytes; study title 160 bytes; learning topic/question/answer 200/400/600 bytes. Each evidence item is at most 8,000 UTF-8 bytes; the serialized envelope is at most 11,000 bytes, below the runner's 12,000-byte ceiling. Oversized/invalid data fails safely and preserves its saved record.

Strict POST `/api/briefing-analysis` accepts `preview` or `review`, the UUID and a required boolean training choice. Review also requires the preview token, `engine: local|ai` and `confirmed: true`. HTTP cannot supply a provider, model, output, snapshot or prompt. Existing local Host/Origin/Fetch Metadata checks, 32 KiB/five-second JSON bounds, cancellation, connection cleanup on parse rejection and no-store responses apply. There is no GET side effect or background task.

The versioned `briefing-analysis-v1` model contract separates summary, source-reported facts, defensive considerations with missing evidence, training focus, inferences, unsupported claims and unknowns. Strict output schemas reject extra action/tool fields and excessive strings/arrays. Supported sections must cite selected evidence IDs; training focus may cite only selected training evidence. These checks validate structure/reference identity, **not semantic truth** or resistance of a real model to prompt injection. Output remains inert and requires manual verification.

The shared AI runner supplies the hard-disabled live gate, input/output accounting, numeric budgets, ownership fencing, bounded retries, timeout and cancellation. Only service tests inject synthetic mocks. Results carry `local-mock`, model name, `simulated: true`, template version, creation time and source projection; no model result is stored. Tests may update numeric accounting in isolated databases. Production `engine: ai` returns `unavailable` without charging usage or contacting a provider.

## Verification and remaining work

Unit/component tests cover legacy exclusion, private selection, literal hostile text, stale tokens, corrupt/oversized snapshots, Unicode bounds, disabled/injected-live refusal, full mocked contract, invalid references, extra executable fields, failure/cancellation/timeout/budget refusal and late-response suppression. Browser checks exercise explicit preview/checklist, escaped text, retained output after failure, temporary-layer loss on reload, source preservation, status/focus, narrow reflow, forced colors, axe and HTTP boundaries. The process restart/backup/restored-app regression compares the same projection and unchanged saved snapshot.

Live provider/model, monetary request/session ceilings, outbound scope/consent and provider terms/retention remain separate decisions. A future live adapter and native Phase 2 accessibility acceptance are unverified. Saved/exported generated briefing analyses would need an explicit retention design; the ThreatLens saving decision does not silently extend to this layer. GS-208 must reconcile these limitations rather than treating mock success as live acceptance.
