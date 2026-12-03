-- Capture immutable synthetic log datasets only when a new log-enabled case starts.
-- Existing case snapshots, answers and results are not rewritten/backfilled.
CREATE TABLE soc_log_snapshots (
 case_id TEXT PRIMARY KEY NOT NULL REFERENCES soc_cases(id),
 dataset_id TEXT NOT NULL CHECK(length(dataset_id) BETWEEN 1 AND 40),
 dataset_version INTEGER NOT NULL CHECK(dataset_version BETWEEN 1 AND 100),
 sha256 TEXT NOT NULL CHECK(length(sha256)=64),
 snapshot TEXT NOT NULL CHECK(length(CAST(snapshot AS BLOB))<=262144),
 created_at TEXT NOT NULL
);
