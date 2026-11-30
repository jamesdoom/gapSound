> Historical exercises below describe their implementation at the time. Current controls and residual risks are in SECURITY.md, ARCHITECTURE.md and HANDOFF.md; older “not implemented yet” notes are not current acceptance findings.

# Security learning notes

## Preserve the evidence behind a daily briefing

`src/services/briefings.ts` saves a bounded snapshot instead of rebuilding a summary from whichever filtered articles happen to be visible. Each snapshot records its generation time, local day/time zone, references and source freshness. Regeneration archives the previous version and creates a replacement transactionally; a unique index prevents multiple active versions for one day. This preserves the evidence context for later review, even after article cleanup. It does not turn source claims into verified incident facts or establish user exposure.

`src/lib/briefings.ts` validates stored content and safe references, while the API retains local-origin validation. Tests cover immutable snapshots, empty/missing intelligence, dates, relevance, archive/history and database close/reopen. Browser tests check that article filtering cannot silently rewrite a saved record. There is no automatic deletion or encryption at rest; objectives may be personal, so backups need the same care as the live database. Review prompts explicitly avoid inventing spaced-repetition due dates.

**Question:** Why should source freshness be saved with a briefing instead of showing only the source's latest refresh time when an old briefing is opened?

## Normalize evidence without inventing facts

`src/services/feed-normalization.ts` separates parsing from fetching and persistence. XML text conversion is disabled so numeric titles are not lost. Entity decoding makes metadata readable, while DTD rejection, disabled custom entity expansion, size/depth limits and React escaping maintain separate defenses. Hidden script/style content and full article bodies are not retained as summaries. Unknown or timezone-less dates stay unknown; Atom updated is modification evidence, not publication evidence.

`tests/feed-normalization.test.ts` uses synthetic source-shape fixtures and covers malformed dates, unsupported documents, URL/field limits and unsafe XML. `tests/ingestion.test.ts` verifies refresh state preservation and independent source success after a format failure. A failed source cannot legitimately gain a new last-success timestamp. These tests do not prove all XML variants or parser vulnerabilities are covered; XHTML constructs and XML base inheritance remain unsupported. See docs/FEED_NORMALIZATION.md.

**Question:** Why is substituting ingestion time for a missing publication date misleading, even when both timestamps are valid?

## Separate identifier mentions from evidence

`src/lib/cves.ts` recognizes bounded CVE syntax in stored titles/summaries, normalizes case and removes duplicates. It rejects malformed/embedded/overlong identifiers and caps output at 20 per article. It does not verify that a record exists. `src/services/intelligence.ts` checks page mentions against the local KEV table in one query; the UI separately labels that local evidence. Neither a source mention nor a keyword match proves the user's exposure. The local catalog can be stale; provenance/freshness still matters. References are built from validated identifier characters, not untrusted URLs.

Tests in `tests/cves.test.ts` and `tests/watchlists.test.ts` cover identifier boundaries, output bounds and local KEV evidence. The official CVE schema allows a four-digit year and 4–19 sequence digits: https://github.com/CVEProject/cve-schema/blob/main/schema/CVE_Record_Format.json . No NVD lookup, AI inference or remote article fetch is added.

## Literal watchlists and bounded persistence

`src/services/watchlists.ts` validates names/terms, saves edits transactionally and limits each workspace to 50 lists with at most 10 terms each. Matching uses parameterized SQLite instr conditions, so %, underscores and regex syntax remain literal text. Watchlist removal requires confirmation and deletes only the list/terms. `src/app/api/watchlists/route.ts` preserves the local Host/Origin boundary and request-size limit. Existing articles are matched at query time, so new and edited lists work immediately without rebuilding an index.

The SQLite case folding used for comparisons is ASCII; arbitrary-language case-insensitive matching remains a limitation. Substrings can overmatch, aliases can be missed, and only available metadata is searched. The browser suite checks creation/reload/edit/removal, explains matched terms and tests hostile-origin rejection. No notification or background monitoring daemon is introduced.

**Question:** Why should a CVE mention and a local KEV catalog match be presented as different kinds of evidence?

## Bounded browsing with explicit date semantics

`src/lib/intelligence-query.ts` validates publication dates, range order and page numbers before database work. `src/services/intelligence.ts` uses parameterized Drizzle conditions and a 25-record page size, with a maximum requested page of 10,000 to bound offsets. Count and page results share a read transaction. Sorting by publication timestamp then stable ID avoids duplicate/missing records across ties in an unchanged dataset. Concurrent refreshes can still move records between offset pages; cursor pagination is a future option.

Date filters use inclusive UTC days and exclude unknown publication dates, rather than substituting ingestion dates. The UI names this distinction. `tests/intelligence.test.ts` covers 103 records without duplication, UTC boundaries, unknown dates, combined filters, page clamping and malformed inputs. Browser tests cover paging beyond 100 and resetting filters. SQL parameterization is maintained; tests do not establish security certification.

**Question:** Why can sorting by a non-unique publication timestamp alone make pagination unstable?

## Action runtimes and repeatable CI failures

The Node version used inside a GitHub action is separate from the Node version setup-node installs for application commands. CI now pins official checkout, setup-node and upload-artifact releases that declare Node 24 runtimes, while the app continues testing on Node 22. Immutable commit references reduce exposure to changed release tags. Read-only repository permissions remain in place, and failure artifacts contain only isolated test fixtures.

The reported CI failure was a separate React state-lifetime bug: a key on the Settings section remounted its retention panel when preferences arrived. Moving the key to the preferences form preserves cleanup state. The regression test explicitly delays initial preferences until cleanup is in flight, reproduces the failure without timing sleeps, then verifies the success message survives. Increasing test timeouts would not fix a component that lost its state.

**Question:** Why can changing setup-node's application version fail to remove an action's Node runtime warning?

## Accessible controls support deliberate security decisions

The workspace now moves focus to new screen headings, supports a focusable skip-link destination, labels study progress, explicitly names collapsed navigation and announces successful saves without moving form focus. A keyboard regression test exposed a real class collision: Tailwind's collapse utility hid the navigation toggle. It now uses the distinct nav-toggle class. These changes keep important controls and feedback available without a mouse; they do not change authorization or input validation.

Review `src/components/dashboard.tsx`, `src/app/globals.css` and `e2e/accessibility.spec.ts`. Tests scan all six screens at desktop and 320px widths with axe's default rules, verify reflow, exercise skip/search/navigation by keyboard and check success feedback. Passing these tests is not a WCAG conformance claim: real screen-reader, forced-colors and zoom assessments remain. See docs/ACCESSIBILITY.md.

**Question:** Why can an automated accessibility scan pass even when a hidden but essential control is unusable?

## Making cleanup deliberate and bounded

`src/services/retention.ts` selects only unbookmarked article metadata older than 90 days by ingestion time. Publication dates are untrusted and may describe very old articles that were just imported, so they do not determine eligibility. The browser previews IDs and requires confirmation; the server validates the request, restricts age again, expires old previews and rechecks bookmark state in the DELETE predicate. A bookmark added after preview protects that record. Only previewed IDs can be deleted, up to 400, fitting the API's 32 KiB input budget. `src/app/api/retention/route.ts` applies the same local Host/Origin boundary as other mutations.

`tests/retention.test.ts` covers preview without deletion, exact cutoff boundaries, recent records, saved records, changes after preview, personal record preservation, malformed/stale plans and batching. The browser suite exercises confirmation and original bookmark preservation in a synthetic test database. Actual user data is never cleaned by tests. This is permanent record removal, not secure erasure: SQLite pages and backups can retain deleted data. There is no undo; back up first. Sources may reintroduce content, and free-text research notes retain their original URLs.

**Question:** Why must bookmark eligibility be checked again when deleting, rather than trusted from the preview?

## Respecting rate limits across restarts

`src/lib/feed-retry.ts` accepts Retry-After delay-seconds or HTTP-date syntax, then chooses the later of the provider deadline and a local exponential backoff. `src/services/feeds.ts` stores that deadline and the failure count in SQLite; skipped sources are not fetched, and a successful import resets the count. Migration 0002 preserves existing records. This prevents repeated refresh clicks or app restarts from bypassing a source's waiting period and reduces load during outages. The UI says retry **eligible**, since a fetch happens only on a later refresh while the app is open.

`tests/source-backoff.test.ts` simulates 429/503 failures, independently successful sources, closing/reopening the database, skipping early retries and recovery. `tests/feed-retry.test.ts` covers malformed/past headers, long provider delays and the local 24-hour backoff cap. Provider delays may exceed that cap. Extremely large valid numeric values saturate at year 9999 to avoid timestamp overflow. There is no randomized jitter or cross-process refresh lock yet; run one server.

**Question:** Why must retry eligibility be stored in the database instead of only in a browser timer?

## Closing the DNS validation gap

`src/lib/feed-network.ts` validates all DNS answers and supplies a validated address directly to the HTTPS socket lookup callback. Checking a hostname before calling ordinary fetch would leave a second lookup vulnerable to DNS rebinding. The native HTTPS request retains the source hostname for TLS certificate verification, disables socket reuse, rejects redirects and bounds the entire request. `tests/feed-network.test.ts` covers private/special IPv4/IPv6 destinations, mixed DNS answers, both lookup callback shapes, HTTP errors, oversized bodies and unsupported compression. This is defense in depth, not permission to fetch arbitrary URLs: fixed source allowlisting remains mandatory. Trusted source compromise, workstation compromise and network policy outside the application remain risks.

**Question:** Why must the address validated by the application be the same address used by the socket?

**Independent exercise:** Add deterministic tests for DNS timeouts and responses that stop halfway through a document.

## Atomic intelligence imports

`persistSource` in `src/services/feeds.ts` commits records and the source success timestamp together. A failure rolls back the whole source import; other sources still refresh independently. `tests/ingestion.test.ts` injects a database trigger failure on the second record and proves the first record and new freshness timestamp are rolled back. Existing bookmarks remain preserved by the upsert. Retention and authoritative deletion handling remain future work.

**Question:** What misleading state could appear if the success timestamp committed before all catalog records?

## Protecting localhost APIs

Implemented in `src/lib/security.ts` and `src/app/api/workspace/route.ts`. A malicious website may try to make your browser send requests to a local application, even when the server binds only to loopback. Exact Host validation rejects attacker-controlled DNS names pointing to localhost; Origin and Fetch Metadata validation reject cross-origin requests. Mutation bodies must be JSON and are streamed with a 32KiB cap. Tests in `tests/security.test.ts` exercise trusted origin, cross-origin, originless writes, rebinding hosts and size limits. Local malware or a compromised same-origin script remains outside this defense.

**Question:** Why does binding to 127.0.0.1 fail to replace Origin validation?

**Independent exercise:** Extend a copy of `validateRequest` to support one configurable local port without accepting arbitrary hosts.

## Treating threat intelligence as untrusted input

`src/services/feeds.ts` rejects XML entity declarations, validates catalog shapes, bounds network requests and only fetches fixed configured URLs. `src/lib/security.ts` rejects dangerous article links. React displays metadata and note bodies as text; no `dangerouslySetInnerHTML` is used. `tests/feeds.test.ts` covers malicious XML, unsafe links, deterministic identities and item caps. Text stripping is not a general HTML sanitizer: React escaping supplies the rendering boundary. A trusted-domain DNS compromise remains a residual SSRF risk until DNS pinning is added.

**Question:** Why is a public-looking URL insufficient evidence that a resolved address is public?

**Independent exercise:** Implement and test a pure function that recognizes IPv4 private and documentation ranges before wiring it into outbound networking.

## Persistence invariants

`migrations/0001_foundation.sql` makes article URLs unique and permits only one active session. The API uses parameterized Drizzle operations. `tests/database.test.ts` verifies migration setup, active-session uniqueness, preservation of bookmark state on content updates, and setting constraints. This protects data integrity independently of whether a button is disabled in the browser.

**Question:** Why should a database enforce one active session even if the UI prevents double clicks?

## Acceptance evidence is not feature code — November 30, 2026

The checklist in docs/PHASE_1_ACCEPTANCE.md separates implemented functionality, executed verification, unresolved decisions and work outside the approved release scope. A green test cannot prove actual spoken announcements, grant a publisher license or approve a public deployment. An explicitly documented limitation is also different from a user-approved exception. Review the F/V/N/D rows and the exact Git revision attached to evidence.

**Question:** Why does a successful synthetic browser test fail to prove a screen reader actually spoke an error message?

## Bounding the entire JSON read

src/lib/security.ts now combines the 32 KiB byte cap with a five-second total deadline and request-abort handling. Slow trickled chunks cannot reset the deadline. Cleanup does not await an uncooperative stream cancellation; rejected-body responses close their HTTP/1.1 connection. tests/request-body.test.ts and e2e/request-body.spec.ts check stalled/cancelled uploads, preserved data and a subsequent valid mutation. Pre-route header/socket deadlines and concurrency/rate limits remain distinct protections.

**Question:** How could awaiting cancellation in finally undo an otherwise correct read timeout?

**Independent exercise:** In a separate pure test fixture, compare a total deadline with a timeout that restarts after every chunk.

## Ownership fencing after interruption

src/services/feed-coordination.ts atomically claims an expiring SQLite owner token. src/services/feeds.ts verifies ownership within source/result transactions and conditionally releases only its own token. tests/feed-coordination.test.ts kills a test-owned process and checks recovery/cooldowns; late-result tests prove a former worker cannot overwrite a successor. Jitter only lengthens feed backoff. Already-sent requests, arbitrary suspension/clock changes and old unupdated processes remain limitations.

**Question:** Why does an expiring lease need an owner check at commit time and again at release time?

**Independent exercise:** Reproduce the stale-release race with two fake owners, then make release a conditional database update.
