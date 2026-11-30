# JSON upload bounds — November 30, 2026

The shared boundedJson helper in src/lib/security.ts enforces a 32 KiB byte limit and a five-second total body-read deadline. The deadline begins when the route starts parsing the body and does not restart for each chunk. All eight JSON mutation routes use it: workspace, briefings, watchlists, objectives, reviews, CVEs, retention and notebook. Host/Origin/Fetch Metadata validation still runs first; schema validation and services run only after a complete accepted JSON body.

Only application/json is accepted (case-insensitive, with optional parameters such as charset). Lookalike types such as application/jsonp are rejected. A declared Content-Length over 32 KiB rejects early; streamed byte counting remains authoritative when the header is absent or understated. Valid UTF-8 split across chunks is assembled before decoding. Empty chunks are not retained.

A deadline or request abort rejects pending reads. Cleanup clears the timer, removes the abort listener, requests stream cancellation without waiting for its underlying promise and releases the reader lock. Cancellation rejection does not replace the original validation error. [Node's Web Streams documentation](https://nodejs.org/api/webstreams.html#readablestreamdefaultreadercancelreason) distinguishes a read promise from cancellation completion; awaiting cancellation unconditionally can defeat the deadline for an uncooperative stream.

## Rejected connection behavior

Body-parse rejection returns the existing generic 400 JSON response, with Connection: close on the supported local Node HTTP/1.1 server. Successful requests retain ordinary connection handling. Schema errors that share a parsing catch also close the connection conservatively. No request body, abort reason, private title or diagnostic stack is returned/logged by application code.

The first production stalled-upload test exposed an uncaught ERR_INVALID_STATE in Next.js 16.4.6's request-stream adapter when a cancelled upload later ended. Closing the rejected HTTP connection removed that failure in the repeated production check; no framework patch or global exception handler was added. The targeted repeat passed without that diagnostic; final full-suite evidence is recorded below.

## Evidence and limits

Unit tests cover exactly 32 KiB, split UTF-8, understated Content-Length, malformed JSON/stream errors, prior and in-flight abort, fixed deadline under trickled chunks, never-settling/rejected cancellation and cleared timers/unlocked readers. A real HTTP test sends complete valid JSON with chunked framing but withholds the HTTP end marker. After rejection it verifies the plan is unchanged, confirms Connection: close and performs a normal save. Another HTTP scenario verifies rejected-body headers across all eight mutation routes. Fixtures use temporary databases on test-owned loopback ports; no publisher calls or personal-data mutation is involved.

179 unit/component tests, typecheck, strict lint and production build passed. The first full run passed 57 cases and found a malformed-body fixture being JSON-encoded by the HTTP test client, which correctly exercised schema validation instead. Sending raw bytes corrected the fixture; direct production checks confirmed 400/Connection: close for all eight routes. The final full rerun passed all 58 Chrome/HTTP cases with exit code 0 (2.1 minutes), without the stream-close diagnostic. No new hosted CI success is claimed. Redacted secret scanning passed for all 26 available commits and 148 non-ignored workspace files. No dependency, migration, user server, desktop setting, public deployment or authentication change was needed.

This is a parser wait/size boundary, not a complete denial-of-service defense. It does not impose a TCP/header deadline before routing, a hard real-time timer during event-loop stalls, a concurrency cap or a write rate limit. Next/Node connection handling still owns transport cleanup. Feed cross-process locking and other residual risks remain in SECURITY.md. Phase 1 native accessibility/publisher gates remain open.
