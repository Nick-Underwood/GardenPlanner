CREATE TABLE `telemetry_settings` (
	`user_id` integer PRIMARY KEY NOT NULL,
	`enabled` integer DEFAULT false NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);

CREATE TABLE `telemetry_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`event_name` text DEFAULT '' NOT NULL,
	`map_mode` text DEFAULT '' NOT NULL,
	`tool` text DEFAULT '' NOT NULL,
	`properties_json` text DEFAULT '{}' NOT NULL,
	`context_json` text DEFAULT '{}' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);

CREATE INDEX `idx_telemetry_events_user` ON `telemetry_events` (`user_id`);
CREATE INDEX `idx_telemetry_events_name` ON `telemetry_events` (`event_name`);
