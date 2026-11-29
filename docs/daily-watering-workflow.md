# Daily Watering Workflow: SI buckets → Irrigation Unlimited → GardenPlanner

**Owner:** HAOS .50 (Home Assistant 2026.8.3) — HA is the source of truth for
scheduling; GardenPlanner is a viewer + manual override.

## The pipeline (every day)

1. **Rain measurement** — WS90 / GW3000B stations report rain:
   `sensor.gw3000b_daily_rain_piezo`, `sensor.gw3000b_24h_rain_piezo`,
   `sensor.rainfall_intensity`, `binary_sensor.gardencontroller_{1,2}_rain`.

2. **WS90 → SI bucket credit** (`automation.irrigation_ws90_rain_smart_irrigation_bucket`)
   — credits measured rain into each Smart Irrigation zone bucket (negative =
   overwatering risk → zone should NOT run).

3. **Credited-rain daily reset** (`automation.irrigation_ws90_credited_rain_daily_reset`)
   — resets the WS90 credited-rain baseline each day.

4. **SI daily calculation** (`automation.irrigation_si_daily_calculation_reliable_backstop`)
   — recomputes every SI zone bucket daily (evapotranspiration − rain).

5. **SI drives morning durations** (`automation.irrigation_si_drives_morning_durations`)
   — reads bucket levels, decides each zone's run duration.

6. **Weather gates** — three automations skip/pause/resume based on rain:
   - `irrigation_24h_rainfall_threshold_skip_watering` (24h total over threshold)
   - `irrigation_rain_forecast_skip_watering` (forecast rain)
   - `irrigation_rain_detected_pause_watering` / `irrigation_no_rain_resume_watering`

7. **Rain delay ↔ IU suspend reconcile** (`irrigation_rain_delay_switch_iu_suspend_reconcile`)
   — keeps the Rain Delay switch and IU suspend state in sync.

8. **GC Morning kickoff** (`irrigation_gc_2_morning_kickoff_weather_gated` etc.)
   — runs the IU sequences (GC-1 Morning 06:00, GC-2 Morning 06:45, GC-3 Morning 05:30).
   Each sequence cycles its zones in order; the controller binary_sensor reports
   status/current_zone/next_zone/sequences.

9. **IU watering → SI bucket credit** (`irrigation_iu_watering_si_bucket_credit`)
   — after IU waters, credits the SI bucket back.

10. **Well usage cap** (`irrigation_sequential_gc_chain_well_3_4_limit`)
    — limits sequential GC runs to the 3/4" well budget.

11. **GP status push** (`irrigation_gardenplanner_status_push`)
    — after zones finish, PATCHes `https://garden.u-acres.com/api/v1/irrigation/<zone>/status`
    with `last_watered_at`, `watering_status: idle`, `last_duration_seconds`,
    `next_scheduled_at`. GP stores these on the zone.

## Where GardenPlanner fits

- **Viewer:** `GET /api/v1/gardens/:id/irrigation/sync-status` returns live IU
  controller state (`status`, `current_zone`, `next_zone`, `sequences`) plus each
  zone's link + `controllable` flag. `wateringDriver` is always
  `irrigation_unlimited` — HA owns the schedule.
- **SI bucket visibility:** `GET /api/v1/irrigation/:id/si-bucket` returns the
  live bucket level + recommendation (`ok` / `watch` / `water` / `do-not-water` /
  `unknown`). Requires the zone's `si_bucket_entity_id` to be linked.
- **Manual override:** `POST /api/v1/irrigation/:id/watering/start|stop` calls
  `switch.turn_on/off` on the zone's linked switch entity. Only zones linked to
  a `switch.*` entity are controllable; IU `binary_sensor.irrigation_unlimited_*`
  reflectors are read-only (no control services exist on HA 2026.8.3).

## Zone ↔ HA mapping (prod garden 1, 2026-08-27)

| GP zone | HA entity | Controller | Controllable |
|---|---|---|---|
| E/W Front Walls | switch.e_w_front_walls | c1 z1 | ✓ |
| Front of House | switch.front_of_house | c1 z2 | ✓ |
| E Front of Street | switch.e_front_of_street | c1 z3 | ✓ |
| 2nd East Open | switch.2nd_east_open | c1 z4 | ✓ |
| Septic Area | switch.septic_area | c1 z5 | ✓ |
| East Yard | switch.east_yard | c1 z6 | ✓ |
| 3rd East Open | switch.3rd_east_open | c1 z7 | ✓ |
| Back and West Side | switch.back_and_west_side | c1 z8 | ✓ |
| East Side | switch.east_side | c1 z9 | ✓ |
| Garden Perimeter | switch.orchard_and_roses | c2 z1 | ✓ |
| Corner Beds | switch.corner_beds_and_perimeter | c2 z2 | ✓ |
| Corn and Melons | switch.corn_pumpkins_orchard | c2 z3 | ✓ |
| NW Beds | switch.nw_beds | c2 z4 | ✓ |
| NE Beds | switch.ne_beds | c2 z5 | ✓ |
| SE Beds | switch.se_beds | c2 z6 | ✓ |
| SW Beds | switch.sw_beds | c2 z7 | ✓ |
| GC-2 Orchard | switch.zone_8 | c2 z8 | ✓ |
| GC-2 Butterfly Garden | switch.zone_9 | c2 z9 | ✓ |
| GC-2 Zone 10 | switch.zone_10 | c2 z10 | ✓ |
| GC-2 Zone 11 | switch.zone_11 | c2 z11 | ✓ |
| GC-2 Zone 12 | switch.zone_12 | c2 z12 | ✓ |
| GC-2 Morning | binary_sensor.irrigation_unlimited_c2_s1 | c2 s1 | ✗ (sequence-level) |
| GC-2 Evening | binary_sensor.irrigation_unlimited_c2_s2 | c2 s2 | ✗ (sequence-level) |
| Front Stoop | switch.front_stoop_plants | c3 z1 | ✓ |

## Controller status (IU coordinator, live)

- **c1 (Rachio Controller 1):** 9 zones, GC-1 Morning 06:00 daily (enabled).
- **c2 (Rachio Controller 2):** 7 IU zones + 5 switch-only (zone_8..12);
  GC-2 Morning 06:45 daily, GC-2 Evening disabled.
- **c3 (Hose Timers & Manual):** 1 zone (Front Stoop), GC-3 Morning 05:30 daily.

## Failure checklist (if status pushes stop)

1. `automation.irrigation_gardenplanner_status_push` state = `on`, `last_triggered`
   fresh (HA API `/api/states/automation.irrigation_gardenplanner_status_push`).
2. Rest_command `gp_update_irrigation_status` in `configuration.yaml` still points
   at `https://garden.u-acres.com/api/v1/irrigation/{{ zone_id }}/status`.
3. GP `/api/v1/ha/connection` has a valid HA base URL + token.
4. Watch GP logs for PATCH `.../irrigation/<id>/status` (incoming) and status 200.
5. If a zone's PATCH 400s: the body's `next_scheduled_at`/`last_watered_at` are
   empty strings — GP normalizes `''` → absent since commit 4bbfcb3.
