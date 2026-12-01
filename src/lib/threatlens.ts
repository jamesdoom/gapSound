import { z } from "zod";
import { cveId } from "./cve-record";
import { safeUrl } from "./security";
import { publisherNoticeSchema } from "./publisher-notices";
export const threatLevel = z.enum(["beginner", "intermediate", "advanced"]);
export const threatSelection = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("cve"), id: cveId }).strict(),
  z
    .object({
      kind: z.literal("text"),
      title: z.string().trim().min(1).max(200),
      text: z
        .string()
        .min(1)
        .max(8000)
        .refine((text) => text.trim().length > 0),
    })
    .strict(),
]);
export const threatQuestion = z
  .object({
    focus: z.enum(["evidence", "impact", "mitigation", "learning"]),
    question: z.string().trim().min(1).max(1000),
  })
  .strict();
export const threatQuestions = z.array(threatQuestion).max(10).default([]);
const token = z.string().regex(/^[a-f0-9]{64}$/);
const draftRequest = z
  .object({
    source: threatSelection,
    level: threatLevel,
    previewToken: token,
    questions: threatQuestions,
  })
  .strict();
const savedRequest = z
  .object({
    id: z.uuid(),
    revision: z.number().int().min(1).max(2147483646),
    questions: threatQuestions,
  })
  .strict();
export const threatAction = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("preview"),
      source: threatSelection,
      level: threatLevel,
    })
    .strict(),
  draftRequest.extend({
    action: z.literal("review"),
    engine: z.enum(["local", "ai"]).default("local"),
  }),
  draftRequest.extend({
    action: z.literal("save"),
    saveId: z.uuid(),
    confirmed: z.literal(true),
  }),
  savedRequest.extend({ action: z.literal("review-saved") }),
  savedRequest.extend({
    action: z.literal("save-followups"),
    confirmed: z.literal(true),
  }),
]);
export const threatListQuery = z.object({
  query: z.string().max(200).default(""),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
const text = z.string().max(2000),
  list = z.array(text).max(20);
const reference = z
  .object({
    label: z.string().max(200),
    url: z
      .string()
      .max(4000)
      .refine((url) => safeUrl(url) !== null),
  })
  .strict();
export const threatSource = z
  .object({
    kind: z.enum(["cve", "text"]),
    title: z.string().min(1).max(200),
    text: z.string().min(1).max(12000),
    fingerprint: token,
    cveId: cveId.nullable(),
    state: z.enum(["PUBLISHED", "REJECTED"]).nullable(),
    fetchedAt: z.iso.datetime().nullable(),
    technologies: z.array(z.string().max(1200)).max(3),
    cwes: z.array(z.string().regex(/^CWE-\d{1,8}$/)).max(20),
    cvss: z.number().min(0).max(10).nullable(),
    kev: z.boolean(),
    kevAction: z.string().max(2000).nullable(),
    references: z.array(reference).max(6),
    truncated: z.boolean(),
    publisherNotices: publisherNoticeSchema,
  })
  .strict();
export const threatOutput = z
  .object({
    version: z.literal(1),
    executiveSummary: text,
    explanations: z
      .object({ beginner: text, intermediate: text, advanced: text })
      .strict(),
    sourceReportedFacts: list,
    inferences: list,
    unverifiedClaims: list,
    affectedTechnologies: list,
    initialAttackVector: text.nullable(),
    vulnerabilityClassification: text.nullable(),
    attackPrerequisites: list,
    potentialImpact: text.nullable(),
    attackTechniques: z
      .array(
        z
          .object({
            id: z.string().regex(/^T\d{4}(?:\.\d{3})?$/),
            name: z.string().max(500),
          })
          .strict(),
      )
      .max(20),
    cweClassifications: z.array(z.string().regex(/^CWE-\d{1,8}$/)).max(20),
    indicators: z
      .array(
        z
          .object({
            value: z.string().min(1).max(200),
            evidenceId: z.literal("selected_source"),
          })
          .strict(),
      )
      .max(20),
    detectionOpportunities: list,
    mitigationRecommendations: list,
    secureCodingLessons: list,
    terminology: z
      .array(z.object({ term: z.string().max(100), definition: text }).strict())
      .max(10),
    learningResources: z.array(reference).max(6),
    assessmentQuestions: list,
    supportingReferences: z.array(reference).max(6),
    uncertainties: list,
  })
  .strict();
export const threatDocument = z
  .object({
    version: z.literal(1),
    engine: z.literal("local-worksheet"),
    provider: z.null(),
    model: z.null(),
    promptVersion: z.literal("threatlens-local-v1"),
    source: threatSource,
    level: threatLevel,
    output: threatOutput,
    turns: z.array(threatQuestion.extend({ answer: text })).max(10),
    publisherNotices: publisherNoticeSchema,
  })
  .strict();
export type ThreatSource = z.infer<typeof threatSource>;
export type ThreatOutput = z.infer<typeof threatOutput>;
export type ThreatDocument = z.infer<typeof threatDocument>;
export type ThreatQuestions = z.infer<typeof threatQuestions>;
