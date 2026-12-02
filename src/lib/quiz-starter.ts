import { quizDocument } from "./quizzes";
// Original fictional exercises. Stable identities allow idempotent explicit creation.
export const starterQuiz = quizDocument.parse({
  version: 1,
  title: "Original defensive reasoning sampler",
  description:
    "Four fictional exercises: one authored-key multiple-choice item and three answer-guide self-assessments. No code executes; this is not certification or a mastery measurement.",
  tags: ["defensive-reasoning"],
  references: [
    "https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html",
    "https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html",
  ],
  questions: [
    {
      id: "a1000000-0000-4000-8000-000000000001",
      kind: "choice",
      prompt:
        "A fictional invoice API checks that a caller is signed in, then returns whichever invoice ID the request supplies. Which change directly addresses access to another user's invoice?",
      guide:
        "Check on the server that this caller is permitted to access this invoice before returning it. Identity alone does not establish permission for each object.",
      correctChoiceId: "b1000000-0000-4000-8000-000000000001",
      choices: [
        {
          id: "b1000000-0000-4000-8000-000000000001",
          text: "Enforce the caller's permission for the requested invoice on each request.",
          explanation:
            "This checks the subject-to-object permission at the point of access.",
        },
        {
          id: "b1000000-0000-4000-8000-000000000002",
          text: "Hide invoice links in the browser interface.",
          explanation:
            "A caller can still submit requests outside that interface; hiding a link does not enforce server permissions.",
        },
        {
          id: "b1000000-0000-4000-8000-000000000003",
          text: "Treat a successful sign-in as permission to read every invoice.",
          explanation:
            "Authentication identifies a caller; it does not establish that caller's permission for every invoice.",
        },
      ],
    },
    {
      id: "a1000000-0000-4000-8000-000000000002",
      kind: "short-answer",
      prompt:
        "A fictional alert says a script was launched on a workstation. What evidence would you collect before deciding whether it was malicious?",
      code: "",
      guide:
        "Separate the observed process launch from a conclusion about intent. Consider the command and parent process, account and host context, relevant timestamps and corroborating records, and plausible authorized activity. State what remains unknown; an alert alone does not establish compromise.",
    },
    {
      id: "a1000000-0000-4000-8000-000000000003",
      kind: "interview",
      prompt:
        "Explain authentication and authorization using a fictional document service. Include an example where sign-in succeeds but access should be denied.",
      code: "",
      guide:
        "Distinguish identifying a caller from deciding that caller's permitted action on a resource. For example, a signed-in user may still lack permission to read another team's document. Describe where the permission decision is enforced; there is no automatic assessment of your explanation.",
    },
    {
      id: "a1000000-0000-4000-8000-000000000004",
      kind: "code-review",
      prompt:
        "Review this inert pseudocode. Identify the trust boundary and describe a safer query construction approach. Do not execute anything.",
      code: 'query = "SELECT title FROM documents WHERE owner = " + request.owner\nrows = database.query(query)',
      guide:
        "Untrusted request text is being concatenated into SQL syntax. Describe using a parameterized query with separate bound values. Also distinguish safe query construction from the separate permission check for which documents a caller may access. This pseudocode is displayed only; no query runs.",
    },
  ],
});
