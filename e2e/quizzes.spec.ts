import { checkReviewSpacing } from "./review-layout";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("quiz attempts resume saved responses, expose frozen feedback after submission and separate key scores from self-assessment", async ({
  page,
  request,
  baseURL,
}) => {
  const headers = { origin: new URL(baseURL!).origin },
    quizId = crypto.randomUUID();
  expect(
    (
      await request.post("/api/quizzes", {
        headers,
        data: { mode: "author", payload: { action: "starter", id: quizId } },
      })
    ).ok(),
  ).toBe(true);
  const original = await (
      await request.get("/api/quizzes?id=" + quizId)
    ).json(),
    title = original.quiz.document.title;
  const nav = async () => {
    await page.goto("/");
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("button", { name: "CyberRecall", exact: true })
      .click();
  };
  await nav();
  const root = page.getByRole("region", {
    name: "Scenario quizzes",
    exact: true,
  });
  await root.getByText("Quiz authoring library", { exact: true }).click();
  await root
    .getByRole("button", { name: "Start quiz " + title, exact: true })
    .click();
  const panel = root.getByRole("region", {
      name: "Saved quiz attempts",
      exact: true,
    }),
    current = panel.getByRole("region", {
      name: "Current quiz question",
      exact: true,
    });
  await expect(current.getByRole("radio")).toHaveCount(3);
  await expect(
    current.getByRole("region", {
      name: "Saved quiz answer feedback",
      exact: true,
    }),
  ).toHaveCount(0);
  const first = await (await request.get("/api/quizzes?mode=attempts")).json();
  expect(first.active.current.question.guide).toBeNull();
  expect(first.active.current.question.correctChoiceId).toBeNull();
  await current.getByRole("radio").first().check();
  await current
    .getByRole("button", {
      name: "Submit final quiz answer and reveal feedback",
      exact: true,
    })
    .click();
  await expect(
    current.getByRole("region", {
      name: "Saved quiz answer feedback",
      exact: true,
    }),
  ).toBeVisible();
  await expect(current).toContainText(
    "Correct against the frozen authored key",
  );
  await current
    .getByRole("button", { name: "Next quiz question", exact: true })
    .click();
  const response = current.getByRole("textbox", {
    name: "Your written quiz response",
    exact: true,
  });
  await checkReviewSpacing(page, panel, "quiz-attempt");
  await checkReviewSpacing(page, root, "quiz-sections");
  await checkReviewSpacing(
    page,
    page.getByRole("region", { name: "CyberRecall authoring", exact: true }),
    "recall-authoring",
  );
  await response.fill("My saved fictional investigation plan.");
  await current
    .getByRole("button", { name: "Save quiz answer draft", exact: true })
    .click();
  await expect(panel.getByRole("status")).toContainText("draft saved");
  await nav();
  await expect(response).toHaveValue("My saved fictional investigation plan.");
  await expect(
    current.getByRole("button", {
      name: "Self-assess: Confident",
      exact: true,
    }),
  ).toHaveCount(0);
  await current
    .getByRole("button", {
      name: "Submit final quiz answer and reveal feedback",
      exact: true,
    })
    .click();
  await expect(
    current.getByRole("button", { name: "Next quiz question", exact: true }),
  ).toBeDisabled();
  await current
    .getByRole("button", { name: "Self-assess: Partial", exact: true })
    .click();
  await expect(panel).toContainText("1 correct of 1 submitted answers");
  await expect(current).toContainText("objective grade: none");
  await current
    .getByRole("button", { name: "Next quiz question", exact: true })
    .click();
  await current
    .getByRole("textbox", { name: "Your written quiz response", exact: true })
    .fill("Authentication identifies; authorization checks allowed actions.");
  await current
    .getByRole("button", {
      name: "Submit final quiz answer and reveal feedback",
      exact: true,
    })
    .click();
  await current
    .getByRole("button", { name: "Self-assess: Needs work", exact: true })
    .click();
  await current
    .getByRole("button", { name: "Next quiz question", exact: true })
    .click();
  await expect(
    current.getByText("Static pseudocode/text only. Nothing executes.", {
      exact: true,
    }),
  ).toBeVisible();
  for (const width of [320, 240]) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ forcedColors: "active" });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
  expect(
    (
      await new AxeBuilder({ page })
        .include('[aria-labelledby="quiz-attempt-title"]')
        .analyze()
    ).violations,
  ).toEqual([]);
  await current
    .getByRole("textbox", { name: "Your written quiz response", exact: true })
    .fill("Bind query values and check access independently.");
  await current
    .getByRole("button", {
      name: "Submit final quiz answer and reveal feedback",
      exact: true,
    })
    .click();
  await current
    .getByRole("button", { name: "Self-assess: Confident", exact: true })
    .click();
  await current
    .getByRole("button", { name: "Finish quiz attempt", exact: true })
    .click();
  await expect(
    panel.getByText(
      "No active quiz attempt. Start a saved quiz from the library below.",
      { exact: true },
    ),
  ).toBeVisible();
  const finished = await (
    await request.get("/api/quizzes?mode=attempts&attemptId=" + first.active.id)
  ).json();
  expect(finished.detail.attempt.score.choice).toMatchObject({
    correct: 1,
    answered: 1,
    total: 1,
  });
  expect(finished.detail.attempt.score.written).toMatchObject({
    submitted: 3,
    selfAssessed: 3,
    partial: 1,
    needsWork: 1,
    confident: 1,
  });
  expect(finished.detail.questions[1].answer.answer.text).toBe(
    "My saved fictional investigation plan.",
  );
  expect(
    (
      await request.post("/api/quizzes", {
        headers: { origin: "https://hostile.example" },
        data: { mode: "attempt", payload: {} },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/quizzes", {
        headers,
        data: {
          mode: "attempt",
          payload: {
            action: "start",
            id: crypto.randomUUID(),
            quizId,
            quizRevision: 1,
            correct: true,
          },
        },
      })
    ).status(),
  ).toBe(400);
});
test("manual quiz editing preserves drafts and old versions while static code remains inert", async ({
  page,
  request,
  baseURL,
}) => {
  const headers = { origin: new URL(baseURL!).origin };
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "CyberRecall", exact: true })
    .click();
  const root = page.getByRole("region", {
    name: "Scenario quizzes",
    exact: true,
  });
  await root.getByText("Quiz authoring library", { exact: true }).click();
  const lib = root.getByRole("region", { name: "Quiz library", exact: true });
  await lib
    .getByRole("button", { name: "New manual quiz", exact: true })
    .click();
  const title = "Manual inert quiz " + crypto.randomUUID();
  await lib
    .getByRole("textbox", { name: "Quiz title", exact: true })
    .fill(title);
  await lib
    .getByRole("combobox", { name: "Question 1 type", exact: true })
    .selectOption("code-review");
  await lib
    .getByRole("textbox", { name: "Question 1 prompt", exact: true })
    .fill("Review this inert example");
  await lib
    .getByRole("textbox", { name: "Question 1 answer guide", exact: true })
    .fill("The text is displayed, never executed.");
  await lib
    .getByRole("textbox", {
      name: "Question 1 static code (never executed)",
      exact: true,
    })
    .fill(
      '<script>window.__quiz_ran=true</script> <img src=x onerror="window.__quiz_ran=true">',
    );
  await lib
    .getByRole("button", { name: "Add quiz question", exact: true })
    .click();
  await lib
    .getByRole("combobox", { name: "Question 2 type", exact: true })
    .selectOption("choice");
  await lib
    .getByRole("textbox", { name: "Question 2 prompt", exact: true })
    .fill("Which value is intended to remain query data?");
  await lib
    .getByRole("textbox", { name: "Question 2 answer guide", exact: true })
    .fill("Compare against this manually authored key.");
  await lib
    .getByRole("textbox", { name: "Choice 2.1 text", exact: true })
    .fill("A bound value");
  await lib
    .getByRole("textbox", { name: "Choice 2.1 explanation", exact: true })
    .fill("This is the selected correct choice for this fictional question.");
  await lib
    .getByRole("textbox", { name: "Choice 2.2 text", exact: true })
    .fill("SQL syntax");
  await lib
    .getByRole("textbox", { name: "Choice 2.2 explanation", exact: true })
    .fill("This is not the keyed choice in this authored exercise.");
  await lib
    .getByRole("combobox", {
      name: "Question 2 reviewed correct choice",
      exact: true,
    })
    .selectOption({ index: 1 });
  for (const width of [320, 240]) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ forcedColors: "active" });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
  expect(
    (
      await new AxeBuilder({ page })
        .include('[aria-labelledby="quiz-library-title"]')
        .analyze()
    ).violations,
  ).toEqual([]);
  await lib.getByRole("checkbox").check();
  await lib
    .getByRole("button", { name: "Save reviewed quiz", exact: true })
    .click();
  await expect(
    lib.getByRole("status").filter({ hasText: "Quiz content saved" }),
  ).toBeVisible();
  const rows = await (
      await request.get("/api/quizzes?q=" + encodeURIComponent(title))
    ).json(),
    quiz = rows.items[0];
  await lib
    .getByRole("button", { name: "Edit quiz " + title, exact: true })
    .click();
  await lib
    .getByRole("textbox", { name: "Quiz title", exact: true })
    .fill("Keep local quiz draft");
  const current = await (
    await request.get("/api/quizzes?id=" + quiz.id)
  ).json();
  expect(
    (
      await request.post("/api/quizzes", {
        headers,
        data: {
          mode: "author",
          payload: {
            action: "edit",
            id: quiz.id,
            revision: 1,
            document: {
              ...current.quiz.document,
              description: "Other tab edit",
            },
            reviewed: true,
          },
        },
      })
    ).ok(),
  ).toBe(true);
  await lib.getByRole("checkbox").check();
  await lib
    .getByRole("button", { name: "Save reviewed quiz", exact: true })
    .click();
  await expect(lib.getByRole("alert")).toContainText("Quiz changed");
  await expect(
    lib.getByRole("textbox", { name: "Quiz title", exact: true }),
  ).toHaveValue("Keep local quiz draft");
  await lib
    .getByRole("button", {
      name: "Discard editor and load latest quiz",
      exact: true,
    })
    .click();
  await expect(
    lib.getByRole("textbox", { name: "Quiz description", exact: true }),
  ).toHaveValue("Other tab edit");
  await lib
    .getByRole("button", { name: "Discard quiz editor", exact: true })
    .click();
  await lib
    .getByRole("button", { name: "Start quiz " + title, exact: true })
    .click();
  const panel = root.getByRole("region", {
    name: "Saved quiz attempts",
    exact: true,
  });
  await expect(panel.locator("pre code")).toContainText("<script>");
  await expect(panel.locator("img")).toHaveCount(0);
  expect(await page.evaluate(() => "__quiz_ran" in window)).toBe(false);
  await panel
    .getByRole("button", {
      name: "End quiz attempt and retain saved answers",
      exact: true,
    })
    .click();
  await lib
    .getByRole("button", { name: "Archive quiz " + title, exact: true })
    .click();
  await lib
    .getByRole("combobox", { name: "Quiz archive filter", exact: true })
    .selectOption("archived");
  await lib
    .getByRole("button", { name: "History for quiz " + quiz.id, exact: true })
    .click();
  await expect(
    lib.getByText("Quiz version 1 · Active", { exact: false }),
  ).toBeVisible();
  for (const width of [320, 240]) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ forcedColors: "active" });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
  expect(
    (
      await new AxeBuilder({ page })
        .include('[aria-labelledby="quiz-library-title"]')
        .analyze()
    ).violations,
  ).toEqual([]);
});
