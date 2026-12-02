-- Immutable receipt for explicitly reviewed deterministic drafts. Existing content is unchanged.
CREATE TABLE recall_draft_origins (
 card_id TEXT PRIMARY KEY NOT NULL REFERENCES recall_records(id),
 receipt TEXT NOT NULL CHECK(length(CAST(receipt AS BLOB))<=65536),
 request_hash TEXT NOT NULL CHECK(length(request_hash)=64), created_at TEXT NOT NULL
);
