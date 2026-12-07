-- Explicit study copies with metadata-only source provenance and integrated retry receipts.
CREATE TABLE defensive_learning_connections_new (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 id TEXT NOT NULL UNIQUE CHECK(length(id)=36),
 source_kind TEXT NOT NULL CHECK(source_kind IN('soc-case','soc-investigation','soc-report','phishguard-analysis','phishguard-report','vulnlab-case','vulnlab-notebook','vulnlab-report','sentinel-case','sentinel-evaluation')),
 source_id TEXT NOT NULL CHECK(length(source_id)=36),
 target_kind TEXT NOT NULL CHECK(target_kind IN('notebook','review','card')),
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 200),
 note_id TEXT REFERENCES notes(id),review_id TEXT REFERENCES scheduled_reviews(id),card_id TEXT REFERENCES recall_records(id),
 snapshot TEXT NOT NULL CHECK(length(CAST(snapshot AS BLOB))<=65536),
 snapshot_hash TEXT NOT NULL CHECK(length(snapshot_hash)=64),request_hash TEXT NOT NULL CHECK(length(request_hash)=64),created_at TEXT NOT NULL,
 CHECK((target_kind='notebook' AND note_id IS NOT NULL AND note_id=id AND review_id IS NULL AND card_id IS NULL) OR (target_kind='review' AND review_id IS NOT NULL AND review_id=id AND note_id IS NULL AND card_id IS NULL) OR (target_kind='card' AND card_id IS NOT NULL AND card_id=id AND note_id IS NULL AND review_id IS NULL))
);
INSERT INTO defensive_learning_connections_new SELECT * FROM defensive_learning_connections;
DROP TABLE defensive_learning_connections;
ALTER TABLE defensive_learning_connections_new RENAME TO defensive_learning_connections;
CREATE INDEX defensive_learning_source ON defensive_learning_connections(source_kind,source_id,seq);
