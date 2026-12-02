-- Local study records only. Existing training/session/note/briefing rows remain unchanged.
CREATE TABLE academy_journals (
 lab_id TEXT PRIMARY KEY NOT NULL REFERENCES academy_labs(id), revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 500),
 notebook_id TEXT REFERENCES notes(id), document TEXT NOT NULL CHECK(length(CAST(document AS BLOB))<=24000), created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE academy_journal_versions (
 lab_id TEXT NOT NULL REFERENCES academy_labs(id), revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 500),
 document TEXT NOT NULL CHECK(length(CAST(document AS BLOB))<=24000), updated_at TEXT NOT NULL, PRIMARY KEY(lab_id,revision)
);
CREATE TABLE academy_attempts (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36), lab_id TEXT NOT NULL REFERENCES academy_labs(id),
 started_at TEXT NOT NULL, ended_at TEXT NOT NULL, outcome TEXT NOT NULL CHECK(outcome IN ('solved','not-solved','paused')),
 reflection TEXT NOT NULL CHECK(length(reflection)<=2000), session_id TEXT REFERENCES sessions(id), session_seconds INTEGER CHECK(session_seconds IS NULL OR session_seconds>=0),
 snapshot TEXT NOT NULL CHECK(length(CAST(snapshot AS BLOB))<=8000), request_hash TEXT NOT NULL CHECK(length(request_hash)=64), created_at TEXT NOT NULL
);
CREATE INDEX academy_attempts_lab ON academy_attempts(lab_id,created_at,id);
CREATE TABLE academy_review_links (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36), lab_id TEXT NOT NULL REFERENCES academy_labs(id),
 journal_revision INTEGER NOT NULL CHECK(journal_revision BETWEEN 1 AND 500), concept TEXT NOT NULL CHECK(length(concept) BETWEEN 1 AND 200),
 review_id TEXT NOT NULL UNIQUE REFERENCES scheduled_reviews(id), due_day TEXT NOT NULL, request_hash TEXT NOT NULL CHECK(length(request_hash)=64), created_at TEXT NOT NULL
);
CREATE INDEX academy_review_links_lab ON academy_review_links(lab_id,created_at,id);
