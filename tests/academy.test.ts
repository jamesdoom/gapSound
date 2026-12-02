import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, expect, it, vi } from "vitest";
import { migrateDatabase } from "../src/db/migrate";
import * as schema from "../src/db/schema";
import {
  listAcademy,
  readAcademy,
  updateAcademy,
} from "../src/services/academy";
import { academyAction, academyUrl } from "../src/lib/academy";
import { eq } from "drizzle-orm";
async function fixture() {
  const client = createClient({ url: ":memory:" });
  await migrateDatabase(client);
  return { client, database: drizzle(client, { schema }) };
}
const input = (id = crypto.randomUUID()) => ({
  action: "create",
  id,
  title: "Synthetic lab <script>inert</script>",
  topic: "sql-injection",
  url: "https://portswigger.net/web-security/sql-injection/lab-synthetic",
  difficulty: "unspecified",
  status: "not-started",
});
afterEach(() => vi.unstubAllGlobals());
it("creates only on request, retries idempotently, retains immutable versions and fences edit/archive/restore revisions without fetching", async () => {
  const { client, database } = await fixture();
  try {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    expect((await listAcademy({}, database)).total).toBe(0);
    const create = input();
    await updateAcademy(create, database, new Date("2026-12-02T12:00:00Z"));
    await updateAcademy(create, database);
    expect((await listAcademy({}, database)).total).toBe(1);
    const edit = {
      ...create,
      action: "edit",
      revision: 1,
      status: "completed",
      difficulty: "practitioner",
    };
    await updateAcademy(edit, database, new Date("2026-12-02T13:00:00Z"));
    await expect(
      updateAcademy({ ...edit, title: "Stale edit" }, database),
    ).rejects.toMatchObject({ status: 409 });
    expect(
      (await readAcademy(create.id, 1, database)).history[1],
    ).toMatchObject({
      revision: 1,
      title: create.title,
      status: "not-started",
    });
    await expect(
      updateAcademy({ ...create, title: "Different retry" }, database),
    ).rejects.toMatchObject({ status: 409 });
    await updateAcademy(
      { action: "archive", id: create.id, revision: 2 },
      database,
    );
    expect((await listAcademy({}, database)).total).toBe(0);
    expect((await listAcademy({ archived: "archived" }, database)).total).toBe(
      1,
    );
    await expect(
      updateAcademy({ ...edit, revision: 3 }, database),
    ).rejects.toThrow("Restore");
    await updateAcademy(
      { action: "restore", id: create.id, revision: 3 },
      database,
    );
    const saved = await readAcademy(create.id, 1, database);
    expect(saved.lab.revision).toBe(4);
    expect(saved.history).toHaveLength(4);
    expect(saved.history[1].archivedAt).not.toBeNull();
    expect(saved.history[0].archivedAt).toBeNull();
    expect((await updateAcademy(create, database)).revision).toBe(4);
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    client.close();
  }
});
it("rejects unsafe/unrelated reference URLs and forged input without executing or accepting remote fields", () => {
  for (const url of [
    "http://portswigger.net/web-security/sql-injection",
    "https://portswigger.net.evil.example/web-security/sql-injection",
    "https://user@portswigger.net/web-security/sql-injection",
    "https://portswigger.net:8443/web-security/sql-injection",
    "https://portswigger.net/web-security/sql-injection?private=1",
    "https://portswigger.net/web-security/sql-injection#secret",
    "https://portswigger.net/web-security/%73ql-injection",
    "https://127.0.0.1/web-security/sql-injection",
    "javascript:alert(1)",
    "https://portswigger.net/legal",
  ]) {
    expect(academyUrl(url)).toBeNull();
    expect(academyAction.safeParse({ ...input(), url }).success).toBe(false);
  }
  expect(
    academyUrl("https://portswigger.net/web-security/sql-injection/"),
  ).toBe("https://portswigger.net/web-security/sql-injection");
  for (const value of [
    { ...input(), topic: "invented" },
    { ...input(), status: "verified" },
    { ...input(), difficulty: "invented" },
    { ...input(), title: " " },
    { ...input(), revision: 99 },
    { ...input(), archivedAt: "fake" },
    { action: "delete", id: crypto.randomUUID(), revision: 1 },
  ])
    expect(academyAction.safeParse(value).success).toBe(false);
});
it("paginates literal title/filter searches beyond 100 and versions beyond twenty without changing draft-independent stored data", async () => {
  const { client, database } = await fixture();
  try {
    for (let i = 0; i < 103; i++)
      await updateAcademy(
        {
          ...input(),
          title: `Lab ${String(i).padStart(3, "0")}`,
          topic: i % 2 ? "xss" : "sql-injection",
          status: i % 2 ? "completed" : "not-started",
        },
        database,
      );
    const ids = [];
    for (let page = 1; page <= 6; page++)
      ids.push(
        ...(await listAcademy({ page }, database)).items.map((r) => r.id),
      );
    expect(ids).toHaveLength(103);
    expect(new Set(ids).size).toBe(103);
    expect(
      (
        await listAcademy(
          { topic: "xss", status: "completed", difficulty: "unspecified" },
          database,
        )
      ).total,
    ).toBe(51);
    expect((await listAcademy({ query: "%" }, database)).total).toBe(0);
    const first = (await listAcademy({ query: "Lab 000" }, database)).items[0];
    for (let revision = 1; revision <= 24; revision++)
      await updateAcademy(
        {
          ...input(first.id),
          action: "edit",
          title: "History " + revision,
          revision,
        },
        database,
      );
    const history = await readAcademy(first.id, 2, database);
    expect(history.history).toHaveLength(5);
    expect(history.history.at(-1)?.title).toBe("Lab 000");
    expect((await readAcademy(first.id, 25, database)).page).toBe(2);
    await expect(
      readAcademy(crypto.randomUUID(), 1, database),
    ).rejects.toMatchObject({ status: 404 });
  } finally {
    client.close();
  }
});
it("rolls back a version-write failure and bounds total records/history and revisions without erasure", async () => {
  const { client, database } = await fixture();
  try {
    const create = input();
    await updateAcademy(create, database);
    await client.execute(
      "CREATE TRIGGER fail_academy BEFORE INSERT ON academy_lab_versions BEGIN SELECT RAISE(ABORT,'synthetic failure'); END",
    );
    await expect(
      updateAcademy(
        { ...create, action: "edit", revision: 1, title: "Must rollback" },
        database,
      ),
    ).rejects.toThrow();
    expect((await readAcademy(create.id, 1, database)).lab.title).toBe(
      create.title,
    );
    await client.execute("DROP TRIGGER fail_academy");
    await database
      .update(schema.academyLabs)
      .set({ revision: 500 })
      .where(eq(schema.academyLabs.id, create.id));
    await expect(
      updateAcademy(
        { action: "archive", id: create.id, revision: 500 },
        database,
      ),
    ).rejects.toMatchObject({ status: 429 });
    await client.execute(
      "WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<999) INSERT INTO academy_labs SELECT printf('%036d',x),'Bounded fixture','xss','https://portswigger.net/web-security/cross-site-scripting','unspecified','not-started',1,'2026-12-02T00:00:00Z','2026-12-02T00:00:00Z',NULL FROM n",
    );
    await expect(updateAcademy(input(), database)).rejects.toMatchObject({
      status: 429,
    });
    expect((await listAcademy({ archived: "all" }, database)).total).toBe(1000);
  } finally {
    client.close();
  }
});
it("rejects writes above the global history cap while preserving the latest record and prior receipts", async () => {
  const { client, database } = await fixture();
  try {
    const create = input();
    await updateAcademy(create, database);
    await client.execute(
      "WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<20) INSERT INTO academy_labs SELECT printf('%036d',x),'Bounded fixture','xss','https://portswigger.net/web-security/cross-site-scripting','unspecified','not-started',500,'2026-12-02T00:00:00Z','2026-12-02T00:00:00Z',NULL FROM n",
    );
    await client.execute(
      "WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<9999) INSERT INTO academy_lab_versions SELECT printf('%036d',((x-1)/500)+1),((x-1)%500)+1,'History fixture','xss','https://portswigger.net/web-security/cross-site-scripting','unspecified','not-started','2026-12-02T00:00:00Z','2026-12-02T00:00:00Z',NULL FROM n",
    );
    await expect(
      updateAcademy(
        { ...create, action: "edit", revision: 1, title: "Over cap" },
        database,
      ),
    ).rejects.toMatchObject({ status: 429 });
    expect((await readAcademy(create.id, 1, database)).lab.revision).toBe(1);
  } finally {
    client.close();
  }
});
