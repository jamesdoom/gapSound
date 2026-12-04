-- Explicit retained input/result snapshots and private immutable reports; no backfill.
CREATE TABLE phishguard_analyses (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 id TEXT NOT NULL UNIQUE CHECK(length(id)=36),
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 200),
 policy TEXT NOT NULL CHECK(length(policy) BETWEEN 1 AND 80),
 indicator_count INTEGER NOT NULL CHECK(indicator_count BETWEEN 0 AND 20),
 snapshot TEXT NOT NULL CHECK(length(CAST(snapshot AS BLOB))<=131072),
 snapshot_hash TEXT NOT NULL CHECK(length(snapshot_hash)=64),
 request_hash TEXT NOT NULL CHECK(length(request_hash)=64),
 created_at TEXT NOT NULL
);
CREATE TABLE phishguard_reports (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 id TEXT NOT NULL UNIQUE CHECK(length(id)=36),
 analysis_id TEXT NOT NULL REFERENCES phishguard_analyses(id),
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 200),
 snapshot TEXT NOT NULL CHECK(length(CAST(snapshot AS BLOB))<=131072),
 snapshot_hash TEXT NOT NULL CHECK(length(snapshot_hash)=64),
 request_hash TEXT NOT NULL CHECK(length(request_hash)=64),
 created_at TEXT NOT NULL
);
CREATE INDEX phishguard_reports_analysis ON phishguard_reports(analysis_id,seq);
