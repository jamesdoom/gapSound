CREATE TABLE attack_catalog_state (
 id TEXT PRIMARY KEY CHECK(id='enterprise'), release TEXT, source_url TEXT, sha256 TEXT, bundle_id TEXT,
 modified_at TEXT, imported_at TEXT, total INTEGER NOT NULL DEFAULT 0,
 owner TEXT, expires_at TEXT, last_attempt TEXT, next_attempt_at TEXT,
 consecutive_failures INTEGER NOT NULL DEFAULT 0, error TEXT
);
INSERT INTO attack_catalog_state(id) VALUES ('enterprise');
CREATE TABLE attack_entries (
 id TEXT PRIMARY KEY NOT NULL, stix_id TEXT NOT NULL UNIQUE, release TEXT NOT NULL,
 kind TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL,
 object_version TEXT NOT NULL, modified_at TEXT NOT NULL, revoked INTEGER NOT NULL, deprecated INTEGER NOT NULL,
 slug TEXT, parent_id TEXT, platforms TEXT NOT NULL, tactics TEXT NOT NULL, url TEXT NOT NULL
);
CREATE TABLE attack_links (
 target_kind TEXT NOT NULL CHECK(target_kind IN ('cve','note')), target_id TEXT NOT NULL,
 attack_id TEXT NOT NULL REFERENCES attack_entries(id), revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 2147483647),
 assessment TEXT NOT NULL CHECK(assessment IN ('hypothesis','supported')), rationale TEXT NOT NULL CHECK(length(rationale) BETWEEN 1 AND 1000),
 source_token TEXT NOT NULL, release TEXT NOT NULL, updated_at TEXT NOT NULL,
 PRIMARY KEY(target_kind,target_id,attack_id)
);

-- Retain the reviewed MITRE license alongside catalog copies and backups.
UPDATE dataset_notices SET document=json_set(json_insert(document,'$.items[#]',json('{"id":"attack","name":"MITRE ATT&CK®","attribution":"© 2026 The MITRE Corporation. This work is reproduced and distributed with the permission of The MITRE Corporation.","termsUrl":"https://attack.mitre.org/resources/legal-and-branding/terms-of-use/","text":"License\n-------\nThe MITRE Corporation (MITRE) hereby grants you a non-exclusive, royalty-free license to use ATT&CK® for research,\ndevelopment, and commercial purposes. Any copy you make for such purposes is authorized provided that you reproduce\nMITRE''s copyright designation and this license in any such copy.\n\n\"© 2026 The MITRE Corporation. This work is reproduced and distributed with the permission of The MITRE Corporation.\"\n\nDisclaimers\n-----------\nMITRE does not claim ATT&CK enumerates all possibilities for the types of actions and behaviors documented as part\nof its adversary model and framework of techniques. Using the information contained within ATT&CK to address or cover\nfull categories of techniques will not guarantee full defensive coverage as there may be undisclosed techniques or\nvariations on existing techniques not documented by ATT&CK.\n\nALL DOCUMENTS AND THE INFORMATION CONTAINED THEREIN ARE PROVIDED ON AN \"AS IS\" BASIS AND THE CONTRIBUTOR, THE\nORGANIZATION HE/SHE REPRESENTS OR IS SPONSORED BY (IF ANY), THE MITRE CORPORATION, ITS BOARD OF TRUSTEES, OFFICERS,\nAGENTS, AND EMPLOYEES, DISCLAIM ALL WARRANTIES, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTY THAT\nTHE USE OF THE INFORMATION THEREIN WILL NOT INFRINGE ANY RIGHTS OR ANY IMPLIED WARRANTIES OF MERCHANTABILITY OR\nFITNESS FOR A PARTICULAR PURPOSE."}')),'$.reviewedAt','2026-12-01') WHERE id='publisher' AND NOT EXISTS (SELECT 1 FROM json_each(document,'$.items') WHERE json_extract(value,'$.id')='attack');
