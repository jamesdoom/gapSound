-- Opt-in only: existing article watchlists, terms and research records are retained.
ALTER TABLE watchlists ADD COLUMN monitor_cves INTEGER NOT NULL DEFAULT 0 CHECK(monitor_cves IN (0,1));
ALTER TABLE watchlists ADD COLUMN cve_field TEXT NOT NULL DEFAULT 'any' CHECK(cve_field IN ('any','vendor','product'));
CREATE TABLE cve_monitor_records (
  id TEXT PRIMARY KEY,
  fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
  title TEXT NOT NULL,
  vendor_text TEXT NOT NULL,
  product_text TEXT NOT NULL,
  search_text TEXT NOT NULL,
  evidence TEXT NOT NULL
);
CREATE TABLE cve_monitor_state (
  id TEXT PRIMARY KEY CHECK(id='local'),
  checked_at TEXT NOT NULL,
  total INTEGER NOT NULL CHECK(total BETWEEN 0 AND 10000),
  invalid_records INTEGER NOT NULL CHECK(invalid_records BETWEEN 0 AND 10000)
);
CREATE TABLE cve_monitor_reviews (
  watchlist_id TEXT NOT NULL REFERENCES watchlists(id) ON DELETE CASCADE,
  cve_id TEXT NOT NULL REFERENCES cve_monitor_records(id) ON DELETE CASCADE,
  fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
  rule_fingerprint TEXT NOT NULL CHECK(length(rule_fingerprint)=64),
  reviewed_at TEXT NOT NULL,
  PRIMARY KEY(watchlist_id,cve_id)
);
