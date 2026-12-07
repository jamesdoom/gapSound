-- Private explicit-save notebooks/reports; no backfill or mutation of frozen cases/hints/grades.
CREATE TABLE vulnlab_notebook_versions (
 case_id TEXT NOT NULL REFERENCES vulnlab_cases(id), revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 50),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND length(CAST(snapshot AS BLOB))<=32768),
 snapshot_hash TEXT NOT NULL CHECK(length(snapshot_hash)=64), saved_at TEXT NOT NULL,
 PRIMARY KEY(case_id,revision)
);
CREATE TABLE vulnlab_notebooks (
 case_id TEXT PRIMARY KEY NOT NULL REFERENCES vulnlab_cases(id), revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 50),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND length(CAST(snapshot AS BLOB))<=32768),
 snapshot_hash TEXT NOT NULL CHECK(length(snapshot_hash)=64), saved_at TEXT NOT NULL,
 FOREIGN KEY(case_id,revision) REFERENCES vulnlab_notebook_versions(case_id,revision)
);
CREATE TABLE vulnlab_reports (
 seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE CHECK(length(id)=36), case_id TEXT NOT NULL REFERENCES vulnlab_cases(id),
 notebook_revision INTEGER NOT NULL, title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 200),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND length(CAST(snapshot AS BLOB))<=49152),
 snapshot_hash TEXT NOT NULL CHECK(length(snapshot_hash)=64), created_at TEXT NOT NULL,
 FOREIGN KEY(case_id,notebook_revision) REFERENCES vulnlab_notebook_versions(case_id,revision)
);
CREATE INDEX vulnlab_reports_case ON vulnlab_reports(case_id,seq);
CREATE TABLE vulnlab_notebook_actions (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36), case_id TEXT NOT NULL REFERENCES vulnlab_cases(id),
 kind TEXT NOT NULL CHECK(kind IN ('save','report')), request_hash TEXT NOT NULL CHECK(length(request_hash)=64),
 revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 50),report_id TEXT REFERENCES vulnlab_reports(id),created_at TEXT NOT NULL,
 FOREIGN KEY(case_id,revision) REFERENCES vulnlab_notebook_versions(case_id,revision),
 CHECK((kind='save' AND report_id IS NULL) OR (kind='report' AND report_id IS NOT NULL))
);
