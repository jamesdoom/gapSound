-- Explicit per-case hint reveals; no changes to case snapshots, answers or results.
CREATE TABLE soc_hint_reveals (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36),
 case_id TEXT NOT NULL REFERENCES soc_cases(id),
 tier INTEGER NOT NULL CHECK(tier BETWEEN 1 AND 3),
 request_hash TEXT NOT NULL CHECK(length(request_hash)=64),
 created_at TEXT NOT NULL,
 UNIQUE(case_id,tier)
);
