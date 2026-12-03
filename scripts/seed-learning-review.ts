import type { db } from "../src/db";
import { updateAcademy } from "../src/services/academy";
import { updateRecall } from "../src/services/recall";
import { updateReview, readReview } from "../src/services/recall-review";
import {
  updateQuiz,
  updateQuizAttempt,
  readQuizAttempts,
} from "../src/services/quizzes";
import { starterQuiz } from "../src/lib/quiz-starter";
// Called only by the isolated manual fixture. All writes use its explicit database.
export async function seedLearningReview(
  database: typeof db,
  now = new Date(),
) {
  const past = new Date(now.getTime() - 2 * 86400000);
  await updateAcademy(
    {
      action: "create",
      id: crypto.randomUUID(),
      title: "Synthetic acceptance: access-control lab",
      topic: "access-control",
      url: "https://portswigger.net/web-security/access-control",
      difficulty: "apprentice",
      status: "in-progress",
    },
    database,
    past,
  );
  const deck = crypto.randomUUID();
  await updateRecall(
    {
      action: "create",
      id: deck,
      deckId: null,
      deckRevision: null,
      document: {
        kind: "deck",
        title: "Synthetic acceptance deck",
        description:
          "Temporary native accessibility fixture; no personal records.",
      },
    },
    database,
    past,
  );
  for (const [prompt, answer, tag] of [
    [
      "What should authorize access to a particular invoice?",
      "A server-side permission check for that invoice.",
      "access control",
    ],
    [
      "How should a query carry untrusted values?",
      "Use parameter binding; review authorization separately.",
      "sql injection",
    ],
  ])
    await updateRecall(
      {
        action: "create",
        id: crypto.randomUUID(),
        deckId: deck,
        deckRevision: 1,
        document: {
          kind: "card",
          prompt,
          answer,
          explanation: "Original synthetic study text.",
          tags: [tag],
          provenance: [],
        },
      },
      database,
      past,
    );
  await updateReview(
    { action: "start", id: crypto.randomUUID(), deckId: deck, deckRevision: 1 },
    database,
    past,
  );
  for (const [action, q] of [
    ["reveal", undefined],
    ["rate", 2],
  ] as const) {
    const active = (await readReview({}, database, past)).active!;
    await updateReview(
      {
        action,
        id: crypto.randomUUID(),
        sessionId: active.id,
        revision: active.revision,
        ordinal: active.position,
        ...(q === undefined ? {} : { q }),
      },
      database,
      past,
    );
  }
  const quizId = crypto.randomUUID();
  await updateQuiz({ action: "starter", id: quizId }, database, now);
  await updateQuizAttempt(
    { action: "start", id: crypto.randomUUID(), quizId, quizRevision: 1 },
    database,
    now,
  );
  const first = starterQuiz.questions[0];
  if (first.kind !== "choice") throw Error("Invalid original fixture");
  for (const [action, answer] of [
    ["submit", { choiceId: first.correctChoiceId, text: "" }],
    ["advance", undefined],
    [
      "save-answer",
      {
        choiceId: null,
        text: "Synthetic saved draft: check process ancestry and source evidence.",
      },
    ],
  ] as const) {
    const a = (await readQuizAttempts({}, database)).active!;
    await updateQuizAttempt(
      {
        action,
        id: crypto.randomUUID(),
        attemptId: a.id,
        revision: a.revision,
        ordinal: a.position,
        ...(answer ? { answer } : {}),
      },
      database,
      now,
    );
  }
}
