-- Additive static review storage; no backfill or changes to prior learning/SOC records.
CREATE TABLE sentinel_cases (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  scenario_id TEXT NOT NULL,
  scenario_version INTEGER NOT NULL CHECK(scenario_version BETWEEN 1 AND 100),
  snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND length(CAST(snapshot AS BLOB)) <= 32768),
  snapshot_hash TEXT NOT NULL CHECK(length(snapshot_hash) = 64),
  answers TEXT NOT NULL CHECK(json_valid(answers) AND length(CAST(answers AS BLOB)) <= 2048),
  result TEXT CHECK(result IS NULL OR (json_valid(result) AND length(CAST(result AS BLOB)) <= 16384)),
  revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 101),
  status TEXT NOT NULL CHECK(status IN ('active','completed','abandoned')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK((status = 'completed') = (result IS NOT NULL))
);
CREATE UNIQUE INDEX sentinel_one_active ON sentinel_cases(status) WHERE status = 'active';
CREATE TABLE sentinel_actions (
  id TEXT PRIMARY KEY NOT NULL,
  case_id TEXT NOT NULL REFERENCES sentinel_cases(id),
  kind TEXT NOT NULL CHECK(kind IN ('start','save','submit','abandon')),
  request_hash TEXT NOT NULL CHECK(length(request_hash) = 64),
  created_at TEXT NOT NULL
);
CREATE INDEX sentinel_actions_case ON sentinel_actions(case_id);
