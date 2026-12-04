# Architecture

GS-407 adds strict defensive-study source/draft/preview contracts, one additive connection/receipt table (0029) and same-origin `/api/defensive-learning`. Selected saved sources are reconstructed server-side and fingerprinted; metadata-only provenance and authored target content are previewed and checked again in the save transaction. Notes/tags, pending manual reviews or existing writeRecall card/history creation commit atomically with the connection. A memoized learning editor preserves drafts across paged metadata reads and exports bounded connection JSON; later target changes are flagged without rewriting the original snapshot. See [study connections](docs/DEFENSIVE_LEARNING.md).

GS-406 adds shared retained-analysis/report contracts and migration 0028 for immutable snapshots with integrated exact request receipts. Same-origin `/api/phishguard/history` previews server-derived results without writes, binds explicit saves to content hashes, paginates metadata and returns bounded single-record JSON. Reports embed selected saved source/result rather than unsaved editor text. A separate memoized panel keeps save/report drafts and inspections independent; a shared presentational result body preserves inert analysis rendering. See [retention and recovery](docs/PHISHGUARD_HISTORY.md).

GS-405 activates PhishGuard with shared strict input/output/policy contracts, a bounded deterministic analyzer and same-origin no-store POST `/api/phishguard`. The service has no database, filesystem, DNS, fetch or provider dependency. A memoized temporary editor requires sanitization review, invalidates results on content changes and aborts/fences stale responses. Output is escaped text with defanged, non-clickable URLs; no DOM/MIME execution or persistence occurs. See [behavior and limits](docs/PHISHGUARD.md).

GS-404 adds two original curated scenarios and optional frozen three-tier hint contracts while keeping previous scenario bytes unchanged. Migration 0027 stores unique per-case/tier reveals with exact request receipts; same-origin `/api/soc/hints` advances only active-case hint state, separately from answer/journal revisions. Case projection omits unrevealed hint text and exposes all frozen choice explanations only after completion. Catalog counts use exact scenario versions and do not grade or infer mastery. See [progression](docs/SOC_PROGRESSION.md).

GS-403 adds strict analyst journal/report contracts, transactional server-side `/api/soc/workspace`, and migration 0026 for current journals, immutable versions, reports and exact action receipts. Case/source tokens fence stale writes; selected namespaced source summaries freeze independently of authored grading. A memoized panel retains local drafts across evidence/history reads and exports explicitly reviewed immutable JSON. See [investigations](docs/SOC_INVESTIGATIONS.md).

GS-402 adds six strict raw log formats, `soc-normalized-v1`, an original deterministic dataset and a separate log-enabled scenario. Reviewed migration 0025 adds immutable per-case capture rows; new starts atomically write case/capture/receipt with a frozen ID/version/count/digest manifest. Same-origin `/api/soc/logs` validates that capture and returns bounded literal-filtered pages/facets. The memoized read-only timeline retains labeled successful results and fences stale contexts. Existing snapshots/results are not rewritten. See [captured logs](docs/SOC_LOGS.md).

GS-401 adds strict scenario/action contracts, one original packaged SOC scenario, server-only snapshot/assessment services and same-origin `/api/soc`. Migration 0024 adds bounded case snapshots and exact action receipts; answer/result/receipt writes are atomic. A memoized panel activates SOC Simulator with explicit saved progress and frozen authored feedback. Catalog/unfinished projections omit keys; completed results remain stored and immutable. See [SOC behavior](docs/SOC_SIMULATOR.md).

GS-307 adds a read-only `/api/learning` projection over existing records, a memoized queue/analytics panel and active Analytics navigation. SQL aggregates omit private answer/notebook text; frozen versions and materialized correction identities preserve historical topic/rating attribution. Briefing version 4 stores only six new learning counts; versions 1–3 remain readable. No schema migration is required. See [daily learning](docs/DAILY_LEARNING.md).

GS-306 separates strict quiz contracts, an original starter, transactional quiz services, same-origin `/api/quizzes` and memoized authoring/recovery panels. Migration 0023 adds five bounded tables. Immutable versions freeze authored grading; exact action receipts and revision/position checks protect saved answers. Events and attempts use monotonic database sequences. See [scenario quizzes](docs/SCENARIO_QUIZZES.md).

GS-305 separates strict selection/receipt contracts (`src/lib/question-drafts.ts`), a local projection/template service, same-origin `/api/question-drafts` route and memoized editor. Preview reads one bounded selected source and stores nothing. Reviewed save reconstructs source/proposal and atomically invokes the shared transaction-level card writer plus an immutable origin insert. Migration 0022 adds only the origin table. Card history returns the original receipt; export v2 joins origins in bounded batches and adapts page length to preserve the 512 KiB watermark-based export bound. No existing source/review data is mutated. See [question-draft behavior](docs/QUESTION_DRAFTS.md).

GS-304 uses a pure versioned scheduler contract (`src/lib/recall-review.ts`), local transactional review service, strict `/api/recall-review` route and memoized global recovery UI inside CyberRecall. Migration 0021 separates schedule state, saved session/item positions, immutable action/correction receipts and the review clock. Queue items reference immutable authoring versions; reads project answers only after an explicit saved reveal. Rating/schedule/practice/position writes are atomic and fenced by session/schedule revisions and request hashes. Manual training, due reviews and briefing snapshots are unchanged. See [review policy and boundaries](docs/RECALL_REVIEW.md).

GS-303 CyberRecall separates shared strict authoring contracts (`src/lib/recall.ts`), local services (`src/services/recall.ts`), the same-origin `/api/recall` route and memoized authoring UI. Migration 0020 adds kind-discriminated deck/card records with parent foreign keys and immutable sequence-numbered snapshots. State/version writes are atomic; exact record/parent revisions fence edits. Stable sequence watermarks and keyset pagination export historical saved content consistently across later changes. No scheduler or existing-data rewrite is introduced. See [CyberRecall behavior](docs/CYBERRECALL.md).

GS-301 Academy uses shared topic/input contracts (`src/lib/academy.ts`), a bounded local service (`src/services/academy.ts`), same-origin API and memoized client panel. Additive migration 0018 separates current lab state from immutable version receipts. GS-302 adds `academy-study` contracts/service/API and a memoized, selected-lab workspace. Migration 0019 separates current/versioned journals, immutable source-snapshotted attempts and normal-review link receipts. Source metadata is reconstructed server-side; session links never write training time, notebook bodies are not copied and concept scheduling is explicit/atomic. No external lookup or execution occurs; official references are links only. See [Academy behavior](docs/ACADEMY.md).

GS-207 separates optional briefing review from deterministic persistence: `src/services/briefing-analysis.ts` projects one saved snapshot, excludes news, fences its preview and constructs a static checklist or invokes the gated runner with a strict mock-tested contract. `src/components/briefing-analysis.tsx` keeps the layer in transient memory keyed by snapshot ID, with explicit selection, abort cleanup and plain text output. See [briefing analysis](docs/BRIEFING_ANALYSIS.md); no migration or live adapter is added.

## Boundaries and data flow

Browser React workspace → same-origin JSON route → Zod input boundary → service/repository queries → Drizzle → local SQLite. Refresh action → fixed source allowlist → bounded fetch → XML/JSON validation → normalized metadata upserts. Query strings never form SQL; Drizzle parameterizes values. External articles are never executed or rendered as HTML.

- `src/app`: Next.js shell, headers and JSON API.
- `src/components/dashboard.tsx`: initial client workspace, navigation and forms. Extract module components as workflows grow.
- `src/lib`: central brand and security utilities.
- `src/services`: ingestion and read repository.
- `src/db`: typed relational schema and local connection.
- `migrations`: versioned SQL; `scripts/migrate.ts` applies transactional migrations once.
- `tests`: deterministic trust-boundary, normalization and SQLite constraint tests.
- `docs`: authoritative specification and integration research.

## Data design

Sources own articles by foreign key; article URLs are unique and hashes stable. Upserts preserve read/bookmark state. KEV records use authoritative CVE IDs. Daily tasks use local calendar date; event timestamps use UTC ISO strings. A partial unique index enforces at most one active session. Settings validate ranges in both API and database. Content queries are bounded and paginated; sessions are capped at 1,000. Separate migrations table records applied versions.

## Decisions

- Modular monolith, single-user, local-only. No public deployment or authentication yet.
- libSQL local SQLite driver avoids native compiler setup on Windows. Drizzle keeps persistence typed; migrations deliberately remain plain reviewed SQL.
- Initial feed category assignment uses explicit keywords, not unsupported AI claims. No fabricated CVSS/EPSS data.
- Updated processes sharing one database coordinate ingestion with an expiring, fenced SQLite lease; persistent floors are 60 minutes for SANS and 15 minutes for other feeds. Browser interval is configurable. No unbounded retry loop.
- Tailwind pipeline is available; centralized CSS tokens define the initial design. Heavy table/chart/UI packages are deferred until justified.
- AI architecture is reserved for Phase 2; no paid requests or unused provider abstractions are introduced now.

## Known tradeoffs

The workspace fetch still combines bounded datasets; article/CVE/notebook reads now paginate and dedicated routes handle other workflows. Source imports and success metadata commit together. Migration 0011 coordinates updated processes sharing one database, with expiry/clock limitations documented in docs/FEED_COORDINATION.md. Confirmed metadata retention, bounded notebook exports and whole-workspace backup/restore are implemented. Publisher-use decisions remain open in docs/PHASE_1_ACCEPTANCE.md. Builds do not fetch sources.

Outbound feed requests use native HTTPS with a custom socket lookup. Every resolved address must be public; the socket receives a validated address without a second DNS lookup. New connections do not reuse pooled sockets. TLS verifies the configured hostname. No redirects or compressed responses are accepted; a total 15-second deadline covers DNS, TLS and response streaming. This transport intentionally does not use an outbound proxy or the framework fetch cache.

## Persistent source retry scheduling

Migration 0002 adds source failure counts and retry-eligible timestamps without rewriting content. The migration runner applies ordered versioned SQL once per database. Each failure increments an exponential delay from 15 minutes to a 24-hour local cap; a valid longer Retry-After on HTTP 429/503 takes precedence. Both manual and automatic refresh check persisted eligibility. Successful imports reset failure counts atomically with source metadata; no sleeping request or retry worker is created. Browser regression tests use an isolated database and port 3100 so local development on port 3000 can continue.

## Manual metadata retention

Settings uses a dedicated same-origin POST endpoint for preview and confirmed cleanup. A fixed 90-day ingestion-age rule protects recently imported metadata regardless of source publication time. Each request removes at most 400 previewed IDs, rechecking current bookmark state and cutoff; preview cutoffs expire after 15 minutes. Migration 0003 adds a composite index for eligibility queries. No automatic cleanup or SQLite VACUUM is run, and personal records and KEV catalog records are excluded. The preview is not an authorization token; exact local Host/Origin validation remains the access boundary.

## Article browsing

The workspace delegates article queries to src/services/intelligence.ts. A shared Zod query schema validates dates and page bounds; SQL remains parameterized. Matching counts and 25-row pages are read together in a transaction. Results use descending publication date and ID, with unknown dates last when unfiltered. Inclusive UTC bounds are applied to publication time only. Pages beyond the remaining result set clamp to its last page. CVE research and notebook browsing now have their own paginated services; notebook exports have separate count/byte limits. Offset paging is capped at 10,000 pages; large datasets and concurrent ingestion would benefit from keyset pagination later.

## CVE mentions and watchlists

Article pages derive CVE mentions from bounded stored metadata; no full-content scrape or external lookup runs. Mentions are normalized/deduplicated and cross-checked against the local KEV table with one bounded query for the page. The UI labels source mentions and local KEV evidence separately. These derived references need no backfill or extra article table.

Migration 0004 adds watchlists and child terms with referential integrity and uniqueness. Services save edits atomically and bound list/term counts. Watchlist queries add literal instr conditions to existing filters and pagination, and return matched terms for explanation. The matching rule is OR across terms, AND with other filters; SQLite case folding is ASCII. No regex engine, notifications or background task is created. Removing a list removes only its terms, not articles.

## Feed normalization boundary

Pure normalization lives in src/services/feed-normalization.ts, separately from hardened network transport and transactional persistence. Known RSS/Atom/RDF roots and field contracts are validated before per-entry conversion; text/date/URL policies are explicit. Entities is a direct production dependency for bounded known-entity decoding, not custom XML entity execution. See docs/FEED_NORMALIZATION.md for formats, resource bounds, source fixtures and limitations.

## Persistent daily briefings

A dedicated local API generates or archives validated versioned snapshots, and GET only reads current/history records. Migration 0005 enforces one active snapshot per calendar day. Generation takes a bounded seven-day metadata view, applies explicit watchlist/bookmark relevance, captures source freshness and recorded learning objectives, archives the prior active version and inserts its replacement atomically. Snapshot references are copied rather than joined back to mutable articles, preserving history through refresh and retention. History is paginated. The browser component loads independently of workspace filters and rolls over with the local calendar day. See docs/DAILY_BRIEFINGS.md for selection rules and limitations.

## Acceptance and current boundaries

The current traceability record is docs/PHASE_1_ACCEPTANCE.md. Reviewed schema migrations are current through 0011. Network work remains outside database transactions; result writes are owner-fenced. Feed failures add persisted 0–10% delay within the 24-hour local cap, with longer Retry-After winning. JSON reads have a 32 KiB streamed limit and five-second total deadline/abort handling; rejected body connections close on the supported local HTTP/1.1 server. Remaining native verification and decision items are not inferred complete from architecture or automated tests.

## Stored vulnerability monitoring (Phase 2 update 1)

The existing watchlist/term tables now carry opt-in CVE settings. Explicit same-origin check POSTs build a bounded, atomic derived index from validated stored CVE/KEV facts; monitoring GETs do not mutate or fetch. Content and rule hashes fence review receipts, which survive restart/backup/restore. Index batches are 20, the identifier cap is 10,000, and pages contain 20 stable IDs. A check time is separate from source freshness. See docs/CVE_MONITORING.md for semantics and limits.

## EPSS enrichment (Phase 2 update 2)

Separate EPSS rows join bounded CVE reads without external requests. Explicit same-origin POSTs claim a persisted owner-token lease, release the transaction before one bounded fixed-endpoint request, validate the source envelope and fence completion writes. Score and retrieval dates, per-record/global cooldowns, backoff and last-good values are independent of CVSS, KEV and monitoring receipts. Notices extend additively without rewriting historical briefings. See docs/EPSS.md.

## Transparent review priorities (Phase 2 update 3)

A pure versioned policy separates CVSS severity, KEV exploitation evidence, usable EPSS, current literal watchlist relevance and optional local exposure/remediation. CVE reads rank all matching records before pagination in a bounded consistent transaction. Shared field/matching helpers keep monitoring semantics aligned without depending on its derived index. Additive assessment rows have revision-fenced updates and remain separate from source records and monitoring receipts. The client keeps drafts across same-card source reloads and focuses the research heading after order-changing saves. See docs/VULNERABILITY_PRIORITY.md.

## MITRE ATT&CK® catalog (Phase 2 update 4)

A dedicated local catalog uses fixed checksum-verified Enterprise 20.1 STIX ingestion, versioned bounded projections and separate persisted import coordination. Explicit confirmed CVE/notebook mappings retain release, rationale, assessment state, source token and revision independently of source records. Read-only catalog and mapping APIs retain notices; native safe links are generated from validated IDs. Catalog and mappings survive full database backups/restores. See docs/ATTACK_CATALOG.md.

## Optional AI foundation (Phase 2 update 5)

A server-only provider/model contract and versioned prompt/output boundary centralize AI execution. The production resolver returns unavailable; the fixed synthetic diagnostic injects the only executable local mock. A persisted policy, daily UTC usage and global owner lease reserve worst-case attempt units atomically, reconcile known/uncertain usage and fence late completions. Request-independent timeout/cancellation bounds waiting without trusting adapter cooperation. Settings preserve policy drafts and expose honest disabled/simulated states. Only accounting/configuration metadata persists, with no prompt/output cache. See docs/AI_FOUNDATION.md.

## ThreatLens local workflow and structured contract (Phase 2 update 6)

Source selection produces a bounded local snapshot plus a preview fingerprint. Deterministic worksheets preserve unknowns; an independent full structured model contract uses the central bounded runner with server-owned prompts/validation and retains the disabled live gate. Only explicit saves persist versioned local documents; subsequent writes append follow-ups without rewriting source/output/prior answers. History uses paged metadata reads and validated bounded single-record exports. Generic ATT&CK receipts gain analysis targets through a data-preserving constraint migration. User-approved selected input/result/history is included in complete backups. See docs/THREATLENS.md.
