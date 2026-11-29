import { buildApp } from './app.js';
import { seedPlantLibrary, seedCareSchedules, seedGuides } from './seed.js';

async function main() {
  const fastify = await buildApp();

  // Seed on startup (schema initialised in db/index.ts)
  try {
    await seedPlantLibrary();
    await seedCareSchedules();
    await seedGuides();
  } catch (err) {
    fastify.log.warn({ err }, 'Seeding skipped');
  }

  const port = parseInt(process.env.PORT ?? '3000');
  const host = process.env.HOST ?? '0.0.0.0';
  await fastify.listen({ port, host });
  fastify.log.info(`Garden API listening on ${host}:${port}`);
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
