#!/usr/bin/env node
/**
 * Web performance budget gate (MAP / #83).
 *
 * Runs after `vite build`. Scans the production bundle under web/build and
 * fails (exit 1) if either:
 *   - total JS+CSS bytes exceed WEB_BUNDLE_BUDGET_BYTES (default 3 MiB), or
 *   - the single largest JS chunk exceeds WEB_CHUNK_BUDGET_BYTES (default 512 KiB).
 *
 * Both thresholds are env-tunable so the budget can be raised deliberately via
 * a reviewed commit rather than silently.
 */
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BUILD_DIR = resolve(__dirname, '../build');

const BUNDLE_BUDGET = Number(process.env.WEB_BUNDLE_BUDGET_BYTES ?? 3 * 1024 * 1024);
const CHUNK_BUDGET = Number(process.env.WEB_CHUNK_BUDGET_BYTES ?? 512 * 1024);

function walk(dir) {
  const out = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function main() {
  const files = walk(BUILD_DIR).filter((f) => /\.(js|css|html)$/.test(f));
  if (files.length === 0) {
    console.error(`No build output found at ${BUILD_DIR}. Run 'npm run build' first.`);
    process.exit(2);
  }

  let total = 0;
  let largest = { file: '', bytes: 0 };
  const breakdown = { js: 0, css: 0, html: 0 };

  for (const f of files) {
    const bytes = statSync(f).size;
    total += bytes;
    if (/\.js$/.test(f)) breakdown.js += bytes;
    else if (/\.css$/.test(f)) breakdown.css += bytes;
    else if (/\.html$/.test(f)) breakdown.html += bytes;
    if (/\.js$/.test(f) && bytes > largest.bytes) largest = { file: f, bytes };
  }

  const kb = (n) => (n / 1024).toFixed(1) + ' KiB';
  console.log('Web bundle budget check');
  console.log(`  JS  : ${kb(breakdown.js)}`);
  console.log(`  CSS : ${kb(breakdown.css)}`);
  console.log(`  HTML: ${kb(breakdown.html)}`);
  console.log(`  TOTAL: ${kb(total)} (budget ${kb(BUNDLE_BUDGET)})`);
  console.log(`  Largest JS chunk: ${kb(largest.bytes)} (${largest.file.replace(BUILD_DIR, '')}) (budget ${kb(CHUNK_BUDGET)})`);

  const failures = [];
  if (total > BUNDLE_BUDGET) failures.push(`Total bundle ${kb(total)} exceeds budget ${kb(BUNDLE_BUDGET)}`);
  if (largest.bytes > CHUNK_BUDGET) failures.push(`Largest JS chunk ${kb(largest.bytes)} exceeds budget ${kb(CHUNK_BUDGET)}`);

  if (failures.length > 0) {
    console.error('\nPerformance budget FAILED:');
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log('\nPerformance budget OK.');
}

main();
