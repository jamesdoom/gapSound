import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
test("reviewed defensive work creates notebook/concept/card copies with metadata provenance and no source payload or training minutes", async ({
  page,
  request,
  baseURL,
}) => {
  const headers = { origin: new URL(baseURL!).origin };
  async function post(url: string, data: unknown) {
    const r = await request.post(url, { headers, data });
    expect(r.ok()).toBe(true);
    return r.json();
  }
  const input = {
    headers: "From: desk@harbor-lantern.example",
    body: "DO_NOT_COPY_PRIVATE_EMAIL password https://review.example/",
    sanitized: true,
  };
  const pp = await post("/api/phishguard/history", {
      action: "preview",
      title: "Learning source",
      input,
    }),
    sourceId = crypto.randomUUID();
  await post("/api/phishguard/history", {
    action: "save",
    id: sourceId,
    title: "Learning source",
    input,
    previewHash: pp.previewHash,
    reviewed: true,
  });
  const deckId = crypto.randomUUID();
  await post("/api/recall", {
    action: "create",
    id: deckId,
    deckId: null,
    deckRevision: null,
    document: { kind: "deck", title: "Defensive study deck", description: "" },
  });
  const before = await (await request.get("/api/workspace")).json();
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("button", { name: "PhishGuard", exact: true }).click();
  await page
    .getByRole("button", {
      name: "Connect defensive work to learning",
      exact: true,
    })
    .click();
  const panel = page.getByRole("region", {
    name: "Learning connections",
    exact: true,
  });
  await panel
    .getByRole("combobox", { name: "Defensive source type" })
    .selectOption("phishguard-analysis");
  await panel
    .getByRole("button", { name: "Load defensive sources and connections" })
    .click();
  await panel
    .getByRole("button", {
      name: "Select defensive source " + sourceId,
      exact: true,
    })
    .click();
  await panel
    .getByRole("textbox", { name: "Study title" })
    .fill("Defensive study note");
  const authored = panel.getByRole("textbox", { name: "Authored study note" });
  await authored.fill(
    'My **authored** lesson <img src=x onerror="window.studyMarker=true">',
  );
  await panel
    .getByRole("textbox", { name: "Study tags (comma separated)" })
    .fill("defensive, soc");
  await panel
    .getByRole("button", { name: "Preview reviewed study connection" })
    .click();
  const preview = panel.getByRole("region", {
    name: "Exact defensive study preview",
  });
  await expect(preview).toBeVisible();
  await expect(preview).toContainText("heuristic");
  await expect(preview).not.toContainText("DO_NOT_COPY_PRIVATE_EMAIL");
  await preview.getByRole("checkbox").check();
  await panel
    .getByRole("textbox", { name: "Study title" })
    .fill("Reviewed defensive note");
  await expect(preview).toHaveCount(0);
  await panel
    .getByRole("button", { name: "Preview reviewed study connection" })
    .click();
  await expect(preview.getByRole("checkbox")).not.toBeChecked();
  await preview.getByRole("checkbox").check();
  const saveIds: string[] = [];
  let uncertain = true;
  await page.route("**/api/defensive-learning", async (route) => {
    const data =
      route.request().method() === "POST"
        ? route.request().postDataJSON()
        : null;
    if (data?.action === "save") {
      saveIds.push(data.id);
      if (uncertain) {
        uncertain = false;
        expect((await route.fetch()).ok()).toBe(true);
        await route.abort("failed");
        return;
      }
    }
    await route.continue();
  });
  await preview
    .getByRole("button", {
      name: "Create reviewed study record and provenance",
    })
    .click();
  await expect(panel.getByRole("alert")).toBeVisible();
  await preview
    .getByRole("button", {
      name: "Create reviewed study record and provenance",
    })
    .click();
  await expect(
    panel.getByText(/Study record and immutable provenance saved/),
  ).toBeVisible();
  expect(saveIds[0]).toBe(saveIds[1]);
  const noteId = saveIds[0];
  const notes = await (
    await request.get("/api/notebook?q=Reviewed%20defensive%20note")
  ).json();
  const savedNote = notes.items.find((n: { id: string }) => n.id === noteId);
  expect(savedNote.body).toContain(sourceId);
  expect(savedNote.body).not.toContain("DO_NOT_COPY_PRIVATE_EMAIL");
  await panel
    .getByRole("combobox", { name: "Study destination" })
    .selectOption("review");
  await panel
    .getByRole("textbox", { name: "Study title" })
    .fill("Independent verification concept");
  await panel.getByLabel("Concept review due date").fill("2026-12-14");
  await panel
    .getByRole("button", { name: "Preview reviewed study connection" })
    .click();
  await preview.getByRole("checkbox").check();
  await preview
    .getByRole("button", {
      name: "Create reviewed study record and provenance",
    })
    .click();
  await expect(
    panel.getByText(/Study record and immutable provenance saved/),
  ).toBeVisible();
  const reviewId = saveIds.at(-1)!;
  const reviews = await (await request.get("/api/reviews")).json();
  expect(
    reviews.items.find((r: { id: string }) => r.id === reviewId),
  ).toMatchObject({
    title: "Independent verification concept",
    dueDay: "2026-12-14",
    completedAt: null,
  });
  await panel
    .getByRole("combobox", { name: "Study destination" })
    .selectOption("card");
  await panel
    .getByRole("button", { name: "Choose study deck " + deckId, exact: true })
    .click();
  await panel
    .getByRole("textbox", { name: "Authored card prompt" })
    .fill("Why verify through an independent channel?");
  await panel
    .getByRole("textbox", { name: "Authored card answer" })
    .fill("My authored answer");
  await panel
    .getByRole("textbox", { name: "Authored card explanation" })
    .fill("A personally written explanation.");
  await panel
    .getByRole("button", { name: "Preview reviewed study connection" })
    .click();
  await expect(preview).toContainText("My authored answer");
  await preview.getByRole("checkbox").check();
  await preview
    .getByRole("button", {
      name: "Create reviewed study record and provenance",
    })
    .click();
  await expect(
    panel.getByText(/Study record and immutable provenance saved/),
  ).toBeVisible();
  const cardId = saveIds.at(-1)!;
  const card = await (await request.get("/api/recall?id=" + cardId)).json();
  expect(card.record.document.answer).toBe("My authored answer");
  expect(card.record.document.explanation).toContain(sourceId);
  await panel
    .getByRole("button", { name: "Load defensive sources and connections" })
    .click();
  await panel
    .getByRole("button", {
      name: "Inspect study connection " + cardId,
      exact: true,
    })
    .click();
  const inspection = panel.getByRole("region", {
    name: "Saved defensive study connection",
  });
  await expect(inspection).toContainText("unchanged from the reviewed copy");
  const downloadEvent = page.waitForEvent("download");
  await inspection
    .getByRole("button", { name: "Download private study provenance JSON" })
    .click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe(
    `gapsound-defensive-study-${cardId}.json`,
  );
  const exported = JSON.parse(await readFile((await download.path())!, "utf8"));
  expect(exported).toEqual(
    await (await request.get("/api/defensive-learning?id=" + cardId)).json(),
  );
  expect(JSON.stringify(exported)).not.toContain("DO_NOT_COPY_PRIVATE_EMAIL");
  await post("/api/recall", {
    action: "edit",
    id: cardId,
    deckId,
    deckRevision: 1,
    revision: 1,
    document: { ...card.record.document, answer: "Changed current answer" },
  });
  await panel
    .getByRole("button", {
      name: "Inspect study connection " + cardId,
      exact: true,
    })
    .click();
  await expect(inspection).toContainText("changed since creation");
  await expect(inspection).toContainText("My authored answer");
  await expect(inspection).not.toContainText("Changed current answer");
  for (const width of [320, 240]) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ forcedColors: "active" });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(
      (
        await new AxeBuilder({ page })
          .include('[aria-labelledby="defensive-learning-title"]')
          .analyze()
      ).violations,
    ).toEqual([]);
  }
  await expect(panel.locator("img,script,iframe")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => (window as unknown as Record<string, unknown>).studyMarker,
    ),
  ).toBeUndefined();
  const after = await (await request.get("/api/workspace")).json();
  expect(after.studyMinutes).toBe(before.studyMinutes);
  expect(after.sessions).toEqual(before.sessions);
  await page.emulateMedia({ forcedColors: "none" });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.reload();
  await nav
    .getByRole("button", { name: "Learning connections", exact: true })
    .click();
  await panel
    .getByRole("combobox", { name: "Defensive source type" })
    .selectOption("phishguard-analysis");
  await panel
    .getByRole("button", { name: "Load defensive sources and connections" })
    .click();
  await panel
    .getByRole("button", {
      name: "Inspect study connection " + noteId,
      exact: true,
    })
    .click();
  await expect(inspection).toContainText("My authored lesson");
});

test("defensive learning API rejects forged/stale drafts and keeps pending review creation idempotent", async ({
  request,
  baseURL,
}) => {
  const headers = { origin: new URL(baseURL!).origin };
  const input = {
    headers: "From: desk@harbor-lantern.example",
    body: "Boundary study source",
    sanitized: true,
  };
  const sourcePreview = await (
    await request.post("/api/phishguard/history", {
      headers,
      data: { action: "preview", title: "Boundary source", input },
    })
  ).json();
  const id = crypto.randomUUID();
  expect(
    (
      await request.post("/api/phishguard/history", {
        headers,
        data: {
          action: "save",
          id,
          title: "Boundary source",
          input,
          previewHash: sourcePreview.previewHash,
          reviewed: true,
        },
      })
    ).ok(),
  ).toBe(true);
  const selection = { kind: "phishguard-analysis", id },
    draft = { kind: "review", title: "Boundary concept", dueDay: "2026-12-15" };
  const p = await (
    await request.post("/api/defensive-learning", {
      headers,
      data: { action: "preview", selection, draft },
    })
  ).json();
  const save = {
    action: "save",
    id: crypto.randomUUID(),
    selection,
    draft,
    previewHash: p.previewHash,
    reviewed: true,
  };
  expect(
    (
      await request.post("/api/defensive-learning", {
        headers: { origin: "https://untrusted.example" },
        data: save,
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.get("/api/defensive-learning", {
        headers: { host: "rebind.example" },
      })
    ).status(),
  ).toBe(403);
  for (const query of ["page=51", "connectionPage=26", "kind=url", "id=bad"])
    expect(
      (await request.get("/api/defensive-learning?" + query)).status(),
    ).toBe(400);
  for (const data of [
    { ...save, reviewed: false },
    { ...save, source: p.snapshot.source },
    { ...save, draft: { ...draft, dueDay: "2026-99-99" } },
    { ...save, previewHash: "0".repeat(64) },
  ])
    expect([400, 409]).toContain(
      (
        await request.post("/api/defensive-learning", { headers, data })
      ).status(),
    );
  for (let i = 0; i < 2; i++) {
    const r = await request.post("/api/defensive-learning", {
      headers,
      data: save,
    });
    expect(r.ok()).toBe(true);
    expect(r.headers()["cache-control"]).toBe("no-store");
  }
  expect(
    (
      await request.post("/api/defensive-learning", {
        headers,
        data: { ...save, id: crypto.randomUUID() },
      })
    ).status(),
  ).toBe(409);
  expect(
    (
      await request.post("/api/defensive-learning", {
        headers,
        data: { ...save, draft: { ...draft, title: "Conflict" } },
      })
    ).status(),
  ).toBe(409);
  const connection = await (
    await request.get("/api/defensive-learning?id=" + save.id)
  ).json();
  expect(connection.current.state).toBe("pending manual concept review");
});

test("study authoring labels stay above full-width controls with separated fields across destinations and contrast schemes", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Learning connections", exact: true })
    .click();
  const panel = page.getByRole("region", {
    name: "Learning connections",
    exact: true,
  });
  await panel
    .getByRole("textbox", { name: "Authored study note" })
    .fill("Preserved authored draft");
  for (const width of [1280, 320, 240])
    for (const scheme of ["normal", "dark", "light"] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({
        forcedColors: scheme === "normal" ? "none" : "active",
        colorScheme: scheme === "light" ? "light" : "dark",
      });
      for (const destination of ["notebook", "review", "card"]) {
        await panel
          .getByRole("combobox", { name: "Study destination" })
          .selectOption(destination);
        const geometry = await panel.evaluate((element) => {
          return Array.from(
            element.querySelectorAll("label:not(.checkbox)"),
          ).map((label) => {
            const field = label.querySelector("input,select,textarea");
            const text = Array.from(label.childNodes).find(
              (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
            );
            if (!field || !text)
              throw Error("Expected a labeled authoring field");
            const range = document.createRange(),
              content = text.textContent!;
            range.setStart(text, content.search(/\S/));
            range.setEnd(text, content.trimEnd().length);
            const t = range.getBoundingClientRect(),
              f = field.getBoundingClientRect(),
              l = label.getBoundingClientRect();
            return {
              label: content.trim(),
              labelBottom: t.bottom,
              fieldTop: f.top,
              fieldWidth: f.width,
              labelWidth: l.width,
              labelTop: l.top,
              labelEnd: l.bottom,
            };
          });
        });
        if (width === 1280 && scheme === "light" && destination === "notebook")
          await panel.screenshot({
            path: test.info().outputPath("study-form-forced-light.png"),
          });
        for (const g of geometry) {
          expect(
            g.fieldTop - g.labelBottom,
            `${scheme} ${width}px ${g.label} label gap`,
          ).toBeGreaterThanOrEqual(4);
          expect(g.fieldWidth, `${g.label} full width`).toBeGreaterThanOrEqual(
            g.labelWidth - 2,
          );
        }
        for (let i = 1; i < geometry.length; i++)
          expect(
            geometry[i].labelTop - geometry[i - 1].labelEnd,
            "field groups must not touch/overlap",
          ).toBeGreaterThanOrEqual(12);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      }
    }
  await panel
    .getByRole("combobox", { name: "Study destination" })
    .selectOption("notebook");
  await expect(
    panel.getByRole("textbox", { name: "Authored study note" }),
  ).toHaveValue("Preserved authored draft");
  expect(
    (
      await new AxeBuilder({ page })
        .include('[aria-labelledby="defensive-learning-title"]')
        .analyze()
    ).violations,
  ).toEqual([]);
});
