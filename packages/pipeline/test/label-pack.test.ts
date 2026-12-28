// The labeller's reading in the pack: `npm run data:build` and `npm run
// labels:apply` go through one function, so the same cards give the same bytes.
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
import {
  CardIndex,
  cardLabelEntries,
  cardLabelsOf,
  cardReadWhole,
  cardWantsOf,
  parsePack,
  READING_FORM,
  type CardRecord,
  type DataPack,
} from '@bulk-brew/core';
import { LABEL_CARD } from '../../core/test/label-cards.ts';
import { expectedLabel, expectedWant } from '../../core/test/reading-expected.ts';
import { buildPack } from '../src/build.ts';
import { cardReading, labelPack, loadPackReader } from '../src/label-pack.ts';
import { labelPackText } from '../src/labels-apply.ts';
import type { ScryfallCard } from '../src/scryfall.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CONFIG = path.join(ROOT, 'config');
const temps: string[] = [];
afterAll(() => {
  for (const t of temps) rmSync(t, { recursive: true, force: true });
});
function temp(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'bb-label-pack-'));
  temps.push(dir);
  return dir;
}

const NAMES = ['Murder', 'Llanowar Elves', 'Flametongue Kavu', 'Doom Blade'];

/** Real fixture records written back as Scryfall oracle cards. */
function scryfall(c: CardRecord): ScryfallCard {
  return {
    id: c.img,
    oracle_id: c.id,
    name: c.name,
    layout: c.layout,
    ...(c.manaCost ? { mana_cost: c.manaCost } : {}),
    cmc: c.mv,
    type_line: c.typeLine,
    oracle_text: c.text,
    colors: c.colors,
    color_identity: c.identity,
    keywords: c.keywords,
    ...(c.power !== undefined ? { power: c.power, toughness: c.toughness! } : {}),
    set: 'tst',
    legalities: { commander: 'legal' },
    ...(c.rarity ? { rarity: c.rarity } : {}),
  };
}

function rawDir(): string {
  const dir = temp();
  const lines = (xs: unknown[]) => gzipSync(xs.map((x) => JSON.stringify(x)).join('\n'));
  writeFileSync(
    path.join(dir, 'oracle_cards.jsonl.gz'),
    lines(NAMES.map((n) => scryfall(LABEL_CARD[n]!))),
  );
  writeFileSync(path.join(dir, 'oracle_tags.jsonl.gz'), lines([]));
  writeFileSync(
    path.join(dir, 'overlay.json'),
    JSON.stringify({ version: '1', add: {}, remove: {} }),
  );
  return dir;
}

async function build(configDir = CONFIG): Promise<string> {
  const raw = rawDir();
  const out = path.join(raw, 'out');
  await buildPack({
    rawDir: raw,
    outDir: out,
    overlayPath: path.join(raw, 'overlay.json'),
    configDir,
    repo: 'owner/repo',
    version: '2026-12-21',
  });
  return readFileSync(path.join(out, 'cards.json'), 'utf8');
}

/** A pack as the build wrote it before it labelled cards. */
function unlabelled(text: string): string {
  const {
    reading: _reading,
    labelTable: _labelTable,
    wantTable: _wantTable,
    cards,
    ...head
  } = JSON.parse(text) as DataPack;
  return JSON.stringify({
    ...head,
    cards: cards.map(({ L: _l, W: _w, unread: _u, ...card }) => card),
  });
}

describe('the pack build labels every card', () => {
  it('writes the reading, its form and versions, and its tables, before the cards', async () => {
    const pack = parsePack(await build());
    expect(Object.keys(pack)).toEqual([
      'schema',
      'version',
      'builtAt',
      'cardCount',
      'reading',
      'labelTable',
      'wantTable',
      'cards',
    ]);
    const grammar = JSON.parse(readFileSync(path.join(CONFIG, 'labeller.json'), 'utf8'));
    const labels = JSON.parse(readFileSync(path.join(CONFIG, 'labels.json'), 'utf8'));
    expect(pack.reading).toEqual({
      form: READING_FORM,
      grammar: grammar.version,
      labels: labels.version,
      wants: grammar.wants.version,
    });
    expect(new CardIndex(pack).read).toBe(true);
    const murder = pack.cards.find((c) => c.name === 'Murder')!;
    expect(cardLabelEntries(murder)).toEqual([
      { l: 'removal', k: 'destroy', o: ['creature'], f: 'Io' },
    ]);
    // The reading comes last on each card, after the fields the pack always had.
    expect(Object.keys(murder).slice(-1)).toEqual(['L']);
  });

  it('labels:apply writes the same bytes as the build for the same cards, and again on its own output', async () => {
    const built = await build();
    const reader = loadPackReader(CONFIG);
    expect(labelPackText(unlabelled(built), reader)).toBe(built);
    expect(labelPackText(built, reader)).toBe(built);
    // A stale reading is replaced, not merged.
    const stale = JSON.parse(built) as DataPack;
    stale.reading = { form: 0, grammar: '0', labels: '0', wants: '0' };
    stale.labelTable = [{ l: 'wincon' }];
    for (const c of stale.cards) {
      c.L = [0];
      c.unread = 3;
    }
    expect(labelPackText(JSON.stringify(stale), reader)).toBe(built);
    // So is the inline form packs carried before the tables.
    const inline = JSON.parse(unlabelled(built)) as DataPack & { labeller?: unknown };
    inline.labeller = { grammar: '0', labels: '0', wants: '0' };
    for (const c of inline.cards) Object.assign(c, { labels: [{ l: 'wincon' }], wants: [{}] });
    expect(labelPackText(JSON.stringify(inline), reader)).toBe(built);
  });

  it('gives the same pack for the same raw files and config, but for the build time', async () => {
    const a = JSON.parse(await build()) as DataPack;
    const b = JSON.parse(await build()) as DataPack;
    expect(JSON.stringify({ ...a, builtAt: '' })).toBe(JSON.stringify({ ...b, builtAt: '' }));
    expect(labelPack(a, loadPackReader(CONFIG))).toEqual(a);
  });

  it('stops with every problem named when the labeller config is broken', async () => {
    const config = temp();
    cpSync(CONFIG, config, { recursive: true });
    const labels = JSON.parse(readFileSync(path.join(config, 'labels.json'), 'utf8'));
    labels.labels[0].rules[0].verbs = ['no-such-verb'];
    writeFileSync(path.join(config, 'labels.json'), JSON.stringify(labels));
    expect(() => loadPackReader(config)).toThrow(/labels\.json: .*"no-such-verb" is not a verb/);
    await expect(build(config)).rejects.toThrow(/the pack is not labelled/);
  });
});

// The local pack (npm run data:pull or labels:apply), when its reading is in
// this form and read with the labeller config as it stands.
const PACK_PATH = path.join(ROOT, 'data', 'packs', 'cards.json');
const LOCAL = existsSync(PACK_PATH) ? parsePack(readFileSync(PACK_PATH, 'utf8')) : undefined;
const VERSIONS = loadPackReader(CONFIG).versions;
const CURRENT =
  LOCAL?.reading?.form === READING_FORM &&
  LOCAL.reading.grammar === VERSIONS.grammar &&
  LOCAL.reading.labels === VERSIONS.labels &&
  LOCAL.reading.wants === VERSIONS.wants;

describe.skipIf(!CURRENT)('the local pack', () => {
  it('gives back every field the form carries of the reading, on every 20th card', () => {
    const pack = LOCAL!;
    expect(new CardIndex(pack).read).toBe(true);
    const reader = loadPackReader(CONFIG);
    let n = 0;
    for (let i = 0; i < pack.cards.length; i += 20) {
      const card = pack.cards[i]!;
      const r = cardReading(card, reader);
      const read = r.wants.filter((w) => w.unread === undefined);
      expect(cardLabelsOf(card), card.name).toEqual(r.labels.map((l) => expectedLabel(l, r.wants)));
      expect(cardWantsOf(card), card.name).toEqual(read.map(expectedWant));
      expect(cardReadWhole(card), card.name).toEqual({
        effects: r.effectsRead,
        wants: read.length === r.wants.length,
      });
      n++;
    }
    expect(n).toBeGreaterThan(1000);
    // It reads over a thousand cards: a busy machine takes longer than the default 5 seconds.
  }, 60_000);
});
