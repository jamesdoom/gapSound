await import("./migrate");
// Migration closes its client. Seed using a separate connection.
const { createClient } = await import("@libsql/client");
const path = (process.env.GAPSOUND_DATA_DIR ?? "").replaceAll("\\", "/");
if (!path) throw new Error("E2E requires an isolated data directory");
const db = createClient({ url: `file:${path}/gapsound.db` });
await db.execute(
  "INSERT INTO sources(id,name,url,last_success) VALUES ('fixture','Demonstration fixture','https://example.com/feed','2026-11-25T12:00:00Z')",
);
await db.execute({
  sql: "INSERT INTO sources(id,name,url,error,consecutive_failures,next_attempt_at) VALUES ('fixture-delay','Demonstration delayed source','https://example.com/delay','Demonstration: HTTP 429',2,?)",
  args: [new Date(Date.now() + 7200000).toISOString()],
});
await db.execute(
  "INSERT INTO articles(id,source_id,title,url,summary,category,published_at,ingested_at) VALUES ('fixture-article','fixture','Demonstration: phishing investigation','https://example.com/demo','Synthetic metadata for automated browser testing: CVE-2099-99999 and CVE-2099-11111.','Phishing','2026-11-25T12:00:00Z','2026-11-25T12:01:00Z')",
);
await db.execute(
  "INSERT INTO vulnerabilities VALUES ('CVE-2099-99999','Fictional Vendor','Demonstration Product','Demonstration vulnerability','Synthetic test fixture, not a real CVE.','Apply fictional remediation.','2099-01-01','2099-02-01','2099-01-01T00:00:00Z')",
);
for (const [id, saved] of [
  ["expired-fixture", 0],
  ["saved-expired-fixture", 1],
] as const) {
  await db.execute({
    sql: "INSERT INTO articles(id,source_id,title,url,summary,category,ingested_at,bookmarked) VALUES (?,'fixture',?,?,'Demonstration only','Research',?,?)",
    args: [
      id,
      "Demonstration: " + id,
      "https://example.com/" + id,
      new Date(Date.now() - 100 * 86400000).toISOString(),
      saved,
    ],
  });
}
await db.execute(
  "INSERT INTO sources(id,name,url) VALUES ('paging','Demonstration pagination fixture','https://example.com/pages')",
);
for (let i = 0; i < 103; i++)
  await db.execute({
    sql: "INSERT INTO articles(id,source_id,title,url,summary,category,ingested_at,published_at) VALUES (?,'paging',?,?,'Synthetic pagination test','Threat intelligence',?,NULL)",
    args: [
      "paging-" + String(i).padStart(3, "0"),
      "Demonstration paging " + String(i).padStart(3, "0"),
      "https://example.com/pages/" + i,
      new Date().toISOString(),
    ],
  });
await db.execute(
  "UPDATE articles SET publisher_notice='Synthetic publisher notice retained for tests.' WHERE id='fixture-article'",
);
// Explicitly synthetic CVE fixtures; no provider calls are made by browser setup.
const { normalizeCve } = await import("../src/services/cve-normalization");
const { demonstrationCve } = await import("../tests/fixtures/cve-record");
for (const id of ["CVE-2099-99999", "CVE-2099-77777"]) {
  const source = demonstrationCve(id);
  if (id.endsWith("77777")) {
    source.containers.cna.metrics = [];
    source.containers.adp = [];
    source.containers.cna.affected = [];
    source.containers.cna.title = "Demonstration unknown severity";
  }
  const snapshot = normalizeCve(source, id);
  await db.execute({
    sql: "INSERT INTO cve_records(id,snapshot,severity,vendor_text,last_success,last_attempt,outcome) VALUES (?,?,?,?,?,?,'ok')",
    args: [
      id,
      JSON.stringify(snapshot),
      snapshot.metrics[0]?.severity ?? "UNKNOWN",
      snapshot.affected.map((a) => a.vendor ?? "").join("\n"),
      new Date().toISOString(),
      new Date().toISOString(),
    ],
  });
}
await db.execute(
  "INSERT INTO cve_records(id,outcome,error) VALUES ('CVE-2099-66666','error','Demonstration provider unavailable; no source record is stored.')",
);
for (let i = 0; i < 103; i++)
  await db.execute({
    sql: "INSERT INTO vulnerabilities(id,vendor,product,name,description,action,added_at,due_date,ingested_at) VALUES (?,?,?,?,?,?,?,?,?)",
    args: [
      "CVE-2099-" + (20000 + i),
      i % 2 ? "Odd Demo Vendor" : "Even Demo Vendor",
      "Synthetic Product",
      "Demonstration paging vulnerability " + i,
      "Synthetic browser fixture; no live threat claim.",
      "Demonstration action",
      "2099-01-01",
      "2099-01-02",
      new Date().toISOString(),
    ],
  });
// EPSS fixtures are synthetic, separately dated and held behind persisted cooldowns.
const epssRetrievedAt = new Date().toISOString();
await db.execute({
  sql: "INSERT INTO epss_records(id,probability,percentile,score_date,retrieved_at,source_url,api_version,last_attempt,next_attempt_at,outcome) VALUES (?,?,?,?,?,?,?,?,?,'ok')",
  args: [
    "CVE-2099-99999",
    0.125,
    0.9876,
    epssRetrievedAt.slice(0, 10),
    epssRetrievedAt,
    "https://api.first.org/data/v1/epss?cve=CVE-2099-99999&limit=1",
    "1.0",
    epssRetrievedAt,
    new Date(Date.now() + 172800000).toISOString(),
  ],
});
await db.execute({
  sql: "UPDATE epss_lookup_state SET next_attempt_at=? WHERE id='local'",
  args: [new Date(Date.now() + 172800000).toISOString()],
});
// Prevent unintended live CVE calls from synthetic browser fixtures; cached lookups still work.
await db.execute({
  sql: "UPDATE cve_lookup_state SET next_attempt_at=? WHERE id='local'",
  args: [new Date(Date.now() + 7200000).toISOString()],
});
if (process.env.GAPSOUND_MANUAL_REVIEW === "1") {
  // These records exist only in the disposable native-review workspace.
  const reviewNow = new Date();
  const reviewDay = [
    reviewNow.getFullYear(),
    String(reviewNow.getMonth() + 1).padStart(2, "0"),
    String(reviewNow.getDate()).padStart(2, "0"),
  ].join("-");
  await db.execute({
    sql: "INSERT INTO sessions(id,started_at,ended_at) VALUES (?,?,?)",
    args: [
      "e5953c62-80ca-4cc2-baa0-52815f3c8451",
      new Date(reviewNow.getTime() - 9 * 3600000).toISOString(),
      new Date(reviewNow.getTime() - 90 * 60000).toISOString(),
    ],
  });
  await db.execute({
    sql: "INSERT INTO sessions(id,started_at) VALUES (?,?)",
    args: [
      "a0dd1d9a-7ddb-4948-8a0f-99757b2933c0",
      new Date(reviewNow.getTime() - 3600000).toISOString(),
    ],
  });
  await db.execute({
    sql: "INSERT INTO tasks(id,title,done,day,position) VALUES (?, ?, 0, ?, 1)",
    args: [
      "ea9ec2cd-2b34-4ad4-9f88-8fbff57a5e55",
      "Manual review: verify source evidence",
      reviewDay,
    ],
  });
  await db.execute({
    sql: "UPDATE objective_plan SET titles=? WHERE id='local'",
    args: [
      JSON.stringify([
        "Manual review: DNS boundaries",
        "Manual review: source evidence",
      ]),
    ],
  });
  await db.execute({
    sql: "INSERT INTO scheduled_reviews(id,title,due_day,created_at) VALUES (?,?,?,?)",
    args: [
      "17cef12e-32d0-420b-88f2-833040f42a31",
      "Manual review: evidence versus assumptions",
      reviewDay,
      reviewNow.toISOString(),
    ],
  });
  await db.execute({
    sql: "INSERT INTO notes(id,title,body,tags,created_at) VALUES (?,?,?,?,?)",
    args: [
      "bcb628ed-f9ae-4c81-9c5e-5781f0ea5ad0",
      "Manual accessibility investigation",
      "## Evidence review\n\nSynthetic note for native keyboard and speech checks.\n\n[Source evidence](https://example.com/manual-evidence)",
      "manual-review",
      reviewNow.toISOString(),
    ],
  });
  await db.execute({
    sql: "INSERT INTO note_tags(note_id,tag) VALUES (?,?)",
    args: ["bcb628ed-f9ae-4c81-9c5e-5781f0ea5ad0", "manual-review"],
  });
  const { feedSources } = await import("../src/services/feeds");
  const deadline = new Date(Date.now() + 2 * 86400000).toISOString();
  for (const source of feedSources)
    await db.execute({
      sql: "INSERT INTO sources(id,name,url,last_attempt,next_attempt_at) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET last_attempt=excluded.last_attempt,next_attempt_at=excluded.next_attempt_at",
      args: [
        source.id,
        source.name,
        source.url,
        new Date().toISOString(),
        deadline,
      ],
    });
  await db.execute("UPDATE settings SET refresh_minutes=1440 WHERE id='local'");
  await db.execute({
    sql: "UPDATE cve_lookup_state SET next_attempt_at=? WHERE id='local'",
    args: [deadline],
  });
}
// Synthetic catalog only; persisted cooldown prevents routine browser tests making a live import.
const { drizzle } = await import("drizzle-orm/libsql");
const schema = await import("../src/db/schema");
const { normalizeAttack } =
  await import("../src/services/attack-normalization");
const { demonstrationAttack } = await import("../tests/fixtures/attack");
const attackDb = drizzle(db, { schema });
const attackFixture = normalizeAttack(demonstrationAttack());
await attackDb.insert(schema.attackEntries).values(attackFixture.rows);
await db.execute({
  sql: "UPDATE attack_catalog_state SET release='20.1', total=3, imported_at=?, modified_at=?, next_attempt_at=? WHERE id='enterprise'",
  args: [
    new Date().toISOString(),
    attackFixture.modifiedAt,
    new Date(Date.now() + 2 * 86400000).toISOString(),
  ],
});
if (process.env.GAPSOUND_MANUAL_REVIEW === "1") {
  if (process.env.GAPSOUND_PORT !== "3102")
    throw new Error("Native fixture requires isolated port 3102");
  const { seedLearningReview } = await import("./seed-learning-review");
  await seedLearningReview(attackDb);
  const { seedDefensiveReview } = await import("./seed-defensive-review");
  await seedDefensiveReview(attackDb);
}
db.close();

export {};
