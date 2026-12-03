import type { SocScenario } from "./soc";
type Question = SocScenario["questions"][number];
const q = (
  id: string,
  prompt: string,
  evidenceIds: string[],
  choices: [string, string, string][],
  correctChoiceId: string,
): Question => ({
  id,
  prompt,
  evidenceIds,
  correctChoiceId,
  choices: choices.map(([id, text, explanation]) => ({
    id,
    text,
    explanation,
  })),
});
export function progressionScenarios(): SocScenario[] {
  return [
    {
      id: "session-export-correlation",
      version: 1,
      policy: "soc-evidence-v1",
      title: "Harbor Lantern: a session behind the export",
      difficulty: "intermediate",
      description:
        "Correlate identity, session and application records while distinguishing approved work from an unauthorized export.",
      objectives: [
        "Join records using a session identifier rather than an IP alone.",
        "Separate recorded export delivery from unobserved onward movement.",
        "Choose a scoped, evidence-preserving response.",
      ],
      scope:
        "Original fictional curated records, fixed UTC times, .example identities and documentation IPs. No additional captured log dataset. The application audit records request completion and bytes returned, not destination storage or onward sharing. The authenticated account-holder report and approved change ticket are authoritative only inside this exercise. No executable response or real system connection is available.",
      groundTruth:
        "The authored unauthorized sequence is session sx-21: a password-only sign-in denied by Morgan, followed by export request rx-8 returning 4,096 bytes. The shared egress address alone cannot link a session; the exact session/request identifiers do. A separate approved export uses sx-22, a different actor and a ticket matching its scope. The provided records establish application delivery to sx-21, not the identity of a real attacker, the file contents or onward distribution. Preserve the audit trail, verify the report through the established channel and scope session containment through the fictional response procedure.",
      evidence: [
        {
          id: "i1",
          at: "2026-02-10T10:00:00.000Z",
          source: "Identity",
          text: "Morgan@harbor-lantern.example; session sx-21; password-only SUCCESS from shared egress 203.0.113.40. Source address is shared by multiple sessions.",
        },
        {
          id: "i2",
          at: "2026-02-10T10:01:00.000Z",
          source: "Application audit",
          text: "Request rx-8; session sx-21; actor Morgan; customer-summary export; status 200; response_bytes 4096; response completed. No payload contents are retained.",
        },
        {
          id: "i3",
          at: "2026-02-10T10:02:00.000Z",
          source: "Authenticated help desk",
          text: "Morgan denies initiating sx-21 or requesting rx-8. This controlled exercise treats the identity-verified account-holder report as authentic.",
        },
        {
          id: "i4",
          at: "2026-02-10T10:00:30.000Z",
          source: "Identity",
          text: "Analyst Quinn; session sx-22; phishing-resistant MFA SUCCESS from the same shared egress 203.0.113.40.",
        },
        {
          id: "i5",
          at: "2026-02-10T10:03:00.000Z",
          source: "Application audit",
          text: "Request rx-9; session sx-22; actor Quinn; monthly-count export; status 200; response_bytes 512; change ch-7.",
        },
        {
          id: "i6",
          at: "2026-02-10T09:50:00.000Z",
          source: "Approved change record",
          text: "ch-7 approves Quinn, monthly-count export, 10:00–10:10 UTC. It does not authorize Morgan or customer-summary export.",
        },
        {
          id: "i7",
          at: "2026-02-10T10:04:00.000Z",
          source: "Telemetry scope",
          text: "Application audit covers rx-8/rx-9 delivery. No response body, endpoint file record, destination-storage record or onward-transfer record is supplied.",
        },
        {
          id: "i8",
          at: "2026-02-10T10:05:00.000Z",
          source: "Fictional response procedure",
          text: "Preserve audit identifiers and scope; verify account ownership through the established channel; request targeted session containment and follow-on application evidence from the authorized responder. Do not erase logs or disable unrelated users solely for sharing an IP.",
        },
      ],
      hints: [
        {
          text: "Begin with identifiers that survive shared egress. Make a separate row for each actor and session before interpreting export activity.",
          evidenceIds: ["i1", "i4"],
        },
        {
          text: "Compare each export's session, actor and requested scope with the authenticated report and the approved change. A ticket applies only to its named scope.",
          evidenceIds: ["i2", "i3", "i5", "i6"],
        },
        {
          text: "Distinguish application delivery from payload contents and onward sharing. Read the telemetry scope and response procedure before writing a handoff.",
          evidenceIds: ["i7", "i8"],
        },
      ],
      questions: [
        q(
          "join",
          "Which join most strongly links the denied sign-in to the customer-summary export?",
          ["i1", "i2", "i3"],
          [
            [
              "session",
              "The exact sx-21 session identifier in I1 and I2, with I3's denial.",
              "The shared session ID connects the specific sign-in and application request; the authenticated denial provides authorization context.",
            ],
            [
              "ip",
              "The common source IP proves both users are the same person.",
              "Shared egress explicitly serves multiple sessions and cannot establish actor identity.",
            ],
            [
              "time",
              "Any nearby export must belong to Morgan.",
              "Nearby timestamps alone cannot distinguish sx-21 from sx-22.",
            ],
          ],
          "session",
        ),
        q(
          "delivery",
          "What does request rx-8 establish within this exercise?",
          ["i2", "i7"],
          [
            [
              "bytes",
              "The application completed a 4,096-byte response to sx-21; onward distribution remains unknown.",
              "I2 records completion and byte count. I7 withholds contents, endpoint and onward-transfer evidence.",
            ],
            [
              "attempt",
              "Only an attempted export; no response was returned.",
              "The completed response and nonzero byte count provide stronger evidence than a request alone.",
            ],
            [
              "public",
              "All customer records were published publicly.",
              "Neither the response body nor any public destination is supplied.",
            ],
          ],
          "bytes",
        ),
        q(
          "approval",
          "Why does change ch-7 not clear Morgan's export?",
          ["i2", "i5", "i6"],
          [
            [
              "scope",
              "It names Quinn and monthly-count, not Morgan and customer-summary.",
              "Authorization is scoped to the named actor and operation; matching time or egress cannot extend it.",
            ],
            [
              "all",
              "A change ticket approves all traffic during its window.",
              "I6 explicitly limits the actor and export scope.",
            ],
            [
              "mfa",
              "MFA on Quinn's session proves Morgan's password session is safe.",
              "Assurance for a different session does not authorize sx-21.",
            ],
          ],
          "scope",
        ),
        q(
          "response",
          "Which initial handoff best follows the supplied response procedure?",
          ["i1", "i2", "i3", "i8"],
          [
            [
              "preserve",
              "Preserve sx-21/rx-8 evidence, verify the report and request scoped session containment.",
              "I8 calls for preservation, established-channel verification and targeted action by the authorized responder.",
            ],
            [
              "erase",
              "Erase audit records to stop further exports.",
              "Deleting evidence does not revoke access and defeats preservation.",
            ],
            [
              "everyone",
              "Disable every user sharing 203.0.113.40.",
              "Shared egress is not an identity boundary; the procedure rejects IP-only broad disruption.",
            ],
          ],
          "preserve",
        ),
        q(
          "unknown",
          "Which claim remains unestablished?",
          ["i2", "i7"],
          [
            [
              "onward",
              "Who received any onward copy and exactly which records were in the response.",
              "The provided audit gives response size and request scope, not payload contents or onward destinations.",
            ],
            [
              "id",
              "Whether rx-8 names sx-21.",
              "I2 explicitly supplies that session identifier.",
            ],
            [
              "complete",
              "Whether the application recorded response completion.",
              "I2 explicitly records completion.",
            ],
          ],
          "onward",
        ),
      ],
    },
    {
      id: "cross-source-containment",
      version: 1,
      policy: "soc-evidence-v1",
      title: "Harbor Lantern: containment with incomplete clocks",
      difficulty: "advanced",
      description:
        "Reconcile clock uncertainty, denied cloud actions and bounded containment evidence without overstating impact or cleanup.",
      objectives: [
        "Distinguish event time, ingestion time and documented clock uncertainty.",
        "Assess outcomes and authorization across endpoint, cloud and change records.",
        "Separate containment evidence from proof of complete remediation.",
      ],
      scope:
        "Original fictional curated records only, fixed UTC display times. A1's timestamp is its ingestion time; its quoted device time is known to be three minutes fast, plus or minus one minute. Cloud server timestamps are the exercise reference. Telemetry is partial: no process hash, complete object history or post-containment endpoint review. Identities and documentation addresses are inert. No commands or real actions are available.",
      groundTruth:
        "The authored concern is an unapproved cloud token grant followed by a successful object read using token tk-9. The attempted deletion was denied and does not establish object deletion. A separate health-check token matches its approved scope. The endpoint event's corrected possible interval is 13:59–14:01 UTC, so it overlaps the 14:00 cloud grant and cannot establish their strict ordering or causation. Revocation and a later rejected request support containment of tk-9 in that observed request, not proof that every credential, persistence path or host is clean. Missing hashes/history and the limited post-response observation remain explicit unknowns.",
      evidence: [
        {
          id: "a1",
          at: "2026-03-04T14:06:00.000Z",
          source: "Endpoint ingestion",
          text: "host wk-7; process sync-helper; actor devon. Device event_time 14:03 UTC. Collector received at 14:06 UTC. Device clock is documented three minutes fast, uncertainty plus/minus one minute. No process hash, signature or parent is supplied.",
        },
        {
          id: "a2",
          at: "2026-03-04T14:00:00.000Z",
          source: "Cloud audit",
          text: "Server event_time; actor devon; token tk-9 granted object-read scope. Authenticated change owner denies approving tk-9 in this authored exercise. No endpoint process identifier is present.",
        },
        {
          id: "a3",
          at: "2026-03-04T14:01:00.000Z",
          source: "Cloud audit",
          text: "Token tk-9; request cr-1; object obj-17 READ; outcome SUCCESS; response_bytes 2048. No response body or onward-transfer evidence supplied.",
        },
        {
          id: "a4",
          at: "2026-03-04T14:02:00.000Z",
          source: "Cloud audit",
          text: "Token tk-9; request cr-2; object obj-17 DELETE; outcome DENIED; authorization failed. This event does not record a completed deletion.",
        },
        {
          id: "a5",
          at: "2026-03-04T14:02:30.000Z",
          source: "Approved health check",
          text: "Token tk-health; actor svc-health; request hc-1; metadata-read SUCCESS. Approved ticket ch-health names this actor, token, operation and time window only; it does not authorize tk-9.",
        },
        {
          id: "a6",
          at: "2026-03-04T14:04:00.000Z",
          source: "Response audit",
          text: "Authorized responder revoked token tk-9; service acknowledged revocation. No host cleanup or other credential review is recorded.",
        },
        {
          id: "a7",
          at: "2026-03-04T14:05:00.000Z",
          source: "Cloud audit",
          text: "Token tk-9; request cr-3; object READ; outcome DENIED; token revoked. This is the sole supplied post-revocation access test.",
        },
        {
          id: "a8",
          at: "2026-03-04T14:07:00.000Z",
          source: "Investigation scope",
          text: "No complete object-version history, other-token inventory, process lineage/hash or later endpoint review is available. Preserve the device and server timestamps with their meanings; request authorized identity, object-history and endpoint follow-up. Do not treat missing events as proof of absence.",
        },
      ],
      hints: [
        {
          text: "Label each timestamp by what it measures. Correct the device clock using both its offset and uncertainty before comparing it with the cloud reference.",
          evidenceIds: ["a1", "a2"],
        },
        {
          text: "Separate operation names from outcomes. Compare token identity and approved scope rather than treating all successes or all cloud actions alike.",
          evidenceIds: ["a3", "a4", "a5"],
        },
        {
          text: "Ask exactly which credential and observation the revocation evidence covers. Keep missing host, token and object history explicit in your handoff.",
          evidenceIds: ["a6", "a7", "a8"],
        },
      ],
      questions: [
        q(
          "clock",
          "What corrected interval can A1 support relative to the 14:00 cloud grant?",
          ["a1", "a2"],
          [
            [
              "overlap",
              "13:59–14:01 UTC; it overlaps the grant, so strict ordering is unresolved.",
              "14:03 minus three minutes gives 14:00, with plus/minus one minute uncertainty. Ingestion at 14:06 is a different measurement.",
            ],
            [
              "later",
              "The process definitely started six minutes after the grant.",
              "14:06 is ingestion time, not the corrected device event time.",
            ],
            [
              "cause",
              "The device record proves that the process caused the token grant.",
              "An overlapping interval and actor label do not supply a process-to-token causal link.",
            ],
          ],
          "overlap",
        ),
        q(
          "impact",
          "Which object-impact statement is supported?",
          ["a3", "a4", "a8"],
          [
            [
              "read",
              "A successful read returned 2,048 bytes; the supplied deletion attempt was denied.",
              "A3 records successful delivery; A4 explicitly records a denied deletion. Complete object history is still unavailable.",
            ],
            [
              "deleted",
              "The DELETE operation name confirms obj-17 was deleted.",
              "Operation names express the requested action; its denied outcome does not establish completion.",
            ],
            [
              "nothing",
              "The denied deletion proves no data was accessed.",
              "The separate earlier read succeeded and returned bytes.",
            ],
          ],
          "read",
        ),
        q(
          "benign",
          "How should the health-check event affect assessment of tk-9?",
          ["a2", "a5"],
          [
            [
              "separate",
              "Treat tk-health as the scoped approved comparison; it does not authorize tk-9.",
              "The ticket names a separate token, actor and operation and explicitly excludes tk-9.",
            ],
            [
              "approve",
              "Any approved cloud request clears all tokens for that time.",
              "A narrowly scoped approval cannot be generalized to unrelated credentials.",
            ],
            [
              "malicious",
              "Every successful metadata read is malicious.",
              "The authored approved health check provides contrary authorization context.",
            ],
          ],
          "separate",
        ),
        q(
          "containment",
          "What do revocation and request cr-3 establish?",
          ["a6", "a7", "a8"],
          [
            [
              "bounded",
              "tk-9 was revoked and rejected for the observed later request; broader cleanup remains unverified.",
              "The response audit and single denial support a scoped containment observation, not complete remediation.",
            ],
            [
              "clean",
              "All credentials and wk-7 are clean.",
              "No other-token inventory or endpoint review is supplied.",
            ],
            [
              "failed",
              "Revocation failed because a request was attempted afterward.",
              "An attempted request can be denied; A7 records token-revoked denial.",
            ],
          ],
          "bounded",
        ),
        q(
          "attribution",
          "Which conclusion about sync-helper is justified?",
          ["a1", "a2", "a8"],
          [
            [
              "unknown",
              "Its relationship to tk-9 and whether its binary is malicious remain unproven.",
              "The record lacks hash/lineage and a shared process identifier; clock overlap alone does not establish causation or binary classification.",
            ],
            [
              "known",
              "Its filename proves a known malware family.",
              "A process name is not a unique binary identity or a verified malware classification.",
            ],
            [
              "safe",
              "No supplied hash means it must be safe.",
              "Missing evidence cannot establish safety.",
            ],
          ],
          "unknown",
        ),
        q(
          "handoff",
          "Which follow-up best preserves the evidence limits?",
          ["a1", "a6", "a8"],
          [
            [
              "followup",
              "Preserve timestamp meanings/uncertainty and request authorized token, object-history and endpoint review.",
              "This retains reproducible timing and explicitly pursues the missing evidence named in A8.",
            ],
            [
              "close",
              "Close as fully remediated after one denied request.",
              "The observation is narrower than complete identity and host remediation.",
            ],
            [
              "rewrite",
              "Replace device time with ingestion time and discard the originals.",
              "That loses provenance and falsely asserts a precise event sequence.",
            ],
          ],
          "followup",
        ),
      ],
    },
  ];
}
