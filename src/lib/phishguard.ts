import { z } from "zod";
export const phishguardPolicy = "phishguard-heuristics-v1" as const;
const pasted = (max: number) =>
  z
    .string()
    .max(max)
    .refine(
      (v) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v),
      "Unsupported control characters",
    );
export const phishguardInput = z
  .object({
    headers: pasted(6000),
    body: pasted(12000),
    sanitized: z.literal(true),
  })
  .strict()
  .refine(
    (v) => !!(v.headers.trim() || v.body.trim()),
    "Paste sanitized headers or content",
  );
export type PhishguardInput = z.infer<typeof phishguardInput>;
export const phishguardResult = z
  .object({
    policy: z.literal(phishguardPolicy),
    summary: z.enum([
      "Review indicators found",
      "No configured indicators matched",
    ]),
    indicators: z
      .array(
        z
          .object({
            id: z.string().max(60),
            title: z.string().max(160),
            category: z.enum([
              "identity",
              "links",
              "language",
              "authentication",
              "format",
            ]),
            evidence: z.string().max(400),
            explanation: z.string().max(600),
          })
          .strict(),
      )
      .max(20),
    identities: z
      .object({
        fromDomain: z.string().max(800).nullable(),
        replyToDomain: z.string().max(800).nullable(),
      })
      .strict(),
    authentication: z
      .array(
        z
          .object({ source: z.string().max(40), claim: z.string().max(400) })
          .strict(),
      )
      .max(4),
    urls: z
      .array(
        z
          .object({
            display: z.string().max(6500),
            host: z.string().max(800).nullable(),
            notes: z.array(z.string().max(200)).max(8),
          })
          .strict(),
      )
      .max(20),
    limitations: z.array(z.string().max(600)).max(20),
    nextSteps: z.array(z.string().max(400)).max(5),
  })
  .strict();
export type PhishguardResult = z.infer<typeof phishguardResult>;
// Original inert exercise. Loading it replaces the editor only on an explicit action.
export const phishguardExample = {
  headers:
    "From: Account Desk <alerts@harbor-lantern.example>\nReply-To: queue@helpdesk-review.example\nSubject: Urgent: verify your account now\nAuthentication-Results: receiver.example; spf=pass; dkim=pass; dmarc=fail",
  body: "Your account will be suspended today. Verify your password and one-time code at https://harbor-lantern.example@review-login.example/verify . Do not contact your normal help desk. This is an original fictional study sample.",
};
