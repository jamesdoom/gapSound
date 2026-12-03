import { progressionScenarios } from "./soc-progression";
import { packagedSocLogManifest } from "./soc-log-data";
import { socScenario, type SocScenario } from "./soc";
// Original fictional dataset. Documentation IPs and .example names are inert text.
const beginner: SocScenario = {
  id: "suspicious-sign-in",
  version: 1,
  policy: "soc-evidence-v1",
  title: "A suspicious sign-in at Harbor Lantern",
  difficulty: "beginner",
  description:
    "Triage a fictional authentication alert while separating suspicious access, approved automation and missing evidence.",
  objectives: [
    "Identify the strongest sign-in evidence.",
    "Distinguish approved automation from suspicious access.",
    "State what the available telemetry cannot establish.",
  ],
  scope:
    "All identities, systems and events are synthetic. Times are fixed UTC exercise times, not live intelligence. The supplied authentication, help-desk and runbook records are the complete evidence set for this exercise. No application-access, file-transfer or endpoint telemetry is supplied. IP addresses alone do not establish attribution or safety.",
  groundTruth:
    "The exercise author labels the Riley account activity as an unauthorized sign-in following password guessing: failures and a password-only success share a source, and the account holder denies the success. That supports investigation and identity verification through an established channel. It does not identify a real attacker or establish data theft. The service backup sign-in matches the fictional approved runbook and schedule; it is a benign comparison in this authored scenario, not a general allowlist rule.",
  evidence: [
    {
      id: "e1",
      at: "2026-01-07T09:00:00.000Z",
      source: "Authentication",
      text: "Account riley@harbor-lantern.example; source 203.0.113.24; result FAILURE; reason incorrect password; destination portal.harbor-lantern.example.",
    },
    {
      id: "e2",
      at: "2026-01-07T09:00:20.000Z",
      source: "Authentication",
      text: "Account riley@harbor-lantern.example; source 203.0.113.24; result FAILURE; reason incorrect password; same destination.",
    },
    {
      id: "e3",
      at: "2026-01-07T09:00:40.000Z",
      source: "Authentication",
      text: "Account riley@harbor-lantern.example; source 203.0.113.24; result FAILURE; reason incorrect password; same destination.",
    },
    {
      id: "e4",
      at: "2026-01-07T09:01:00.000Z",
      source: "Authentication",
      text: "Account riley@harbor-lantern.example; source 203.0.113.24; result SUCCESS; method password only; session synth-session-42. This record does not contain later application actions.",
    },
    {
      id: "e5",
      at: "2026-01-07T09:04:00.000Z",
      source: "Fictional help desk",
      text: "Ticket synth-ticket-17: Riley denies initiating or approving the 09:01 sign-in. For this controlled exercise, the ticket is an authenticated account-holder report.",
    },
    {
      id: "e6",
      at: "2026-01-07T09:05:00.000Z",
      source: "Authentication",
      text: "Account svc-backup@harbor-lantern.example; source 192.0.2.10; result SUCCESS; job synth-backup-daily. A separate account and source from the alert.",
    },
    {
      id: "e7",
      at: "2026-01-07T09:05:01.000Z",
      source: "Fictional approved runbook",
      text: "Approved daily backup: account svc-backup@harbor-lantern.example from 192.0.2.10 at 09:05 UTC, job synth-backup-daily. No other account or source is approved by this record.",
    },
  ],
  questions: [
    {
      id: "conclusion",
      prompt:
        "Which triage conclusion is supported by the supplied alert evidence?",
      correctChoiceId: "investigate",
      evidenceIds: ["e1", "e2", "e3", "e4", "e5"],
      choices: [
        {
          id: "investigate",
          text: "Investigate the Riley sign-in as suspicious access.",
          explanation:
            "The failures followed by success and the account-holder denial support investigating unauthorized access in this authored exercise.",
        },
        {
          id: "theft",
          text: "Declare that customer data was stolen.",
          explanation:
            "No supplied record describes application actions or data movement; a sign-in is not proof of data theft.",
        },
        {
          id: "ignore",
          text: "Ignore every event because documentation IPs are always safe.",
          explanation:
            "Documentation IPs make this dataset fictional; they are not a safety rule for the scenario being investigated.",
        },
      ],
    },
    {
      id: "evidence",
      prompt:
        "Which evidence pair most directly connects a successful sign-in to the account holder denying approval?",
      correctChoiceId: "e4-e5",
      evidenceIds: ["e4", "e5"],
      choices: [
        {
          id: "e4-e5",
          text: "E4 (success) and E5 (account-holder denial).",
          explanation:
            "These records connect the specific successful session with the authenticated denial in the controlled exercise.",
        },
        {
          id: "e1-e2",
          text: "E1 and E2 (failed passwords only).",
          explanation:
            "Failures show attempted access but do not alone demonstrate a successful session or an account-holder denial.",
        },
        {
          id: "e6-e7",
          text: "E6 and E7 (the backup job and runbook).",
          explanation:
            "These refer to the separate service account, not the Riley session.",
        },
      ],
    },
    {
      id: "benign",
      prompt: "Why is the backup sign-in an authored benign comparison?",
      correctChoiceId: "runbook",
      evidenceIds: ["e6", "e7"],
      choices: [
        {
          id: "runbook",
          text: "Its account, source, time and job match E7’s approved runbook.",
          explanation:
            "The controlled ground truth marks that matching job as approved. This does not approve the Riley account or every event from an IP.",
        },
        {
          id: "success",
          text: "Every successful authentication is legitimate.",
          explanation:
            "Success describes an authentication result, not whether the access was authorized.",
        },
        {
          id: "same",
          text: "It proves the earlier Riley session was approved.",
          explanation:
            "The backup account and job are separate; their approval does not explain the earlier account-holder denial.",
        },
      ],
    },
    {
      id: "limits",
      prompt: "What should the incident handoff say about possible data theft?",
      correctChoiceId: "unknown",
      evidenceIds: ["e4"],
      choices: [
        {
          id: "unknown",
          text: "Unknown from this evidence; request appropriate application/data-access telemetry.",
          explanation:
            "The provided scope and E4 stop at authentication. Missing telemetry supports an explicit unknown, not a positive or negative claim about theft.",
        },
        {
          id: "none",
          text: "Data theft is impossible because no export log appears here.",
          explanation:
            "An incomplete evidence set cannot prove that an unobserved action did not happen.",
        },
        {
          id: "confirmed",
          text: "Data theft is confirmed by three failed passwords.",
          explanation:
            "Failed passwords contain no evidence of data access or movement.",
        },
      ],
    },
  ],
};
export function socCatalog() {
  return [
    socScenario.parse(structuredClone(beginner)),
    socScenario.parse({
      ...structuredClone(beginner),
      id: "harbor-lantern-logs",
      title: "Harbor Lantern: multi-source log review",
      description:
        "Explore a captured synthetic authentication, DNS, HTTP, firewall, endpoint and cloud-audit dataset while preserving the original curated evidence and authored assessment.",
      scope:
        "All identities, systems and events are synthetic and fixed in UTC. E1–E7 remain the curated assessment evidence. Captured logs add partial multi-source context, including unrelated health/backup activity. They do not provide complete application/data-access coverage or a data-export event; missing events do not prove absence. Background failures and blocked traffic alone are not proof of compromise. IPs alone establish neither attribution nor safety.",
      logDataset: packagedSocLogManifest(),
    }),
    ...progressionScenarios().map((s) => socScenario.parse(s)),
  ];
}
