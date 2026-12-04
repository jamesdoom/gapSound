import { checkReviewSpacing } from "./review-layout";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("notebook ATT&CK links retain user hypotheses and flag edited evidence", async ({
  page,
  request,
  baseURL,
}) => {
  const created = await request.post("/api/notebook", {
    headers: { Origin: baseURL! },
    data: {
      action: "note",
      title: "Synthetic ATT&CK research note",
      body: "Synthetic evidence for a manual mapping",
      tags: "attack-test",
    },
  });
  expect(created.ok()).toBe(true);
  const note = await created.json();
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Research Notebook", exact: true })
    .click();
  const card = page.locator("article").filter({
    has: page.getByRole("heading", {
      name: "Synthetic ATT&CK research note",
      exact: true,
    }),
  });
  await card.getByText("ATT&CK research links", { exact: true }).click();
  await expect(
    card.getByText("No saved ATT&CK links.", { exact: true }),
  ).toBeVisible();
  await card
    .getByRole("textbox", {
      name: "ATT&CK identifier for " + note.id,
      exact: true,
    })
    .fill("TA0002");
  await card
    .getByRole("textbox", {
      name: "Mapping rationale for " + note.id,
      exact: true,
    })
    .fill("Synthetic investigation hypothesis");
  await card
    .getByRole("checkbox", {
      name: "I reviewed this identifier and rationale and confirm saving this assessment.",
      exact: true,
    })
    .check();
  await card
    .getByRole("button", { name: "Save ATT&CK research link", exact: true })
    .click();
  await expect(card.getByText(/TA0002 · Synthetic execution/)).toBeVisible();
  const latest = await (
    await request.get(
      "/api/notebook?q=" + encodeURIComponent("Synthetic ATT&CK research note"),
    )
  ).json();
  expect(
    (
      await request.post("/api/notebook", {
        headers: { Origin: baseURL! },
        data: {
          action: "note",
          id: note.id,
          revision: latest.items[0].revision,
          title: "Synthetic ATT&CK research note",
          body: "Changed synthetic evidence",
          tags: "attack-test",
        },
      })
    ).ok(),
  ).toBe(true);
  await card
    .getByRole("button", { name: "Reload ATT&CK links", exact: true })
    .click();
  await expect(
    card.getByText(/Research changed since this assessment/),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
test("ATT&CK catalog is local, bounded and explicitly linked to CVE research with provenance and stale-source checks", async ({
  page,
  request,
  baseURL,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "MITRE ATT&CK®", exact: true })
    .click();
  const catalog = page.getByRole("region", {
    name: "MITRE ATT&CK® reference catalog",
  });
  await expect(
    catalog.getByRole("heading", {
      name: "T1059.001 · Synthetic PowerShell reference",
      exact: true,
    }),
  ).toBeVisible();
  await checkReviewSpacing(page, catalog, "attack-catalog");
  await catalog
    .getByRole("textbox", { name: "Search ATT&CK references", exact: true })
    .fill("PowerShell");
  await expect(
    catalog.getByText("ATT&CK page 1 of 1 · 1 matching", { exact: true }),
  ).toBeVisible();
  await catalog
    .getByRole("button", { name: "Import Enterprise catalog", exact: true })
    .click();
  await expect(catalog.getByRole("alert")).toContainText("cooldown");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "CVE Watchtower", exact: true })
    .click();
  const id = "CVE-2099-99999";
  await page.getByLabel("Search workspace").fill(id);
  // Locate by the unique CVE link; fixture title may evolve independently of catalog behavior.
  const card = page
    .getByRole("region", { name: "Vulnerability research", exact: true })
    .locator("article")
    .filter({ has: page.getByRole("link", { name: id, exact: true }) });
  await expect(card).toBeVisible();
  await checkReviewSpacing(
    page,
    page.getByRole("region", { name: "Vulnerability research", exact: true }),
    "cve-research",
  );
  await card.getByText("ATT&CK research links", { exact: true }).click();
  await expect(
    card.getByText("No saved ATT&CK links.", { exact: true }),
  ).toBeVisible();
  await card
    .getByRole("textbox", { name: "ATT&CK identifier for " + id, exact: true })
    .fill("T1059.001");
  await card
    .getByRole("textbox", { name: "Mapping rationale for " + id, exact: true })
    .fill("<script>synthetic evidence, not execution</script>");
  await card
    .getByRole("checkbox", {
      name: "I reviewed this identifier and rationale and confirm saving this assessment.",
      exact: true,
    })
    .check();
  await card
    .getByRole("button", { name: "Save ATT&CK research link", exact: true })
    .click();
  await expect(
    card.getByRole("status").filter({ hasText: "ATT&CK reference saved" }),
  ).toBeVisible();
  await expect(
    card
      .getByText(/Hypothesis \/ suggested mapping/)
      .filter({ hasText: "T1059.001" }),
  ).toBeVisible();
  await expect(
    card.getByText("<script>synthetic evidence, not execution</script>", {
      exact: true,
    }),
  ).toBeVisible();
  await card
    .getByRole("button", { name: "Edit ATT&CK mapping T1059.001", exact: true })
    .click();
  await card
    .getByRole("combobox", {
      name: "Mapping assessment for " + id,
      exact: true,
    })
    .selectOption("supported");
  await card
    .getByRole("checkbox", {
      name: "I reviewed this identifier and rationale and confirm saving this assessment.",
      exact: true,
    })
    .check();
  await card
    .getByRole("button", { name: "Save ATT&CK research link", exact: true })
    .click();
  await expect(
    card.getByText(/User evidence-backed assessment — unverified/),
  ).toBeVisible();
  await expect(
    card.getByText("ATT&CK research links", { exact: true }),
  ).toBeFocused();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  const stored = await (
    await request.get("/api/attack?targetKind=cve&targetId=" + id)
  ).json();
  expect(stored.items[0]).toMatchObject({
    attackId: "T1059.001",
    assessment: "supported",
    revision: 2,
  });
  expect(
    (
      await request.post("/api/attack", {
        headers: { Origin: "https://attacker.example" },
        data: { action: "import" },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/attack", { data: { action: "import" } })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/api/attack", {
        headers: { Origin: baseURL! },
        data: {
          action: "link",
          targetKind: "cve",
          targetId: id,
          attackId: "T9999",
          revision: 0,
          sourceToken: stored.sourceToken,
          assessment: "hypothesis",
          rationale: "unknown ID",
          confirmed: true,
        },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request.get("/api/attack?q=" + encodeURIComponent("%' OR 1=1 --"))
    ).ok(),
  ).toBe(true);
});
