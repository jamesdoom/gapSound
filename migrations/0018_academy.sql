-- Additive manual tracker only; no source downloads, prior-table rebuilds or data cleanup.
CREATE TABLE academy_labs (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36),
 title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 200),
 topic TEXT NOT NULL CHECK(topic IN ('sql-injection','xss','authentication','access-control','csrf','ssrf','path-traversal','command-injection','api-testing','business-logic','web-cache','web-llm')),
 url TEXT NOT NULL CHECK(length(url) BETWEEN 1 AND 1000),
 difficulty TEXT NOT NULL CHECK(difficulty IN ('unspecified','apprentice','practitioner','expert')),
 status TEXT NOT NULL CHECK(status IN ('not-started','in-progress','completed')),
 revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 500),
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, archived_at TEXT
);
CREATE INDEX academy_labs_updated ON academy_labs(updated_at,id);
CREATE TABLE academy_lab_versions (
 lab_id TEXT NOT NULL REFERENCES academy_labs(id),
 revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 500),
 title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 200),
 topic TEXT NOT NULL, url TEXT NOT NULL CHECK(length(url) BETWEEN 1 AND 1000),
 difficulty TEXT NOT NULL, status TEXT NOT NULL,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, archived_at TEXT,
 PRIMARY KEY(lab_id,revision)
);
