import type { AiPolicy } from "../../src/lib/ai/contracts";
export const demonstrationAiPolicy: AiPolicy = {
  revision: 0,
  maxInputTokens: 4096,
  maxOutputTokens: 1024,
  timeoutMs: 5000,
  maxAttempts: 1,
  dailyTokens: 50000,
  dailyRequests: 20,
};
export const demonstrationAiOutput = {
  version: 1 as const,
  summary: "Synthetic review only.",
  reportedFacts: [
    { evidenceId: "synthetic_1", statement: "A supplied synthetic statement." },
  ],
  inferences: [],
  unverifiedClaims: ["No independent verification."],
  missingInformation: ["Actual exposure is unknown."],
};
export const demonstrationAiStatus = {
  mode: "disabled",
  liveProvider: null,
  liveModel: null,
  liveRequests: 0,
  liveCostUsd: 0,
  policy: demonstrationAiPolicy,
  day: "2026-12-01",
  usage: {
    day: "2026-12-01",
    requests: 0,
    attempts: 0,
    chargedTokens: 0,
    reservedTokens: 0,
    inputTokens: 0,
    outputTokens: 0,
    succeeded: 0,
    failed: 0,
  },
  diagnosticRunning: false,
  interruptedReservation: false,
  reservationExpiresAt: null,
};
