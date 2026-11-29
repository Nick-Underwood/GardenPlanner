-- #91 Drip emitter specifications (#91)
-- Per-zone drip emitter spec storage, keyed to irrigation_zones.
CREATE TABLE IF NOT EXISTS drip_zone_specs (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  irrigation_zone_id  INTEGER NOT NULL REFERENCES irrigation_zones(id) ON DELETE CASCADE,
  garden_id           INTEGER NOT NULL REFERENCES gardens(id) ON DELETE CASCADE,
  user_id             INTEGER NOT NULL DEFAULT 1,
  area_sq_ft          REAL    NOT NULL DEFAULT 0,
  emitter_spacing_in  INTEGER NOT NULL DEFAULT 12,
  emitter_gph         REAL    NOT NULL DEFAULT 1.0,
  line_spacing_in     INTEGER NOT NULL DEFAULT 0,
  run_minutes_per_day INTEGER NOT NULL DEFAULT 20,
  emitter_count       INTEGER NOT NULL DEFAULT 0,
  total_gph           REAL    NOT NULL DEFAULT 0,
  tubing_ft           INTEGER NOT NULL DEFAULT 0,
  lines               INTEGER NOT NULL DEFAULT 1,
  gallons_per_day     REAL    NOT NULL DEFAULT 0,
  notes               TEXT    NOT NULL DEFAULT '',
  created_at          TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT    NOT NULL DEFAULT (datetime('now'))
);
