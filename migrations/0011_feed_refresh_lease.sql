-- One fenced, expiring refresh owner for this local database.
CREATE TABLE feed_refresh_state (
  id TEXT NOT NULL PRIMARY KEY CHECK (id = 'local'),
  owner TEXT,
  expires_at TEXT,
  CHECK ((owner IS NULL) = (expires_at IS NULL))
);
INSERT INTO feed_refresh_state (id, owner, expires_at) VALUES ('local', NULL, NULL);
