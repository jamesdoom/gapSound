# MITRE ATT&CK® reference catalog — GS-204

Open **MITRE ATT&CK®** in navigation, then **Import Enterprise catalog** to populate local references. Import is explicit; startup, search, filters, notes and research links do not contact MITRE. The personal database is migrated but not automatically populated. Mobile/ICS and analysis-result integration remain planned. GapSound is not affiliated with or endorsed by MITRE.

## Source and license review — December 1, 2026

MITRE's [data guidance](https://attack.mitre.org/resources/attack-data-and-tools/) and [official repository](https://github.com/mitre-attack/attack-stix-data) describe STIX 2.1 release collections. The [official index](https://raw.githubusercontent.com/mitre-attack/attack-stix-data/master/index.json) listed Enterprise **20.1**, modified **November 5, 2026**, when reviewed. This update pins that release to commit `f59b03ecf828579d5f9e93683ce25b7e2e5fd9d7`, not a moving latest-release URL:

[Enterprise 20.1 source](https://raw.githubusercontent.com/mitre-attack/attack-stix-data/f59b03ecf828579d5f9e93683ce25b7e2e5fd9d7/enterprise-attack/enterprise-attack-20.1.json)

- Source bytes: **55,277,605** (about 55 MB / 52.7 MiB).
- SHA-256: `539a843a7b53ed9749740b2123dddae3726b1a4831841c32aca740b011b910b5`.
- Validated projection: **882 references**, comprising 15 tactics, 370 techniques and 497 sub-techniques, including revoked/deprecated records.
- STIX 2.1 and ATT&CK object versions are separate from release version 20.1. Individual modified dates remain visible.

The [MITRE terms](https://attack.mitre.org/resources/legal-and-branding/terms-of-use/) and pinned [repository license](https://raw.githubusercontent.com/mitre-attack/attack-stix-data/f59b03ecf828579d5f9e93683ce25b7e2e5fd9d7/LICENSE.txt) allow research/development/commercial reuse subject to retaining the copyright and license. The complete reviewed license/disclaimers and required copyright designation are packaged as the `attack` publisher notice, appended to stored notices by migration 0015 and retained in new backups and catalog/mapping API responses. Historical snapshots are not rewritten. [Branding guidance](https://attack.mitre.org/resources/legal-and-branding/) requires the first/headline reference and excludes implied endorsement; no MITRE logo is used. Existing publisher restrictions for other sources remain unchanged.

No numerical ATT&CK download rate was established by the reviewed guidance. GapSound chooses a conservative **24-hour attempt floor**, persists it across restarts and honors longer provider Retry-After/backoff. It makes one bounded request per eligible explicit import, with no in-request retries, TAXII pagination or automatic index checks. This app floor is not represented as a MITRE rule. A future release requires a new source/digest/license review and code update; reimporting 20.1 does not make it current.

## Ingestion and local browsing

The fixed raw GitHub source uses the existing HTTPS public-DNS-pinned, no-redirect transport with a **60-second / 64 MiB** response limit. SHA-256 is checked before JSON parsing. A 120-second persisted owner-token lease fences completion; attempts are committed before networking and no transaction remains open during download. Failure retains the last-good catalog and mappings. A failed write rolls back the complete reference transaction; its already-committed attempt/lease remains until the floor/expiry permits recovery.

The bounded parser checks bundle/collection identity, Enterprise domain, release, STIX version, unique STIX/catalog IDs, canonical original URLs, tactic slugs, technique/sub-technique identity, parent existence and tactic references. It accepts at most 40,000 source objects and 3,000 projected references; names/descriptions/platforms/references/phases have explicit size/count bounds. This validates the used projection, not the complete STIX specification or every relationship. Unsupported object types, procedure examples, mitigations, detection strategies and unrelated relationships are not imported. The original page provides full context. Sub-technique parents follow validated ATT&CK identifier prefixes; relationship objects are not separately modeled.

Rows are upserted atomically without deleting catalog references or user mappings. Only the reviewed pinned release is supported; this is version/provenance tracking, not a multi-release comparison UI. Import can consume significant bounded memory while parsing the full 55 MB bundle and can block local writes during the final transaction; no additional parse/write wall-clock deadline is imposed. Lease checks fence the completion transaction. A corrupt stored JSON projection fails visibly instead of inventing references.

Search uses literal ID/name/description substrings with SQLite ASCII case folding, parameterized queries, kind/tactic filters and pages of 20. Revoked/deprecated entries are hidden by default and can be included explicitly. Tactics, platforms, parent IDs, source modified dates, object/release versions, import date and digest are retained. Descriptions are escaped plain text, including source Markdown/citation syntax. Generated original links permit only validated catalog IDs; browsing never fetches those links or embedded media.

## Explicit research mappings

Open **ATT&CK research links** on a CVE card or saved notebook note. Enter an existing active catalog ID (`TA0002`, `T1059`, `T1059.001`, for example), choose an assessment, write a bounded rationale and check the confirmation box before saving. These examples are identifier formats, not recommended mappings for a particular CVE.

- **Hypothesis / suggested mapping** records an unverified research suggestion.
- **Evidence-backed — user assessment** records the user's evidence rationale. It is not independently verified evidence, MITRE endorsement or proof that a CVE uses a technique. No classifier, AI or automatic CVE-to-technique inference exists.

The server rejects nonexistent, revoked or deprecated catalog IDs for saved assessments, nonexistent research targets, missing confirmation, empty rationale and invalid IDs. Rationale is plain private text, limited to 1,000 characters. Mappings have saved release, UTC time, exact revision and a token for the research content/revision. Source edits are flagged on link reload, and a save using an old source token or mapping revision fails with a conflict, preserving the draft. CVE tokens cover stored CVE JSON and KEV facts; note tokens cover the note UUID/revision. This is conservative change detection, not a proof that the cited rationale supports the mapping.

Use **Reload ATT&CK links**, then choose the saved mapping's **Edit** button to reassess it against current research. Reload preserves draft text but resets edit selection/confirmation; choosing an existing mapping explicitly loads its saved rationale. Editing or changing a draft resets confirmation. Saving announces the outcome and focuses its stable disclosure summary. Drafts are component-local; changing page/filter/navigation can unmount them. Save before navigating. At most **50 mappings per target / 10,000 overall** are allowed. Existing links are retained; no deletion endpoint was introduced.

Links and rationale remain local and are included in complete SQLite backups/restores. Existing notebook JSON/Markdown exports contain notes, not these separate mappings; the UI states this distinction. GET `/api/attack?targetKind=note|cve&targetId=…` supplies saved mappings, notices and source-change state. GS-206 now adds explicitly saved ThreatLens worksheet targets (`targetKind=analysis`); their revision-based receipts are separate from worksheet JSON exports.

## Migration, requests and verification

Reviewed additive migration **0015** creates catalog state, entries and mappings and appends the MITRE notice. It preserves existing notes, source records, saved vulnerabilities, priorities and historical briefings. A verified private backup preceded personal migration at `data/backups/pre-attack-0015`; the backup is ignored, not committed. No user database was restored or overwritten.

`/api/attack` uses the existing exact local Host/Origin/Fetch Metadata checks, bounded 32 KiB/five-second JSON parsing and parameterized writes. GET is read-only; POST has fixed `import` or confirmed `link` actions and never accepts URLs or executable content. Import ownership, cooldowns and user mapping revisions are persisted. This adds no paid service, authentication, AI, external data sharing, shell execution from input, background polling or automatic remediation.

Synthetic tests cover malformed/rejected source projections, checksum mismatch, fixed bounded transport, atomic rollback, expired/replaced owners, rate/floor persistence, filters/pagination, nonexistent/inactive IDs, mandatory confirmation/rationale, mapping/source revision conflicts, caps and draft preservation. Browser checks cover catalog/CVE/notebook workflows, escaped rationale, save focus, changed note evidence, local-origin/body boundaries and normal/forced-color narrow layouts. Actual restart and backup/restored-app tests preserve both catalog and mappings. Routine tests seed clearly synthetic entries and a persisted import cooldown; they never download the live bundle. A separate read-only live smoke validated the pinned official bytes/digest/parser without storing them in the personal database. Native Phase 2 speech/theme acceptance remains in GS-208; automated checks do not claim it.
