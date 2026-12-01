CREATE TABLE ai_policy (
 id TEXT PRIMARY KEY CHECK(id='local'), revision INTEGER NOT NULL DEFAULT 0 CHECK(revision BETWEEN 0 AND 2147483647),
 max_input_tokens INTEGER NOT NULL DEFAULT 4096 CHECK(max_input_tokens BETWEEN 256 AND 16000),
 max_output_tokens INTEGER NOT NULL DEFAULT 1024 CHECK(max_output_tokens BETWEEN 128 AND 4000),
 timeout_ms INTEGER NOT NULL DEFAULT 5000 CHECK(timeout_ms BETWEEN 100 AND 30000),
 max_attempts INTEGER NOT NULL DEFAULT 1 CHECK(max_attempts BETWEEN 1 AND 2),
 daily_tokens INTEGER NOT NULL DEFAULT 50000 CHECK(daily_tokens BETWEEN 0 AND 1000000),
 daily_requests INTEGER NOT NULL DEFAULT 20 CHECK(daily_requests BETWEEN 0 AND 1000), updated_at TEXT
);
INSERT INTO ai_policy(id) VALUES ('local');
CREATE TABLE ai_usage (
 day TEXT PRIMARY KEY, requests INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0,
 charged_tokens INTEGER NOT NULL DEFAULT 0, reserved_tokens INTEGER NOT NULL DEFAULT 0,
 input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0,
 succeeded INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0,
 CHECK(requests>=0 AND attempts>=0 AND charged_tokens>=0 AND reserved_tokens>=0 AND input_tokens>=0 AND output_tokens>=0)
);
CREATE TABLE ai_run_state (
 id TEXT PRIMARY KEY CHECK(id='local'), owner TEXT, expires_at TEXT, day TEXT, reserved_tokens INTEGER NOT NULL DEFAULT 0
);
INSERT INTO ai_run_state(id) VALUES ('local');
