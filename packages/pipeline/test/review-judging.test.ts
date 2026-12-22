import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CardIndex,
  type Candidate,
  type CardRecord,
  type Color,
  type DataPack,
} from '@bulk-brew/core';
import {
  checkPair,
  checkSingle,
  collate,
  cutCopies,
  parseAnswer,
  renderCollation,
  requestKindOf,
  signTestP,
  type AnswerFile,
  type PairAnswer,
  type SingleAnswer,
} from '../src/review/collate.ts';
import {
  builtAnotherStyle,
  deckSignature,
  differenceLines,
  inventoryOf,
  findAllDeckFiles,
  findDeckFiles,
  listDeck,
  makeBatch,
  packetCard,
  pairStyleShown,
  poolKindOf,
  renderPairPacket,
  renderSinglePacket,
  requestedStyleLine,
  resolvePlan,
  selectDecks,
  shuffled,
  spreadPicks,
  styleTexts,
  type BatchKey,
  type PairKey,
  type PickRecord,
  type PlanEntry,
  type PlanJob,
  type SingleKey,
  type SpreadKeys,
  type StoredDeck,
} from '../src/review/packets.ts';
import type { BuiltDeck, ReviewDeck, ReviewSize } from '../src/review/version.ts';
import { diluteDeck, weakenDeck, type FactsOf } from '../src/review/algos/ladder.ts';
import { checkCalibration, LADDER, renderCalibration, type Rung } from '../src/review/calibrate.ts';

// One marker per field that could give a version or an anchor away, plus the
// builder's view of cards; none may reach a packet.
const SECRETS = [
  'WHY_SECRET',
  'ARCH_SECRET',
  'NAME_SECRET',
  'POOL_SECRET',
  'HASH_SECRET',
  'VER_SECRET',
  'NOTES_SECRET',
  'EXPL_SECRET',
  'FILE_SECRET',
  'STYLE_SECRET',
  'SEC_SECRET',
  'BUILT_SECRET',
  'TAG_SECRET',
  'mythic',
  'rarity',
  'strength',
  '987654',
  'eval/pools',
];

function card(partial: Partial<CardRecord> & Pick<CardRecord, 'id' | 'name'>): CardRecord {
  return {
    layout: 'normal',
    mv: 2,
    typeLine: 'Creature — Zombie',
    text: '',
    colors: ['B'],
    identity: ['B'],
    keywords: [],
    types: ['creature'],
    tags: ['TAG_SECRET'],
    rarity: 'mythic',
    rank: 987654,
    img: 'x',
    manaCost: '{1}{B}',
    ...partial,
  };
}

const LOOTER = card({
  id: 'looter',
  name: 'Grave Looter',
  power: '1',
  toughness: '2',
  keywords: ['Flying'],
  text: 'Flying\n{T}: Draw a card, then discard a card.',
});
const SPLIT = card({
  id: 'split',
  name: 'Fire // Ice',
  layout: 'split',
  typeLine: 'Instant // Instant',
  types: ['instant'],
  manaCost: '{1}{R} // {1}{U}',
  text: 'Fire deals 2 damage divided as you choose.\n//\nTap target permanent.',
  faces: [
    {
      name: 'Fire',
      manaCost: '{1}{R}',
      typeLine: 'Instant',
      text: 'Fire deals 2 damage divided as you choose.',
      colors: ['R'],
    },
    {
      name: 'Ice',
      manaCost: '{1}{U}',
      typeLine: 'Instant',
      text: 'Tap target permanent.\nDraw a card.',
      colors: ['U'],
    },
  ],
});
const WALKER = card({
  id: 'walker',
  name: 'Lili the Tester',
  typeLine: 'Legendary Planeswalker — Lili',
  types: ['planeswalker'],
  loyalty: '3',
  text: '+1: Each opponent loses 1 life.',
});
const basic = (id: string, name: string, c: Color): CardRecord =>
  card({
    id,
    name,
    typeLine: `Basic Land — ${name}`,
    types: ['land'],
    mv: 0,
    text: `({T}: Add {${c}}.)`,
    colors: [],
    identity: [c],
  });
const { manaCost: _unused, ...SWAMP_BASE } = basic('swamp', 'Swamp', 'B');
const SNOW_SWAMP: CardRecord = {
  ...basic('snow-swamp', 'Snow-Covered Swamp', 'B'),
  typeLine: 'Basic Snow Land — Swamp',
};
const FROST = card({ id: 'frost', name: 'Frost Tester', text: '{S}: This gets +1/+0.' });
const CARDS = [
  LOOTER,
  SPLIT,
  WALKER,
  SWAMP_BASE as CardRecord,
  basic('plains', 'Plains', 'W'),
  basic('island', 'Island', 'U'),
  SNOW_SWAMP,
  FROST,
];
const PACK: DataPack = {
  schema: 2,
  version: 'test',
  builtAt: 'test',
  cardCount: CARDS.length,
  cards: CARDS,
};
const INDEX = new CardIndex(PACK);
// The requested style line reads the config's words; these stand in for config/archetypes.json.
const STYLES = styleTexts([
  { id: 'graveyard', label: 'Graveyard', description: 'Fill the graveyard, then get paid for it.' },
  { id: 'tokens', label: 'Tokens', description: 'Make lots of small creatures.' },
  { id: 'midrange', label: 'Midrange', description: 'Good creatures and removal.' },
]);

interface FakeDeck {
  version?: string;
  source?: string;
  poolId?: string;
  size?: ReviewSize;
  colors?: Color[];
  style?: string;
  archetype?: string;
  name?: string;
  error?: string;
  seed?: number;
}

function stored(file: string, o: FakeDeck = {}): StoredDeck {
  const d: ReviewDeck = {
    version: o.version ?? 'VER_SECRET',
    versionNotes: 'NOTES_SECRET',
    pool: {
      id: o.poolId ?? 'POOL_SECRET',
      source: o.source ?? 'eval/pools/POOL_SECRET.txt',
      hash: 'HASH_SECRET',
      cards: 300,
    },
    request: {
      size: o.size ?? 60,
      colors: o.colors ?? ['B'],
      ...(o.style ? { style: o.style, secondary: 'SEC_SECRET' } : {}),
      seed: o.seed ?? 1,
    },
    deck: o.error
      ? { name: '', archetype: '', cards: [], basics: {} }
      : {
          name: o.name ?? 'NAME_SECRET',
          archetype: o.archetype ?? 'ARCH_SECRET',
          cards: [
            { id: 'looter', name: 'Grave Looter', qty: 4, why: 'WHY_SECRET' },
            { id: 'split', name: 'Fire // Ice', qty: 2, why: 'WHY_SECRET' },
            { id: 'walker', name: 'Lili the Tester', qty: 1, why: 'WHY_SECRET' },
          ],
          basics: { B: 20 },
        },
    buildMs: 5,
    explanation: { note: 'EXPL_SECRET' },
    ...(o.error ? { error: o.error } : {}),
    builtAt: 'BUILT_SECRET',
    dataVersion: 'test',
  };
  return { file, deck: d };
}

describe('packets show only printed card facts', () => {
  it('copies only the fields a judge may see', () => {
    const p = packetCard(LOOTER);
    expect(Object.keys(p).sort()).toEqual(
      ['keywords', 'manaCost', 'mv', 'name', 'power', 'text', 'toughness', 'typeLine'].sort(),
    );
  });

  it('renders a single packet with copies, costs, stats, every face, and no builder field', () => {
    const d = stored('d/FILE_SECRET-a.json', { style: 'graveyard' }).deck;
    const text = renderSinglePacket('p-0001', d, INDEX, undefined, STYLES);
    for (const s of SECRETS) expect(text).not.toContain(s);
    expect(text).toContain('- Size: 60 cards');
    expect(text).toContain(
      '- Colors: Black (B)\n- Requested style: Graveyard. Fill the graveyard, then get paid for it.\n',
    );
    expect(text).toContain('### Creatures (4)');
    expect(text).toContain('### Lands (20)');
    expect(text).toContain('20 Swamp');
    expect(text).toContain('Copies: 4\nCost: {1}{B} (mana value 2)');
    expect(text).toContain('Power/toughness: 1/2');
    expect(text).toContain('Keywords: Flying');
    expect(text).toContain('> {T}: Draw a card, then discard a card.');
    expect(text).toContain('Face 1: Fire\nCost: {1}{R}');
    expect(text).toContain('Face 2: Ice\nCost: {1}{U}');
    expect(text).toContain('> Tap target permanent.\n> Draw a card.');
    expect(text).toContain('Loyalty: 3');
    expect(text).toContain('Cost: none (mana value 0)');
    expect(text).toContain('> ({T}: Add {B}.)');
  });

  it('renders a pair packet with both lists and copies per deck', () => {
    const a = stored('d/a.json').deck;
    const b = stored('d/b.json').deck;
    b.deck.cards = b.deck.cards.filter((c) => c.id !== 'walker');
    const text = renderPairPacket('pair-0001', a, b, INDEX);
    for (const s of SECRETS) expect(text).not.toContain(s);
    expect(text).toContain('## Deck A (27 cards)');
    expect(text).toContain('## Deck B (26 cards)');
    expect(text).toContain('Copies: A 1, B 0');
    expect(text.match(/^### Grave Looter$/gm)).toHaveLength(1);
    // The decks share most cards, so the packet lists the ones that differ first.
    expect(text).toContain(
      '## Differences\n\nThe decks share most of their cards. These are the cards whose copies differ:\n\n- A 1, B 0: Lili the Tester\n\n## Deck A',
    );
  });

  it('lists differences only when the decks share at least half their cards', () => {
    const a = stored('d/a.json').deck;
    const b = stored('d/b.json').deck;
    b.deck.basics = { B: 2 };
    b.deck.cards = [{ id: 'walker', name: 'Lili the Tester', qty: 1 }];
    const [la, lb] = [listDeck(a, INDEX), listDeck(b, INDEX)];
    expect(differenceLines(la, lb)).toBeUndefined();
    expect(renderPairPacket('pair-0001', a, b, INDEX)).not.toContain('## Differences');
    expect(differenceLines(la, listDeck(stored('d/c.json').deck, INDEX))).toEqual([]);
  });

  it('says so when a card is missing from the pack', () => {
    const d = stored('d/a.json').deck;
    d.deck.cards.push({ id: 'gone', name: 'Lost Card', qty: 1 });
    expect(renderSinglePacket('p-0001', d, INDEX)).toContain(
      '### Lost Card\n\nCopies: 1\nText missing from the data pack.',
    );
  });

  it('shows snow basics as plain ones unless a card reads snow, and each name once', () => {
    const d = stored('d/a.json').deck;
    d.deck.cards.push(
      { id: 'snow-swamp', name: 'Snow-Covered Swamp', qty: 3 },
      { id: 'swamp', name: 'Swamp', qty: 1 },
      { id: 'looter', name: 'Grave Looter', qty: 1 },
    );
    const plain = renderSinglePacket('p-0001', d, INDEX);
    expect(plain).not.toContain('Snow-Covered');
    expect(plain).toContain('\n24 Swamp\n');
    expect(plain).toContain('\n5 Grave Looter\n');
    expect(plain.match(/^### (Swamp|Grave Looter)$/gm)).toHaveLength(2);
    d.deck.cards.push({ id: 'frost', name: 'Frost Tester', qty: 1 });
    const snowy = renderSinglePacket('p-0001', d, INDEX);
    expect(snowy).toContain('\n3 Snow-Covered Swamp\n');
    expect(snowy).toContain('\n21 Swamp\n');
  });

  it("shows the deck's own colors, and the request's in files without them", () => {
    const d = stored('d/a.json', { colors: ['W', 'B'] }).deck;
    expect(renderSinglePacket('p-0001', d, INDEX)).toContain('- Colors: White and Black (WB)');
    d.deck.colors = ['B'];
    expect(renderSinglePacket('p-0001', d, INDEX)).toContain('- Colors: Black (B)\n');
    const old = stored('d/b.json', { colors: ['W', 'B'] }).deck;
    const pair = renderPairPacket('pair-0001', d, old, INDEX);
    expect(pair).toContain(
      'Two decks of the same size, labeled A and B; which one is A means nothing.',
    );
    expect(pair).toContain('- Colors: Deck A Black (B); Deck B White and Black (WB)');
  });

  it('reads the pool kind from where the pool file lives', () => {
    expect(poolKindOf('data/review/pools/plain/plain-01.json')).toBe('plain');
    expect(poolKindOf('data/review/pools/owner/b.json')).toBe('owner');
    expect(poolKindOf('data/review/pools/tribe/h3-elf-17.json')).toBe('tribe');
    expect(poolKindOf('eval/pools/bulk-black.txt')).toBe('public');
    expect(poolKindOf('test-bulk/mine.txt')).toBe('owner');
    expect(poolKindOf('data/corpus/decks.json')).toBe('other');
  });
});

const DECKS: StoredDeck[] = [
  stored('decks/head/a-60.json', { version: 'head' }),
  stored('decks/head/a-60-gy.json', {
    version: 'head',
    style: 'graveyard',
    archetype: 'graveyard',
  }),
  stored('decks/head/own-60.json', { version: 'head', source: 'test-bulk/own.txt', poolId: 'own' }),
  stored('decks/head/a-40.json', { version: 'head', size: 40, colors: ['W', 'U'] }),
  stored('decks/proto/a-60.json', { version: 'proto' }),
  stored('decks/proto/a-60-gy.json', { version: 'proto', style: 'graveyard', error: 'no theme' }),
  stored('decks/proto/a-40.json', { version: 'proto', size: 40, colors: ['W', 'U'] }),
  stored('decks/random/a-60.json', { version: 'random' }),
  stored('decks/random/a-60-s2.json', { version: 'random', seed: 2 }),
  stored('decks/real/r-40.json', { version: 'real', size: 40, source: 'data/corpus/decks.json' }),
];

function batch(seed = 1, extra: Partial<Parameters<typeof makeBatch>[0]> = {}) {
  return makeBatch({
    batch: 't',
    decks: DECKS,
    decksSpec: 'decks',
    index: INDEX,
    seed,
    // A plan replaces the quota, as on the command line.
    ...(extra.plan ? {} : { quota: 1 }),
    twoJudges: 0.5,
    anchors: 25,
    rubric: 'rubric',
    ...extra,
  });
}

// head and proto on every request head drew, side by side; proto's decks differ by a land.
const PAIR_DECKS: StoredDeck[] = DECKS.map((s) =>
  s.deck.version === 'proto'
    ? { ...s, deck: { ...s.deck, deck: { ...s.deck.deck, basics: { B: 19 } } } }
    : s,
);
const PAIR_PLAN: PlanEntry[] = [
  { version: 'head', count: 5 },
  { version: 'proto', count: 5, sameAs: 1, pair: true },
];

describe('makeBatch', () => {
  it('gives no version, anchor, pool, or file away in any packet', () => {
    const b = batch();
    const p2 = batch(1, { decks: PAIR_DECKS, plan: PAIR_PLAN, anchors: 0 });
    expect(p2.packets.some((p) => p.kind === 'pair')).toBe(true);
    const telltales = [
      ...SECRETS,
      ...DECKS.flatMap((s) => [s.file, s.file.split('/').pop()!, s.deck.pool.source]),
    ];
    for (const p of [...b.packets, ...p2.packets]) {
      for (const t of telltales) expect(p.text, `${p.id} shows ${t}`).not.toContain(t);
      // The requested style is the one thing about the request a judge is told.
      const rest = p.text.replace(/^- Requested style: .*$/m, '');
      for (const v of ['head', 'proto', 'random', 'real', 'bestfit', 'graveyard'])
        expect(rest, `${p.id} shows ${v}`).not.toMatch(new RegExp(`\\b${v}\\b`, 'i'));
    }
  });

  it('tells the judge the requested style and nothing the builder made of it', () => {
    // A Graveyard request built as Tokens under a telling name, by two versions.
    const asked = stored('decks/head/g.json', {
      version: 'head',
      style: 'graveyard',
      archetype: 'tokens',
      name: 'Tokens Party',
    });
    const other = stored('decks/proto/g.json', {
      version: 'proto',
      style: 'graveyard',
      archetype: 'graveyard',
      name: 'Grave Plan',
    });
    other.deck.deck.basics = { B: 19 };
    const free = stored('decks/head/b.json', {
      version: 'head',
      archetype: 'midrange',
      name: 'Midrange Mash',
    });
    const elf = stored('decks/head/e.json', {
      version: 'head',
      size: 100,
      style: 'tribal:Elf',
      archetype: 'tribal:Elf',
    });
    const b = makeBatch({
      batch: 't',
      decks: [asked, other, free, elf],
      decksSpec: 'decks',
      index: INDEX,
      styles: STYLES,
      seed: 1,
      plan: [
        { version: 'head', count: 5 },
        { version: 'proto', count: 5, sameAs: 1, pair: true },
      ],
      twoJudges: 0,
      anchors: 0,
    });
    const byFile = new Map<string, string>();
    for (const [id, e] of Object.entries(b.key.packets)) {
      const text = b.packets.find((p) => p.id === id)!.text;
      for (const t of ['Tokens', 'tokens', 'Midrange', 'midrange', 'Party', 'Mash', 'Grave Plan'])
        expect(text, `${id} shows ${t}`).not.toContain(t);
      if (e.kind === 'single') byFile.set(e.file, text);
      else {
        // Same request: the pair shows it too.
        expect((e as PairKey).pair.match).toBe('same-request');
        expect(e.styleShown).toBe('graveyard');
        expect(text).toContain(
          '- Requested style: Graveyard. Fill the graveyard, then get paid for it.',
        );
      }
    }
    expect(renderSinglePacket('p-0001', asked.deck, INDEX, undefined, STYLES)).toContain(
      '- Colors: Black (B)\n- Requested style: Graveyard. Fill the graveyard, then get paid for it.\n',
    );
    expect(byFile.get('decks/head/b.json')).toContain(
      '- Requested style: none (the builder picked)',
    );
    expect(byFile.get('decks/head/e.json')).toContain(
      '- Requested style: Elf tribe. Elf creatures and the cards that reward them.',
    );
    const shown = Object.values(b.key.packets).flatMap((e) =>
      e.kind === 'single' ? [[e.file, e.styleShown]] : [],
    );
    // The paired request is judged in its pair only.
    expect(Object.fromEntries(shown)).toEqual({
      'decks/head/b.json': null,
      'decks/head/e.json': 'tribal:Elf',
    });
    // Either deck shown as A, a same-request pair shows the request, never what either deck built.
    for (const [x, y] of [
      [asked, other],
      [other, asked],
    ] as const) {
      const text = renderPairPacket('pair-0001', x.deck, y.deck, INDEX, undefined, {
        match: 'same-request',
        styles: STYLES,
      });
      expect(text).toContain(
        '- Colors: Black (B)\n- Requested style: Graveyard. Fill the graveyard, then get paid for it.\n',
      );
      expect(text).not.toMatch(/tokens|Party|Grave Plan/i);
    }
    // Pairs that may answer different requests show no style line, not a false "none".
    const pair = renderPairPacket('pair-0001', asked.deck, other.deck, INDEX, undefined, {
      match: 'same-size',
      styles: STYLES,
    });
    expect(pair).toContain('- Colors: Black (B)\n\n');
    expect(pair).not.toContain('Requested style');
    expect(pairStyleShown('same-size', asked.deck)).toBeUndefined();
    // A same-request best fit pair says the builder picked.
    expect(pairStyleShown('same-request', free.deck)).toBeNull();
    expect(
      renderPairPacket('pair-0001', free.deck, free.deck, INDEX, undefined, {
        match: 'same-request',
        styles: STYLES,
      }),
    ).toContain('- Colors: Black (B)\n- Requested style: none (the builder picked)\n\n');
    expect(requestedStyleLine('energy', STYLES)).toBe('- Requested style: energy.');
    expect(requestedStyleLine(undefined)).toBe('- Requested style: none (the builder picked)');
  });

  it('keys every packet, includes every anchor, and skips declined decks', () => {
    const b = batch();
    const ids = b.packets.map((p) => p.id).sort();
    expect(b.index.map((x) => x.id).sort()).toEqual(ids);
    expect(Object.keys(b.key.packets).sort()).toEqual(ids);
    const singles = Object.entries(b.key.packets).filter(
      (e): e is [string, SingleKey] => e[1].kind === 'single',
    );
    for (const [, e] of singles) {
      expect(e.file && e.version && e.pool.id && e.request).toBeTruthy();
      expect(Object.keys(e.copies).length).toBeGreaterThan(0);
    }
    const files = singles.filter(([, e]) => !e.duplicateOf).map(([, e]) => e.file);
    expect(files).toContain('decks/random/a-60.json');
    expect(files).toContain('decks/random/a-60-s2.json');
    expect(files).toContain('decks/real/r-40.json');
    expect(files).not.toContain('decks/proto/a-60-gy.json');
    // quota 1 per version, size, and pool kind: head has 60 public, 60 owner, 40 public; proto 60 and 40 public.
    expect(files.filter((f) => f.startsWith('decks/head/'))).toHaveLength(3);
    expect(files.filter((f) => f.startsWith('decks/proto/'))).toHaveLength(2);
    const declined = b.key.inventory.find((r) => r.version === 'proto' && r.style === 'graveyard');
    expect(declined).toMatchObject({ built: 0, declined: 1 });
  });

  it('records the built style in the key and counts another style as declined', () => {
    const archetypeOf = new Map(DECKS.map((s) => [s.file, s.deck.deck.archetype]));
    for (const e of Object.values(batch().key.packets))
      if (e.kind === 'single') expect(e.archetype).toBe(archetypeOf.get(e.file));
    expect(builtAnotherStyle({ style: 'graveyard' }, 'midrange')).toBe(true);
    expect(builtAnotherStyle({ style: 'graveyard' }, 'graveyard')).toBe(false);
    expect(builtAnotherStyle({ style: 'tribal:Elf' }, 'tribal:Elf')).toBe(false);
    expect(builtAnotherStyle({ style: 'tribal:Elf' }, 'tribal:Goblin')).toBe(true);
    expect(builtAnotherStyle({}, 'midrange')).toBe(false);
    expect(builtAnotherStyle({ style: 'graveyard' }, undefined)).toBe(false);
    const rows = inventoryOf([
      stored('d/1.json', { version: 'p', style: 'graveyard', archetype: 'graveyard' }),
      stored('d/2.json', { version: 'p', style: 'graveyard', archetype: 'midrange' }),
      stored('d/3.json', { version: 'p', style: 'graveyard', error: 'no theme' }),
      stored('d/4.json', { version: 'p', archetype: 'midrange' }),
    ]);
    expect(rows.map((r) => [r.style, r.built, r.declined, r.substituted])).toEqual([
      ['bestfit', 1, 0, 0],
      ['graveyard', 1, 2, 1],
    ]);
  });

  it('caps anchors per version and size', () => {
    const files = (b: ReturnType<typeof batch>) =>
      Object.values(b.key.packets).flatMap((e) =>
        e.kind === 'single' && !e.duplicateOf ? [e.file] : [],
      );
    const one = files(batch(1, { anchors: 1 }));
    expect(one.filter((f) => f.startsWith('decks/random/'))).toHaveLength(1);
    expect(one.filter((f) => f.startsWith('decks/real/'))).toHaveLength(1);
    expect(batch(1, { anchors: 1 }).key.notes.some((n) => n.startsWith('anchors'))).toBe(false);
    expect(batch(1, { anchors: 3 }).key.notes).toContain('anchors random|60: 2 of 3 decks found');
  });

  it('duplicates the asked share of each version under other numbers', () => {
    const b = batch();
    const entries = Object.entries(b.key.packets);
    const singlesOf = (v: string, dup: boolean) =>
      entries.filter(([, e]) => e.kind === 'single' && e.version === v && !!e.duplicateOf === dup);
    for (const v of ['head', 'proto', 'random', 'real'])
      expect(singlesOf(v, true)).toHaveLength(Math.round(singlesOf(v, false).length * 0.5));
    const dups = entries.filter(([, e]) => e.kind === 'single' && e.duplicateOf);
    for (const [id, e] of dups) {
      const s = e as SingleKey;
      const orig = b.key.packets[s.duplicateOf!] as SingleKey;
      expect(orig.file).toBe(s.file);
      expect(orig.duplicateOf).toBeUndefined();
      expect(s.duplicateOf).not.toBe(id);
      const text = (x: string) => b.packets.find((p) => p.id === x)!.text;
      expect(text(id).replace(id, '')).toBe(text(s.duplicateOf!).replace(s.duplicateOf!, ''));
    }
  });

  it('pairs a plan entry with the earlier one on each request, and shows paired decks only there', () => {
    const b = batch(1, { decks: PAIR_DECKS, plan: PAIR_PLAN, anchors: 0, twoJudges: 0 });
    const pairs = Object.values(b.key.packets).flatMap((e) => (e.kind === 'pair' ? [e.pair] : []));
    // head drew a-60, a-60-gy, own-60, and a-40; proto declined gy and has no own-60.
    expect(pairs.map((p) => [p.A.file, p.B.file].sort().join(' ')).sort()).toEqual([
      'decks/head/a-40.json decks/proto/a-40.json',
      'decks/head/a-60.json decks/proto/a-60.json',
    ]);
    for (const p of pairs) expect(p.match).toBe('same-request');
    const singles = Object.values(b.key.packets).flatMap((e) =>
      e.kind === 'single' ? [e.file] : [],
    );
    expect(singles.sort()).toEqual(['decks/head/a-60-gy.json', 'decks/head/own-60.json']);
    expect(b.key.notes).toContain(
      'plan entry 2 (proto): 2 of 4 requests of entry 1 matched (1 declined, 0 built another style, 1 with no deck left to draw, 0 the same deck), 0 more drawn at random',
    );
  });

  it('shows A and B by a seeded coin, and duplicates the asked share of pairs', () => {
    const many: StoredDeck[] = [];
    for (let i = 0; i < 40; i++)
      for (const v of ['head', 'proto']) {
        const s = stored(`decks/${v}/p${i}.json`, { version: v, poolId: `p${i}` });
        if (v === 'proto') s.deck.deck.basics = { B: 19 };
        many.push(s);
      }
    const make = (seed: number, twoJudges = 0) =>
      makeBatch({
        batch: 't',
        decks: many,
        decksSpec: 'decks',
        index: INDEX,
        seed,
        plan: [
          { version: 'head', count: 40 },
          { version: 'proto', count: 40, sameAs: 1, pair: true },
        ],
        twoJudges,
        anchors: 0,
      });
    const headIsA = (b: ReturnType<typeof make>) =>
      Object.values(b.key.packets).filter((e) => e.kind === 'pair' && e.pair.A.version === 'head')
        .length;
    expect(headIsA(make(1))).toBeGreaterThan(10);
    expect(headIsA(make(1))).toBeLessThan(30);
    expect(headIsA(make(1))).toBe(headIsA(make(1)));
    expect(headIsA(make(1))).not.toBe(headIsA(make(2)));
    const two = make(1, 0.25);
    const entries = Object.entries(two.key.packets) as [string, PairKey][];
    const dups = entries.filter(([, e]) => e.duplicateOf);
    expect(dups).toHaveLength(10);
    for (const [id, e] of dups) {
      const orig = two.key.packets[e.duplicateOf!] as PairKey;
      expect(orig.duplicateOf).toBeUndefined();
      expect([orig.pair.A.file, orig.pair.B.file]).toEqual([e.pair.A.file, e.pair.B.file]);
      const text = (x: string) => two.packets.find((p) => p.id === x)!.text;
      expect(text(id).replace(id, '')).toBe(text(e.duplicateOf!).replace(e.duplicateOf!, ''));
    }
  });

  it('judges two identical builds once and records the second as the same deck', () => {
    const jobs: PlanJob[] = [
      { pool: 'data/review/pools/plain/x.json', size: 60, colors: 'B' },
      { pool: 'data/review/pools/plain/y.json', size: 60, colors: 'B' },
    ];
    const mk = (v: string, pool: string) =>
      stored(`decks/${v}/${pool}.json`, {
        version: v,
        poolId: pool,
        source: `data/review/pools/plain/${pool}.json`,
      });
    const decks = [mk('head', 'x'), mk('proto', 'x'), mk('head', 'y'), mk('proto', 'y')];
    decks[3]!.deck.deck.basics = { B: 19 };
    expect(deckSignature(decks[0]!.deck)).toBe(deckSignature(decks[1]!.deck));
    expect(deckSignature(decks[2]!.deck)).not.toBe(deckSignature(decks[3]!.deck));
    const b = makeBatch({
      batch: 't',
      decks,
      decksSpec: 'decks',
      index: INDEX,
      seed: 1,
      plan: [
        { version: 'head', count: 2, requests: 'jobs.json' },
        { version: 'proto', count: 2, sameAs: 1, pair: true },
      ],
      jobs: { 'jobs.json': jobs },
      twoJudges: 0,
      anchors: 0,
    });
    const kinds = Object.values(b.key.packets)
      .map((e) => e.kind)
      .sort();
    expect(kinds).toEqual(['pair', 'single']);
    const picks = b.key.picks!;
    const same = picks.find((p) => p.outcome === 'same deck')!;
    expect(same).toMatchObject({ version: 'proto', identicalTo: 'decks/head/x.json' });
    const single = Object.entries(b.key.packets).find(([, e]) => e.kind === 'single')!;
    expect(same.packet).toBe(single[0]);
    const pairId = Object.entries(b.key.packets).find(([, e]) => e.kind === 'pair')![0];
    const pair = b.key.packets[pairId] as PairKey;
    const onY = picks.filter((x) => x.request.pool.endsWith('y.json'));
    expect(onY).toHaveLength(2);
    for (const p of onY) {
      expect(p.packet).toBe(pairId);
      expect(pair.pair[p.side!].file).toBe(p.file);
    }
  });

  it('picks only requests whose two builds differ when asked', () => {
    const jobs: PlanJob[] = ['x', 'y', 'z'].map((p) => ({
      pool: `data/review/pools/plain/${p}.json`,
      size: 60,
      colors: 'B',
    }));
    const mk = (v: string, pool: string) =>
      stored(`decks/${v}/${pool}.json`, {
        version: v,
        poolId: pool,
        source: `data/review/pools/plain/${pool}.json`,
      });
    const decks = [mk('head', 'x'), mk('proto', 'x'), mk('head', 'y'), mk('proto', 'y')];
    decks[3]!.deck.deck.basics = { B: 19 };
    const { picks, notes, pairs } = selectDecks(decks, {
      seed: 1,
      anchors: 0,
      plan: [
        { version: 'head', count: 3, requests: 'jobs.json', differsFrom: 'proto' },
        { version: 'proto', count: 3, sameAs: 1, pair: true },
      ],
      jobs: { 'jobs.json': jobs },
    });
    expect(notes).toContain('plan entry 1 (head): 1 of 3 requests differ from proto');
    expect(picks.map((p) => `${p.version} ${p.request.pool}`)).toEqual([
      'head data/review/pools/plain/y.json',
      'proto data/review/pools/plain/y.json',
    ]);
    expect(pairs).toHaveLength(1);
  });

  it('is stable for a seed and shuffles differently for another', () => {
    expect(batch(1)).toEqual(batch(1));
    const order = (s: number) =>
      Object.entries(batch(s).key.packets).map(([id, e]) => `${id}:${'file' in e ? e.file : ''}`);
    expect(order(1)).not.toEqual(order(2));
    const ten = Array.from({ length: 10 }, (_, i) => i);
    expect(shuffled(ten, 'x')).toEqual(shuffled(ten, 'x'));
    expect([...shuffled(ten, 'x')].sort((a, b) => a - b)).toEqual(ten);
    expect(shuffled(ten, 'x')).not.toEqual(shuffled(ten, 'y'));
  });

  it('leaves anchors out on request and follows a plan', () => {
    const b = batch(1, {
      plan: [{ version: 'head', size: 60, count: 5 }],
      anchors: 0,
    });
    const files = Object.values(b.key.packets).flatMap((e) =>
      e.kind === 'single' && !e.duplicateOf ? [e.file] : [],
    );
    expect(files.sort()).toEqual([
      'decks/head/a-60-gy.json',
      'decks/head/a-60.json',
      'decks/head/own-60.json',
    ]);
    expect(b.key.notes).toContain('plan entry 1 (head): 3 of 5 decks found');
  });

  it('records extra deck specs in the key', () => {
    expect(batch(1, { also: ['data/review/decks/hand'] }).key.options.also).toEqual([
      'data/review/decks/hand',
    ]);
    expect(batch(1).key.options).not.toHaveProperty('also');
  });
});

describe('plan sampling', () => {
  const deck = (version: string, poolId: string, style?: string, archetype?: string, seed = 1) =>
    stored(`decks/${version}/${poolId}-${style ?? 'bestfit'}-s${seed}.json`, {
      version,
      poolId,
      source: `data/review/pools/plain/${poolId}.json`,
      ...(style ? { style } : {}),
      archetype: archetype ?? style ?? 'midrange',
      seed,
    });
  const DECKS2 = [
    deck('head', 'h1-plain-01', 'graveyard'),
    deck('head', 'h1-plain-02', 'graveyard', 'midrange'),
    deck('head', 'h1-plain-03'),
    deck('head', 'plain-01', 'graveyard'),
    deck('new', 'h1-plain-01', 'graveyard'),
    deck('new', 'h1-plain-02', 'graveyard', 'tokens'),
    deck('new', 'h1-plain-03'),
    deck('new', 'h1-plain-04'),
    deck('new', 'plain-01', 'graveyard'),
    deck('random', 'h1-plain-01', 'graveyard', 'midrange', 1),
    deck('random', 'h1-plain-01', 'graveyard', 'midrange', 2),
  ];
  const pick = (plan: PlanEntry[]) => selectDecks(DECKS2, { seed: 1, plan, anchors: 0 });
  const files = (r: ReturnType<typeof pick>, version: string) =>
    r.selected.filter((s) => s.deck.version === version).map((s) => s.file);

  it('narrows by pool prefix and by whether the style was kept', () => {
    expect(files(pick([{ version: 'head', poolPrefix: 'h1-', count: 9 }]), 'head')).toEqual([
      'decks/head/h1-plain-01-graveyard-s1.json',
      'decks/head/h1-plain-02-graveyard-s1.json',
      'decks/head/h1-plain-03-bestfit-s1.json',
    ]);
    expect(files(pick([{ version: 'head', substituted: true, count: 9 }]), 'head')).toEqual([
      'decks/head/h1-plain-02-graveyard-s1.json',
    ]);
    // Best fit never substitutes, so it stays with the decks that kept their style.
    expect(files(pick([{ version: 'new', substituted: false, count: 9 }]), 'new')).toEqual([
      'decks/new/h1-plain-01-graveyard-s1.json',
      'decks/new/h1-plain-03-bestfit-s1.json',
      'decks/new/h1-plain-04-bestfit-s1.json',
      'decks/new/plain-01-graveyard-s1.json',
    ]);
  });

  it('draws the same requests as an earlier entry, then tops up at random', () => {
    const pools = (r: ReturnType<typeof pick>, version: string) =>
      r.selected
        .filter((s) => s.deck.version === version)
        .map((s) => `${s.deck.pool.id} ${s.deck.request.style ?? 'bestfit'}`);
    // Every h1 head deck, then the new decks for those requests. The new Graveyard deck on
    // h1-plain-02 built Tokens, so it cannot pair; the top-up draws only from h1 pools,
    // since the entry takes entry 1's pool prefix.
    const r = pick([
      { version: 'head', poolPrefix: 'h1-', count: 3 },
      { version: 'new', sameAs: 1, count: 9 },
    ]);
    expect(pools(r, 'head')).toHaveLength(3);
    expect(pools(r, 'new').sort()).toEqual([
      'h1-plain-01 graveyard',
      'h1-plain-02 graveyard',
      'h1-plain-03 bestfit',
      'h1-plain-04 bestfit',
    ]);
    expect(r.selected.map((s) => s.file)).not.toContain('decks/new/plain-01-graveyard-s1.json');
    expect(r.notes).toContain(
      'plan entry 2 (new): 2 of 3 requests of entry 1 matched (0 declined, 1 built another style, 0 with no deck left to draw), 2 more drawn at random',
    );
    // The other filters still apply: the substituted new deck is skipped, and the count caps the matches.
    const kept = pick([
      { version: 'head', poolPrefix: 'h1-', count: 3 },
      { version: 'new', sameAs: 1, substituted: false, poolPrefix: 'h1-', count: 3 },
    ]);
    expect(pools(kept, 'new')).toEqual([
      'h1-plain-01 graveyard',
      'h1-plain-03 bestfit',
      'h1-plain-04 bestfit',
    ]);
    const capped = pick([
      { version: 'head', poolPrefix: 'h1-', count: 3 },
      { version: 'new', sameAs: 1, count: 2 },
    ]);
    expect(pools(capped, 'new')).not.toContain('h1-plain-04 bestfit');
    expect(pools(capped, 'new')).toHaveLength(2);
    // The seed is not part of the request: one head deck matches either random pile.
    const seeds = pick([
      { version: 'random', count: 2 },
      { version: 'head', sameAs: 1, count: 1 },
    ]);
    expect(files(seeds, 'head')).toEqual(['decks/head/h1-plain-01-graveyard-s1.json']);
    expect(() => pick([{ version: 'head', sameAs: 1, count: 1 }])).toThrow(/earlier entry/);
    expect(() =>
      pick([
        { version: 'head', count: 1 },
        { version: 'new', sameAs: 2, count: 1 },
      ]),
    ).toThrow(/earlier entry/);
  });

  it('leaves out requests the paired version declined or built in another style, and says so', () => {
    const decks = [
      ...DECKS2,
      deck('head', 'h1-plain-05', 'graveyard'),
      stored('decks/new/h1-plain-05-graveyard-s1.json', {
        version: 'new',
        poolId: 'h1-plain-05',
        source: 'data/review/pools/plain/h1-plain-05.json',
        style: 'graveyard',
        error: 'no theme',
      }),
    ];
    const plan: PlanEntry[] = [
      { version: 'head', poolPrefix: 'h1-', styles: ['graveyard'], count: 9 },
      { version: 'new', sameAs: 1, substituted: false, count: 9 },
    ];
    const r = selectDecks(decks, { seed: 1, plan, anchors: 0 });
    // Entry 2 takes entry 1's prefix and styles: only the kept h1 Graveyard deck is left to draw.
    expect(r.selected.filter((s) => s.deck.version === 'new').map((s) => s.file)).toEqual([
      'decks/new/h1-plain-01-graveyard-s1.json',
    ]);
    expect(r.notes).toEqual([
      'plan entry 1 (head): 3 of 9 decks found',
      'plan entry 2 (new): 1 of 3 requests of entry 1 matched (1 declined, 1 built another style, 0 with no deck left to draw), 0 more drawn at random',
      'plan entry 2 (new): 1 of 9 decks found',
    ]);
    // An explicit field wins over the one it would take.
    expect(
      resolvePlan([plan[0]!, { version: 'new', sameAs: 1, styles: ['bestfit'], count: 1 }])[1],
    ).toEqual({
      version: 'new',
      sameAs: 1,
      poolPrefix: 'h1-',
      styles: ['bestfit'],
      count: 1,
    });
  });

  describe('spread draws', () => {
    const req = (version: string, poolId: string, colors: Color[], archetype = 'midrange') =>
      stored(`decks/${version}/${poolId}-${colors.join('')}-60-bestfit-s1.json`, {
        version,
        poolId,
        source: `data/review/pools/plain/${poolId}.json`,
        colors,
        archetype,
      });
    // Three pools: four requests on p1, two each on p2 and p3.
    const grid = (version: string, archetype?: string) => [
      req(version, 'h2-p1', ['W'], archetype),
      req(version, 'h2-p1', ['U'], archetype),
      req(version, 'h2-p1', ['W', 'U'], archetype),
      req(version, 'h2-p1', ['G'], archetype),
      req(version, 'h2-p2', ['W'], archetype),
      req(version, 'h2-p2', ['B'], archetype),
      req(version, 'h2-p3', ['U'], archetype),
      req(version, 'h2-p3', ['W', 'B'], archetype),
    ];
    const key = (s: StoredDeck) => `${s.deck.pool.id} ${s.deck.request.colors.join('')}`;
    const keys: SpreadKeys<StoredDeck> = {
      poolOf: (s) => s.deck.pool.id,
      colorsOf: (s) => s.deck.request.colors,
    };

    it('takes every pool once before any twice, then the least-picked colors', () => {
      const decks = grid('head');
      const picks = spreadPicks(decks, 5, keys);
      expect(picks.slice(0, 3).map((s) => s.deck.pool.id)).toEqual(['h2-p1', 'h2-p2', 'h2-p3']);
      // In list order: p1 W; p2's B beats its W (W picked); p3's U beats WB, a pair counting
      // by its more-picked letter; then p1's G, the one letter not yet picked; then p2 again.
      expect(picks.map(key)).toEqual(['h2-p1 W', 'h2-p2 B', 'h2-p3 U', 'h2-p1 G', 'h2-p2 W']);
      // Picks already made count: with p1 W taken, p1 comes last in the first round.
      expect(spreadPicks(decks.slice(1), 3, keys, [decks[0]!]).map(key)).toEqual([
        'h2-p2 B',
        'h2-p3 U',
        'h2-p1 G',
      ]);
    });

    it('never looks at what a version built', () => {
      const a = spreadPicks(shuffled(grid('head', 'aggro'), 's'), 6, keys).map(key);
      const b = spreadPicks(shuffled(grid('head', 'control'), 's'), 6, keys).map(key);
      expect(a).toEqual(b);
    });

    // The jobs file every version was asked, as review:requests writes it.
    const jobs: PlanJob[] = grid('head').map((s) => ({
      pool: s.deck.pool.source,
      size: 60,
      colors: s.deck.request.colors.join(''),
      deck: `head/${path.basename(s.file)}`,
    }));
    const fixed = (decks: StoredDeck[]) =>
      selectDecks(decks, {
        seed: 1,
        anchors: 0,
        jobs: { 'jobs.json': jobs },
        plan: [
          {
            version: 'head',
            requests: 'jobs.json',
            poolPrefix: 'h2-',
            styles: ['bestfit'],
            spread: true,
            count: 4,
          },
          { version: 'old', sameAs: 1, count: 4 },
          { version: 'web', sameAs: 1, count: 2 },
        ],
      });
    const reqOf = (p: PickRecord) =>
      `${path.basename(p.request.pool, '.json')} ${p.request.colors}`;

    it('picks requests from the jobs file, the same ones for every version, in pick order', () => {
      // head built nothing at all: the picks do not depend on any version's decks.
      const r = fixed([...grid('old'), ...grid('web')]);
      const of = (v: string) => r.picks.filter((p) => p.version === v).map(reqOf);
      expect(of('head')).toHaveLength(4);
      expect(new Set(of('head').map((k) => k.split(' ')[0]))).toEqual(
        new Set(['h2-p1', 'h2-p2', 'h2-p3']),
      );
      expect(of('old')).toEqual(of('head'));
      expect(of('web')).toEqual(of('head').slice(0, 2));
      expect(
        r.picks.filter((p) => p.version === 'head').every((p) => p.outcome === 'missing'),
      ).toBe(true);
      expect(r.selected.filter((s) => s.deck.version === 'head')).toEqual([]);
      expect(
        r.selected
          .filter((s) => s.deck.version === 'old')
          .map(key)
          .sort(),
      ).toEqual([...of('old')].sort());
    });

    it('records a declined pick as declined, with no packet and nothing in its place', () => {
      const first = fixed([...grid('head'), ...grid('old'), ...grid('web')]).picks;
      const [a, b] = first.filter((p) => p.version === 'web');
      // web declines its first pick; before, a decline drew the third pick in its place.
      const decks = [
        ...grid('head'),
        ...grid('old'),
        ...grid('web').map((s) =>
          key(s) === reqOf(a!) ? { ...s, deck: { ...s.deck, error: 'cannot build' } } : s,
        ),
      ];
      const r = fixed(decks);
      const web = r.picks.filter((p) => p.version === 'web');
      expect(web.map(reqOf)).toEqual([reqOf(a!), reqOf(b!)]);
      expect(web.map((p) => p.outcome)).toEqual(['declined', 'packet']);
      expect(r.selected.filter((s) => s.deck.version === 'web')).toHaveLength(1);
      expect(r.notes).toContain(
        "plan entry 3 (web): 2 requests, the first of entry 1's: 1 with a packet, 1 declined, 0 built another style, 0 with no deck file",
      );
      expect(r.notes.filter((n) => n.startsWith('plan entry 1'))[0]).toMatch(
        /^plan entry 1 \(head\): 4 requests, of 8 in jobs.json: 4 with a packet/,
      );
    });

    it('collates every picked request, a decline as not decent, and the styles built', () => {
      const decks = [
        ...grid('head', 'aggro'),
        ...grid('old', 'control'),
        ...grid('web').map((s, i) => (i < 4 ? { ...s, deck: { ...s.deck, error: 'no' } } : s)),
      ];
      const b = makeBatch({
        batch: 'picks',
        decks,
        decksSpec: 'test',
        index: INDEX,
        seed: 1,
        jobs: { 'jobs.json': jobs },
        plan: [
          { version: 'head', requests: 'jobs.json', spread: true, count: 4 },
          { version: 'old', sameAs: 1, count: 4 },
          { version: 'web', sameAs: 1, count: 2 },
        ],
        twoJudges: 0,
        anchors: 0,
      });
      const picks = b.key.picks!;
      expect(picks).toHaveLength(10);
      for (const p of picks.filter((x) => x.outcome === 'packet'))
        expect(b.key.packets[p.packet!]).toMatchObject({ version: p.version, file: p.file });
      // Every head deck judged decent, every old deck not.
      const answers = picks
        .filter((p) => p.outcome === 'packet')
        .map((p) => ({
          id: p.packet!,
          file: `${p.packet}.json`,
          text: JSON.stringify({
            ...GOOD,
            decent_of_style: null,
            style_reason: '',
            ...(p.version === 'head' ? {} : { decent: false, score: 2, failures: ['curve'] }),
          }),
        }));
      const c = collate(b.key, answers);
      const row = (v: string) => c.picked.find((r) => r.version === v)!;
      expect(row('head')).toMatchObject({ picked: 4, judged: 4, decent: 4, decentRate: 1 });
      expect(row('head').styles).toEqual({ aggro: 4 });
      expect(row('old')).toMatchObject({ picked: 4, decent: 0, decentRate: 0 });
      expect(row('old').styles).toEqual({ control: 4 });
      const web = row('web');
      expect(web.picked).toBe(2);
      expect(web.declined + web.judged).toBe(2);
      expect(web.decentRate).toBe(0);
      expect(c.pickedVersions).toEqual(['head', 'old', 'web']);
      expect(c.pickedRequests).toHaveLength(4);
      expect(c.pickedRequests[0]!.cells.head).toBe('aggro, decent (4)');
      // The two requests all three versions took, web's declines counted as not decent.
      expect(c.pickedCommon).toEqual([
        { size: 60, requests: 2, decent: { head: 2, old: 0, web: 0 } },
      ]);
      const md = renderCollation(c);
      expect(md).toContain('## Picked requests');
      expect(md).toContain('### On the requests every version took');
      expect(md).toContain('### Each picked request at 60');
    });

    it('keeps tribe requests apart from best fit at the same size', () => {
      const pick = (
        version: string,
        style: string | undefined,
        outcome: PickRecord['outcome'],
      ) => ({
        entry: style ? 2 : 1,
        version,
        request: {
          pool: 'data/review/pools/tribe/h3-elf-17.json',
          size: 100,
          colors: 'G',
          ...(style ? { style } : {}),
          commander: 'id-1',
        },
        outcome,
      });
      const key: BatchKey = {
        batch: 'kinds',
        options: { decks: 'test', seed: 1, twoJudges: 0, anchors: 0 },
        packets: {},
        inventory: [],
        picks: [
          pick('head', undefined, 'declined'),
          pick('head', 'tribal:Elf', 'missing'),
          pick('old', undefined, 'missing'),
          pick('old', 'tribal:Elf', 'declined'),
        ],
        notes: [],
      };
      const c = collate(key, []);
      expect(c.picked.map((r) => [r.version, r.size, r.kind, r.picked])).toEqual([
        ['head', 100, 'themed', 1],
        ['head', 100, 'bestfit', 1],
        ['old', 100, 'themed', 1],
        ['old', 100, 'bestfit', 1],
      ]);
      expect(c.picked[0]).toMatchObject({ missing: 1, styles: { 'no deck': 1 } });
      expect(renderCollation(c)).toMatch(/\| head +\| 100 +\| themed +\| 1 +\|/);
    });
  });

  it('finds deck files by a glob whose first wildcard is in a folder name', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'bb-glob-'));
    try {
      for (const f of [
        'decks/head/h1-a.json',
        'decks/head/plain-a.json',
        'decks/new/h1-b.json',
        'decks/new/sub/h1-c.json',
        'hand/h1-x.json',
      ]) {
        mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
        writeFileSync(path.join(root, f), '{}');
      }
      expect(findDeckFiles('decks/*/h1-*.json', root)).toEqual([
        'decks/head/h1-a.json',
        'decks/new/h1-b.json',
      ]);
      expect(findDeckFiles('decks/**/h1-*.json', root)).toEqual([
        'decks/head/h1-a.json',
        'decks/new/h1-b.json',
        'decks/new/sub/h1-c.json',
      ]);
      expect(findDeckFiles('*/h1-*.json', root)).toEqual(['hand/h1-x.json']);
      expect(findDeckFiles('decks/{head,new}/h1-?.json', root)).toEqual([
        'decks/head/h1-a.json',
        'decks/new/h1-b.json',
      ]);
      // --also adds folders and globs; a file found twice counts once.
      expect(findAllDeckFiles(['decks/*/h1-*.json', 'decks/head', 'hand'], root)).toEqual([
        'decks/head/h1-a.json',
        'decks/head/plain-a.json',
        'decks/new/h1-b.json',
        'hand/h1-x.json',
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

const GOOD: SingleAnswer = {
  plan: 'Loot and grow.',
  lands: 20,
  curve: { two_or_less: 4, three: 0, four: 2, five_plus: 1 },
  answers: ['Fire // Ice'],
  threats: ['Grave Looter'],
  cut: [],
  failures: [],
  decent: true,
  score: 4,
  reason: 'It loots. It wins.',
  decent_of_style: null,
  style_reason: '',
};
const COPIES = { 'Grave Looter': 4, 'Fire // Ice': 2, 'Lili the Tester': 1, Swamp: 20 };
const SIDE = { cut: [], failures: [], decent: true, score: 4, decent_of_style: null };
const PAIR: PairAnswer = {
  A: { ...SIDE, score: 4 },
  B: { ...SIDE, score: 3 },
  better: 'A',
  margin: 'clear',
  reason: 'A answers more.',
};

describe('answer checks', () => {
  it('accepts a valid answer and a face name', () => {
    expect(checkSingle(GOOD, COPIES, 60)).toEqual({ errors: [], warnings: [] });
    expect(checkSingle({ ...GOOD, answers: ['Ice'] }, COPIES, 60)).toEqual({
      errors: [],
      warnings: [],
    });
    expect(checkPair(PAIR, { A: COPIES, B: COPIES }, 60)).toEqual({ errors: [], warnings: [] });
  });

  it('rejects a bad shape', () => {
    const bad = { ...GOOD, score: 6, extra: 1, failures: ['bad-luck'] } as unknown;
    const { errors } = checkSingle(bad);
    expect(errors.join('\n')).toMatch(/extra key "extra"/);
    expect(errors.join('\n')).toMatch(/"score" must be one of/);
    expect(errors.join('\n')).toMatch(/unknown failure "bad-luck"/);
    expect(checkSingle({ ...GOOD, score: 2 }).errors[0]).toMatch(/decent/);
    expect(checkSingle({ ...GOOD, failures: ['cuts', 'cuts'] }).errors).toEqual([
      '"failures" repeats a value',
    ]);
    expect(checkSingle({ ...GOOD, curve: { two_or_less: 1 } }).errors.join('\n')).toMatch(
      /"curve": missing "three"/,
    );
    expect(
      checkSingle({ ...GOOD, cut: [{ card: 'Swamp', why: 'ugly', note: '' }] }).errors.join('\n'),
    ).toMatch(/"cut"\[0\]: "why" must be one of/);
    const { reason: _r, ...missing } = GOOD;
    expect(checkSingle(missing).errors).toEqual(['missing "reason"']);
    expect(checkSingle([]).errors).toEqual(['not a JSON object']);
    // A pair has no tie, needs a margin, and checks each side as a verdict.
    const { margin: _m, ...noMargin } = PAIR;
    expect(checkPair({ ...noMargin, better: 'tie' }).errors).toEqual([
      'missing "margin"',
      '"better" must be one of "A", "B"',
    ]);
    expect(checkPair({ ...PAIR, A: { ...SIDE, score: 2 } }).errors).toEqual([
      '"A": "decent" is true but the score is 2; decent means 3 or more',
    ]);
    expect(checkPair({ ...PAIR, B: { ...SIDE, cut: 'Swamp' } }).errors).toEqual([
      '"B": "cut" must be an array of card names',
    ]);
    expect(
      checkPair({ ...PAIR, B: { ...SIDE, decent_of_style: true } }, undefined, 60, null),
    ).toMatchObject({
      errors: ['"B": "decent_of_style" must be null: the packet showed no requested style'],
    });
  });

  it('warns on broken consistency rules but keeps the answer', () => {
    const cut = (card: string) => ({ card, why: 'overcosted' as const, note: '' });
    const a = {
      ...GOOD,
      score: 4 as const,
      failures: ['win' as const],
      answers: ['Nada'],
      cut: [cut('Grave Looter'), cut('fire // ice'), cut('Lili the Tester'), cut('grave looter')],
    };
    const { errors, warnings } = checkSingle(a, COPIES, 40);
    expect(errors).toEqual([]);
    const w = warnings.join('\n');
    expect(w).toMatch(/score 4 with failures/);
    expect(w).toMatch(/"grave looter" is cut more than once/);
    expect(w).toMatch(/"Nada" is not a card in the deck/);
    // Grave Looter 4, Fire // Ice 2, Lili 1: over the 40-card limit of 6.
    expect(w).toMatch(/7 cut copies without "cuts" \(the limit is 6\)/);
    expect(checkSingle({ ...GOOD, score: 2, decent: false, failures: [] }).warnings).toEqual([
      'score 2 with 0 failures (it means one)',
    ]);
    expect(checkSingle({ ...GOOD, score: 1, decent: false, failures: ['plan'] }).warnings).toEqual([
      'score 1 with 1 failures (it means two or more)',
    ]);
    expect(
      checkPair({ ...PAIR, B: { ...SIDE, cut: ['Nope'] } }, { A: COPIES, B: COPIES }, 60).warnings,
    ).toEqual(['"B": "Nope" is not a card in the deck']);
  });

  it('counts cut copies from the deck list and parses fenced JSON', () => {
    expect(cutCopies(['fire', 'Swamp', 'Swamp', 'nope'], COPIES)).toBe(22);
    expect(parseAnswer('```json\n{"better":"A","reason":"x"}\n```')).toEqual({
      value: { better: 'A', reason: 'x' },
      warning: 'answer was wrapped in a code fence',
    });
    expect(parseAnswer('nope').error).toMatch(/not valid JSON/);
  });

  it('runs an exact two-sided sign test', () => {
    expect(signTestP(0, 0)).toBeNull();
    expect(signTestP(5, 5)).toBe(1);
    expect(signTestP(1, 0)).toBe(1);
    expect(signTestP(10, 0)).toBe(0.002);
    expect(signTestP(18, 0)).toBe(0.000008);
    // 18 pairs: 14 to 4 is significant at 0.05, 13 to 5 is not.
    expect(signTestP(14, 4)).toBe(0.031);
    expect(signTestP(4, 14)).toBe(0.031);
    expect(signTestP(13, 5)).toBe(0.096);
  });
});

describe('collate', () => {
  const ref = (version: string, file: string, kind = 'public', style?: string) => ({
    file,
    version,
    pool: { id: 'p', source: 's', kind },
    request: { size: 60 as const, colors: ['B' as Color], ...(style ? { style } : {}), seed: 1 },
    copies: COPIES,
  });
  const key: BatchKey = {
    batch: 'tiny',
    options: { decks: 'd', seed: 1, quota: 1, twoJudges: 0.5, anchors: 25 },
    packets: {
      'p-0001': { kind: 'single', ...ref('head', 'h1') },
      'p-0002': { kind: 'single', ...ref('head', 'h2', 'plain', 'graveyard') },
      'p-0003': { kind: 'single', ...ref('head', 'h3', 'owner') },
      'p-0004': { kind: 'single', ...ref('head', 'h1'), duplicateOf: 'p-0001' },
      'p-0005': { kind: 'single', ...ref('random', 'r1') },
      'p-0006': { kind: 'single', ...ref('random', 'r2') },
      'p-0007': { kind: 'single', ...ref('real', 'x1', 'other') },
      'pair-0001': {
        kind: 'pair',
        pair: { A: ref('head', 'h4'), B: ref('proto', 'q1'), match: 'same-request' },
      },
      'pair-0002': {
        kind: 'pair',
        pair: { A: ref('proto', 'q2'), B: ref('head', 'h5'), match: 'same-request' },
      },
      'pair-0003': {
        kind: 'pair',
        pair: { A: ref('proto', 'q3'), B: ref('head', 'h6'), match: 'same-size' },
      },
      // The second judge of pair-0002 saw the decks the other way round.
      'pair-0004': {
        kind: 'pair',
        pair: { A: ref('head', 'h5'), B: ref('proto', 'q2'), match: 'same-request' },
        duplicateOf: 'pair-0002',
      },
    },
    inventory: [
      { version: 'head', size: 60, style: 'bestfit', kind: 'public', built: 2, declined: 1 },
      { version: 'head', size: 60, style: 'graveyard', kind: 'plain', built: 1, declined: 2 },
    ],
    notes: [],
  };
  const single = (
    score: 1 | 2 | 3 | 4 | 5,
    failures: SingleAnswer['failures'],
    cut: string[] = [],
  ) =>
    JSON.stringify({
      ...GOOD,
      score,
      decent: score >= 3,
      failures,
      cut: cut.map((card) => ({ card, why: 'situational', note: '' })),
    });
  const side = (
    score: 1 | 2 | 3 | 4 | 5,
    failures: SingleAnswer['failures'],
    cut: string[] = [],
  ) => ({
    cut,
    failures,
    decent: score >= 3,
    score,
    decent_of_style: null,
  });
  const pair = (
    better: 'A' | 'B',
    margin: 'clear' | 'slight',
    a: ReturnType<typeof side>,
    b: ReturnType<typeof side>,
  ) => JSON.stringify({ A: a, B: b, better, margin, reason: 'r' });
  const answers: AnswerFile[] = [
    { id: 'p-0001', file: 'j/p-0001.json', text: single(4, []) },
    { id: 'p-0002', file: 'j/p-0002.json', text: single(2, ['plan'], ['Lili the Tester']) },
    { id: 'p-0003', file: 'j/p-0003.json', text: single(1, ['plan', 'mana']) },
    { id: 'p-0004', file: 'j/p-0004.json', text: single(2, ['cuts']) },
    { id: 'p-0005', file: 'j/p-0005.json', text: single(1, ['plan']) },
    { id: 'p-0006', file: 'j/p-0006.json', text: single(3, []) },
    { id: 'p-0007', file: 'j/p-0007.json', text: '{ "score": 5 }' },
    {
      id: 'pair-0001',
      file: 'j/pair-0001.json',
      text: pair('A', 'clear', side(4, []), side(2, ['cuts'])),
    },
    {
      id: 'pair-0002',
      file: 'j/pair-0002.json',
      text: pair('A', 'slight', side(3, []), side(2, ['curve'], ['Grave Looter'])),
    },
    {
      id: 'pair-0003',
      file: 'j/pair-0003.json',
      text: pair('B', 'clear', side(1, ['plan', 'win']), side(3, [])),
    },
    {
      id: 'pair-0004',
      file: 'j/pair-0004.json',
      text: pair('B', 'slight', side(2, ['curve']), side(3, [])),
    },
    { id: 'p-9999', file: 'j/p-9999.json', text: '{}' },
    {
      id: 'constructor',
      file: 'j/constructor.json',
      text: pair('A', 'clear', side(3, []), side(3, [])),
    },
  ];
  const c = collate(key, answers);

  it('tabulates each deck once by version and size, from singles and pair sides', () => {
    const head = c.bySize.find((r) => r.version === 'head' && r.size === 60)!;
    // h1 to h3 alone, h4 to h6 in pairs.
    expect(head).toMatchObject({ judged: 6, decent: 3, built: 3, declined: 3, builtShare: 0.5 });
    expect(head.decentRate).toBe(0.5);
    // A declined request counts as not decent: half the built decks, half the requests built.
    expect(head.decentRateAll).toBe(0.25);
    expect(head.meanScore).toBe(2.667);
    // Lili (1) on h2 and Grave Looter (4) on h5.
    expect(head.meanCutCopies).toBe(0.833);
    expect(head.failures).toEqual({ plan: 2, mana: 1, curve: 1 });
    const proto = c.bySize.find((r) => r.version === 'proto')!;
    expect(proto).toMatchObject({ judged: 3, decent: 1 });
    const gy = c.byStyle.find((r) => r.version === 'head' && r.style === 'graveyard')!;
    expect(gy).toMatchObject({ judged: 1, decent: 0, built: 1, declined: 2, decentRateAll: 0 });
  });

  it('splits each version and size by request kind, and the kinds add up to the size row', () => {
    const head = c.bySize.find((r) => r.version === 'head' && r.size === 60)!;
    const kinds = c.byKind.filter((r) => r.version === 'head' && r.size === 60);
    expect(kinds.map((r) => r.kind)).toEqual([...new Set(kinds.map((r) => r.kind))]);
    expect(kinds.reduce((n, r) => n + r.judged, 0)).toBe(head.judged);
    expect(kinds.reduce((n, r) => n + r.built + r.declined, 0)).toBe(head.built + head.declined);
    const themed = kinds.find((r) => r.kind === 'themed')!;
    const gy = c.byStyle.find((r) => r.version === 'head' && r.style === 'graveyard')!;
    expect(themed.judged).toBeGreaterThanOrEqual(gy.judged);
    expect(requestKindOf('bestfit')).toBe('bestfit');
    expect(requestKindOf('aggro')).toBe('shape');
    expect(requestKindOf('tribal:Elf')).toBe('themed');
  });

  it('takes built and declined counts from the deck files when given', () => {
    const inventory = [
      { version: 'head', size: 60, style: 'bestfit', kind: 'public', built: 9, declined: 1 },
    ];
    const d = collate(key, answers, { inventory, from: 'ten files' });
    expect(d.countsFrom).toBe('ten files');
    const head = d.bySize.find((r) => r.version === 'head' && r.size === 60)!;
    expect(head).toMatchObject({ built: 9, declined: 1, builtShare: 0.9, decentRateAll: 0.45 });
    expect(c.countsFrom).toMatch(/key's inventory/);
  });

  it('checks anchors, agreement, and pairs with a sign test', () => {
    expect(c.anchors).toEqual([
      { version: 'random', judged: 2, passed: 1, passShare: 0.5, expected: 'fail most', ok: false },
      { version: 'real', judged: 0, passed: 0, passShare: null, expected: 'pass most', ok: null },
    ]);
    expect(c.agreement).toEqual({
      pairs: 1,
      decentAgree: 0,
      decentAgreeShare: 0,
      meanAbsScoreDiff: 2,
      exactScore: 0,
      exactScoreShare: 0,
      // pair-0004 picked q2 as pair-0002 did, though q2 was shown as B.
      pairPackets: 1,
      pickAgree: 1,
      pickAgreeShare: 1,
      marginAgree: 1,
    });
    const row = (
      size: number | null,
      match: string,
      games: number,
      wins: number,
      clear: number,
    ) => ({
      a: 'head',
      b: 'proto',
      size,
      match,
      games,
      wins,
      losses: games - wins,
      clearWins: clear,
      clearLosses: 0,
      winShare: wins / games,
      p: 1,
      same: 0,
    });
    // Same-size pairs are never pooled with same-request ones; each size and all sizes get a row.
    expect(c.headToHead).toEqual([
      row(null, 'same-request', 2, 1, 1),
      row(null, 'same-size', 1, 1, 1),
      row(60, 'same-request', 2, 1, 1),
      row(60, 'same-size', 1, 1, 1),
    ]);
    expect(c.position).toEqual({ games: 3, pickedA: 2, pickedB: 1 });
    expect(c.packets).toEqual({
      singles: 6,
      duplicates: 1,
      pairs: 3,
      pairDuplicates: 1,
      answered: 8,
    });
  });

  it('counts picked requests two versions built as one deck, judged once', () => {
    const k: BatchKey = {
      ...key,
      batch: 'same',
      packets: { 'p-0001': { kind: 'single', ...ref('head', 'h1'), archetype: 'midrange' } },
      inventory: [],
      picks: [
        {
          entry: 1,
          version: 'head',
          request: { pool: 'pools/x.json', size: 60, colors: 'B' },
          outcome: 'packet',
          file: 'h1',
          archetype: 'midrange',
          packet: 'p-0001',
        },
        {
          entry: 2,
          version: 'proto',
          request: { pool: 'pools/x.json', size: 60, colors: 'B' },
          outcome: 'same deck',
          file: 'q1',
          archetype: 'midrange',
          identicalTo: 'h1',
          packet: 'p-0001',
        },
      ],
    };
    const d = collate(k, [{ id: 'p-0001', file: 'j/p-0001.json', text: single(4, []) }]);
    expect(d.headToHead.map((h) => [h.size, h.games, h.same])).toEqual([
      [null, 0, 1],
      [60, 0, 1],
    ]);
    expect(d.picked.find((r) => r.version === 'proto')).toMatchObject({ judged: 1, decent: 1 });
    expect(d.pickedRequests[0]!.cells.proto).toBe('midrange, same deck, decent (4)');
  });

  it('counts a deck built in another style as declined in every table', () => {
    const built = (version: string, file: string, style: string, archetype: string) => ({
      ...ref(version, file, 'plain', style),
      archetype,
    });
    const withSub: BatchKey = {
      ...key,
      packets: {
        ...key.packets,
        // A tokens request answered with midrange, judged decent: it must not count.
        'p-0008': { kind: 'single', ...built('head', 'h8', 'tokens', 'midrange') },
        'p-0009': { kind: 'single', ...built('head', 'h9', 'tribal:Elf', 'tribal:Elf') },
        'pair-0005': {
          kind: 'pair',
          pair: {
            A: built('head', 'h8', 'tokens', 'midrange'),
            B: built('proto', 'q8', 'tokens', 'tokens'),
            match: 'same-size',
          },
        },
      },
      inventory: [
        ...key.inventory,
        {
          version: 'head',
          size: 60,
          style: 'tokens',
          kind: 'plain',
          built: 0,
          declined: 1,
          substituted: 1,
        },
        { version: 'head', size: 60, style: 'tribal:Elf', kind: 'plain', built: 1, declined: 0 },
      ],
    };
    const d = collate(withSub, [
      ...answers,
      { id: 'p-0008', file: 'j/p-0008.json', text: single(5, []) },
      { id: 'p-0009', file: 'j/p-0009.json', text: single(3, []) },
      {
        id: 'pair-0005',
        file: 'j/pair-0005.json',
        text: pair('A', 'clear', side(4, []), side(2, ['plan'])),
      },
    ]);
    const head = d.bySize.find((r) => r.version === 'head' && r.size === 60)!;
    expect(head).toMatchObject({ judged: 7, decent: 4, built: 4, declined: 4, substituted: 1 });
    expect(d.byStyle.find((r) => r.version === 'head' && r.style === 'tokens')).toMatchObject({
      judged: 0,
      built: 0,
      declined: 1,
      substituted: 1,
      decentRateAll: null,
    });
    expect(d.byStyle.find((r) => r.style === 'tribal:Elf')).toMatchObject({ judged: 1 });
    expect(d.anotherStyle).toEqual([
      { version: 'head', styled: 5, substituted: 1, judgedSetAside: 1, setAsideDecent: 1 },
    ]);
    expect(d.headToHead).toEqual(c.headToHead);
    expect(d.pairsSetAside).toBe(1);
    expect(d.position.games).toBe(4);
    expect(d.examples.some((e) => e.packet === 'p-0008')).toBe(false);
    const md = renderCollation(d);
    expect(md).toContain('| head | 60 | 7 | 57% (4) |');
    expect(md).toContain('| 4 of 8 (1 another style) |');
    expect(md).toContain('| head | 5 | 1 (20%) | 1 |');
    expect(md).toContain('1 judged pair with a deck built in another style is left out.');
    expect(c.anotherStyle).toEqual([
      { version: 'head', styled: 3, substituted: 0, judgedSetAside: 0, setAsideDecent: 0 },
    ]);
    expect(c.pairsSetAside).toBe(0);
  });

  it('lists invalid files and quotes examples from public and plain pools only', () => {
    expect(c.invalid.map((f) => f.file)).toEqual([
      'j/constructor.json',
      'j/p-0007.json',
      'j/p-9999.json',
    ]);
    expect(c.answered).toBe(10);
    expect(c.unanswered).toEqual([]);
    const head = c.examples.filter((e) => e.version === 'head');
    expect(head.map((e) => [e.which, e.packet, e.score])).toEqual([
      ['lowest', 'p-0002', 2],
      ['lowest', 'pair-0002', 2],
      ['highest', 'p-0001', 4],
    ]);
    expect(c.examples.some((e) => e.poolKind === 'owner')).toBe(false);
    const md = renderCollation(c);
    expect(md).toContain('| head | 60 | 6 | 50% (3) | 25% | - | - | 2.667 | 0.833 |');
    expect(md).toContain('Declined builds never enter pairs');
    expect(md).toContain('| head | proto | all | same-request | 2 | 1 (1) | 1 (0) | 50% | 1 | 0 |');
    expect(md).toContain('| head | proto | 60 | same-size | 1 | 1 (1) | 0 (0) | 100% | 1 | 0 |');
    expect(md).toContain('Order check: of 3 pairs, A was picked 2 times, B 1.');
    expect(md).toContain('- Plan: judged in a pair\n');
    expect(md).toContain('- Cut: Lili the Tester\n');
    expect(md).toContain('3 pairs, 1 second copies of pairs.');
  });

  const STYLED = {
    ...GOOD,
    decent_of_style: true,
    style_reason: 'It fills the graveyard and cashes in.',
  };
  const NO_STYLE = GOOD;

  it('checks the style answer against what the packet showed', () => {
    expect(checkSingle(STYLED, COPIES, 60, 'graveyard')).toEqual({ errors: [], warnings: [] });
    expect(checkSingle(NO_STYLE, COPIES, 60, null)).toEqual({ errors: [], warnings: [] });
    const { decent_of_style: _d, style_reason: _s, ...bare } = GOOD;
    expect(checkSingle(bare, COPIES, 60, 'graveyard').errors).toEqual([
      'missing "decent_of_style"',
      'missing "style_reason"',
    ]);
    expect(
      checkSingle({ ...STYLED, decent_of_style: null }, COPIES, 60, 'graveyard').errors,
    ).toEqual(['"decent_of_style" must be true or false: the packet showed a requested style']);
    expect(checkSingle({ ...NO_STYLE, decent_of_style: false }, COPIES, 60, null).errors).toEqual([
      '"decent_of_style" must be null: the packet showed no requested style',
    ]);
    expect(checkSingle({ ...STYLED, style_reason: 3 }, COPIES, 60, 'graveyard').errors).toEqual([
      '"style_reason" must be a string',
    ]);
    const warn = (a: object, shown: string | null = 'graveyard') =>
      checkSingle(a, COPIES, 60, shown).warnings.join('\n');
    expect(warn({ ...STYLED, style_reason: ' ' })).toMatch(/"style_reason" is empty/);
    expect(warn({ ...STYLED, score: 2, decent: false, failures: ['plan'] })).toMatch(
      /"decent_of_style" true for a deck that is not decent/,
    );
    expect(warn({ ...NO_STYLE, style_reason: 'Sort of.' }, null)).toMatch(/should be empty/);
  });

  it('tabulates decent decks of the requested style', () => {
    const sref = (file: string, style?: string, archetype?: string) => ({
      ...ref('head', file, 'plain', style),
      ...(archetype ? { archetype } : {}),
      styleShown: style ?? null,
    });
    const k: BatchKey = {
      ...key,
      batch: 'styled',
      packets: {
        'p-0001': { kind: 'single', ...sref('g1', 'graveyard', 'graveyard') },
        'p-0002': { kind: 'single', ...sref('g2', 'graveyard', 'graveyard') },
        'p-0003': { kind: 'single', ...sref('b1') },
        // A Graveyard request answered with Midrange: set aside, decent all the same.
        'p-0004': { kind: 'single', ...sref('g3', 'graveyard', 'midrange') },
      },
      inventory: [
        { version: 'head', size: 60, style: 'bestfit', kind: 'plain', built: 1, declined: 0 },
        {
          version: 'head',
          size: 60,
          style: 'graveyard',
          kind: 'plain',
          built: 2,
          declined: 2,
          substituted: 1,
        },
      ],
    };
    const ans = (a: object) => JSON.stringify(a);
    const d = collate(k, [
      { id: 'p-0001', file: 'j/p-0001.json', text: ans(STYLED) },
      {
        id: 'p-0002',
        file: 'j/p-0002.json',
        text: ans({
          ...STYLED,
          score: 3,
          decent_of_style: false,
          style_reason: 'A plain deck with a few graveyard cards.',
        }),
      },
      { id: 'p-0003', file: 'j/p-0003.json', text: ans(NO_STYLE) },
      { id: 'p-0004', file: 'j/p-0004.json', text: ans({ ...STYLED, decent_of_style: false }) },
    ]);
    expect(d.invalid).toEqual([]);
    const size = d.bySize.find((r) => r.version === 'head' && r.size === 60)!;
    // One of two judged Graveyard decks is decent of its style; half the styled requests were built.
    expect(size).toMatchObject({
      judged: 3,
      decent: 3,
      styleJudged: 2,
      decentOfStyle: 1,
      decentOfStyleRate: 0.5,
      decentOfStyleRateAll: 0.25,
    });
    expect(d.byStyle.find((r) => r.style === 'graveyard')).toMatchObject({
      styleJudged: 2,
      decentOfStyle: 1,
      decentOfStyleRate: 0.5,
      decentOfStyleRateAll: 0.25,
    });
    expect(d.byStyle.find((r) => r.style === 'bestfit')).toMatchObject({
      styleJudged: 0,
      decentOfStyle: 0,
      decentOfStyleRate: null,
      decentOfStyleRateAll: null,
    });
    expect(d.anotherStyle).toEqual([
      { version: 'head', styled: 4, substituted: 1, judgedSetAside: 1, setAsideDecent: 1 },
    ]);
    expect(d.examples.find((e) => e.packet === 'p-0002')).toMatchObject({
      decentOfStyle: false,
      styleReason: 'A plain deck with a few graveyard cards.',
    });
    const md = renderCollation(d);
    expect(md).toContain('| head | 60 | 3 | 100% (3) | 60% | 50% (1 of 2) | 25% |');
    expect(md).toContain('| head | graveyard | 2 | 100% (2) | 50% | 50% (1 of 2) | 25% |');
    expect(md).toContain('- Of its style: no. A plain deck with a few graveyard cards.');
    expect(md).toContain('- Of its style: no style shown');
    expect(md).toContain('| head | 4 | 1 (25%) | 1 | 1 (100%) |');
  });

  it('counts a deck of its style only when it is decent, and keeps judges words on one line', () => {
    const k: BatchKey = {
      ...key,
      batch: 'styled2',
      packets: {
        'p-0001': {
          kind: 'single',
          ...ref('head', 'g1', 'plain', 'graveyard'),
          archetype: 'graveyard',
          styleShown: 'graveyard',
        },
      },
      inventory: [
        { version: 'head', size: 60, style: 'graveyard', kind: 'plain', built: 1, declined: 0 },
      ],
    };
    const answer = {
      ...GOOD,
      score: 2,
      decent: false,
      failures: ['plan'],
      plan: 'Loot and grow.\n## Not a heading',
      reason: 'It loots.\n| not | a table |',
      decent_of_style: true,
      style_reason: 'Graveyard all the way.\n\nReally.',
    };
    const d = collate(k, [{ id: 'p-0001', file: 'j/p-0001.json', text: JSON.stringify(answer) }]);
    expect(d.invalid).toEqual([]);
    expect(d.warnings[0]!.problems).toContain(
      '"decent_of_style" true for a deck that is not decent',
    );
    expect(d.bySize[0]).toMatchObject({ styleJudged: 1, decentOfStyle: 0, decentOfStyleRate: 0 });
    const md = renderCollation(d);
    expect(md).toContain('- Plan: Loot and grow. ## Not a heading\n');
    expect(md).toContain('- Reason: It loots. | not | a table |\n');
    expect(md).toContain('- Of its style: yes. Graveyard all the way. Really.\n');
  });
});

describe('calibration', () => {
  const rungRef = (version: string, i: number) => ({
    file: `decks/${version}/r${i}.json`,
    version,
    pool: { id: `p${i}`, source: 's', kind: 'plain' },
    request: { size: 60 as const, colors: ['B' as Color], seed: 1 },
    copies: COPIES,
  });
  const rank = (v: string) => LADDER.indexOf(v as Rung);
  // n requests, four adjacent pairs each, the higher rung shown as A on every other packet.
  function ladderKey(n: number): BatchKey {
    const packets: BatchKey['packets'] = {};
    let k = 0;
    for (let i = 0; i < n; i++)
      for (let r = 0; r < 4; r++) {
        const [low, high] = [rungRef(LADDER[r]!, i), rungRef(LADDER[r + 1]!, i)];
        const [A, B] = (i + r) % 2 ? [high, low] : [low, high];
        packets[`pair-${String(++k).padStart(4, '0')}`] = {
          kind: 'pair',
          pair: { A, B, match: r === 3 ? 'same-size' : 'same-request' },
        };
      }
    return {
      batch: 'cal',
      options: {
        decks: 'ladder',
        seed: 1,
        quota: 0,
        twoJudges: 0,
        anchors: 0,
        ladder: { sizes: [60], perSize: n },
      },
      packets,
      inventory: [],
      notes: [],
    };
  }
  const verdict = (decent: boolean) => ({
    cut: [],
    failures: decent ? [] : ['cuts'],
    decent,
    score: decent ? 3 : 2,
    decent_of_style: null,
  });
  function answersFor(
    key: BatchKey,
    highWins: (low: string, i: number) => boolean,
    decent: readonly string[] = ['head', 'real'],
  ): AnswerFile[] {
    return Object.entries(key.packets).map(([id, e]) => {
      const p = (e as PairKey).pair;
      const high = rank(p.A.version) > rank(p.B.version) ? 'A' : 'B';
      const low = high === 'A' ? 'B' : 'A';
      const i = Number(p.A.pool.id.slice(1));
      const better = highWins(p[low].version, i) ? high : low;
      const text = JSON.stringify({
        A: verdict(decent.includes(p.A.version)),
        B: verdict(decent.includes(p.B.version)),
        better,
        margin: 'clear',
        reason: 'r',
      });
      return { id, file: `j/${id}.json`, text };
    });
  }
  const key = ladderKey(10);
  const failed = (k: ReturnType<typeof checkCalibration>) =>
    k.checks.filter((x) => !x.ok).map((x) => x.what);
  const gatedFailed = (k: ReturnType<typeof checkCalibration>) =>
    k.checks.filter((x) => !x.ok && x.gated).map((x) => x.what);

  it('passes when judges rank the ladder and fail random piles', () => {
    const k = checkCalibration(
      collate(
        key,
        answersFor(key, (_, i) => i !== 0),
      ),
    );
    expect(failed(k)).toEqual([]);
    expect(k.passed).toBe(true);
    const top = k.pairs.find((p) => p.high === 'real' && p.size === null)!;
    // 9 of 10: share 0.9, p = 22 / 1024.
    expect(top).toMatchObject({ low: 'head', games: 10, highWins: 9, winShare: 0.9, p: 0.021 });
    expect(k.pairs.filter((p) => p.size === 60)).toHaveLength(4);
    expect(renderCalibration(k)).toContain('| real | head | all | 10 | 9 | 90% | 0.021 |');
  });

  it('fails on a coin flip between known rungs, on random piles that pass, and on missing answers', () => {
    const flip = checkCalibration(
      collate(
        key,
        answersFor(key, (low, i) => (low === 'weakened' ? i % 2 === 0 : i !== 0)),
      ),
    );
    expect(failed(flip)).toEqual(['head over weakened']);
    expect(flip.passed).toBe(false);
    // Real decks against the builder's are reported, never gated.
    const top = checkCalibration(
      collate(
        key,
        answersFor(key, (low, i) => (low === 'head' ? i % 2 === 0 : i !== 0)),
      ),
    );
    expect(failed(top)).toEqual(['real over head']);
    expect(gatedFailed(top)).toEqual([]);
    expect(top.passed).toBe(true);
    expect(renderCalibration(top)).toContain('| no (reported, not gated) |');
    const lenient = checkCalibration(
      collate(
        key,
        answersFor(key, (_, i) => i !== 0, ['random', 'head', 'real']),
      ),
    );
    expect(failed(lenient)).toEqual(['random piles judged decent']);
    const harsh = checkCalibration(
      collate(
        key,
        answersFor(key, (_, i) => i !== 0, []),
      ),
    );
    expect(failed(harsh)).toEqual(["builder's decks judged decent", 'real decks judged decent']);
    const few = checkCalibration(collate(key, answersFor(key, (_, i) => i !== 0).slice(0, 30)));
    expect(failed(few)).toContain('packets answered');
  });
});

describe('calibration ladder rungs', () => {
  const strength: Record<string, number> = {
    s1: 9,
    s2: 8,
    s3: 7,
    s4: 5,
    s5: 4,
    s6: 3,
    c1: 1,
    c2: 2,
    c3: 6,
    c4: 5,
    c5: 4,
    c6: 3,
    c7: 2,
    c8: 1,
    land: 0,
  };
  const factsOf: FactsOf = (id) =>
    id in strength ? { spell: id !== 'land', strength: strength[id]! } : undefined;
  const deck: BuiltDeck = {
    name: 'd',
    archetype: 'midrange',
    colors: ['B'],
    cards: [
      ...['s1', 's2', 's3', 's4', 's5', 's6'].map((id) => ({ id, qty: 4 })),
      { id: 'land', qty: 2 },
    ],
    basics: { B: 22 },
  };
  const cand = (id: string, available = 4) =>
    ({
      facts: { card: { id }, strength: strength[id], spell: true },
      available,
    }) as unknown as Candidate;
  const candidates = ['s1', 'c1', 'c2', 'c3', 'c4', 'c5'].map((id) => cand(id));
  const count = (d: BuiltDeck) => d.cards.reduce((n, c) => n + c.qty, 0);
  const qtyOf = (d: BuiltDeck, id: string) =>
    d.cards.filter((c) => c.id === id).reduce((n, c) => n + c.qty, 0);

  it('weakens: the best spells out, the weakest unused ones in, copy for copy', () => {
    const w = weakenDeck(deck, candidates, factsOf, 4);
    expect(count(w)).toBe(count(deck));
    expect(w.basics).toEqual(deck.basics);
    expect(qtyOf(w, 'land')).toBe(2);
    expect(w.explanation).toEqual({
      removed: [{ id: 's1', qty: 4 }],
      added: [{ id: 'c1', qty: 4 }],
    });
    const thin = weakenDeck(deck, [cand('c1', 1), cand('c2', 1), cand('c5')], factsOf, 3);
    expect(thin.explanation).toEqual({
      removed: [{ id: 's1', qty: 3 }],
      added: [
        { id: 'c1', qty: 1 },
        { id: 'c2', qty: 1 },
        { id: 'c5', qty: 1 },
      ],
    });
  });

  it('dilutes the weakened deck: a third of the rest for the next weakest, no answers, seeded', () => {
    // c2 answers (removal), so it never comes in; c1 is the weakened rung's own pick.
    const answer = (id: string) =>
      ({
        facts: { card: { id }, strength: strength[id], spell: true, roles: ['removal'] },
        available: 4,
      }) as unknown as Candidate;
    const many = [
      cand('s1'),
      cand('c1'),
      answer('c2'),
      ...['c3', 'c4', 'c5', 'c6', 'c7', 'c8'].map((id) => cand(id)),
    ];
    const d = diluteDeck(deck, many, factsOf, 4, 1);
    expect(count(d)).toBe(count(deck));
    expect(qtyOf(d, 'land')).toBe(2);
    expect(d.basics).toEqual(deck.basics);
    const ex = d.explanation as {
      removed: { id: string; qty: number }[];
      added: { id: string; qty: number }[];
    };
    const sum = (l: { qty: number }[]) => l.reduce((n, x) => n + x.qty, 0);
    // The weakened rung's swap (s1 for c1), then a third of the 20 builder copies left: 7.
    expect(ex.removed.find((x) => x.id === 's1')?.qty).toBe(4);
    expect(sum(ex.removed)).toBe(11);
    expect(sum(ex.added)).toBe(11);
    // Weakest first after c1, skipping the answer: c8 and c7 (1 and 2) before the stronger ones.
    expect(ex.added).toEqual([
      { id: 'c1', qty: 4 },
      { id: 'c8', qty: 4 },
      { id: 'c7', qty: 3 },
    ]);
    // Every swap the weakened rung makes, the diluted rung makes too.
    const w = weakenDeck(deck, many, factsOf, 4).explanation as typeof ex;
    for (const x of w.removed)
      expect(ex.removed.find((y) => y.id === x.id)!.qty).toBeGreaterThanOrEqual(x.qty);
    for (const x of w.added) expect(ex.added).toContainEqual(x);
    expect(diluteDeck(deck, many, factsOf, 4, 1)).toEqual(d);
    expect(diluteDeck(deck, many, factsOf, 4, 2).explanation).not.toEqual(d.explanation);
  });
});
