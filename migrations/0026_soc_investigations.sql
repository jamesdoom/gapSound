-- Separate analyst work from frozen case answers and authored grading.
CREATE TABLE soc_workspaces (
 case_id TEXT PRIMARY KEY NOT NULL REFERENCES soc_cases(id),
 revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 100),
 snapshot TEXT NOT NULL CHECK(length(CAST(snapshot AS BLOB))<=65536), saved_at TEXT NOT NULL
);
CREATE TABLE soc_workspace_versions (
 case_id TEXT NOT NULL REFERENCES soc_cases(id),
 revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 100),
 snapshot TEXT NOT NULL CHECK(length(CAST(snapshot AS BLOB))<=65536), saved_at TEXT NOT NULL,
 PRIMARY KEY(case_id,revision)
);
CREATE TABLE soc_reports (
 seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE CHECK(length(id)=36),
 case_id TEXT NOT NULL REFERENCES soc_cases(id), workspace_revision INTEGER NOT NULL,
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 200),
 snapshot TEXT NOT NULL CHECK(length(CAST(snapshot AS BLOB))<=98304), created_at TEXT NOT NULL,
 FOREIGN KEY(case_id,workspace_revision) REFERENCES soc_workspace_versions(case_id,revision)
);
CREATE INDEX soc_reports_case ON soc_reports(case_id,seq);
CREATE TABLE soc_workspace_actions (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36), case_id TEXT NOT NULL REFERENCES soc_cases(id),
 kind TEXT NOT NULL CHECK(kind IN('save','report')), request_hash TEXT NOT NULL CHECK(length(request_hash)=64),
 revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 100), report_id TEXT REFERENCES soc_reports(id), created_at TEXT NOT NULL,
 CHECK((kind='save' AND report_id IS NULL) OR (kind='report' AND report_id IS NOT NULL))
);
