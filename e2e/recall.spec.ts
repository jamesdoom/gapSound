import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
test("CyberRecall authors local versioned cards, preserves conflict drafts, archives safely and downloads frozen export pages", async ({
  page,
  request,
  baseURL,
}) => {
  const headers = { origin: new URL(baseURL!).origin },
    deckId = crypto.randomUUID(),
    title = "Synthetic recall " + deckId;
  const createDeck = {
    action: "create",
    id: deckId,
    deckId: null,
    deckRevision: null,
    document: { kind: "deck", title, description: "Original local deck" },
  };
  expect(
    (await request.post("/api/recall", { headers, data: createDeck })).ok(),
  ).toBe(true);
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "CyberRecall", exact: true })
    .click();
  const root = page.getByRole("region", {
    name: "CyberRecall authoring",
    exact: true,
  });
  await root
    .getByRole("button", { name: "Open deck " + title, exact: true })
    .click();
  const cards = page.getByRole("region", {
    name: "Flashcard library",
    exact: true,
  });
  await cards
    .getByRole("textbox", { name: "Card prompt", exact: true })
    .fill("<script>window.__recall_xss=true</script> What boundary?");
  await cards
    .getByRole("textbox", { name: "Card answer", exact: true })
    .fill("Synthetic answer");
  await cards
    .getByRole("textbox", { name: "Card explanation", exact: true })
    .fill("Use **strict schemas** ![image](https://example.com/image)");
  await cards
    .getByRole("textbox", {
      name: "Card topic tags (comma-separated)",
      exact: true,
    })
    .fill("Validation, security");
  await cards
    .getByRole("textbox", {
      name: "Card provenance HTTPS links (one per line)",
      exact: true,
    })
    .fill("https://example.com/reference");
  let releaseSave!: () => void;
  const saveGate = new Promise<void>((resolve) => {
    releaseSave = resolve;
  });
  await page.route("**/api/recall", async (route) => {
    if (route.request().method() === "POST") await saveGate;
    await route.continue();
  });
  await cards.getByRole("button", { name: "Save card", exact: true }).click();
  await expect(
    cards.getByRole("textbox", { name: "Search card content", exact: true }),
  ).toBeDisabled();
  await expect(
    cards.getByRole("textbox", { name: "Filter exact card tag", exact: true }),
  ).toBeDisabled();
  await expect(
    cards.getByRole("combobox", { name: "card archive filter", exact: true }),
  ).toBeDisabled();
  releaseSave();
  await expect(cards.getByRole("status")).toContainText(
    "Content saved locally",
  );
  await page.unroute("**/api/recall");
  const list = await (
      await request.get("/api/recall?kind=card&deckId=" + deckId)
    ).json(),
    card = list.items[0];
  const cardRow = cards
    .getByRole("listitem")
    .filter({ has: page.getByText(card.document.prompt, { exact: true }) });
  await expect(
    cardRow.getByText("Synthetic answer", { exact: true }),
  ).toBeHidden();
  await cardRow
    .getByText("Reveal authored answer and explanation", { exact: true })
    .click();
  await expect(
    cardRow.getByText("Synthetic answer", { exact: true }),
  ).toBeVisible();
  await expect(cardRow.locator("img")).toHaveCount(0);
  expect(await page.evaluate(() => "__recall_xss" in window)).toBe(false);
  await cardRow.getByRole("button", { name: /^Edit card / }).click();
  const answer = cards.getByRole("textbox", {
    name: "Card answer",
    exact: true,
  });
  await answer.fill("Private stale answer");
  expect(
    (
      await request.post("/api/recall", {
        headers,
        data: {
          action: "edit",
          id: card.id,
          deckId,
          deckRevision: 1,
          revision: 1,
          document: { ...card.document, answer: "Other view answer" },
        },
      })
    ).ok(),
  ).toBe(true);
  await cards
    .getByRole("button", { name: "Reload card list", exact: true })
    .click();
  await expect(answer).toHaveValue("Private stale answer");
  await cards.getByRole("button", { name: "Save card", exact: true }).click();
  await expect(cards.getByRole("alert")).toContainText("Record changed");
  await expect(answer).toHaveValue("Private stale answer");
  await cards
    .getByRole("button", {
      name: "Discard draft and load latest card",
      exact: true,
    })
    .click();
  await expect(answer).toHaveValue("Other view answer");
  await cards
    .getByRole("button", {
      name: "Discard card draft and start new",
      exact: true,
    })
    .click();
  await cardRow.getByRole("button", { name: /^Archive card / }).click();
  await expect(cards.getByRole("status")).toContainText("Archive state saved");
  await cards
    .getByRole("combobox", { name: "card archive filter", exact: true })
    .selectOption("archived");
  await cards.getByRole("button", { name: /^Restore card / }).click();
  await cards
    .getByRole("combobox", { name: "card archive filter", exact: true })
    .selectOption("active");
  for (let i = 0; i < 21; i++)
    expect(
      (
        await request.post("/api/recall", {
          headers,
          data: {
            action: "create",
            id: crypto.randomUUID(),
            deckId,
            deckRevision: 1,
            document: {
              kind: "card",
              prompt: "Export prompt " + i,
              answer: "Original export answer",
              explanation: "",
              tags: [],
              provenance: [],
            },
          },
        })
      ).ok(),
    ).toBe(true);
  const downloadPage = async (button: string) => {
    const event = page.waitForEvent("download");
    await root.getByRole("button", { name: button, exact: true }).click();
    const download = await event;
    return JSON.parse(await readFile((await download.path())!, "utf8"));
  };
  const first = await downloadPage("Start deck JSON export");
  expect(first.cards).toHaveLength(20);
  expect(first.nextCursor).toBeTruthy();
  expect(
    (
      await request.post("/api/recall", {
        headers,
        data: {
          action: "edit",
          id: card.id,
          deckId,
          deckRevision: 1,
          revision: 4,
          document: { ...card.document, answer: "AFTER_EXPORT_WATERMARK" },
        },
      })
    ).ok(),
  ).toBe(true);
  const second = await downloadPage("Download next deck export page");
  expect(second.cards).toHaveLength(2);
  expect(second.watermark).toBe(first.watermark);
  expect(second.nextCursor).toBeNull();
  expect(JSON.stringify([...first.cards, ...second.cards])).not.toContain(
    "AFTER_EXPORT_WATERMARK",
  );
  await cards
    .getByRole("button", { name: "History for card " + card.id, exact: true })
    .click();
  await expect(
    cards.getByText("card version history for " + card.id, { exact: true }),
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
        .include('[aria-labelledby="recall-title"]')
        .analyze()
    ).violations,
  ).toEqual([]);
  await root
    .getByRole("button", {
      name: "Close deck and discard card drafts",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("heading", { name: "CyberRecall authoring", exact: true }),
  ).toBeFocused();
  const decks = page.getByRole("region", { name: "Deck library", exact: true });
  await decks
    .getByRole("button", { name: "Archive deck " + title, exact: true })
    .click();
  await decks
    .getByRole("combobox", { name: "deck archive filter", exact: true })
    .selectOption("archived");
  await decks
    .getByRole("button", { name: "Open deck " + title, exact: true })
    .click();
  await expect(
    cards.getByRole("button", { name: "Save card", exact: true }),
  ).toBeDisabled();
  expect(
    (
      await request.post("/api/recall", {
        headers: { origin: "https://hostile.example" },
        data: createDeck,
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/recall", {
        headers,
        data: { ...createDeck, createdAt: "forged" },
      })
    ).status(),
  ).toBe(400);
});
