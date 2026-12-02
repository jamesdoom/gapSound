import { z } from "zod";
export const academyTopics = [
  { id: "sql-injection", name: "SQL injection", path: "sql-injection" },
  { id: "xss", name: "Cross-site scripting", path: "cross-site-scripting" },
  { id: "authentication", name: "Authentication", path: "authentication" },
  { id: "access-control", name: "Access control", path: "access-control" },
  { id: "csrf", name: "CSRF", path: "csrf" },
  { id: "ssrf", name: "SSRF", path: "ssrf" },
  { id: "path-traversal", name: "Path traversal", path: "file-path-traversal" },
  {
    id: "command-injection",
    name: "Command injection",
    path: "os-command-injection",
  },
  { id: "api-testing", name: "API testing", path: "api-testing" },
  { id: "business-logic", name: "Business logic", path: "logic-flaws" },
  {
    id: "web-cache",
    name: "Web cache vulnerabilities",
    path: "web-cache-poisoning",
  },
  { id: "web-llm", name: "Web LLM attacks", path: "llm-attacks" },
] as const;
export const academyTopic = z.enum(academyTopics.map((t) => t.id));
export const academyDifficulty = z.enum([
  "unspecified",
  "apprentice",
  "practitioner",
  "expert",
]);
export const academyStatus = z.enum([
  "not-started",
  "in-progress",
  "completed",
]);
export function academyUrl(value: string): string | null {
  if (value.length > 1000 || /[\s\\%?#]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.hostname !== "portswigger.net" ||
      url.port ||
      url.username ||
      url.password ||
      !/^\/web-security\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*\/?$/.test(
        url.pathname,
      )
    )
      return null;
    return url.href.replace(/\/$/, "");
  } catch {
    return null;
  }
}
const fields = z.object({
  title: z.string().trim().min(1).max(200),
  topic: academyTopic,
  url: z
    .string()
    .trim()
    .max(1000)
    .refine(
      (v) => academyUrl(v) !== null,
      "Use an official HTTPS Academy reference without a query or fragment",
    )
    .transform((v) => academyUrl(v)!),
  difficulty: academyDifficulty,
  status: academyStatus,
});
const target = z.object({
  id: z.uuid(),
  revision: z.number().int().min(1).max(500),
});
export const academyAction = z.discriminatedUnion("action", [
  fields.extend({ action: z.literal("create"), id: z.uuid() }).strict(),
  fields.extend({ action: z.literal("edit"), ...target.shape }).strict(),
  target.extend({ action: z.literal("archive") }).strict(),
  target.extend({ action: z.literal("restore") }).strict(),
]);
export const academyQuery = z.object({
  query: z.string().trim().max(200).default(""),
  topic: z.union([z.literal(""), academyTopic]).default(""),
  difficulty: z.union([z.literal(""), academyDifficulty]).default(""),
  status: z.union([z.literal(""), academyStatus]).default(""),
  archived: z.enum(["active", "archived", "all"]).default("active"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
export type AcademyFields = z.infer<typeof fields>;
