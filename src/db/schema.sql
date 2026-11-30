-- Life RPG — schema v1
-- SQLite. Apply with `PRAGMA foreign_keys = ON`.
-- All timestamps are ISO-8601 with an explicit offset; all `day` columns use
-- the 04:00 local cutoff and are written by the application, not generated,
-- so the same row behaves identically in SQLite, PGlite and Postgres later.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version     INTEGER PRIMARY KEY,
  applied_at  TEXT NOT NULL
);

-- ── Reference data ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS domain (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  kind           TEXT NOT NULL CHECK (kind IN ('physical','mental','creative','social','meta')),
  io_role        TEXT NOT NULL CHECK (io_role IN ('input','output','neutral')),
  xp_weight      REAL NOT NULL DEFAULT 1.0,
  daily_cap_min  INTEGER NOT NULL DEFAULT 180,
  status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','passive','archived')),
  priority       INTEGER NOT NULL DEFAULT 3 CHECK (priority BETWEEN 1 AND 5),
  color          TEXT,
  sort_order     INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS attribute (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  description  TEXT
);

CREATE TABLE IF NOT EXISTS domain_attribute (
  domain_id     TEXT NOT NULL REFERENCES domain(id) ON DELETE CASCADE,
  attribute_id  TEXT NOT NULL REFERENCES attribute(id) ON DELETE CASCADE,
  weight        REAL NOT NULL,
  PRIMARY KEY (domain_id, attribute_id)
);

-- ── Activities and XP ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS activity (
  id               TEXT PRIMARY KEY,
  started_at       TEXT NOT NULL,
  day              TEXT NOT NULL,
  duration_min     INTEGER NOT NULL CHECK (duration_min > 0),
  domain_id        TEXT NOT NULL REFERENCES domain(id),
  subdomain        TEXT,
  intensity        TEXT NOT NULL DEFAULT 'normal' CHECK (intensity IN ('recovery','light','normal','hard','max')),
  source           TEXT NOT NULL DEFAULT 'manual',
  source_ref       TEXT,
  verified         INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0,1)),
  note             TEXT,
  metrics          TEXT,
  node_ids         TEXT,
  formula_version  INTEGER NOT NULL DEFAULT 1,
  created_at       TEXT NOT NULL,
  UNIQUE (source, source_ref)
);

CREATE INDEX IF NOT EXISTS idx_activity_day ON activity(day);
CREATE INDEX IF NOT EXISTS idx_activity_domain_day ON activity(domain_id, day);

CREATE TABLE IF NOT EXISTS xp_ledger (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  day              TEXT NOT NULL,
  entity_type      TEXT NOT NULL CHECK (entity_type IN ('activity','quest','achievement','metric')),
  entity_id        TEXT NOT NULL,
  domain_id        TEXT,
  xp               REAL NOT NULL,
  gold             REAL NOT NULL DEFAULT 0,
  breakdown        TEXT,
  formula_version  INTEGER NOT NULL,
  created_at       TEXT NOT NULL,
  UNIQUE (entity_type, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_ledger_day ON xp_ledger(day);

CREATE TABLE IF NOT EXISTS daily_metric (
  day             TEXT PRIMARY KEY,
  sleep_min       INTEGER,
  hrv             REAL,
  resting_hr      INTEGER,
  weight_kg       REAL,
  mood            INTEGER CHECK (mood BETWEEN 1 AND 5),
  stress          INTEGER CHECK (stress BETWEEN 1 AND 5),
  screen_min      INTEGER,
  deep_work_min   INTEGER,
  training_load   REAL,
  note            TEXT
);

-- ── Skill trees ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS skill_tree (
  id           TEXT PRIMARY KEY,
  domain_id    TEXT NOT NULL REFERENCES domain(id),
  name         TEXT NOT NULL,
  description  TEXT,
  version      INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS skill_node (
  id           TEXT PRIMARY KEY,
  tree_id      TEXT NOT NULL REFERENCES skill_tree(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  description  TEXT,
  tier         INTEGER NOT NULL DEFAULT 0,
  kind         TEXT NOT NULL CHECK (kind IN ('habit','drill','knowledge','milestone','capstone')),
  unit         TEXT NOT NULL CHECK (unit IN ('sessions','minutes','reps','pages','percent','rounds','binary')),
  target       REAL NOT NULL,
  xp_reward    REAL NOT NULL DEFAULT 0,
  evidence     TEXT NOT NULL DEFAULT 'manual' CHECK (evidence IN ('manual','github','htb','wakatime','test')),
  unlock_rule  TEXT,
  pos_x        REAL,
  pos_y        REAL,
  tags         TEXT
);

CREATE TABLE IF NOT EXISTS skill_edge (
  from_node  TEXT NOT NULL REFERENCES skill_node(id) ON DELETE CASCADE,
  to_node    TEXT NOT NULL REFERENCES skill_node(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL DEFAULT 'prereq' CHECK (kind IN ('prereq','soft')),
  PRIMARY KEY (from_node, to_node)
);

-- User edits to shipped tree content. The code seed stays the base layer, so
-- shipped fixes keep flowing while local changes survive in this table.
CREATE TABLE IF NOT EXISTS tree_override (
  node_id     TEXT PRIMARY KEY,
  tree_id     TEXT NOT NULL,
  patch       TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tree_override_tree ON tree_override(tree_id);

CREATE TABLE IF NOT EXISTS node_progress (
  node_id      TEXT PRIMARY KEY REFERENCES skill_node(id) ON DELETE CASCADE,
  status       TEXT NOT NULL DEFAULT 'locked' CHECK (status IN ('locked','available','active','mastered','archived')),
  value        REAL NOT NULL DEFAULT 0,
  started_at   TEXT,
  mastered_at  TEXT,
  evidence     TEXT,
  updated_at   TEXT NOT NULL
);

-- ── Quests and seasons ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS quest_template (
  id             TEXT PRIMARY KEY,
  domain_id      TEXT REFERENCES domain(id),
  node_id        TEXT REFERENCES skill_node(id),
  title          TEXT NOT NULL,
  detail         TEXT,
  scope          TEXT NOT NULL CHECK (scope IN ('daily','weekly','monthly','season')),
  time_cost      INTEGER,
  xp_base        REAL NOT NULL,
  difficulty     INTEGER NOT NULL DEFAULT 1 CHECK (difficulty BETWEEN 1 AND 3),
  min_level      INTEGER NOT NULL DEFAULT 1,
  cooldown_days  INTEGER NOT NULL DEFAULT 7,
  requires       TEXT,
  weight         REAL NOT NULL DEFAULT 1,
  active         INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1))
);

CREATE TABLE IF NOT EXISTS season (
  id                 TEXT PRIMARY KEY,
  name               TEXT NOT NULL,
  theme              TEXT,
  starts_on          TEXT NOT NULL,
  ends_on            TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('planned','active','closed')),
  capstone_quest_id  TEXT
);

CREATE TABLE IF NOT EXISTS season_focus (
  season_id       TEXT NOT NULL REFERENCES season(id) ON DELETE CASCADE,
  domain_id       TEXT NOT NULL REFERENCES domain(id),
  role            TEXT NOT NULL DEFAULT 'focus' CHECK (role IN ('focus','support','passive')),
  target_minutes  INTEGER,
  PRIMARY KEY (season_id, domain_id)
);

CREATE TABLE IF NOT EXISTS quest (
  id             TEXT PRIMARY KEY,
  template_id    TEXT REFERENCES quest_template(id),
  season_id      TEXT REFERENCES season(id),
  title          TEXT NOT NULL,
  detail         TEXT,
  scope          TEXT NOT NULL CHECK (scope IN ('daily','weekly','monthly','season')),
  domain_id      TEXT REFERENCES domain(id),
  xp_reward      REAL NOT NULL,
  gold_reward    REAL NOT NULL DEFAULT 0,
  due_at         TEXT,
  status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','skipped','expired')),
  rerolled_from  TEXT,
  completed_at   TEXT,
  created_at     TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_quest_status_scope ON quest(status, scope);

-- ── Content ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS book (
  id            TEXT PRIMARY KEY,
  title         TEXT NOT NULL,
  author        TEXT,
  isbn          TEXT,
  domain_id     TEXT NOT NULL DEFAULT 'reading' REFERENCES domain(id),
  pages_total   INTEGER,
  pages_done    INTEGER NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'reading' CHECK (status IN ('queued','reading','paused','done','abandoned')),
  started_on    TEXT,
  finished_on   TEXT,
  rating        INTEGER CHECK (rating BETWEEN 1 AND 5),
  note          TEXT
);

CREATE TABLE IF NOT EXISTS project (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  repo         TEXT,
  domain_id    TEXT NOT NULL DEFAULT 'programming' REFERENCES domain(id),
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','shipped','archived')),
  goal         TEXT,
  started_on   TEXT,
  shipped_on   TEXT
);

CREATE TABLE IF NOT EXISTS project_session (
  id           TEXT PRIMARY KEY,
  project_id   TEXT REFERENCES project(id) ON DELETE SET NULL,
  started_at   TEXT NOT NULL,
  minutes      INTEGER NOT NULL CHECK (minutes > 0),
  branch       TEXT,
  language     TEXT,
  commits      INTEGER NOT NULL DEFAULT 0,
  source       TEXT NOT NULL,
  source_ref   TEXT,
  UNIQUE (source, source_ref)
);

CREATE TABLE IF NOT EXISTS app_usage (
  day       TEXT NOT NULL,
  app       TEXT NOT NULL,
  category  TEXT,
  minutes   INTEGER NOT NULL CHECK (minutes > 0),
  source    TEXT NOT NULL DEFAULT 'activitywatch',
  PRIMARY KEY (day, app, source)
);

CREATE TABLE IF NOT EXISTS journal_entry (
  id         TEXT PRIMARY KEY,
  day        TEXT NOT NULL,
  body       TEXT NOT NULL,
  tags       TEXT,
  prompt_id  TEXT,
  mood       INTEGER CHECK (mood BETWEEN 1 AND 5),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS achievement (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  description TEXT,
  rule        TEXT,
  xp_reward   REAL NOT NULL DEFAULT 0,
  hidden      INTEGER NOT NULL DEFAULT 1 CHECK (hidden IN (0,1))
);

CREATE TABLE IF NOT EXISTS user_achievement (
  achievement_id  TEXT PRIMARY KEY REFERENCES achievement(id) ON DELETE CASCADE,
  unlocked_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS condition (
  id                    TEXT PRIMARY KEY,
  kind                  TEXT NOT NULL CHECK (kind IN ('injury','illness','deload','travel')),
  area                  TEXT,
  severity              INTEGER NOT NULL DEFAULT 1 CHECK (severity BETWEEN 1 AND 3),
  started_on            TEXT NOT NULL,
  ended_on              TEXT,
  domain_xp_modifiers   TEXT,
  affected_attributes   TEXT,
  note                  TEXT
);

-- ── Integrations and ingestion ────────────────────────────────────
CREATE TABLE IF NOT EXISTS integration (
  id            TEXT PRIMARY KEY,
  status        TEXT NOT NULL DEFAULT 'disabled' CHECK (status IN ('connected','error','disabled')),
  config        TEXT,
  last_sync_at  TEXT,
  last_error    TEXT
);

CREATE TABLE IF NOT EXISTS sync_cursor (
  integration_id  TEXT NOT NULL REFERENCES integration(id) ON DELETE CASCADE,
  resource        TEXT NOT NULL,
  cursor          TEXT,
  PRIMARY KEY (integration_id, resource)
);

CREATE TABLE IF NOT EXISTS api_token (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  token_hash    TEXT NOT NULL UNIQUE,
  scopes        TEXT NOT NULL DEFAULT 'ingest',
  created_at    TEXT NOT NULL,
  last_used_at  TEXT,
  revoked_at    TEXT
);

-- Nothing is ever dropped silently: unknown domains, bad payloads and
-- duplicate events land here for review instead of being rejected.
CREATE TABLE IF NOT EXISTS inbox_event (
  id            TEXT PRIMARY KEY,
  received_at   TEXT NOT NULL,
  source        TEXT NOT NULL,
  source_ref    TEXT,
  type          TEXT NOT NULL,
  payload       TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processed','rejected','duplicate')),
  error         TEXT,
  processed_at  TEXT
);

CREATE INDEX IF NOT EXISTS idx_inbox_status ON inbox_event(status);

CREATE TABLE IF NOT EXISTS settings (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL
);

INSERT OR IGNORE INTO schema_migrations(version, applied_at)
VALUES (1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
