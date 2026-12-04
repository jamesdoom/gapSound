# SOC scenario progression and feedback — GS-404

Open **SOC Simulator**. The suggested study order is beginner, intermediate, then advanced. Every scenario remains available without score locks; the one-active-case rule still applies. The first catalog version without a completed attempt is suggested for practice. Completed and ended counts apply to the exact listed scenario version, not mastery, certification, study time or an unassisted score. Repeated completions count as separate attempts.

## New original scenarios

- **Harbor Lantern: a session behind the export** — intermediate, eight curated records and five questions. Correlate session/request identifiers across identity and application records; distinguish a scoped approved export from a denied-by-owner session; separate recorded response delivery from unknown contents and onward sharing.
- **Harbor Lantern: containment with incomplete clocks** — advanced, eight curated records and six questions. Correct a device timestamp with uncertainty, distinguish ingestion from event time, interpret successful reads versus denied deletion, and separate observed token containment from complete remediation.

All records are fictional, fixed in UTC and displayed locally as well. These cases use curated evidence only; the separate GS-402 scenario retains its 155 captured log events. No commands, imports, source connections, arbitrary URLs, AI or paid services are used. Static response-procedure text records a learning exercise, not an executable action.

In the advanced case, A1's displayed UTC timestamp is explicitly its **ingestion** time. Its quoted device time is three minutes fast with plus/minus one minute uncertainty; the corrected possible interval is 13:59–14:01 UTC. The analyst timeline preserves the source timestamp and its source/summary rather than silently correcting or claiming a precise causal order. Add annotations to preserve that distinction in private investigations/reports.

## Progressive hints

Each new scenario freezes three bounded authored hints with supporting evidence references when started. Reveal the next hint explicitly. Unrevealed hint text is omitted from case/catalog responses; choice explanations and keys remain unavailable until final submission. Hints guide evidence review without selecting answers automatically.

Reveals persist across navigation, application restart and private backups. They do not advance the answer revision, overwrite unsaved selections, alter analyst journals, change grades or infer training time. Hint use is visible on the retained case, so its result must not be interpreted as an unassisted assessment. No point deduction is applied.

Migration 0027 adds a separate per-case reveal/receipt table. The server permits only the next tier for an active frozen case/version and stores it atomically with its exact retry receipt. Identical uncertain retries remain valid after later progress or closure; conflicting IDs and stale/skipped tiers are refused. The unique case/tier constraint and three-tier maximum bound retained reveals to 600 for the existing 200-case capacity. No separate unbounded receipt stream exists. Closed cases retain previously revealed hints but cannot reveal more.

Original GS-401/402 snapshots have no hint field and receive no retroactive hints or rewrites. Earlier results, journals, reports and cases remain retained. New scenarios and their hints are frozen per case; a later catalog version cannot change their grading or explanation text.

## Evidence-linked feedback

Final submission still requires every question. Deterministic authored-key feedback includes the selected and correct explanations, the frozen ground-truth summary and links back to supporting evidence. Expand **Explain every choice** to inspect the explanation for each distractor as well. The explanation text comes from that case's frozen scenario, including older completed cases; stored results are not rewritten.

Ended cases remain ungraded and do not expose choice explanations or ground truth. Completed cases can be reopened from **SOC case history** after restart; only an active case opens automatically. To answer again, explicitly start a new attempt after the active case is completed or ended.

Local Host/Origin/Fetch Metadata guards, no-store responses, strict field/count/size validation and bounded request-body reads remain in force. Hints are escaped plain text with constructed same-page evidence anchors. No deletion or automatic expiry is added; private unencrypted backups retain hint-use history.

[GS-405 temporary local PhishGuard analysis](PHISHGUARD.md) is implemented. [GS-406 retained PhishGuard history/reports](PHISHGUARD_HISTORY.md) are implemented. [GS-407 learning connections](DEFENSIVE_LEARNING.md) use completed case metadata or saved analyst records without copying keys, scores or training time. Native Phase 4 acceptance remains GS-408 with permission; Narrator, browser zoom and Windows contrast settings are unchanged. Phase 2 live-AI gates remain deferred/open.
