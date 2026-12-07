-- Additive per-case hint receipts; preserve every existing snapshot, answer and result.
CREATE TABLE sentinel_hint_reveals (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36),
 case_id TEXT NOT NULL REFERENCES sentinel_cases(id),
 tier INTEGER NOT NULL CHECK(tier BETWEEN 1 AND 3),
 request_hash TEXT NOT NULL CHECK(length(request_hash)=64),
 created_at TEXT NOT NULL,
 UNIQUE(case_id,tier)
);

CREATE TABLE sentinel_evaluations (
 case_id TEXT NOT NULL REFERENCES sentinel_cases(id),revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 30),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND length(CAST(snapshot AS BLOB))<=16384), snapshot_hash TEXT NOT NULL CHECK(length(snapshot_hash)=64),saved_at TEXT NOT NULL,
 PRIMARY KEY(case_id,revision));
CREATE TABLE sentinel_evaluation_actions (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36),case_id TEXT NOT NULL REFERENCES sentinel_cases(id),revision INTEGER NOT NULL,request_hash TEXT NOT NULL CHECK(length(request_hash)=64),created_at TEXT NOT NULL,
 FOREIGN KEY(case_id,revision) REFERENCES sentinel_evaluations(case_id,revision));
