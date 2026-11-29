-- Migration: Add HA sync columns to irrigation_zones
-- Date: 2026-07-07
-- Description: Adds columns for bidirectional Home Assistant sync
--   ha_entity_id        → maps GP zone to HA switch entity (e.g. switch.e_w_front_walls)
--   ha_controller_id    → IU controller ID (e.g. "c1")
--   ha_zone_id          → IU zone ID within controller (e.g. "1")
--   last_watered_at     → ISO timestamp of last watering (from HA)
--   next_scheduled_at   → ISO timestamp of next scheduled run (from IU)
--   watering_status     → idle|watering|error|skipped
--   last_duration_seconds → actual run duration in seconds

ALTER TABLE irrigation_zones ADD COLUMN ha_entity_id TEXT;
ALTER TABLE irrigation_zones ADD COLUMN ha_controller_id TEXT;
ALTER TABLE irrigation_zones ADD COLUMN ha_zone_id TEXT;
ALTER TABLE irrigation_zones ADD COLUMN last_watered_at TEXT;
ALTER TABLE irrigation_zones ADD COLUMN next_scheduled_at TEXT;
ALTER TABLE irrigation_zones ADD COLUMN watering_status TEXT NOT NULL DEFAULT 'idle';
ALTER TABLE irrigation_zones ADD COLUMN last_duration_seconds INTEGER;
