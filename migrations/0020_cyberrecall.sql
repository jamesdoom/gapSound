-- Additive local authoring only. No scheduler or existing-data rewrite.
CREATE TABLE recall_records (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36), kind TEXT NOT NULL CHECK(kind IN ('deck','card')),
 deck_id TEXT REFERENCES recall_records(id), revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 500),
 document TEXT NOT NULL CHECK(length(CAST(document AS BLOB))<=24000), search_text TEXT NOT NULL, tag_text TEXT NOT NULL,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, archived_at TEXT,
 CHECK((kind='deck' AND deck_id IS NULL) OR (kind='card' AND deck_id IS NOT NULL AND deck_id<>id))
);
CREATE INDEX recall_records_deck ON recall_records(deck_id,kind,archived_at,id);
CREATE TABLE recall_versions (
 seq INTEGER PRIMARY KEY AUTOINCREMENT, record_id TEXT NOT NULL REFERENCES recall_records(id),
 deck_id TEXT REFERENCES recall_records(id), kind TEXT NOT NULL CHECK(kind IN ('deck','card')),
 revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 500),
 snapshot TEXT NOT NULL CHECK(length(CAST(snapshot AS BLOB))<=26000),
 UNIQUE(record_id,revision)
);
CREATE INDEX recall_versions_deck ON recall_versions(deck_id,seq,record_id);
