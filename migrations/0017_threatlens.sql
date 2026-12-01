CREATE TABLE threatlens_analyses (
 id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL CHECK(length(title)<=200),
 source_kind TEXT NOT NULL CHECK(source_kind IN ('cve','text')), cve_id TEXT,
 engine TEXT NOT NULL CHECK(engine='local-worksheet'), revision INTEGER NOT NULL DEFAULT 1 CHECK(revision BETWEEN 1 AND 2147483647),
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 document TEXT NOT NULL CHECK(length(document)<=131072)
);
-- Widen the generic mapping target constraint, preserving every existing receipt.
CREATE TABLE attack_links_next (
 target_kind TEXT NOT NULL CHECK(target_kind IN ('cve','note','analysis')), target_id TEXT NOT NULL,
 attack_id TEXT NOT NULL REFERENCES attack_entries(id), revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 2147483647),
 assessment TEXT NOT NULL CHECK(assessment IN ('hypothesis','supported')), rationale TEXT NOT NULL CHECK(length(rationale) BETWEEN 1 AND 1000),
 source_token TEXT NOT NULL, release TEXT NOT NULL, updated_at TEXT NOT NULL,
 PRIMARY KEY(target_kind,target_id,attack_id)
);
INSERT INTO attack_links_next SELECT * FROM attack_links;
DROP TABLE attack_links;
ALTER TABLE attack_links_next RENAME TO attack_links;
