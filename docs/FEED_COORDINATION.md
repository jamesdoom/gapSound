# Feed refresh coordination — November 30, 2026

Migration 0011 adds one feed_refresh_state row per local database. A conditional SQLite UPDATE atomically claims a random owner token and a two-minute UTC lease. A refresh that finds an active owner returns without fetching or queuing another job. The existing in-process promise still coalesces ordinary same-process calls; the database gate also covers separate processes sharing the same database file.

Before each source, a transaction verifies/renews the current owner's unexpired lease, rechecks source eligibility and persists lastAttempt plus the source's minimum cooldown. No database transaction stays open across the network call. The existing transport still allows only fixed public HTTPS sources, rejects redirects and bounds each request to 15 seconds and 10 MiB.

Successful imports verify/renew ownership inside the same transaction as article/catalog changes and lastSuccess. Failure scheduling does likewise. An expired or replaced worker stops its refresh without writing a late success/failure or advancing to another source. Final release is conditional on the owner token, so an older worker cannot clear its replacement's lease. SQLite's [transaction rules](https://www.sqlite.org/lang_transaction.html) serialize writers; no process-local boolean is treated as a cross-process lock.

## Interruption and rollout

A killed process leaves a lease that becomes claimable after two minutes. Its attempted source retains its already-persisted cooldown; other due sources can resume. The SANS floor remains one hour and other feed floors remain 15 minutes. Reads and ordinary application restart do not reset attempts, retry deadlines or private records. A copied backup can contain an active lease; the same expiry recovery applies to its restored database.

Every process using the database must run the updated code. Stop/restart your existing dev server after updating; the agent does not stop your port 3000 server. Older code ignores this lease. Separate copies of a database do not coordinate with one another.

A lease is not an OS mutex or a guarantee that an already-sent HTTP request can be recalled. Long process suspension, system-clock jumps or work exceeding the lease may allow a replacement to start while an old request is still outstanding. Production request bounds are shorter than the lease, persisted source floors prevent immediate reattempts of that source, and ownership checks fence late database writes. The app does not renew expired ownership, overwrite a successor or bypass a cooldown to recover faster. Database contention can fail closed; no busy retry loop was added.

## Retry jitter

Feed failures now add a random 0–10% to exponential local backoff, clamped to the existing 24-hour local maximum. The per-source floor is the exponential base. The saved deadline is the later of that result and a valid provider Retry-After, including provider delays beyond 24 hours. Jitter is add-only and is persisted once; repeated refreshes/restarts do not redraw it. Successful attempts retain the existing minimum scheduling. There is no immediate retry, new background scheduler or increase in request frequency.

Sampling uses Node's [randomInt](https://nodejs.org/api/crypto.html#cryptorandomintmin-max-callback). Tests inject a deterministic sample. The shared scheduling helper defaults to no jitter, so the separate CVE lookup policy is unchanged.

## Verification and remaining gates

Tests cover concurrent independent SQLite claims, the exact expiry boundary, an old owner's release, late success/failure fencing, persisted jitter and source eligibility after reopen. A real child process holds a refresh during a synthetic fetch; another process skips, then after killing the owner new processes verify expiry recovery and preserved publisher cooldown. All fixture fetchers are synthetic. Migration coverage preserves legacy records, reruns harmlessly and rejects extra/null state keys. An invalid older success fixture was corrected to a recognized empty RSS channel rather than accidentally exercising failure backoff.

185 unit/component tests across 32 files, typecheck, strict lint and production build passed. All 58 Chrome browser cases passed with exit code 0 (2.1 minutes), including restart/restore and security workflows. Redacted secret scanning passed for 27 available commits and 153 non-ignored workspace files. No new hosted CI success is claimed. A verified pre-migration backup exists under ignored data/backups/pre-feed-lease-0011; migration 0011 was then applied locally. No dependency, publisher endpoint, authentication, paid service or desktop setting changed. Publisher permission and broader native accessibility gates remain open; this is Phase 1 hardening.
