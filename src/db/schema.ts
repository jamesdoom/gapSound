import {
  integer,
  real,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
export const socCases = sqliteTable("soc_cases", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  id: text("id").notNull().unique(),
  scenarioId: text("scenario_id").notNull(),
  scenarioVersion: integer("scenario_version").notNull(),
  snapshot: text("snapshot").notNull(),
  answers: text("answers").notNull(),
  result: text("result"),
  revision: integer("revision").notNull(),
  status: text("status").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});
export const socLogSnapshots = sqliteTable("soc_log_snapshots", {
  caseId: text("case_id")
    .primaryKey()
    .references(() => socCases.id),
  datasetId: text("dataset_id").notNull(),
  datasetVersion: integer("dataset_version").notNull(),
  sha256: text("sha256").notNull(),
  snapshot: text("snapshot").notNull(),
  createdAt: text("created_at").notNull(),
});
export const socWorkspaces = sqliteTable("soc_workspaces", {
  caseId: text("case_id")
    .primaryKey()
    .references(() => socCases.id),
  revision: integer("revision").notNull(),
  snapshot: text("snapshot").notNull(),
  savedAt: text("saved_at").notNull(),
});
export const socWorkspaceVersions = sqliteTable(
  "soc_workspace_versions",
  {
    caseId: text("case_id")
      .notNull()
      .references(() => socCases.id),
    revision: integer("revision").notNull(),
    snapshot: text("snapshot").notNull(),
    savedAt: text("saved_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.caseId, t.revision] })],
);
export const socReports = sqliteTable("soc_reports", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  id: text("id").notNull().unique(),
  caseId: text("case_id")
    .notNull()
    .references(() => socCases.id),
  workspaceRevision: integer("workspace_revision").notNull(),
  title: text("title").notNull(),
  snapshot: text("snapshot").notNull(),
  createdAt: text("created_at").notNull(),
});
export const socWorkspaceActions = sqliteTable("soc_workspace_actions", {
  id: text("id").primaryKey(),
  caseId: text("case_id")
    .notNull()
    .references(() => socCases.id),
  kind: text("kind").notNull(),
  requestHash: text("request_hash").notNull(),
  revision: integer("revision").notNull(),
  reportId: text("report_id").references(() => socReports.id),
  createdAt: text("created_at").notNull(),
});
export const socActions = sqliteTable("soc_actions", {
  id: text("id").primaryKey(),
  caseId: text("case_id")
    .notNull()
    .references(() => socCases.id),
  kind: text("kind").notNull(),
  requestHash: text("request_hash").notNull(),
  createdAt: text("created_at").notNull(),
});
export const scenarioQuizzes = sqliteTable("recall_quizzes", {
  id: text("id").primaryKey(),
  revision: integer("revision").notNull(),
  document: text("document").notNull(),
  searchText: text("search_text").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  archivedAt: text("archived_at"),
  initialHash: text("initial_hash").notNull(),
});
export const scenarioQuizVersions = sqliteTable(
  "recall_quiz_versions",
  {
    quizId: text("quiz_id")
      .notNull()
      .references(() => scenarioQuizzes.id),
    revision: integer("revision").notNull(),
    document: text("document").notNull(),
    archivedAt: text("archived_at"),
    savedAt: text("saved_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.quizId, t.revision] })],
);
export const scenarioQuizAttempts = sqliteTable("recall_quiz_attempts", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  id: text("id").notNull().unique(),
  policy: text("policy").notNull(),
  quizId: text("quiz_id")
    .notNull()
    .references(() => scenarioQuizzes.id),
  quizRevision: integer("quiz_revision").notNull(),
  revision: integer("revision").notNull(),
  position: integer("position").notNull(),
  status: text("status").notNull(),
  requestHash: text("request_hash").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});
export const scenarioQuizAnswers = sqliteTable(
  "recall_quiz_answers",
  {
    attemptId: text("attempt_id")
      .notNull()
      .references(() => scenarioQuizAttempts.id),
    ordinal: integer("ordinal").notNull(),
    snapshot: text("snapshot").notNull(),
  },
  (t) => [primaryKey({ columns: [t.attemptId, t.ordinal] })],
);
export const scenarioQuizEvents = sqliteTable("recall_quiz_events", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  id: text("id").notNull().unique(),
  attemptId: text("attempt_id")
    .notNull()
    .references(() => scenarioQuizAttempts.id),
  ordinal: integer("ordinal").notNull(),
  kind: text("kind").notNull(),
  payload: text("payload").notNull(),
  requestHash: text("request_hash").notNull(),
  createdAt: text("created_at").notNull(),
});
export const recallRecords = sqliteTable("recall_records", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(),
  deckId: text("deck_id"),
  revision: integer("revision").notNull(),
  document: text("document").notNull(),
  searchText: text("search_text").notNull(),
  tagText: text("tag_text").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  archivedAt: text("archived_at"),
});
export const recallVersions = sqliteTable("recall_versions", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  recordId: text("record_id")
    .notNull()
    .references(() => recallRecords.id),
  deckId: text("deck_id").references(() => recallRecords.id),
  kind: text("kind").notNull(),
  revision: integer("revision").notNull(),
  snapshot: text("snapshot").notNull(),
});
export const recallDraftOrigins = sqliteTable("recall_draft_origins", {
  cardId: text("card_id")
    .primaryKey()
    .references(() => recallRecords.id),
  receipt: text("receipt").notNull(),
  requestHash: text("request_hash").notNull(),
  createdAt: text("created_at").notNull(),
});
export const reviewSessions = sqliteTable("recall_review_sessions", {
  id: text("id").primaryKey(),
  deckId: text("deck_id")
    .notNull()
    .references(() => recallRecords.id),
  deckRevision: integer("deck_revision").notNull(),
  policy: text("policy").notNull(),
  revision: integer("revision").notNull(),
  status: text("status").notNull(),
  position: integer("position").notNull(),
  total: integer("total").notNull(),
  requestHash: text("request_hash").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});
export const reviewItems = sqliteTable(
  "recall_review_items",
  {
    sessionId: text("session_id")
      .notNull()
      .references(() => reviewSessions.id),
    ordinal: integer("ordinal").notNull(),
    cardId: text("card_id")
      .notNull()
      .references(() => recallRecords.id),
    contentSeq: integer("content_seq")
      .notNull()
      .references(() => recallVersions.seq),
    cardRevision: integer("card_revision").notNull(),
    scheduleRevision: integer("schedule_revision").notNull(),
    isNew: integer("is_new", { mode: "boolean" }).notNull(),
    round: text("round").notNull(),
    status: text("status").notNull(),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.ordinal] })],
);
export const reviewEvents = sqliteTable("recall_review_events", {
  id: text("id").primaryKey(),
  sessionId: text("session_id")
    .notNull()
    .references(() => reviewSessions.id),
  ordinal: integer("ordinal").notNull(),
  cardId: text("card_id").references(() => recallRecords.id),
  contentSeq: integer("content_seq").references(() => recallVersions.seq),
  kind: text("kind").notNull(),
  policy: text("policy").notNull(),
  payload: text("payload").notNull(),
  requestHash: text("request_hash").notNull(),
  createdAt: text("created_at").notNull(),
});
export const reviewSchedules = sqliteTable("recall_schedules", {
  cardId: text("card_id")
    .primaryKey()
    .references(() => recallRecords.id),
  revision: integer("revision").notNull(),
  state: text("state").notNull(),
  lastEventId: text("last_event_id")
    .notNull()
    .references(() => reviewEvents.id),
});
export const reviewClock = sqliteTable("recall_review_clock", {
  id: text("id").primaryKey(),
  lastSeenAt: text("last_seen_at"),
});

export const dailyBriefings = sqliteTable("daily_briefings", {
  id: text("id").primaryKey(),
  day: text("day").notNull(),
  createdAt: text("created_at").notNull(),
  archivedAt: text("archived_at"),
  snapshot: text("snapshot").notNull(),
});
export const watchlists = sqliteTable("watchlists", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  createdAt: text("created_at").notNull(),
  monitorCves: integer("monitor_cves", { mode: "boolean" })
    .notNull()
    .default(false),
  cveField: text("cve_field").notNull().default("any"),
});
export const watchlistTerms = sqliteTable(
  "watchlist_terms",
  {
    watchlistId: text("watchlist_id")
      .notNull()
      .references(() => watchlists.id, { onDelete: "cascade" }),
    term: text("term").notNull(),
  },
  (table) => [primaryKey({ columns: [table.watchlistId, table.term] })],
);
export const sources = sqliteTable("sources", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  url: text("url").notNull(),
  lastSuccess: text("last_success"),
  lastAttempt: text("last_attempt"),
  error: text("error"),
  consecutiveFailures: integer("consecutive_failures").notNull().default(0),
  nextAttemptAt: text("next_attempt_at"),
});
export const articles = sqliteTable("articles", {
  publisherNotice: text("publisher_notice"),
  id: text("id").primaryKey(),
  sourceId: text("source_id")
    .notNull()
    .references(() => sources.id),
  title: text("title").notNull(),
  url: text("url").notNull().unique(),
  summary: text("summary").notNull(),
  category: text("category").notNull(),
  publishedAt: text("published_at"),
  ingestedAt: text("ingested_at").notNull(),
  bookmarked: integer("bookmarked", { mode: "boolean" })
    .notNull()
    .default(false),
  read: integer("read", { mode: "boolean" }).notNull().default(false),
});
export const datasetNotices = sqliteTable("dataset_notices", {
  id: text("id").primaryKey(),
  document: text("document").notNull(),
});
export const vulnerabilities = sqliteTable("vulnerabilities", {
  id: text("id").primaryKey(),
  vendor: text("vendor").notNull(),
  product: text("product").notNull(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  action: text("action").notNull(),
  addedAt: text("added_at").notNull(),
  dueDate: text("due_date").notNull(),
  ingestedAt: text("ingested_at").notNull(),
});
export const tasks = sqliteTable("tasks", {
  position: integer("position").notNull().default(0),
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  done: integer("done", { mode: "boolean" }).notNull().default(false),
  day: text("day").notNull(),
});
export const objectivePlan = sqliteTable("objective_plan", {
  id: text("id").primaryKey(),
  revision: integer("revision").notNull().default(0),
  titles: text("titles").notNull().default("[]"),
});
export const objectivePlanDays = sqliteTable("objective_plan_days", {
  day: text("day").primaryKey(),
  revision: integer("revision").notNull(),
  appliedAt: text("applied_at").notNull(),
});
export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  startedAt: text("started_at").notNull(),
  endedAt: text("ended_at"),
});
export const notes = sqliteTable("notes", {
  revision: integer("revision").notNull().default(0),
  updatedAt: text("updated_at"),
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  tags: text("tags").notNull(),
  createdAt: text("created_at").notNull(),
});
export const settings = sqliteTable("settings", {
  id: text("id").primaryKey(),
  weeklyHours: integer("weekly_hours").notNull().default(15),
  refreshMinutes: integer("refresh_minutes").notNull().default(60),
});

export const scheduledReviews = sqliteTable("scheduled_reviews", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  dueDay: text("due_day").notNull(),
  createdAt: text("created_at").notNull(),
  completedAt: text("completed_at"),
});

export const noteTags = sqliteTable(
  "note_tags",
  {
    noteId: text("note_id")
      .notNull()
      .references(() => notes.id, { onDelete: "cascade" }),
    tag: text("tag").notNull(),
  },
  (t) => [primaryKey({ columns: [t.noteId, t.tag] })],
);

export const cveRecords = sqliteTable("cve_records", {
  id: text("id").primaryKey(),
  snapshot: text("snapshot"),
  severity: text("severity").notNull().default("UNKNOWN"),
  vendorText: text("vendor_text").notNull().default(""),
  lastSuccess: text("last_success"),
  lastAttempt: text("last_attempt"),
  nextAttemptAt: text("next_attempt_at"),
  outcome: text("outcome"),
  error: text("error"),
});
export const vulnerabilitySaves = sqliteTable("vulnerability_saves", {
  id: text("id").primaryKey(),
  savedAt: text("saved_at").notNull(),
});
export const cveLookupState = sqliteTable("cve_lookup_state", {
  id: text("id").primaryKey(),
  nextAttemptAt: text("next_attempt_at"),
  consecutiveFailures: integer("consecutive_failures").notNull().default(0),
});

export const feedRefreshState = sqliteTable("feed_refresh_state", {
  id: text("id").primaryKey(),
  owner: text("owner"),
  expiresAt: text("expires_at"),
});

export const cveMonitorRecords = sqliteTable("cve_monitor_records", {
  id: text("id").primaryKey(),
  fingerprint: text("fingerprint").notNull(),
  title: text("title").notNull(),
  vendorText: text("vendor_text").notNull(),
  productText: text("product_text").notNull(),
  searchText: text("search_text").notNull(),
  evidence: text("evidence").notNull(),
});
export const cveMonitorState = sqliteTable("cve_monitor_state", {
  id: text("id").primaryKey(),
  checkedAt: text("checked_at").notNull(),
  total: integer("total").notNull(),
  invalidRecords: integer("invalid_records").notNull(),
});
export const cveMonitorReviews = sqliteTable(
  "cve_monitor_reviews",
  {
    watchlistId: text("watchlist_id")
      .notNull()
      .references(() => watchlists.id, { onDelete: "cascade" }),
    cveId: text("cve_id")
      .notNull()
      .references(() => cveMonitorRecords.id, { onDelete: "cascade" }),
    fingerprint: text("fingerprint").notNull(),
    ruleFingerprint: text("rule_fingerprint").notNull(),
    reviewedAt: text("reviewed_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.watchlistId, t.cveId] })],
);

export const epssRecords = sqliteTable("epss_records", {
  id: text("id").primaryKey(),
  probability: real("probability"),
  percentile: real("percentile"),
  scoreDate: text("score_date"),
  retrievedAt: text("retrieved_at"),
  sourceUrl: text("source_url"),
  apiVersion: text("api_version"),
  lastAttempt: text("last_attempt"),
  nextAttemptAt: text("next_attempt_at"),
  outcome: text("outcome"),
  error: text("error"),
});
export const epssLookupState = sqliteTable("epss_lookup_state", {
  id: text("id").primaryKey(),
  owner: text("owner"),
  expiresAt: text("expires_at"),
  nextAttemptAt: text("next_attempt_at"),
  consecutiveFailures: integer("consecutive_failures").notNull().default(0),
});

export const vulnerabilityContext = sqliteTable("vulnerability_context", {
  id: text("id").primaryKey(),
  revision: integer("revision").notNull(),
  exposure: text("exposure").notNull(),
  remediation: text("remediation").notNull(),
  note: text("note").notNull(),
  updatedAt: text("updated_at").notNull(),
});
export const attackCatalogState = sqliteTable("attack_catalog_state", {
  id: text("id").primaryKey(),
  release: text("release"),
  sourceUrl: text("source_url"),
  sha256: text("sha256"),
  bundleId: text("bundle_id"),
  modifiedAt: text("modified_at"),
  importedAt: text("imported_at"),
  total: integer("total").notNull().default(0),
  owner: text("owner"),
  expiresAt: text("expires_at"),
  lastAttempt: text("last_attempt"),
  nextAttemptAt: text("next_attempt_at"),
  consecutiveFailures: integer("consecutive_failures").notNull().default(0),
  error: text("error"),
});
export const attackEntries = sqliteTable("attack_entries", {
  id: text("id").primaryKey(),
  stixId: text("stix_id").notNull().unique(),
  release: text("release").notNull(),
  kind: text("kind").notNull(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  objectVersion: text("object_version").notNull(),
  modifiedAt: text("modified_at").notNull(),
  revoked: integer("revoked", { mode: "boolean" }).notNull(),
  deprecated: integer("deprecated", { mode: "boolean" }).notNull(),
  slug: text("slug"),
  parentId: text("parent_id"),
  platforms: text("platforms").notNull(),
  tactics: text("tactics").notNull(),
  url: text("url").notNull(),
});
export const attackLinks = sqliteTable(
  "attack_links",
  {
    targetKind: text("target_kind").notNull(),
    targetId: text("target_id").notNull(),
    attackId: text("attack_id")
      .notNull()
      .references(() => attackEntries.id),
    revision: integer("revision").notNull(),
    assessment: text("assessment").notNull(),
    rationale: text("rationale").notNull(),
    sourceToken: text("source_token").notNull(),
    release: text("release").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.targetKind, t.targetId, t.attackId] })],
);

export const aiPolicy = sqliteTable("ai_policy", {
  id: text("id").primaryKey(),
  revision: integer("revision").notNull().default(0),
  maxInputTokens: integer("max_input_tokens").notNull().default(4096),
  maxOutputTokens: integer("max_output_tokens").notNull().default(1024),
  timeoutMs: integer("timeout_ms").notNull().default(5000),
  maxAttempts: integer("max_attempts").notNull().default(1),
  dailyTokens: integer("daily_tokens").notNull().default(50000),
  dailyRequests: integer("daily_requests").notNull().default(20),
  updatedAt: text("updated_at"),
});
export const aiUsage = sqliteTable("ai_usage", {
  day: text("day").primaryKey(),
  requests: integer("requests").notNull().default(0),
  attempts: integer("attempts").notNull().default(0),
  chargedTokens: integer("charged_tokens").notNull().default(0),
  reservedTokens: integer("reserved_tokens").notNull().default(0),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  succeeded: integer("succeeded").notNull().default(0),
  failed: integer("failed").notNull().default(0),
});
export const aiRunState = sqliteTable("ai_run_state", {
  id: text("id").primaryKey(),
  owner: text("owner"),
  expiresAt: text("expires_at"),
  day: text("day"),
  reservedTokens: integer("reserved_tokens").notNull().default(0),
});
export const threatlensAnalyses = sqliteTable("threatlens_analyses", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  sourceKind: text("source_kind").notNull(),
  cveId: text("cve_id"),
  engine: text("engine").notNull(),
  revision: integer("revision").notNull().default(1),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  document: text("document").notNull(),
});

export const academyLabs = sqliteTable("academy_labs", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  topic: text("topic").notNull(),
  url: text("url").notNull(),
  difficulty: text("difficulty").notNull(),
  status: text("status").notNull(),
  revision: integer("revision").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  archivedAt: text("archived_at"),
});
export const academyLabVersions = sqliteTable(
  "academy_lab_versions",
  {
    labId: text("lab_id")
      .notNull()
      .references(() => academyLabs.id),
    revision: integer("revision").notNull(),
    title: text("title").notNull(),
    topic: text("topic").notNull(),
    url: text("url").notNull(),
    difficulty: text("difficulty").notNull(),
    status: text("status").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    archivedAt: text("archived_at"),
  },
  (t) => [primaryKey({ columns: [t.labId, t.revision] })],
);

export const academyJournals = sqliteTable("academy_journals", {
  labId: text("lab_id")
    .primaryKey()
    .references(() => academyLabs.id),
  revision: integer("revision").notNull(),
  notebookId: text("notebook_id").references(() => notes.id),
  document: text("document").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});
export const academyJournalVersions = sqliteTable(
  "academy_journal_versions",
  {
    labId: text("lab_id")
      .notNull()
      .references(() => academyLabs.id),
    revision: integer("revision").notNull(),
    document: text("document").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.labId, t.revision] })],
);
export const academyAttempts = sqliteTable("academy_attempts", {
  id: text("id").primaryKey(),
  labId: text("lab_id")
    .notNull()
    .references(() => academyLabs.id),
  startedAt: text("started_at").notNull(),
  endedAt: text("ended_at").notNull(),
  outcome: text("outcome").notNull(),
  reflection: text("reflection").notNull(),
  sessionId: text("session_id").references(() => sessions.id),
  sessionSeconds: integer("session_seconds"),
  snapshot: text("snapshot").notNull(),
  requestHash: text("request_hash").notNull(),
  createdAt: text("created_at").notNull(),
});
export const academyReviewLinks = sqliteTable("academy_review_links", {
  id: text("id").primaryKey(),
  labId: text("lab_id")
    .notNull()
    .references(() => academyLabs.id),
  journalRevision: integer("journal_revision").notNull(),
  concept: text("concept").notNull(),
  reviewId: text("review_id")
    .notNull()
    .references(() => scheduledReviews.id),
  dueDay: text("due_day").notNull(),
  requestHash: text("request_hash").notNull(),
  createdAt: text("created_at").notNull(),
});

export const socHintReveals = sqliteTable("soc_hint_reveals", {
  id: text("id").primaryKey(),
  caseId: text("case_id")
    .notNull()
    .references(() => socCases.id),
  tier: integer("tier").notNull(),
  requestHash: text("request_hash").notNull(),
  createdAt: text("created_at").notNull(),
});

export const phishguardAnalyses = sqliteTable("phishguard_analyses", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  id: text("id").notNull().unique(),
  title: text("title").notNull(),
  policy: text("policy").notNull(),
  indicatorCount: integer("indicator_count").notNull(),
  snapshot: text("snapshot").notNull(),
  snapshotHash: text("snapshot_hash").notNull(),
  requestHash: text("request_hash").notNull(),
  createdAt: text("created_at").notNull(),
});
export const phishguardReports = sqliteTable("phishguard_reports", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  id: text("id").notNull().unique(),
  analysisId: text("analysis_id")
    .notNull()
    .references(() => phishguardAnalyses.id),
  title: text("title").notNull(),
  snapshot: text("snapshot").notNull(),
  snapshotHash: text("snapshot_hash").notNull(),
  requestHash: text("request_hash").notNull(),
  createdAt: text("created_at").notNull(),
});

export const defensiveLearningConnections = sqliteTable(
  "defensive_learning_connections",
  {
    seq: integer("seq").primaryKey({ autoIncrement: true }),
    id: text("id").notNull().unique(),
    sourceKind: text("source_kind").notNull(),
    sourceId: text("source_id").notNull(),
    targetKind: text("target_kind").notNull(),
    title: text("title").notNull(),
    noteId: text("note_id").references(() => notes.id),
    reviewId: text("review_id").references(() => scheduledReviews.id),
    cardId: text("card_id").references(() => recallRecords.id),
    snapshot: text("snapshot").notNull(),
    snapshotHash: text("snapshot_hash").notNull(),
    requestHash: text("request_hash").notNull(),
    createdAt: text("created_at").notNull(),
  },
);

export const vulnLabCases = sqliteTable("vulnlab_cases", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  id: text("id").notNull().unique(),
  scenarioId: text("scenario_id").notNull(),
  scenarioVersion: integer("scenario_version").notNull(),
  snapshot: text("snapshot").notNull(),
  snapshotHash: text("snapshot_hash").notNull(),
  answers: text("answers").notNull(),
  result: text("result"),
  revision: integer("revision").notNull(),
  status: text("status").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const vulnLabActions = sqliteTable("vulnlab_actions", {
  id: text("id").primaryKey(),
  caseId: text("case_id")
    .notNull()
    .references(() => vulnLabCases.id),
  kind: text("kind").notNull(),
  requestHash: text("request_hash").notNull(),
  createdAt: text("created_at").notNull(),
});

export const vulnLabHintReveals = sqliteTable("vulnlab_hint_reveals", {
  id: text("id").primaryKey(),
  caseId: text("case_id")
    .notNull()
    .references(() => vulnLabCases.id),
  tier: integer("tier").notNull(),
  requestHash: text("request_hash").notNull(),
  createdAt: text("created_at").notNull(),
});

export const vulnLabNotebookVersions = sqliteTable(
  "vulnlab_notebook_versions",
  {
    caseId: text("case_id")
      .notNull()
      .references(() => vulnLabCases.id),
    revision: integer("revision").notNull(),
    snapshot: text("snapshot").notNull(),
    snapshotHash: text("snapshot_hash").notNull(),
    savedAt: text("saved_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.caseId, t.revision] })],
);
export const vulnLabNotebooks = sqliteTable("vulnlab_notebooks", {
  caseId: text("case_id")
    .primaryKey()
    .references(() => vulnLabCases.id),
  revision: integer("revision").notNull(),
  snapshot: text("snapshot").notNull(),
  snapshotHash: text("snapshot_hash").notNull(),
  savedAt: text("saved_at").notNull(),
});
export const vulnLabReports = sqliteTable("vulnlab_reports", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  id: text("id").notNull().unique(),
  caseId: text("case_id")
    .notNull()
    .references(() => vulnLabCases.id),
  notebookRevision: integer("notebook_revision").notNull(),
  title: text("title").notNull(),
  snapshot: text("snapshot").notNull(),
  snapshotHash: text("snapshot_hash").notNull(),
  createdAt: text("created_at").notNull(),
});
export const vulnLabNotebookActions = sqliteTable("vulnlab_notebook_actions", {
  id: text("id").primaryKey(),
  caseId: text("case_id")
    .notNull()
    .references(() => vulnLabCases.id),
  kind: text("kind").notNull(),
  requestHash: text("request_hash").notNull(),
  revision: integer("revision").notNull(),
  reportId: text("report_id").references(() => vulnLabReports.id),
  createdAt: text("created_at").notNull(),
});

export const sentinelCases = sqliteTable("sentinel_cases", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  id: text("id").notNull().unique(),
  scenarioId: text("scenario_id").notNull(),
  scenarioVersion: integer("scenario_version").notNull(),
  snapshot: text("snapshot").notNull(),
  snapshotHash: text("snapshot_hash").notNull(),
  answers: text("answers").notNull(),
  result: text("result"),
  revision: integer("revision").notNull(),
  status: text("status").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const sentinelActions = sqliteTable("sentinel_actions", {
  id: text("id").primaryKey(),
  caseId: text("case_id")
    .notNull()
    .references(() => sentinelCases.id),
  kind: text("kind").notNull(),
  requestHash: text("request_hash").notNull(),
  createdAt: text("created_at").notNull(),
});

export const sentinelHintReveals = sqliteTable("sentinel_hint_reveals", {
  id: text("id").primaryKey(),
  caseId: text("case_id")
    .notNull()
    .references(() => sentinelCases.id),
  tier: integer("tier").notNull(),
  requestHash: text("request_hash").notNull(),
  createdAt: text("created_at").notNull(),
});

export const sentinelEvaluations = sqliteTable(
  "sentinel_evaluations",
  {
    caseId: text("case_id")
      .notNull()
      .references(() => sentinelCases.id),
    revision: integer("revision").notNull(),
    snapshot: text("snapshot").notNull(),
    snapshotHash: text("snapshot_hash").notNull(),
    savedAt: text("saved_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.caseId, t.revision] })],
);
export const sentinelEvaluationActions = sqliteTable(
  "sentinel_evaluation_actions",
  {
    id: text("id").primaryKey(),
    caseId: text("case_id")
      .notNull()
      .references(() => sentinelCases.id),
    revision: integer("revision").notNull(),
    requestHash: text("request_hash").notNull(),
    createdAt: text("created_at").notNull(),
  },
);
