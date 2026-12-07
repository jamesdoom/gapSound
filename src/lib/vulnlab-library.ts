import { vulnLabScenario, type VulnLabScenario } from "./vulnlab";

// Original fictional static cases. These strings are never evaluated or fetched.
export function expandedVulnLabCases(foundation: VulnLabScenario) {
  const ownership = vulnLabScenario.parse({
    ...foundation,
    version: 2,
    title: "Invoice access: scoped ownership review",
    hints: [
      {
        text: "Compare the session gate with the invoice lookup: which identity is checked at each boundary?",
        evidenceIds: ["handler", "session"],
      },
      {
        text: "The requirement is account ownership, not identifier syntax. Locate where the supplied code could enforce the trusted account relationship.",
        evidenceIds: ["requirements", "model", "handler"],
      },
      {
        text: "Plan both intended owner access and denied cross-account access, then distinguish a static finding from production evidence.",
        evidenceIds: ["requirements", "model"],
      },
    ],
  });
  const cases = [
    {
      id: "quantity-boundary",
      version: 1,
      policy: "vulnlab-static-v1",
      title: "Quantity validation: types and bounds",
      difficulty: "beginner",
      description: "Review numeric coercion at an order-entry boundary.",
      objectives: [
        "Identify the supplied trust boundary",
        "Choose a scoped remediation",
        "Design meaningful allowed/rejected regression cases",
        "Separate code-review evidence from deployment claims",
      ],
      scope:
        "Static original fictional review only. Supplied snippets are inert text, not a complete application or running target. No live testing, code execution or model call is performed; claims are limited to the supplied evidence.",
      evidence: [
        {
          id: "snippet",
          kind: "code",
          source: "Original fictional excerpt",
          text: "01  const quantity = Number(req.body.quantity);\n02  if (Number.isNaN(quantity)) return res.status(400).end();\n03  await orders.add({ quantity });",
        },
        {
          id: "contract",
          kind: "context",
          source: "Authored requirements",
          text: "Accept only a JSON number that is a safe integer from 1 through 100, inclusive. Reject invalid input with 400 before calling orders.add; do not silently coerce strings.",
        },
        {
          id: "observations",
          kind: "context",
          source: "Supplied review context",
          text: "No additional validation is shown. Number conversion can accept numeric strings; the shown guard does not enforce the authored type, integer or range requirement. Runtime validation elsewhere is unknown.",
        },
      ],
      questions: [
        {
          id: "finding",
          prompt: "Which gap is supported by this snippet?",
          correctChoiceId: "coercion",
          choices: [
            {
              id: "nan-complete",
              text: "Rejecting NaN enforces every stated numeric constraint.",
              explanation:
                "A finite number may still be fractional, outside the range or originally a string.",
            },
            {
              id: "incident",
              text: "This proves that real orders have already been altered.",
              explanation:
                "No production orders or incident evidence are supplied.",
            },
            {
              id: "coercion",
              text: "The guard does not enforce the required original JSON type, safe-integer property or range.",
              explanation:
                "Line 01 coerces the original value; line 02 checks only NaN.",
            },
          ],
          evidenceIds: ["snippet", "contract"],
        },
        {
          id: "remediation",
          prompt: "Which validation matches the stated contract?",
          correctChoiceId: "typed-range",
          choices: [
            {
              id: "client-only",
              text: "Rely on an HTML input min/max control.",
              explanation:
                "A browser control does not enforce the server boundary.",
            },
            {
              id: "typed-range",
              text: "Check the original value is a number and a safe integer between 1 and 100 before the write.",
              explanation:
                "This preserves the declared JSON type and applies all bounds before the side effect.",
            },
            {
              id: "parse-only",
              text: "Use parseInt and accept the converted result.",
              explanation:
                "Parsing silently coerces or truncates values rather than enforcing the original type and integer contract.",
            },
          ],
          evidenceIds: ["contract", "snippet"],
        },
        {
          id: "regression",
          prompt: "Which regression matrix best targets the boundary?",
          correctChoiceId: "edges",
          choices: [
            {
              id: "edges",
              text: "Accept 1 and 100; reject 0, 101, fractions, numeric strings and non-number values before any write.",
              explanation:
                "Allowed edges and rejected types/ranges exercise the complete stated contract.",
            },
            {
              id: "one-number",
              text: "Test only one accepted middle value.",
              explanation:
                "This omits type and range rejection and edge cases.",
            },
            {
              id: "reject-all",
              text: "Reject every request to avoid bad quantities.",
              explanation: "The required allowed range must remain usable.",
            },
          ],
          evidenceIds: ["contract"],
        },
        {
          id: "limits",
          prompt: "What can this static evidence establish?",
          correctChoiceId: "bounded",
          choices: [
            {
              id: "all-writes",
              text: "Every order write in the application is invalid.",
              explanation:
                "Only this excerpt and its requirements were reviewed.",
            },
            {
              id: "safe-system",
              text: "The lack of NaN in a test proves the application is secure.",
              explanation:
                "One condition does not establish every trust boundary.",
            },
            {
              id: "bounded",
              text: "A mismatch with the shown contract, not deployed exploitability or downstream financial impact.",
              explanation: "Other controls and actual use are not supplied.",
            },
          ],
          evidenceIds: ["observations", "contract"],
        },
      ],
      hints: [
        {
          text: "Start with the original value crossing from the request into the order write.",
          evidenceIds: ["snippet"],
        },
        {
          text: "Compare each word of the accepted type/range requirement with the single shown rejection condition.",
          evidenceIds: ["contract", "snippet"],
        },
        {
          text: "Plan accepted edge values and rejected types; verify rejected cases never reach the write.",
          evidenceIds: ["contract"],
        },
      ],
      groundTruth:
        "The shown coercion/NaN guard does not enforce the authored original-type, safe-integer and inclusive-range contract. Validate the original value before writing and cover both accepted edges and rejected values. This static finding does not establish real orders, other controls or incident impact.",
    },
    {
      id: "search-parameters",
      version: 1,
      policy: "vulnlab-static-v1",
      title: "Product lookup: query text versus bound values",
      difficulty: "intermediate",
      description:
        "Review a query built from request text without executing it.",
      objectives: [
        "Identify the supplied trust boundary",
        "Choose a scoped remediation",
        "Design meaningful allowed/rejected regression cases",
        "Separate code-review evidence from deployment claims",
      ],
      scope:
        "Static original fictional review only. Supplied snippets are inert text, not a complete application or running target. No live testing, code execution or model call is performed; claims are limited to the supplied evidence.",
      evidence: [
        {
          id: "snippet",
          kind: "code",
          source: "Original fictional excerpt",
          text: '01  const term = req.query.name;\n02  const sql = "SELECT name FROM products WHERE name = \'" + term + "\'";\n03  const rows = await db.all(sql);',
        },
        {
          id: "contract",
          kind: "context",
          source: "Authored requirements",
          text: "Treat the product name as a data value. Use a fixed query shape and the database driver's supported parameter-binding API. Retain intended exact-name matches.",
        },
        {
          id: "observations",
          kind: "context",
          source: "Supplied review context",
          text: "The supplied call shows no separate parameter list. No actual database instance, driver configuration, executed query or production logs are supplied.",
        },
      ],
      questions: [
        {
          id: "finding",
          prompt: "Which boundary is crossed by the shown construction?",
          correctChoiceId: "query-data",
          choices: [
            {
              id: "tested-breach",
              text: "The code alone proves a successful production database breach.",
              explanation: "There is no runtime or incident evidence.",
            },
            {
              id: "query-data",
              text: "Untrusted product text is concatenated into SQL query text rather than supplied as a bound value.",
              explanation:
                "Line 02 builds SQL syntax from request text and line 03 supplies only that string.",
            },
            {
              id: "safe-quotes",
              text: "Wrapping text in single quotes guarantees it remains data.",
              explanation:
                "Quotes added by string concatenation do not establish driver parameter binding.",
            },
          ],
          evidenceIds: ["snippet"],
        },
        {
          id: "remediation",
          prompt: "Which change addresses this value boundary?",
          correctChoiceId: "bind-value",
          choices: [
            {
              id: "bind-value",
              text: "Use a fixed WHERE name = ? statement with term in the driver's separate bound-values argument.",
              explanation:
                "A supported binding API keeps the product value separate from query syntax.",
            },
            {
              id: "escape-html",
              text: "HTML-encode the product name before concatenating SQL.",
              explanation:
                "HTML output encoding is a different context and does not establish SQL parameter binding.",
            },
            {
              id: "manual-quotes",
              text: "Replace a few punctuation characters and keep concatenating query text.",
              explanation:
                "Ad hoc string changes are not the stated fixed-query/bound-value contract.",
            },
          ],
          evidenceIds: ["snippet", "contract"],
        },
        {
          id: "regression",
          prompt: "What should a focused regression verify?",
          correctChoiceId: "shape-values",
          choices: [
            {
              id: "no-products",
              text: "Return an empty result for every name.",
              explanation:
                "That breaks intended lookup behavior rather than verifying the query construction.",
            },
            {
              id: "ui-only",
              text: "Check only that the search input looks correct.",
              explanation:
                "Appearance does not prove how the server constructs a query.",
            },
            {
              id: "shape-values",
              text: "Verify fixed statement text and a separate value argument for ordinary names and names containing punctuation.",
              explanation:
                "This checks the construction boundary while retaining intended exact matching; no live target is needed.",
            },
          ],
          evidenceIds: ["contract", "observations"],
        },
        {
          id: "limits",
          prompt: "Which uncertainty should remain explicit?",
          correctChoiceId: "runtime",
          choices: [
            {
              id: "binding-all",
              text: "One fixed query proves every application endpoint is safe.",
              explanation:
                "Other endpoints and trust boundaries were not reviewed.",
            },
            {
              id: "runtime",
              text: "The driver behavior, deployment controls and actual database effects have not been executed or verified here.",
              explanation:
                "The supplied evidence supports a construction concern with bounded conclusions.",
            },
            {
              id: "all-drivers",
              text: "Every driver will execute exactly the same injected query.",
              explanation: "No driver or execution result is supplied.",
            },
          ],
          evidenceIds: ["observations"],
        },
      ],
      hints: [
        {
          text: "Trace the request value into the query string, then inspect the arguments at the database call.",
          evidenceIds: ["snippet"],
        },
        {
          text: "Separate the fixed query structure from the one value that should vary.",
          evidenceIds: ["contract", "snippet"],
        },
        {
          text: "A regression can inspect statement text and bound arguments; distinguish that from a live exploit claim.",
          evidenceIds: ["contract", "observations"],
        },
      ],
      groundTruth:
        "The excerpt concatenates request text into SQL. Use the driver's supported value-binding API with fixed query text and verify both arguments for ordinary and punctuation-containing names. This review does not run a query or prove production effects; parameter binding of one value is not a whole-application security certificate.",
    },
    {
      id: "comment-output",
      version: 1,
      policy: "vulnlab-static-v1",
      title: "Comment output: encode for the HTML text context",
      difficulty: "intermediate",
      description:
        "Review an HTML response assembled from untrusted comment text.",
      objectives: [
        "Identify the supplied trust boundary",
        "Choose a scoped remediation",
        "Design meaningful allowed/rejected regression cases",
        "Separate code-review evidence from deployment claims",
      ],
      scope:
        "Static original fictional review only. Supplied snippets are inert text, not a complete application or running target. No live testing, code execution or model call is performed; claims are limited to the supplied evidence.",
      evidence: [
        {
          id: "snippet",
          kind: "code",
          source: "Original fictional excerpt",
          text: '01  const message = req.query.message;\n02  res.type("html");\n03  res.send("<p>" + message + "</p>");',
        },
        {
          id: "contract",
          kind: "context",
          source: "Authored requirements",
          text: "Display the supplied message as text inside an HTML paragraph. Use the framework's correctly configured escaping or an encoder for this HTML text context. Preserve ordinary text; do not treat the message as trusted HTML.",
        },
        {
          id: "observations",
          kind: "context",
          source: "Supplied review context",
          text: "The excerpt shows direct string insertion with no encoder. No browser execution, content-security policy, deployment configuration or actual user impact is supplied. URL, attribute, CSS and script contexts have different rules and are outside this excerpt.",
        },
      ],
      questions: [
        {
          id: "finding",
          prompt: "Which finding is supported by the response construction?",
          correctChoiceId: "html-boundary",
          choices: [
            {
              id: "html-boundary",
              text: "Untrusted message text is inserted directly into an HTML response without a shown text-context encoder.",
              explanation:
                "The response type is HTML and line 03 concatenates the untrusted value.",
            },
            {
              id: "plain-response",
              text: "Calling send automatically establishes a plain-text response regardless of type.",
              explanation:
                "Line 02 explicitly selects HTML; no escaping operation is shown.",
            },
            {
              id: "observed-script",
              text: "This static excerpt proves a script executed in a real browser.",
              explanation: "No browser run or incident evidence is supplied.",
            },
          ],
          evidenceIds: ["snippet", "contract"],
        },
        {
          id: "remediation",
          prompt: "Which remediation matches the specified output context?",
          correctChoiceId: "html-text",
          choices: [
            {
              id: "url-encode",
              text: "Treat URL percent-encoding as a universal HTML defense.",
              explanation:
                "Encoding must match the actual output context; URL encoding is not the stated HTML text contract.",
            },
            {
              id: "delete-angle",
              text: "Delete angle brackets and assume all future contexts are covered.",
              explanation:
                "Ad hoc removal neither implements a context-aware contract nor establishes safety in other contexts.",
            },
            {
              id: "html-text",
              text: "Use correctly configured auto-escaping or HTML text-context encoding at this output boundary.",
              explanation:
                "The authored requirement is text within a paragraph, not arbitrary active HTML.",
            },
          ],
          evidenceIds: ["contract", "observations"],
        },
        {
          id: "regression",
          prompt: "Which assertion preserves intended display behavior?",
          correctChoiceId: "literal-text",
          choices: [
            {
              id: "string-length",
              text: "Assert only that the response has a nonzero length.",
              explanation:
                "Length does not establish encoding or resulting DOM structure.",
            },
            {
              id: "literal-text",
              text: "Verify ordinary text and markup-looking input display literally as paragraph text without creating extra elements.",
              explanation:
                "This checks visible text and DOM structure for the stated context.",
            },
            {
              id: "empty-page",
              text: "Suppress all comments and consider the requirement complete.",
              explanation: "The contract requires displaying permitted text.",
            },
          ],
          evidenceIds: ["contract"],
        },
        {
          id: "limits",
          prompt: "Which conclusion keeps the scope accurate?",
          correctChoiceId: "context-only",
          choices: [
            {
              id: "context-only",
              text: "The shown HTML text boundary needs review; other contexts, browser behavior and production impact remain unverified.",
              explanation:
                "The supplied observations explicitly limit context and runtime evidence.",
            },
            {
              id: "all-contexts",
              text: "An HTML text encoder is automatically correct for URLs, scripts and every other output context.",
              explanation:
                "Different parser contexts require different handling.",
            },
            {
              id: "deployed-safe",
              text: "A code suggestion certifies the deployed app is safe.",
              explanation:
                "No full application or deployment evaluation occurred.",
            },
          ],
          evidenceIds: ["observations"],
        },
      ],
      hints: [
        {
          text: "Identify the declared response type and where the untrusted message enters it.",
          evidenceIds: ["snippet"],
        },
        {
          text: "Use the authored text-within-paragraph requirement to choose the encoding context.",
          evidenceIds: ["contract"],
        },
        {
          text: "Compare displayed text with the resulting elements, and preserve unknowns about other contexts.",
          evidenceIds: ["contract", "observations"],
        },
      ],
      groundTruth:
        "The supplied code crosses an HTML text boundary by direct concatenation. Use correctly configured auto-escaping or matching text-context encoding and verify literal display without extra elements. Context matters: this does not establish safety for attributes, URLs or scripts, nor does it prove real browser execution or production impact.",
    },
    {
      id: "diagnostic-redaction",
      version: 1,
      policy: "vulnlab-static-v1",
      title: "Diagnostic logging: minimize sensitive context",
      difficulty: "advanced",
      description: "Review diagnostic logging at the request/session boundary.",
      objectives: [
        "Identify the supplied trust boundary",
        "Choose a scoped remediation",
        "Design meaningful allowed/rejected regression cases",
        "Separate code-review evidence from deployment claims",
      ],
      scope:
        "Static original fictional review only. Supplied snippets are inert text, not a complete application or running target. No live testing, code execution or model call is performed; claims are limited to the supplied evidence.",
      evidence: [
        {
          id: "snippet",
          kind: "code",
          source: "Original fictional excerpt",
          text: '01  audit.info({\n02    event: "request_failed",\n03    headers: req.headers,\n04    session: req.session\n05  });',
        },
        {
          id: "contract",
          kind: "context",
          source: "Authored requirements",
          text: "Record only an allowlisted event name, a safe correlation identifier and a coarse error category. Do not record raw authentication headers, session objects or user content. All example values are fictional, not credentials.",
        },
        {
          id: "observations",
          kind: "context",
          source: "Supplied review context",
          text: "A raw request/session log call is supplied; no sink-side redaction, access policy, retention period or deployed logs are provided. The existence or adequacy of those other controls remains unknown.",
        },
      ],
      questions: [
        {
          id: "finding",
          prompt: "What concern does the supplied log call support?",
          correctChoiceId: "raw-context",
          choices: [
            {
              id: "audit-safe",
              text: "A function named audit guarantees every argument is safe to retain.",
              explanation:
                "A name does not prove filtering, retention or access controls.",
            },
            {
              id: "confirmed-leak",
              text: "The excerpt proves real credentials were leaked publicly.",
              explanation:
                "No actual values, retained logs or disclosure evidence are supplied.",
            },
            {
              id: "raw-context",
              text: "Raw headers and session objects may include sensitive material beyond the diagnostic allowlist.",
              explanation:
                "Lines 03–04 capture entire structures rather than the stated minimal fields.",
            },
          ],
          evidenceIds: ["snippet", "contract"],
        },
        {
          id: "remediation",
          prompt: "Which logging change best meets the stated requirement?",
          correctChoiceId: "allowlist",
          choices: [
            {
              id: "encode-values",
              text: "Encode all sensitive values and assume that prevents retention exposure.",
              explanation:
                "Encoding is not encryption, redaction or permission to retain secrets.",
            },
            {
              id: "allowlist",
              text: "Construct a new bounded event from the three approved diagnostic fields and omit raw request/session structures.",
              explanation:
                "Selecting known fields avoids copying unrelated sensitive context into the event.",
            },
            {
              id: "rename-only",
              text: "Rename headers to metadata but retain the full object.",
              explanation: "Renaming does not minimize the underlying content.",
            },
          ],
          evidenceIds: ["contract", "snippet"],
        },
        {
          id: "regression",
          prompt:
            "Which regression checks the boundary without using real secrets?",
          correctChoiceId: "synthetic",
          choices: [
            {
              id: "synthetic",
              text: "Use labeled synthetic markers in disallowed fields and verify the captured event contains only approved bounded fields.",
              explanation:
                "This verifies omission while preserving required diagnostic usefulness without real credentials.",
            },
            {
              id: "production-copy",
              text: "Copy real production sessions into the test fixture.",
              explanation:
                "Real sensitive data is unnecessary for testing field exclusion.",
            },
            {
              id: "only-success",
              text: "Check only that logging returned successfully.",
              explanation:
                "Successful logging does not verify what was retained.",
            },
          ],
          evidenceIds: ["contract"],
        },
        {
          id: "limits",
          prompt: "Which follow-up remains outside the supplied evidence?",
          correctChoiceId: "sink-unknown",
          choices: [
            {
              id: "sink-proven",
              text: "The excerpt establishes every log sink and retention rule.",
              explanation: "A call site cannot prove those external policies.",
            },
            {
              id: "erase-guarantee",
              text: "Changing this line securely erases every earlier log.",
              explanation:
                "A future emission change does not remove retained historical material.",
            },
            {
              id: "sink-unknown",
              text: "Actual sink-side redaction, log access and retention require separate evidence; do not assume their presence or absence.",
              explanation:
                "Those controls were not supplied, so the code concern and the unknown deployment state remain distinct.",
            },
          ],
          evidenceIds: ["observations"],
        },
      ],
      hints: [
        {
          text: "Inspect the breadth of the two structures passed to the logger rather than the logger's name.",
          evidenceIds: ["snippet"],
        },
        {
          text: "Compare those structures with the three-field diagnostic allowlist.",
          evidenceIds: ["contract"],
        },
        {
          text: "Use fictional markers to check omission and keep prior retained logs separate from future emissions.",
          evidenceIds: ["contract", "observations"],
        },
      ],
      groundTruth:
        "The call records broad request/session structures beyond the authored diagnostic allowlist. Build a bounded minimal event, test exclusion with synthetic markers and avoid real credentials in fixtures. Sink redaction, access, retention and previous records remain unverified; a code change does not erase past logs.",
    },
  ];
  return [ownership, ...cases.map((value) => vulnLabScenario.parse(value))];
}
