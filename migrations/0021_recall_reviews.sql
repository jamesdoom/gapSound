-- Additive review scheduling. Existing content, training and manual reviews remain unchanged.
CREATE TABLE recall_review_sessions (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36), deck_id TEXT NOT NULL REFERENCES recall_records(id), deck_revision INTEGER NOT NULL CHECK(deck_revision BETWEEN 1 AND 500),
 policy TEXT NOT NULL CHECK(policy='gapsound-sm2-v1'), revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 1000),
 status TEXT NOT NULL CHECK(status IN ('active','completed','abandoned')), position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 140),
 total INTEGER NOT NULL CHECK(total BETWEEN 0 AND 140), request_hash TEXT NOT NULL CHECK(length(request_hash)=64), created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX recall_one_active ON recall_review_sessions((1)) WHERE status='active';
CREATE TABLE recall_review_items (
 session_id TEXT NOT NULL REFERENCES recall_review_sessions(id), ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 0 AND 139),
 card_id TEXT NOT NULL REFERENCES recall_records(id), content_seq INTEGER NOT NULL REFERENCES recall_versions(seq), card_revision INTEGER NOT NULL,
 schedule_revision INTEGER NOT NULL CHECK(schedule_revision>=0), is_new INTEGER NOT NULL CHECK(is_new IN(0,1)),
 round TEXT NOT NULL CHECK(round IN('graded','practice')), status TEXT NOT NULL CHECK(status IN('pending','revealed','rated','skipped','practiced')),
 PRIMARY KEY(session_id,ordinal)
);
CREATE TABLE recall_review_events (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36), session_id TEXT NOT NULL REFERENCES recall_review_sessions(id), ordinal INTEGER NOT NULL,
 card_id TEXT REFERENCES recall_records(id), content_seq INTEGER REFERENCES recall_versions(seq),
 kind TEXT NOT NULL CHECK(kind IN('reveal','grade','practice','skip','correction','abandon')), policy TEXT NOT NULL CHECK(policy='gapsound-sm2-v1'),
 payload TEXT NOT NULL CHECK(length(CAST(payload AS BLOB))<=2500), request_hash TEXT NOT NULL CHECK(length(request_hash)=64), created_at TEXT NOT NULL
);
CREATE INDEX recall_review_events_day ON recall_review_events(kind,created_at);
CREATE INDEX recall_review_events_session ON recall_review_events(session_id,created_at,id);
CREATE TABLE recall_schedules (
 card_id TEXT PRIMARY KEY NOT NULL REFERENCES recall_records(id), revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 100000),
 state TEXT NOT NULL CHECK(length(CAST(state AS BLOB))<=1000), last_event_id TEXT NOT NULL REFERENCES recall_review_events(id)
);
CREATE TABLE recall_review_clock (id TEXT PRIMARY KEY NOT NULL CHECK(id='local'), last_seen_at TEXT);
INSERT INTO recall_review_clock(id) VALUES('local');
