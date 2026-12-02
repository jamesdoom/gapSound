-- Local manual/original quizzes and immutable attempt history. No executable lab.
CREATE TABLE recall_quizzes (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36), revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 500),
 document TEXT NOT NULL CHECK(length(CAST(document AS BLOB))<=24000), search_text TEXT NOT NULL,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, archived_at TEXT, initial_hash TEXT NOT NULL CHECK(length(initial_hash)=64)
);
CREATE TABLE recall_quiz_versions (
 quiz_id TEXT NOT NULL REFERENCES recall_quizzes(id), revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 500),
 document TEXT NOT NULL CHECK(length(CAST(document AS BLOB))<=24000), archived_at TEXT, saved_at TEXT NOT NULL, PRIMARY KEY(quiz_id,revision)
);
CREATE TABLE recall_quiz_attempts (
 seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE CHECK(length(id)=36), quiz_id TEXT NOT NULL, quiz_revision INTEGER NOT NULL,
 policy TEXT NOT NULL CHECK(policy='authored-key-v1'),
 revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 201), position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 20),
 status TEXT NOT NULL CHECK(status IN('active','completed','abandoned')), request_hash TEXT NOT NULL CHECK(length(request_hash)=64), created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 FOREIGN KEY(quiz_id,quiz_revision) REFERENCES recall_quiz_versions(quiz_id,revision)
);
CREATE UNIQUE INDEX recall_quiz_one_active ON recall_quiz_attempts((1)) WHERE status='active';
CREATE TABLE recall_quiz_answers (
 attempt_id TEXT NOT NULL REFERENCES recall_quiz_attempts(id), ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 0 AND 19),
 snapshot TEXT NOT NULL CHECK(length(CAST(snapshot AS BLOB))<=10000), PRIMARY KEY(attempt_id,ordinal)
);
CREATE TABLE recall_quiz_events (
 seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE CHECK(length(id)=36), attempt_id TEXT NOT NULL REFERENCES recall_quiz_attempts(id), ordinal INTEGER NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN('save-answer','submit','assess','advance','skip','abandon')),
 payload TEXT NOT NULL CHECK(length(CAST(payload AS BLOB))<=24576), request_hash TEXT NOT NULL CHECK(length(request_hash)=64), created_at TEXT NOT NULL
);
CREATE INDEX recall_quiz_events_attempt ON recall_quiz_events(attempt_id,created_at,id);
