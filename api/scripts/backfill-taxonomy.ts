/**
 * One-time (idempotent) backfill: populate botanical taxonomy (genus_name,
 * species_name, plant_type) for the built-in plant library rows that were
 * seeded before taxonomy columns were populated.
 *
 * Safe to run repeatedly — it only updates rows whose taxonomy is currently
 * empty and that match a known slug. User-owned custom plants are never touched.
 *
 * Run from the api package:
 *   cd api && npx tsx scripts/backfill-taxonomy.ts
 */
import { db } from '../src/db/index.js';
import { plantTemplates } from '../src/db/schema.js';
import { PLANT_TAXONOMY } from '../src/plant-taxonomy.js';
import { eq, and, isNull, or, eq as _eq } from 'drizzle-orm';

async function main() {
  const slugs = Object.keys(PLANT_TAXONOMY);
  let updated = 0;
  for (const slug of slugs) {
    const t = PLANT_TAXONOMY[slug];
    // Only built-in rows (userId IS NULL) with no genus yet.
    const existing = await db
      .select({ id: plantTemplates.id, genusName: plantTemplates.genusName })
      .from(plantTemplates)
      .where(and(eq(plantTemplates.slug, slug), isNull(plantTemplates.userId)))
      .limit(1);
    if (existing.length === 0) continue;
    if (existing[0].genusName && existing[0].genusName.length > 0) continue; // already populated
    await db
      .update(plantTemplates)
      .set({ genusName: t.genus, speciesName: t.species, plantType: t.plantType })
      .where(and(eq(plantTemplates.slug, slug), isNull(plantTemplates.userId)));
    updated++;
  }
  console.log(`[backfill-taxonomy] updated ${updated} built-in plant(s) with botanical taxonomy.`);
  process.exit(0);
}

main().catch((e) => {
  console.error('[backfill-taxonomy] failed:', e);
  process.exit(1);
});
