CREATE TABLE `animal_groups` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`name` text NOT NULL,
	`species` text DEFAULT 'chicken' NOT NULL,
	`breed` text DEFAULT '' NOT NULL,
	`housing_location` text DEFAULT '' NOT NULL,
	`purpose_json` text DEFAULT '["eggs"]' NOT NULL,
	`approximate_count` integer DEFAULT 0 NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `animal_health_records` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`animal_id` integer,
	`group_id` integer,
	`record_date` text NOT NULL,
	`record_type` text DEFAULT 'wellness_check' NOT NULL,
	`title` text NOT NULL,
	`body` text DEFAULT '' NOT NULL,
	`medication` text DEFAULT '' NOT NULL,
	`dosage` text DEFAULT '' NOT NULL,
	`performed_by` text DEFAULT 'self' NOT NULL,
	`vet_name` text DEFAULT '' NOT NULL,
	`next_due_date` text,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`animal_id`) REFERENCES `animals`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`group_id`) REFERENCES `animal_groups`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `animals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`group_id` integer,
	`name` text DEFAULT '' NOT NULL,
	`species` text DEFAULT 'chicken' NOT NULL,
	`breed` text DEFAULT '' NOT NULL,
	`sex` text DEFAULT 'female' NOT NULL,
	`birth_date` text,
	`acquisition_date` text,
	`acquisition_source` text DEFAULT '' NOT NULL,
	`tag_id` text DEFAULT '' NOT NULL,
	`color_description` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`is_breeder` integer DEFAULT false NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `animal_groups`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `breeding_records` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`group_id` integer,
	`sire_id` integer,
	`dam_id` integer,
	`breed_method` text DEFAULT 'natural' NOT NULL,
	`breed_date` text NOT NULL,
	`num_eggs_set` integer,
	`expected_birth_date` text,
	`actual_birth_date` text,
	`num_born` integer,
	`num_survived` integer,
	`incubator_name` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `animal_groups`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`sire_id`) REFERENCES `animals`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`dam_id`) REFERENCES `animals`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `care_schedules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`plant_template_id` integer,
	`user_id` integer,
	`month` integer NOT NULL,
	`care_type` text DEFAULT 'other' NOT NULL,
	`title` text NOT NULL,
	`instructions` text DEFAULT '' NOT NULL,
	`detailed_steps_json` text DEFAULT '[]' NOT NULL,
	`source_name` text DEFAULT '' NOT NULL,
	`source_url` text DEFAULT '' NOT NULL,
	`region_notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`plant_template_id`) REFERENCES `plant_templates`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `design_docs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`garden_id` integer NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`title` text DEFAULT 'Garden Design' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`metadata_json` text DEFAULT '{}' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`garden_id`) REFERENCES `gardens`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `design_entities` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`design_layer_id` integer NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`entity_type` text DEFAULT 'polygon' NOT NULL,
	`label` text DEFAULT '' NOT NULL,
	`geometry_json` text DEFAULT '{}' NOT NULL,
	`style_json` text DEFAULT '{}' NOT NULL,
	`properties_json` text DEFAULT '{}' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`design_layer_id`) REFERENCES `design_layers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `design_layers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`design_doc_id` integer NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`layer_index` integer DEFAULT 0 NOT NULL,
	`name` text DEFAULT 'Layer' NOT NULL,
	`is_visible` integer DEFAULT true NOT NULL,
	`is_locked` integer DEFAULT false NOT NULL,
	`background_image_url` text DEFAULT '',
	`background_opacity` real DEFAULT 1 NOT NULL,
	`background_offset_x` real DEFAULT 0 NOT NULL,
	`background_offset_y` real DEFAULT 0 NOT NULL,
	`background_scale_x` real DEFAULT 1 NOT NULL,
	`background_scale_y` real DEFAULT 1 NOT NULL,
	`background_rotation_deg` real DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`design_doc_id`) REFERENCES `design_docs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `design_snapshots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`design_doc_id` integer NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`name` text DEFAULT 'Snapshot' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`design_state_json` text DEFAULT '{}' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`design_doc_id`) REFERENCES `design_docs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `entitlement_plans` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`org_id` integer,
	`user_id` integer,
	`tier` text DEFAULT 'free' NOT NULL,
	`features_json` text DEFAULT '["core.gardens","core.tasks"]' NOT NULL,
	`expires_at` text,
	`renewal_date` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `equipment` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`name` text NOT NULL,
	`category` text DEFAULT 'hand_tool' NOT NULL,
	`equipment_type` text DEFAULT 'tool' NOT NULL,
	`mower_type` text DEFAULT 'other' NOT NULL,
	`attachment_type` text DEFAULT 'other' NOT NULL,
	`make` text DEFAULT '' NOT NULL,
	`model` text DEFAULT '' NOT NULL,
	`serial_number` text DEFAULT '' NOT NULL,
	`year` integer,
	`purchase_date` text,
	`purchase_price_usd` real,
	`cut_width_inches` real,
	`hopper_capacity_cu_ft` real,
	`max_tow_weight_lbs` real,
	`speed_mph` real,
	`capabilities_json` text DEFAULT '[]' NOT NULL,
	`compatible_with_json` text DEFAULT '[]' NOT NULL,
	`homebox_item_id` text DEFAULT '' NOT NULL,
	`source_system` text DEFAULT 'manual' NOT NULL,
	`condition` text DEFAULT 'good' NOT NULL,
	`storage_location` text DEFAULT '' NOT NULL,
	`hours_used` real,
	`fuel_type` text DEFAULT 'none' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `garden_cells` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`garden_id` integer NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`row` integer NOT NULL,
	`col` integer NOT NULL,
	`terrain_type` text DEFAULT 'empty' NOT NULL,
	`sun_exposure` text DEFAULT 'full' NOT NULL,
	`elevation_level` integer DEFAULT 0 NOT NULL,
	`bed_material` text DEFAULT 'none' NOT NULL,
	`fence_type` text DEFAULT 'picket' NOT NULL,
	`pergola_type` text DEFAULT 'pergola' NOT NULL,
	`row_direction` text DEFAULT 'none' NOT NULL,
	`row_spacing_in` integer DEFAULT 12 NOT NULL,
	`irrigation_zone_id` integer,
	`crop_family` text DEFAULT '' NOT NULL,
	`rotation_history_json` text DEFAULT '[]' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`garden_id`) REFERENCES `gardens`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `gardens` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`name` text NOT NULL,
	`location_name` text DEFAULT '',
	`lat` real,
	`lng` real,
	`boundary_geojson` text DEFAULT '' NOT NULL,
	`geo_origin_lat` real,
	`geo_origin_lng` real,
	`geo_meters_per_cell` real,
	`geo_rotation_deg` real DEFAULT 0 NOT NULL,
	`usda_zone` integer DEFAULT 6,
	`last_frost_date` text DEFAULT '',
	`first_frost_date` text DEFAULT '',
	`timezone` text DEFAULT 'America/Chicago',
	`grid_cols` integer DEFAULT 16 NOT NULL,
	`grid_rows` integer DEFAULT 12 NOT NULL,
	`cell_size_px` integer DEFAULT 58 NOT NULL,
	`notes` text DEFAULT '',
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `guides` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer,
	`slug` text NOT NULL,
	`title` text NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`category` text DEFAULT 'general' NOT NULL,
	`hero_emoji` text DEFAULT '📘' NOT NULL,
	`tags_json` text DEFAULT '[]' NOT NULL,
	`related_plant_slugs_json` text DEFAULT '[]' NOT NULL,
	`content_markdown` text DEFAULT '' NOT NULL,
	`source_name` text DEFAULT '' NOT NULL,
	`source_url` text DEFAULT '' NOT NULL,
	`is_featured` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `harvest_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`planting_id` integer,
	`garden_id` integer NOT NULL,
	`plant_template_id` integer,
	`variety_id` integer,
	`user_id` integer DEFAULT 1 NOT NULL,
	`harvest_date` text NOT NULL,
	`quantity_value` real NOT NULL,
	`quantity_unit` text DEFAULT 'lb' NOT NULL,
	`quality` integer DEFAULT 3 NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`planting_id`) REFERENCES `plantings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`garden_id`) REFERENCES `gardens`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`plant_template_id`) REFERENCES `plant_templates`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`variety_id`) REFERENCES `varieties`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `hive_inspections` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`hive_id` integer NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`inspection_date` text NOT NULL,
	`weather_conditions` text DEFAULT '' NOT NULL,
	`temperature_f` integer,
	`population_estimate` text DEFAULT 'moderate' NOT NULL,
	`saw_queen` integer DEFAULT false NOT NULL,
	`eggs_present` integer DEFAULT false NOT NULL,
	`young_larvae` integer DEFAULT false NOT NULL,
	`capped_brood` integer DEFAULT false NOT NULL,
	`brood_pattern` text DEFAULT 'good' NOT NULL,
	`queen_cells_json` text DEFAULT '[]' NOT NULL,
	`honey_frames_capped` integer DEFAULT 0 NOT NULL,
	`honey_frames_uncapped` integer DEFAULT 0 NOT NULL,
	`pollen_stores` text DEFAULT 'adequate' NOT NULL,
	`temper` text DEFAULT 'calm' NOT NULL,
	`varroa_mite_count` integer,
	`diseases_json` text DEFAULT '[]' NOT NULL,
	`feeding_given` integer DEFAULT false NOT NULL,
	`feeding_type` text DEFAULT 'none' NOT NULL,
	`feeding_amount` text DEFAULT '' NOT NULL,
	`added_boxes` integer DEFAULT 0 NOT NULL,
	`removed_boxes` integer DEFAULT 0 NOT NULL,
	`actions_taken` text DEFAULT '' NOT NULL,
	`next_inspection_date` text,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`hive_id`) REFERENCES `hives`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `hive_treatments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`hive_id` integer NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`treatment_date` text NOT NULL,
	`end_date` text,
	`treatment_type` text DEFAULT 'oxalic_acid_vaporize' NOT NULL,
	`product_name` text DEFAULT '' NOT NULL,
	`dosage` text DEFAULT '' NOT NULL,
	`reason` text DEFAULT 'varroa' NOT NULL,
	`honey_super_present` integer DEFAULT false NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`hive_id`) REFERENCES `hives`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `hives` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`name` text NOT NULL,
	`location_description` text DEFAULT '' NOT NULL,
	`hive_type` text DEFAULT 'langstroth' NOT NULL,
	`date_established` text,
	`acquisition_source` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`num_boxes` integer DEFAULT 1 NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `homestead_gardens` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`homestead_id` integer NOT NULL,
	`garden_id` integer NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`homestead_id`) REFERENCES `homesteads`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`garden_id`) REFERENCES `gardens`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `homesteads` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`name` text DEFAULT 'My Homestead' NOT NULL,
	`boundary_geojson` text DEFAULT '' NOT NULL,
	`geo_origin_lat` real,
	`geo_origin_lng` real,
	`geo_rotation_deg` real DEFAULT 0 NOT NULL,
	`metadata_json` text DEFAULT '{}' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `honey_harvests` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`hive_id` integer NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`harvest_date` text NOT NULL,
	`frames_extracted` integer DEFAULT 0 NOT NULL,
	`gross_weight_lb` real DEFAULT 0 NOT NULL,
	`wax_weight_lb` real DEFAULT 0 NOT NULL,
	`net_weight_lb` real DEFAULT 0 NOT NULL,
	`floral_source` text DEFAULT '' NOT NULL,
	`color` text DEFAULT 'light_amber' NOT NULL,
	`processing_method` text DEFAULT 'extractor' NOT NULL,
	`num_jars` integer DEFAULT 0 NOT NULL,
	`jar_size` text DEFAULT 'pint' NOT NULL,
	`storage_location` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`hive_id`) REFERENCES `hives`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `irrigation_zones` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`garden_id` integer NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`name` text NOT NULL,
	`method` text DEFAULT 'drip' NOT NULL,
	`frequency_days` integer DEFAULT 3 NOT NULL,
	`duration_minutes` integer DEFAULT 30 NOT NULL,
	`schedule_days_json` text DEFAULT '[]' NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`gallons_per_run` real,
	`ha_entity_id` text,
	`ha_controller_id` text,
	`ha_zone_id` text,
	`last_watered_at` text,
	`next_scheduled_at` text,
	`watering_status` text DEFAULT 'idle' NOT NULL,
	`last_duration_seconds` integer,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`garden_id`) REFERENCES `gardens`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `lawn_zones` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`garden_id` integer NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`name` text NOT NULL,
	`boundary_geojson` text DEFAULT '' NOT NULL,
	`turf_type` text DEFAULT 'mixed-cool-season' NOT NULL,
	`shade_percent` integer DEFAULT 0 NOT NULL,
	`irrigation_zone_id` integer,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`garden_id`) REFERENCES `gardens`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `maintenance_records` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`equipment_id` integer NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`service_date` text NOT NULL,
	`service_type` text DEFAULT 'inspection' NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`performed_by` text DEFAULT 'self' NOT NULL,
	`vendor_name` text DEFAULT '' NOT NULL,
	`cost_usd` real,
	`hours_at_service` real,
	`parts_replaced` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`equipment_id`) REFERENCES `equipment`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `maintenance_schedules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`equipment_id` integer NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`title` text NOT NULL,
	`interval_type` text DEFAULT 'months' NOT NULL,
	`interval_value` integer DEFAULT 6 NOT NULL,
	`last_service_date` text,
	`last_service_hours` real,
	`next_due_date` text,
	`next_due_hours` real,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`equipment_id`) REFERENCES `equipment`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `observations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`garden_id` integer NOT NULL,
	`planting_id` integer,
	`variety_id` integer,
	`user_id` integer DEFAULT 1 NOT NULL,
	`observation_date` text NOT NULL,
	`body` text DEFAULT '' NOT NULL,
	`tags_json` text DEFAULT '[]' NOT NULL,
	`photo_urls_json` text DEFAULT '[]' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`garden_id`) REFERENCES `gardens`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`planting_id`) REFERENCES `plantings`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`variety_id`) REFERENCES `varieties`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `org_users` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`org_id` integer NOT NULL,
	`user_id` integer NOT NULL,
	`role` text DEFAULT 'member' NOT NULL,
	`joined_at` text DEFAULT (datetime('now')) NOT NULL,
	`invited_by` integer,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`invited_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `organizations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`owner_id` integer NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`tier` text DEFAULT 'free' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `organizations_slug_unique` ON `organizations` (`slug`);--> statement-breakpoint
CREATE TABLE `parcels` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`homestead_id` integer NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`name` text DEFAULT 'Parcel' NOT NULL,
	`parcel_type` text DEFAULT 'general' NOT NULL,
	`boundary_geojson` text DEFAULT '' NOT NULL,
	`centroid_lat` real,
	`centroid_lng` real,
	`metadata_json` text DEFAULT '{}' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`homestead_id`) REFERENCES `homesteads`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `plant_templates` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`emoji` text DEFAULT '🌱' NOT NULL,
	`category` text DEFAULT 'vegetable' NOT NULL,
	`plant_type` text DEFAULT 'annual' NOT NULL,
	`genus_name` text DEFAULT '' NOT NULL,
	`species_name` text DEFAULT '' NOT NULL,
	`rootstock` text DEFAULT '' NOT NULL,
	`pollination_type` text DEFAULT 'self_fertile' NOT NULL,
	`chill_hours_min` integer,
	`chill_hours_max` integer,
	`mature_height_ft_min` real,
	`mature_height_ft_max` real,
	`canopy_spread_ft_min` real,
	`canopy_spread_ft_max` real,
	`lifespan_years_min` integer,
	`lifespan_years_max` integer,
	`bearing_years_min` integer,
	`bearing_years_max` integer,
	`pruning_window_json` text DEFAULT '[]' NOT NULL,
	`harvest_window_json` text DEFAULT '[]' NOT NULL,
	`soil_preference_json` text DEFAULT '{}' NOT NULL,
	`risk_flags_json` text DEFAULT '[]' NOT NULL,
	`crop_family` text DEFAULT '' NOT NULL,
	`sun` text DEFAULT 'full' NOT NULL,
	`water` text DEFAULT 'moderate' NOT NULL,
	`usda_zones_json` text DEFAULT '[]' NOT NULL,
	`spacing_in` integer DEFAULT 12,
	`row_spacing_in` integer DEFAULT 18,
	`spread_json` text DEFAULT '{"seedling":4,"midlife":8,"mature":12}' NOT NULL,
	`days_to_maturity_min` integer,
	`days_to_maturity_max` integer,
	`indoor_weeks_before` integer,
	`transplant_offset` integer DEFAULT 0 NOT NULL,
	`cultivar` text DEFAULT '' NOT NULL,
	`succession_interval_days` integer,
	`frost_tolerance_c` real,
	`heat_tolerance_c` real,
	`storage_life_days` integer,
	`disease_notes` text DEFAULT '' NOT NULL,
	`source_name` text DEFAULT '' NOT NULL,
	`source_url` text DEFAULT '' NOT NULL,
	`source_confidence` text DEFAULT 'medium' NOT NULL,
	`source_last_verified` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`care_notes` text DEFAULT '' NOT NULL,
	`care_instructions_text` text DEFAULT '' NOT NULL,
	`care_steps_json` text DEFAULT '[]' NOT NULL,
	`care_video_url` text DEFAULT '' NOT NULL,
	`care_notes_by_month_json` text DEFAULT '{}' NOT NULL,
	`companion_plants_json` text DEFAULT '[]' NOT NULL,
	`antagonist_plants_json` text DEFAULT '[]' NOT NULL,
	`is_perennial` integer DEFAULT false NOT NULL,
	`tags_json` text DEFAULT '[]' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `plantings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`garden_id` integer NOT NULL,
	`cell_id` integer,
	`plant_template_id` integer,
	`variety_id` integer,
	`user_id` integer DEFAULT 1 NOT NULL,
	`season_year` integer NOT NULL,
	`season_type` text DEFAULT 'spring' NOT NULL,
	`status` text DEFAULT 'planned' NOT NULL,
	`planted_date` text,
	`expected_harvest_start` text,
	`expected_harvest_end` text,
	`actual_harvest_start` text,
	`actual_harvest_end` text,
	`quantity` integer DEFAULT 1 NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`garden_id`) REFERENCES `gardens`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`cell_id`) REFERENCES `garden_cells`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`plant_template_id`) REFERENCES `plant_templates`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`variety_id`) REFERENCES `varieties`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `preservation_batches` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`garden_id` integer,
	`plant_template_id` integer,
	`batch_date` text NOT NULL,
	`method` text DEFAULT 'water_bath_canning' NOT NULL,
	`produce_name` text NOT NULL,
	`recipe_name` text DEFAULT '' NOT NULL,
	`recipe_source` text DEFAULT '' NOT NULL,
	`total_produce_lbs` real,
	`num_containers` integer DEFAULT 0 NOT NULL,
	`container_size` text DEFAULT 'pint' NOT NULL,
	`processing_time_min` integer,
	`processing_pressure_psi` real,
	`seal_failures` integer DEFAULT 0 NOT NULL,
	`best_by_date` text,
	`storage_location` text DEFAULT 'pantry' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`garden_id`) REFERENCES `gardens`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`plant_template_id`) REFERENCES `plant_templates`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `preservation_inventory` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`batch_id` integer,
	`item_name` text NOT NULL,
	`quantity_remaining` integer DEFAULT 0 NOT NULL,
	`container_size` text DEFAULT 'pint' NOT NULL,
	`best_by_date` text,
	`storage_location` text DEFAULT 'pantry' NOT NULL,
	`condition` text DEFAULT 'sealed' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`batch_id`) REFERENCES `preservation_batches`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `production_logs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`group_id` integer NOT NULL,
	`log_date` text NOT NULL,
	`production_type` text DEFAULT 'eggs' NOT NULL,
	`quantity_value` real DEFAULT 0 NOT NULL,
	`quantity_unit` text DEFAULT 'count' NOT NULL,
	`quality_notes` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `animal_groups`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `queen_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`hive_id` integer NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`event_date` text NOT NULL,
	`event_type` text DEFAULT 'requeened' NOT NULL,
	`queen_source` text DEFAULT 'unknown' NOT NULL,
	`queen_breed` text DEFAULT '' NOT NULL,
	`queen_year` integer,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`hive_id`) REFERENCES `hives`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `seed_listings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`plant_template_id` integer,
	`variety_id` integer,
	`seed_vendor_id` integer,
	`variety_name` text DEFAULT '' NOT NULL,
	`sku` text DEFAULT '' NOT NULL,
	`url` text DEFAULT '' NOT NULL,
	`price_usd` real,
	`packet_size` text DEFAULT '' NOT NULL,
	`is_organic` integer DEFAULT false NOT NULL,
	`is_heirloom` integer DEFAULT false NOT NULL,
	`days_to_maturity` integer,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`plant_template_id`) REFERENCES `plant_templates`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`variety_id`) REFERENCES `varieties`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`seed_vendor_id`) REFERENCES `seed_vendors`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `seed_vendors` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`name` text NOT NULL,
	`website` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`logo_emoji` text DEFAULT '🏪' NOT NULL,
	`is_preferred` integer DEFAULT false NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `seeding_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`planting_id` integer,
	`succession_schedule_id` integer,
	`user_id` integer DEFAULT 1 NOT NULL,
	`event_type` text DEFAULT 'direct_sow' NOT NULL,
	`scheduled_date` text NOT NULL,
	`actual_date` text,
	`done` integer DEFAULT false NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`planting_id`) REFERENCES `plantings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`succession_schedule_id`) REFERENCES `succession_schedules`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `succession_schedules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`garden_id` integer NOT NULL,
	`plant_template_id` integer,
	`user_id` integer DEFAULT 1 NOT NULL,
	`interval_days` integer DEFAULT 14 NOT NULL,
	`num_successions` integer DEFAULT 3 NOT NULL,
	`first_start_date` text NOT NULL,
	`target_cell_ids_json` text DEFAULT '[]' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`garden_id`) REFERENCES `gardens`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`plant_template_id`) REFERENCES `plant_templates`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`garden_id` integer NOT NULL,
	`planting_id` integer,
	`variety_id` integer,
	`user_id` integer DEFAULT 1 NOT NULL,
	`category` text DEFAULT 'other' NOT NULL,
	`title` text NOT NULL,
	`due_date` text,
	`done` integer DEFAULT false NOT NULL,
	`done_date` text,
	`done_notes` text DEFAULT '' NOT NULL,
	`recurrence_rule` text DEFAULT '',
	`priority` integer DEFAULT 2 NOT NULL,
	`source_type` text DEFAULT 'manual' NOT NULL,
	`source_ref` text DEFAULT '' NOT NULL,
	`source_context_json` text DEFAULT '{}' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`garden_id`) REFERENCES `gardens`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`planting_id`) REFERENCES `plantings`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`variety_id`) REFERENCES `varieties`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`email` text NOT NULL,
	`password_hash` text,
	`display_name` text DEFAULT '' NOT NULL,
	`global_role` text DEFAULT 'member' NOT NULL,
	`telemetry_enabled` integer DEFAULT false NOT NULL,
	`data_exported_at` text,
	`deleted_at` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE TABLE `varieties` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer DEFAULT 1 NOT NULL,
	`plant_template_id` integer,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`synonyms_json` text DEFAULT '[]' NOT NULL,
	`days_to_maturity_min` integer,
	`days_to_maturity_max` integer,
	`disease_resistance_json` text DEFAULT '[]' NOT NULL,
	`flavor_tags_json` text DEFAULT '[]' NOT NULL,
	`storage_life_days` integer,
	`germination_min_days` integer,
	`germination_max_days` integer,
	`seed_depth_in` real,
	`row_spacing_in` integer,
	`plant_spacing_in` integer,
	`heat_tolerance_c` real,
	`frost_tolerance_c` real,
	`source_name` text DEFAULT '' NOT NULL,
	`source_url` text DEFAULT '' NOT NULL,
	`source_confidence` text DEFAULT 'medium' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`plant_template_id`) REFERENCES `plant_templates`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `zones` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`parcel_id` integer NOT NULL,
	`garden_id` integer,
	`user_id` integer DEFAULT 1 NOT NULL,
	`name` text DEFAULT 'Zone' NOT NULL,
	`zone_type` text DEFAULT 'general' NOT NULL,
	`boundary_geojson` text DEFAULT '' NOT NULL,
	`metadata_json` text DEFAULT '{}' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`parcel_id`) REFERENCES `parcels`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`garden_id`) REFERENCES `gardens`(`id`) ON UPDATE no action ON DELETE set null
);
