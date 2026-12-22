// Test fixtures copied from the data pack: print a card's record from the
// current pack to paste into a fixture, or check every fixture record
// against the current pack and list the ones that drifted. It only reports;
// fixtures are refreshed by hand, with the tests that read them.
//
// Usage: npm run fixtures -- <name or oracle id> [...]   print each record as JSON
//        npm run fixtures -- --check [--ignore rank,img]  list drifted records; exits 1 on any
//
// A fixture file is a .ts file in packages/core/test whose header says it
// was copied from the data pack (every exported record list or name map in
// it is read), plus the `record` of each card in needs-expected.json.

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CardIndex, parsePack, suggestNames, type CardRecord } from '@bulk-brew/core';
import { PACK_FILE } from './build.ts';
import { ROOT } from './corpus.ts';
import { findCard } from './review/card-facts.ts';

const PACK_PATH = path.join(ROOT, 'data', 'packs', PACK_FILE);
const TEST_DIR = path.join(ROOT, 'packages', 'core', 'test');
const EXPECTED_FILE = 'needs-expected.json';
/**
 * Fields a fixture may leave out by convention: a pack value it lacks is not
 * drift. The labeller's reading is one: tests read cards with the labeller,
 * and `L` and `W` point into the pack's own tables.
 */
const MAY_OMIT = new Set<string>(['flavorNames', 'L', 'W', 'unread']);

export interface FixtureRecord {
  file: string;
  record: CardRecord;
}

function isRecord(v: unknown): v is CardRecord {
  return (
    typeof v === 'object' &&
    v !== null &&
    typeof (v as CardRecord).id === 'string' &&
    typeof (v as CardRecord).name === 'string' &&
    typeof (v as CardRecord).typeLine === 'string'
  );
}

/** Every record in the fixture files, once per file and id. */
export async function fixtureRecords(dir = TEST_DIR): Promise<FixtureRecord[]> {
  const out: FixtureRecord[] = [];
  const seen = new Set<string>();
  const add = (file: string, v: unknown) => {
    if (!isRecord(v) || seen.has(`${file}:${v.id}`)) return;
    seen.add(`${file}:${v.id}`);
    out.push({ file, record: v });
  };
  for (const file of readdirSync(dir).sort()) {
    if (file.endsWith('.ts') && !file.endsWith('.test.ts')) {
      const head = readFileSync(path.join(dir, file), 'utf8').slice(0, 400);
      if (!/from the data pack/.test(head)) continue;
      const mod = (await import(pathToFileURL(path.join(dir, file)).href)) as Record<
        string,
        unknown
      >;
      for (const v of Object.values(mod)) {
        if (Array.isArray(v)) for (const x of v) add(file, x);
        else if (typeof v === 'object' && v !== null)
          for (const x of Object.values(v)) add(file, x);
      }
    } else if (file === EXPECTED_FILE) {
      const data = JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as {
        cards: { record?: unknown }[];
      };
      for (const c of data.cards) add(file, c.record);
    }
  }
  return out;
}

/** Fields whose value differs between a fixture record and the pack's, in the pack's order. */
export function driftedFields(
  fixture: CardRecord,
  pack: CardRecord,
  ignore: ReadonlySet<string> = new Set(),
): string[] {
  const keys = [...new Set([...Object.keys(pack), ...Object.keys(fixture)])];
  const f = fixture as unknown as Record<string, unknown>;
  const p = pack as unknown as Record<string, unknown>;
  return keys.filter((k) => {
    if (ignore.has(k) || (MAY_OMIT.has(k) && !(k in f))) return false;
    return JSON.stringify(f[k]) !== JSON.stringify(p[k]);
  });
}

function describe(field: string, fixture: CardRecord, pack: CardRecord): string {
  const f = (fixture as unknown as Record<string, unknown>)[field];
  const p = (pack as unknown as Record<string, unknown>)[field];
  if (field === 'tags') {
    const was = new Set(fixture.tags);
    const now = new Set(pack.tags);
    const added = pack.tags.filter((t) => !was.has(t));
    const removed = fixture.tags.filter((t) => !now.has(t));
    return `tags ${[...added.map((t) => `+${t}`), ...removed.map((t) => `-${t}`)].join(' ')}`;
  }
  if (typeof f === 'number' || typeof p === 'number' || f === undefined || p === undefined)
    return `${field} ${JSON.stringify(f) ?? 'absent'} -> ${JSON.stringify(p) ?? 'absent'}`;
  return field;
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const check = argv.includes('--check');
  const at = argv.indexOf('--ignore');
  const ignore = new Set(at >= 0 ? (argv[at + 1] ?? '').split(',').filter(Boolean) : []);
  const names = argv.filter((a, i) => !a.startsWith('--') && !(at >= 0 && i === at + 1));
  if (!check && names.length === 0) {
    console.error(
      'usage: npm run fixtures -- <name or oracle id> [...]\n       npm run fixtures -- --check [--ignore rank,img]',
    );
    return 2;
  }
  const pack = parsePack(readFileSync(PACK_PATH, 'utf8'));
  const index = new CardIndex(pack);

  if (!check) {
    let failed = false;
    for (const name of names) {
      const card = findCard(index, name);
      if (card) {
        const { L: _l, W: _w, unread: _u, ...record } = card;
        console.log(JSON.stringify(record, null, 2));
      } else {
        const hint = suggestNames(index, name);
        console.error(
          `no card "${name}"${hint.length ? `; did you mean ${hint.join(', ')}?` : ''}`,
        );
        failed = true;
      }
    }
    return failed ? 1 : 0;
  }

  const records = await fixtureRecords();
  const counts = new Map<string, number>();
  const lines: string[] = [];
  const missing: string[] = [];
  for (const { file, record } of records) {
    const now = index.get(record.id);
    if (!now) {
      missing.push(`  ${record.name} (${file}, ${record.id})`);
      continue;
    }
    const fields = driftedFields(record, now, ignore);
    if (!fields.length) continue;
    for (const k of fields) counts.set(k, (counts.get(k) ?? 0) + 1);
    lines.push(
      `  ${record.name} (${file}): ${fields.map((k) => describe(k, record, now)).join('; ')}`,
    );
  }
  const files = new Set(records.map((r) => r.file));
  console.log(
    `${records.length} fixture records in ${files.size} files against pack ${pack.version}: ${lines.length} drifted, ${missing.length} not in the pack${ignore.size ? ` (ignoring ${[...ignore].join(', ')})` : ''}`,
  );
  if (counts.size)
    console.log(
      `records per drifted field: ${[...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([k, n]) => `${k} ${n}`)
        .join(', ')}`,
    );
  if (missing.length) console.log(`not in the pack:\n${missing.join('\n')}`);
  if (lines.length) console.log(`drifted:\n${lines.join('\n')}`);
  return lines.length || missing.length ? 1 : 0;
}

// Run only as a script, so tests can import the helpers.
if (process.argv[1]?.replace(/\\/g, '/').endsWith('/fixtures.ts')) process.exitCode = await main();
