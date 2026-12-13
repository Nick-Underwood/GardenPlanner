# Daily watering

Home Assistant owns the schedule. GardenPlanner shows what's happening and lets you request a manual run.

1. Weather sensors report rain. Smart Irrigation uses that reading to adjust how much water each zone needs.
2. Irrigation Unlimited schedules the zones that still need water. Check the stop controls before starting a run.
3. Home Assistant reports the result back to GardenPlanner.

If a zone didn't run, check rain, demand, the schedule, and the stop controls in that order. Check the valve separately if the scheduler says the run started but nothing watered. Don't let a hardware schedule and Home Assistant control the same zone at the same time.
