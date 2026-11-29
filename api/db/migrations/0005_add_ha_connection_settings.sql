-- #94 Home Assistant connection settings (per-user integration config)
CREATE TABLE IF NOT EXISTS ha_connection_settings (
  user_id         INTEGER PRIMARY KEY,
  method          TEXT    NOT NULL DEFAULT 'webhook',
  ha_base_url     TEXT    NOT NULL DEFAULT '',
  ha_token        TEXT    NOT NULL DEFAULT '',
  webhook_url     TEXT    NOT NULL DEFAULT '',
  webhook_secret  TEXT    NOT NULL DEFAULT '',
  mqtt_broker     TEXT    NOT NULL DEFAULT '',
  mqtt_user       TEXT    NOT NULL DEFAULT '',
  mqtt_password   TEXT    NOT NULL DEFAULT '',
  mqtt_base_topic TEXT    NOT NULL DEFAULT 'gardenplanner',
  enabled         INTEGER NOT NULL DEFAULT 0,
  last_sync_at    TEXT,
  updated_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);
