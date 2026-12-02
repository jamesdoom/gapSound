import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
test("selected local excerpts become explicitly reviewed cards with frozen source receipts and safe exports", async ({
  page,
  request,
  baseURL,
}) => {
  const headers = { origin: new URL(baseURL!).origin },
    deckId = crypto.randomUUID(),
    title = "Synthetic question source " + deckId,
    noteTitle = "Draft source " + deckId;
  expect(
    (
      await request.post("/api/recall", {
        headers,
        data: {
          action: "create",
          id: deckId,
          deckId: null,
          deckRevision: null,
          document: { kind: "deck", title, description: "" },
        },
      })
    ).ok(),
  ).toBe(true);
  const created = await request.post("/api/notebook", {
    headers,
    data: {
      action: "note",
      title: noteTitle,
      body: "Parameter binding keeps values separate. PRIVATE_UNSELECTED_TAIL <script>window.__draft_xss=true</script>",
      tags: "draft",
    },
  });
  expect(created.ok()).toBe(true);
  const note = await created.json();
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "CyberRecall", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Open deck " + title, exact: true })
    .click();
  const panel = page.getByRole("region", {
    name: "Source-to-question drafts",
    exact: true,
  });
  await panel
    .getByRole("combobox", { name: "Question source type", exact: true })
    .selectOption("note");
  await panel
    .getByRole("textbox", { name: "Search local source metadata", exact: true })
    .fill(noteTitle);
  await panel
    .getByRole("button", { name: "Find local question sources", exact: true })
    .click();
  await expect(
    panel.getByRole("option", {
      name: noteTitle + " · " + note.id,
      exact: true,
    }),
  ).toBeAttached();
  await panel
    .getByRole("combobox", { name: "Selected question source", exact: true })
    .selectOption(note.id);
  await panel
    .getByRole("spinbutton", {
      name: "Excerpt length (Unicode characters)",
      exact: true,
    })
    .fill("17");
  await panel
    .getByRole("button", { name: "Preview non-AI question draft", exact: true })
    .click();
  const answer = panel.getByRole("textbox", {
    name: "Draft answer",
    exact: true,
  });
  await expect(answer).toHaveValue("Parameter binding");
  await expect(panel).not.toContainText("PRIVATE_UNSELECTED_TAIL");
  await expect(
    panel.getByRole("button", {
      name: "Save reviewed question as flashcard",
      exact: true,
    }),
  ).toBeDisabled();
  await answer.fill("My reviewed explanation of parameter binding.");
  await panel.getByRole("checkbox").check();
  await panel
    .getByRole("textbox", { name: "Draft explanation", exact: true })
    .fill(
      "<script>window.__draft_xss=true</script> ![omitted](https://example.com/image)",
    );
  await expect(panel.getByRole("checkbox")).not.toBeChecked();
  await panel.getByRole("checkbox").check();
  expect(
    (
      await request.post("/api/notebook", {
        headers,
        data: {
          action: "note",
          id: note.id,
          revision: 0,
          title: noteTitle,
          body: "Parameter binding changed outside the selected excerpt.",
          tags: "draft",
        },
      })
    ).ok(),
  ).toBe(true);
  await panel
    .getByRole("button", {
      name: "Save reviewed question as flashcard",
      exact: true,
    })
    .click();
  await expect(panel.getByRole("alert")).toContainText(
    "source or template changed",
  );
  await expect(answer).toHaveValue(
    "My reviewed explanation of parameter binding.",
  );
  await panel
    .getByRole("button", {
      name: "Discard edited question and rebuild selected source",
      exact: true,
    })
    .click();
  await expect(answer).toHaveValue("Parameter binding");
  await answer.fill("Corrected after source review.");
  await panel.getByRole("checkbox").check();
  await panel
    .getByRole("button", {
      name: "Save reviewed question as flashcard",
      exact: true,
    })
    .click();
  await expect(panel.getByRole("status")).toContainText("Reviewed draft saved");
  const list = await (
      await request.get("/api/recall?kind=card&deckId=" + deckId)
    ).json(),
    card = list.items[0];
  const detail = await (await request.get("/api/recall?id=" + card.id)).json();
  expect(detail.origin.source.text).toBe("Parameter binding");
  expect(detail.origin.source.version).toContain("revision 1");
  expect(detail.origin.proposed.answer).toBe("Parameter binding");
  expect(detail.origin.reviewed.answer).toBe("Corrected after source review.");
  const cards = page.getByRole("region", {
    name: "Flashcard library",
    exact: true,
  });
  await cards
    .getByRole("button", { name: "History for card " + card.id, exact: true })
    .click();
  await cards
    .getByText("Original source receipt for this card", { exact: true })
    .click();
  await expect(cards).toContainText("Notebook revision 1");
  await panel
    .getByRole("combobox", { name: "Question source type", exact: true })
    .selectOption("cisa");
  await panel
    .getByRole("textbox", { name: "Search local source metadata", exact: true })
    .fill("CVE-2099-99999");
  await panel
    .getByRole("button", { name: "Find local question sources", exact: true })
    .click();
  await panel
    .getByRole("combobox", { name: "Selected question source", exact: true })
    .selectOption("CVE-2099-99999");
  await panel
    .getByRole("combobox", { name: "CISA source field", exact: true })
    .selectOption("action");
  await panel
    .getByRole("button", { name: "Preview non-AI question draft", exact: true })
    .click();
  await expect(answer).toHaveValue("Apply fictional remediation.");
  await expect(
    panel.getByRole("region", {
      name: "Question draft source attribution and notices",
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
        .include('[aria-labelledby="question-draft-title"]')
        .analyze()
    ).violations,
  ).toEqual([]);
  await expect(panel.locator("img")).toHaveCount(0);
  expect(await page.evaluate(() => "__draft_xss" in window)).toBe(false);
  const downloading = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Start deck JSON export", exact: true })
    .click();
  const downloaded = JSON.parse(
    await readFile((await (await downloading).path())!, "utf8"),
  );
  expect(downloaded.format).toBe("gapsound-cyberrecall-v2");
  expect(downloaded.draftOrigins[0].receipt.reviewed.answer).toBe(
    "Corrected after source review.",
  );
  expect(JSON.stringify(downloaded)).not.toContain("PRIVATE_UNSELECTED_TAIL");
  expect(
    (
      await request.post("/api/question-drafts", {
        headers: { origin: "https://hostile.example" },
        data: {},
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/question-drafts", {
        headers,
        data: { action: "preview", selection: { kind: "article" } },
      })
    ).status(),
  ).toBe(400);
});
