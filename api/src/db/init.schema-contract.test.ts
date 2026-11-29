import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const schemaSource = readFileSync(new URL('./schema.ts', import.meta.url), 'utf8');
const initSource = readFileSync(new URL('./init.ts', import.meta.url), 'utf8');

function uniqueSorted(values: Iterable<string>) {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

describe('init schema contract', () => {
  it('defines every sqliteTable from schema.ts in fallback bootstrap SQL', () => {
    const schemaTables = uniqueSorted(
      [...schemaSource.matchAll(/sqliteTable\('([a-z0-9_]+)'/g)].map((m) => m[1]),
    );
    const initTables = uniqueSorted(
      [...initSource.matchAll(/CREATE TABLE IF NOT EXISTS\s+([a-z0-9_]+)/gi)].map((m) => m[1]),
    );

    const missingFromInit = schemaTables.filter((table) => !initTables.includes(table));

    expect(schemaTables.length).toBeGreaterThan(0);
    expect(missingFromInit).toEqual([]);
  });

  it('retains critical design studio table definitions explicitly', () => {
    const requiredStatements = [
      'CREATE TABLE IF NOT EXISTS design_docs',
      'CREATE TABLE IF NOT EXISTS design_layers',
      'CREATE TABLE IF NOT EXISTS design_entities',
      'CREATE TABLE IF NOT EXISTS design_snapshots',
    ];

    for (const statement of requiredStatements) {
      expect(initSource).toContain(statement);
    }
  });
});
