import type {
  ThreatSource,
  ThreatOutput,
  ThreatQuestions,
} from "../lib/threatlens";
export function localThreatOutput(source: ThreatSource): ThreatOutput {
  const rejected = source.state === "REJECTED";
  const facts: string[] = [];
  if (source.cveId)
    facts.push(
      `Selected stored identifier: ${source.cveId}${source.state ? "; CVE Program state: " + source.state : "; no validated CVE Program record"}.`,
    );
  if (rejected)
    facts.push(
      "The source rejects this identifier; do not treat it as a current published vulnerability.",
    );
  if (!rejected && source.cvss !== null)
    facts.push(
      `Primary source-reported CVSS: ${source.cvss.toFixed(1)}. Severity does not establish exploitation or local exposure.`,
    );
  if (source.kev)
    facts.push(
      "Matched the stored CISA KEV catalog. Check its dates/current source; this does not establish local exposure.",
    );
  return {
    version: 1,
    executiveSummary:
      "Local review worksheet only. No AI model analyzed this material; unsupported attack details remain unknown.",
    explanations: {
      beginner:
        "This worksheet separates what a source says from what is unknown. A severe vulnerability does not prove that your computer is affected or compromised.",
      intermediate:
        "Review source state, dates, affected-product claims and independent exploitation evidence separately. Verify the installed version and vendor guidance before judging applicability.",
      advanced:
        "Treat source assertions as provenance-bound evidence, not validated environmental facts. Correlate version applicability, prerequisites, exposure and telemetry before assessing a feasible attack path.",
    },
    sourceReportedFacts: facts,
    inferences: [],
    unverifiedClaims:
      source.kind === "text"
        ? [
            "The submitted material has not been independently verified or interpreted by an AI model.",
          ]
        : [],
    affectedTechnologies: rejected ? [] : source.technologies,
    initialAttackVector: null,
    vulnerabilityClassification:
      !rejected && source.cwes.length
        ? "Source-reported CWE identifiers; not independently checked against a CWE catalog."
        : null,
    attackPrerequisites: [],
    potentialImpact: null,
    attackTechniques: [],
    cweClassifications: rejected ? [] : source.cwes,
    indicators: [],
    detectionOpportunities: [],
    mitigationRecommendations: source.kevAction
      ? [
          "CISA required action as stored (not a verified available patch): " +
            source.kevAction.slice(0, 1800),
        ]
      : [],
    secureCodingLessons: [
      "No code was evaluated. Use version-specific vendor guidance and a code review before drawing implementation lessons.",
    ],
    terminology: [
      {
        term: "Source-reported",
        definition:
          "A statement retained from a selected source, without independent verification.",
      },
      {
        term: "Unknown",
        definition:
          "The selected evidence does not establish this field; an empty result is not evidence of safety.",
      },
    ],
    learningResources: source.references,
    assessmentQuestions: [
      "Which statements are supported by the selected source?",
      "What information would establish version applicability and local exposure?",
      "Which unknowns require vendor guidance or telemetry before action?",
    ],
    supportingReferences: source.references,
    uncertainties: [
      "This is a deterministic worksheet, not AI-generated attack analysis.",
      "Local exposure, attack vector, prerequisites, actual impact, indicators and detection coverage have not been assessed.",
      ...(rejected
        ? [
            "The CVE identifier is rejected. Verify the rejection and any replacement identifier before relying on older claims.",
          ]
        : []),
      ...(rejected && source.kev
        ? [
            "Rejected CVE and stored KEV membership conflict; verify source identity and current guidance.",
          ]
        : []),
      ...(source.truncated
        ? [
            "The selected projection is clipped; consult the original source for omitted material.",
          ]
        : []),
    ],
  };
}
export function localThreatTurns(
  source: ThreatSource,
  questions: ThreatQuestions,
) {
  const guidance = {
    evidence:
      "Check original source state and dates. Separate source statements, hypotheses and missing evidence.",
    impact:
      "Actual impact is not assessed. Severity and catalog membership do not establish that a local system is exposed or compromised.",
    mitigation: source.kevAction
      ? "Review the stored CISA action and current vendor guidance. The worksheet does not verify patch availability or execute remediation."
      : "Obtain current vendor guidance and confirm the affected version. No remediation has been verified or executed.",
    learning:
      "Use the source references to define unfamiliar terms, identify unknowns and formulate a testable research question. No quiz grading or autonomous investigation occurs.",
  };
  return questions.map((question) => ({
    ...question,
    answer:
      "Local follow-up worksheet: no AI model interpreted your question. " +
      guidance[question.focus],
  }));
}
