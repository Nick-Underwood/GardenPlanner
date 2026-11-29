-- #95 Inbound sensor readings from Home Assistant
CREATE TABLE IF NOT EXISTS sensor_readings (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER NOT NULL DEFAULT 1,
  garden_id        INTEGER REFERENCES gardens(id) ON DELETE CASCADE,
  irrigation_zone_id INTEGER REFERENCES irrigation_zones(id) ON DELETE SET NULL,
  ha_entity_id     TEXT    NOT NULL DEFAULT '',
  metric           TEXT    NOT NULL DEFAULT 'soil_moisture',
  value            REAL    NOT NULL,
  unit             TEXT    NOT NULL DEFAULT '',
  taken_at         TEXT    NOT NULL DEFAULT '',
  created_at       TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sensor_readings_zone ON sensor_readings(irrigation_zone_id);
CREATE INDEX IF NOT EXISTS idx_sensor_readings_metric ON sensor_readings(metric);
