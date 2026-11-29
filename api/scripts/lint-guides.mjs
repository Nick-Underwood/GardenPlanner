#!/usr/bin/env node
/**
 * Guide completeness lint gate (MAP-9 / #57).
 *
 * Parses the seed guide content in src/seed.ts and verifies every guide meets
 * the minimum required-section coverage. Runs in CI without a database.
 *
 * Required coverage (keyword-matched against `## Heading` sections AND body):
 *   - howTo:          a process / steps / how-to / recipe / routine section
 *   - troubleshooting: common failures / what not to do / mistakes / avoid
 *   - timingOrSite:   when to start / site / soil / placement / goal
 * Plus a minimum word floor for substance.
 *
 * Score = (required groups present / total) * 0.7 + wordScore * 0.3
 * Fails (exit 1) if any guide's score < THRESHOLD (default 0.6).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SEED_PATH = resolve(__dirname, '../src/seed.ts');

const THRESHOLD = Number(process.env.GUIDE_LINT_THRESHOLD ?? '0.6');
const MIN_WORDS = Number(process.env.GUIDE_LINT_MIN_WORDS ?? '120');

const REQUIRED_GROUPS = {
  howTo: [
    /step/i, /how[- ]?to/i, /process/i, /workflow/i, /routine/i, /recipe/i,
    /approach/i, /build/i, /layering/i, /schedule/i, /loop/i, /method/i,
    /^\s*\d+\.\s/m, // an ordered step list anywhere in the body
  ],
  troubleshooting: [
    /common (failure|problem|issue)/i, /what not to do/i, /mistake/i, /troubleshoot/i,
    /failure/i, /avoid\b/i, /caution/i, /warning/i, /disease/i, /pest/i,
  ],
  timingOrSite: [
    /when to/i, /site/i, /soil/i, /placement/i, /timing/i, /start\b/i, /where/i,
    /goal/i, /why/i, /think in/i, /field/i, /location/i,
  ],
};

function extractGuides(src) {
  // Scope to the GUIDE_LIBRARY array so plant-library `slug:` fields and their
  // neighboring content are not mistaken for guides.
  const start = src.indexOf('const GUIDE_LIBRARY');
  const end = src.indexOf('];', start);
  const region = start >= 0 && end > start ? src.slice(start, end) : src;

  const guides = [];
  const slugRe = /slug:\s*'([^']+)'/g;
  let m;
  while ((m = slugRe.exec(region)) !== null) {
    const slug = m[1];
    const after = region.slice(m.index);
    const cmd = after.match(/contentMarkdown:\s*`([\s\S]*?)`/);
    if (!cmd) continue;
    // Seed template literals use literal '\n' escapes; turn them into real
    // newlines so `## Heading` lines are detected.
    const markdown = cmd[1].replace(/\\n/g, '\n');
    guides.push({ slug, markdown });
  }
  return guides;
}

function analyze(markdown) {
  const headings = [...markdown.matchAll(/^##\s+(.+)$/gm)].map((h) => h[1].trim());
  const headingText = headings.join(' ');
  const words = markdown.replace(/[#*`>_-]/g, ' ').split(/\s+/).filter(Boolean).length;

  // Match groups against BOTH headings and full body so "Most failures come from"
  // or an ordered step list counts even when not in a heading.
  const corpus = `${headingText}\n${markdown}`;
  const present = {};
  for (const [group, patterns] of Object.entries(REQUIRED_GROUPS)) {
    present[group] = patterns.some((p) => p.test(corpus));
  }
  const groupCount = Object.values(present).filter(Boolean).length;
  const groupScore = groupCount / Object.keys(REQUIRED_GROUPS).length;
  const wordScore = Math.min(1, words / MIN_WORDS);
  const score = groupScore * 0.7 + wordScore * 0.3;

  return { headings, words, present, groupScore, wordScore, score };
}

function main() {
  const src = readFileSync(SEED_PATH, 'utf8');
  const guides = extractGuides(src);
  if (guides.length === 0) {
    console.error('No guides parsed from seed.ts — check the parser.');
    process.exit(2);
  }

  let failures = 0;
  console.log(`Guide completeness lint — ${guides.length} guides, threshold ${THRESHOLD}, minWords ${MIN_WORDS}\n`);
  for (const g of guides) {
    const a = analyze(g.markdown);
    const missing = Object.entries(a.present).filter(([, v]) => !v).map(([k]) => k);
    const status = a.score >= THRESHOLD ? 'PASS' : 'FAIL';
    if (a.score < THRESHOLD) failures++;
    console.log(
      `[${status}] ${g.slug}  score=${a.score.toFixed(2)}  words=${a.words}  ` +
        `groups=${JSON.stringify(a.present)}${missing.length ? `  MISSING=${missing.join(',')}` : ''}`
    );
  }

  console.log(`\n${guides.length - failures}/${guides.length} guides passed.`);
  if (failures > 0) {
    console.error(`\n${failures} guide(s) below completeness threshold ${THRESHOLD}.`);
    process.exit(1);
  }
  console.log('All guides meet the minimum completeness threshold.');
}

main();
