-- Immutable authored scenario snapshots and bounded local case progress. No log execution.
CREATE TABLE soc_cases (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 id TEXT NOT NULL UNIQUE CHECK(length(id)=36),
 scenario_id TEXT NOT NULL CHECK(length(scenario_id) BETWEEN 1 AND 40),
 scenario_version INTEGER NOT NULL CHECK(scenario_version BETWEEN 1 AND 100),
 snapshot TEXT NOT NULL CHECK(length(CAST(snapshot AS BLOB))<=32768),
 answers TEXT NOT NULL CHECK(length(CAST(answers AS BLOB))<=2048),
 result TEXT CHECK(result IS NULL OR length(CAST(result AS BLOB))<=16384),
 revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 101),
 status TEXT NOT NULL CHECK(status IN('active','completed','abandoned')),
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 CHECK((status='completed' AND result IS NOT NULL) OR (status!='completed' AND result IS NULL))
);
CREATE UNIQUE INDEX soc_one_active ON soc_cases((1)) WHERE status='active';
CREATE TABLE soc_actions (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36),
 case_id TEXT NOT NULL REFERENCES soc_cases(id),
 kind TEXT NOT NULL CHECK(kind IN('start','save','submit','abandon')),
 request_hash TEXT NOT NULL CHECK(length(request_hash)=64),
 created_at TEXT NOT NULL
);
CREATE INDEX soc_actions_case ON soc_actions(case_id);
