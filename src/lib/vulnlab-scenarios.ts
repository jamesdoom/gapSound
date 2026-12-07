import { vulnLabScenario } from "./vulnlab";

// Original fictional evidence, never evaluated, imported or sent to a target.
export function vulnLabCatalog() {
  return [
    vulnLabScenario.parse({
      id: "invoice-ownership",
      version: 1,
      policy: "vulnlab-static-v1",
      title: "Invoice access: authentication versus ownership",
      difficulty: "beginner",
      description:
        "Review an original fictional invoice handler and decide which access-control claim its supplied evidence supports.",
      objectives: [
        "Separate authentication from object authorization",
        "Tie findings to supplied code lines",
        "Choose a scoped fix and regression test",
        "Preserve unknowns without claiming exploitation",
      ],
      scope:
        "Static review only. These are inert excerpts from a fictional application, not a running target or a complete repository. No credentials, payloads, executable lab, model or external connection is provided.",
      evidence: [
        {
          id: "handler",
          kind: "code",
          source: "invoice-route.ts (fictional excerpt)",
          text: '01  router.get("/invoices/:id", requireSession, async (req, res) => {\n02    if (!isUuid(req.params.id)) return res.status(400).end();\n03    const invoice = await db.get(\n04      "SELECT id, account_id, total FROM invoices WHERE id = ?",\n05      [req.params.id]\n06    );\n07    if (!invoice) return res.status(404).end();\n08    return res.json(invoice);\n09  });',
        },
        {
          id: "session",
          kind: "code",
          source: "session.ts (fictional excerpt)",
          text: "01  function requireSession(req, res, next) {\n02    if (!req.session?.accountId) return res.status(401).end();\n03    return next();\n04  }",
        },
        {
          id: "model",
          kind: "context",
          source: "Fictional data model",
          text: "Each invoice has a unique UUID id and an account_id owner. Accounts may have many invoices. The supplied excerpts show no additional object-authorization middleware or database row-level security policy; whether either exists elsewhere is unknown.",
        },
        {
          id: "requirements",
          kind: "context",
          source: "Authored review requirements",
          text: "A signed-in account may read only its own invoice. A missing or unauthorized invoice should produce the same generic 404 response. Tests must cover allowed same-account access, denied cross-account access and missing invoices. No runtime, production incident or deployment evidence is supplied.",
        },
      ],
      questions: [
        {
          id: "boundary",
          prompt:
            "Which finding is supported by the handler and session excerpts?",
          correctChoiceId: "ownership",
          evidenceIds: ["handler", "session", "model"],
          choices: [
            {
              id: "ownership",
              text: "The shown read lacks an account-ownership condition; a session check alone does not establish object authorization.",
              explanation:
                "Handler lines 03–05 select only by invoice id; session lines 01–03 require an account but never compare it with the invoice owner.",
            },
            {
              id: "uuid",
              text: "A valid UUID proves the invoice belongs to the signed-in account.",
              explanation:
                "Identifier syntax does not prove ownership or permission.",
            },
            {
              id: "injection",
              text: "The shown parameterized query proves SQL injection is the access-control flaw.",
              explanation:
                "A bound value is shown. The supported issue is the absent ownership check, not demonstrated SQL injection.",
            },
          ],
        },
        {
          id: "remediation",
          prompt: "Which change best meets the stated ownership requirement?",
          correctChoiceId: "scope-query",
          evidenceIds: ["handler", "requirements"],
          choices: [
            {
              id: "scope-query",
              text: "Bind both invoice id and the trusted session account id in the read, then return generic 404 when no authorized row is found.",
              explanation:
                "Scope the database lookup to the authenticated owner and preserve the indistinguishable missing/unauthorized response requirement.",
            },
            {
              id: "client-owner",
              text: "Use an account id supplied by the browser as the ownership authority.",
              explanation:
                "An attacker-controlled account id cannot replace trusted session identity.",
            },
            {
              id: "hide-link",
              text: "Hide invoice links for other accounts while keeping the server handler unchanged.",
              explanation:
                "UI visibility does not enforce server-side object authorization.",
            },
          ],
        },
        {
          id: "regression",
          prompt:
            "Which regression check addresses the missing boundary without breaking intended access?",
          correctChoiceId: "two-accounts",
          evidenceIds: ["requirements", "model"],
          choices: [
            {
              id: "two-accounts",
              text: "Use two fictional accounts: each can read its own invoice; a cross-account or missing invoice returns generic 404.",
              explanation:
                "This checks the authorization boundary and the required allowed and missing-object paths.",
            },
            {
              id: "uuid-only",
              text: "Test only that malformed UUIDs are rejected.",
              explanation:
                "Syntax checks do not exercise ownership for valid identifiers.",
            },
            {
              id: "deny-all",
              text: "Return 404 for every invoice and treat that as a complete fix.",
              explanation:
                "Denying intended access does not satisfy the requirement to serve an authorized account's own invoices.",
            },
          ],
        },
        {
          id: "limits",
          prompt: "Which conclusion respects the limits of this static review?",
          correctChoiceId: "unknown",
          evidenceIds: ["model", "requirements"],
          choices: [
            {
              id: "unknown",
              text: "The excerpt supports an ownership-check concern; deployed behavior, other controls and actual unauthorized access remain unverified.",
              explanation:
                "No complete application, deployment policy or incident evidence was supplied. A code-review finding is not proof of exploitation.",
            },
            {
              id: "breach",
              text: "These excerpts prove that production invoices were stolen.",
              explanation: "No production or incident evidence is present.",
            },
            {
              id: "secure",
              text: "Parameterized SQL establishes that the whole application is secure.",
              explanation:
                "Parameter binding addresses a different boundary and does not prove overall security.",
            },
          ],
        },
      ],
      groundTruth:
        "The original handler validates identifier syntax and requires a session, but its supplied read does not bind invoice ownership to the trusted session account. Scope the read to both values, preserve generic 404 behavior and test allowed, cross-account and missing-object cases. Other deployed controls and actual exploitation remain unknown. This authored static review neither executes a fix nor certifies application security.",
    }),
  ];
}
