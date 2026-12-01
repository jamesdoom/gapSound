-- FIRST EPSS is separate from CVSS, KEV and monitoring review fingerprints.
CREATE TABLE epss_records (
 id TEXT PRIMARY KEY,
 probability REAL CHECK(probability IS NULL OR probability BETWEEN 0 AND 1),
 percentile REAL CHECK(percentile IS NULL OR percentile BETWEEN 0 AND 1),
 score_date TEXT,
 retrieved_at TEXT,
 source_url TEXT,
 api_version TEXT,
 last_attempt TEXT,
 next_attempt_at TEXT,
 outcome TEXT CHECK(outcome IS NULL OR outcome IN ('pending','ok','error','unavailable')),
 error TEXT,
 CHECK((probability IS NULL AND percentile IS NULL AND score_date IS NULL AND retrieved_at IS NULL AND source_url IS NULL AND api_version IS NULL) OR (probability IS NOT NULL AND percentile IS NOT NULL AND score_date IS NOT NULL AND retrieved_at IS NOT NULL AND source_url IS NOT NULL AND api_version IS NOT NULL))
);
CREATE TABLE epss_lookup_state (
 id TEXT PRIMARY KEY CHECK(id='local'), owner TEXT, expires_at TEXT, next_attempt_at TEXT,
 consecutive_failures INTEGER NOT NULL DEFAULT 0 CHECK(consecutive_failures BETWEEN 0 AND 32)
);
INSERT INTO epss_lookup_state(id) VALUES ('local');
-- Preserve existing notices and historical briefing JSON; append this reviewed source notice only.
UPDATE dataset_notices SET document=json_set(json_insert(document,'$.items[#]',json('{"id":"epss","name":"FIRST EPSS","attribution":"Copyright © 2015–2026 by Forum of Incident Response and Security Teams, Inc. All Rights Reserved. FIRST® is a registered trademark of FIRST.","termsUrl":"https://www.first.org/about/policies/terms","text":"EPSS data supplied by FIRST (https://www.first.org/epss/). Reviewed December 1, 2026 for this private preventative-cybersecurity application. FIRST provides a limited, revocable, nontransferable license for vulnerability disclosure, cybersecurity incident response and preventative cybersecurity uses, subject to applicable law and preservation of proprietary notices. Other purposes may require permission. FIRST retains its trademarks and disclaims guarantees of accuracy, completeness and timeliness. This summary does not replace the linked Services Terms of Use or grant additional rights. Data and API guidance: https://www.first.org/epss/data and https://api.first.org/epss/."}')),'$.reviewedAt','2026-12-01') WHERE id='publisher' AND NOT EXISTS (SELECT 1 FROM json_each(document,'$.items') WHERE json_extract(value,'$.id')='epss');
