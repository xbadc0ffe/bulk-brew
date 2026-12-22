// The labeller's reading as the data pack carries it (reading.ts): the table
// form round-trips every field it keeps, on real cards and on made-up records
// that set every letter; a pack in a form this build does not read, or with a
// broken reference, reads as unlabelled; packs with and without it read the same.
import { describe, expect, it } from 'vitest';
import cardNeeds from '../../../config/card-needs.json';
import labeller from '../../../config/labeller.json';
import labelsConfig from '../../../config/labels.json';
import { buildDeck } from '../src/builder.ts';
import type { CardNeedsConfig } from '../src/card-needs.ts';
import { cardEffects, fullyRead } from '../src/labeller/effects.ts';
import { compileGrammar, type LabellerConfig } from '../src/labeller/grammar.ts';
import {
  cardLabels,
  compileLabels,
  COST_PARTS,
  type CardLabel,
  type LabelsConfig,
} from '../src/labeller/labels.ts';
import { readWants } from '../src/labeller/wants.ts';
import { CardIndex, parsePack } from '../src/pack.ts';
import {
  cardIsRead,
  cardLabelEntries,
  cardLabelsOf,
  cardReadWhole,
  cardWantsOf,
  COST_CODES,
  encodeLabel,
  encodeReadings,
  encodeWant,
  LABEL_FLAGS,
  placedWants,
  READING_FORM,
  WANT_FLAGS,
  type CardReading,
  type PlacedWant,
  type ReadLabel,
  type ReadWant,
} from '../src/reading.ts';
import type { CardRecord, DataPack } from '../src/types.ts';
import { bigPool, CONFIG_BUNDLE, PACK as BUILD_PACK, SETTINGS } from './builder-fixtures.ts';
import { LABEL_CARD } from './label-cards.ts';
import { WANT_CARD } from './wants-cards.ts';

const NEEDS = cardNeeds as unknown as CardNeedsConfig;
const LABELLER = labeller as unknown as LabellerConfig;
const GRAMMAR = compileGrammar(LABELLER, NEEDS);
const RULES = compileLabels(labelsConfig as unknown as LabelsConfig, LABELLER);
const HEADER = { form: READING_FORM, grammar: '4', labels: '1', wants: '1' };

function readingOf(card: CardRecord): CardReading {
  const e = cardEffects(card, GRAMMAR);
  return {
    labels: cardLabels(e, RULES, card),
    wants: placedWants(readWants(card, e, GRAMMAR)),
    effectsRead: fullyRead(e),
  };
}

/** A pack of these readings as the pipeline writes it, through JSON as it ships, indexed. */
function shipped(cards: CardRecord[], readings = cards.map(readingOf)): DataPack {
  const enc = encodeReadings(readings);
  const pack: DataPack = {
    ...BUILD_PACK,
    schema: 2,
    reading: HEADER,
    labelTable: enc.labelTable,
    wantTable: enc.wantTable,
    cardCount: cards.length,
    cards: cards.map((c, i) => ({ ...c, ...enc.cards[i] })),
  };
  const parsed = parsePack(JSON.stringify(pack));
  new CardIndex(parsed);
  return parsed;
}

/** What a consumer should get back for a label: every kept field, read from the record itself. */
function expectedLabel(l: CardLabel): ReadLabel {
  const out: ReadLabel = {
    label: l.label,
    ability: l.ability,
    repeatable: l.repeatable,
    scope: l.scope,
    side: l.side,
    limits: l.limits,
    condition: Boolean(l.condition),
    partial: l.partial === true,
  };
  if (l.speed) out.speed = l.speed;
  if (l.kind) out.kind = l.kind;
  if (l.object?.length) out.object = l.object;
  const a = l.amount;
  const varies = Boolean(a?.each || a?.stat || a?.text);
  if (a?.value !== undefined || varies)
    out.amount = {
      ...(a?.value !== undefined ? { value: a.value } : {}),
      ...(varies ? { varies: true as const } : {}),
    };
  if (l.cost?.parts.length) out.cost = l.cost.parts;
  if (l.cost?.mana) out.costMana = l.cost.mana;
  if (l.needs?.length) out.needs = l.needs;
  if (l.keywords?.length) out.keywords = l.keywords;
  if (l.face) out.face = l.face;
  if (l.stats) out.stats = l.stats;
  if (l.duration) out.duration = l.duration;
  if (l.cards) out.cards = { gained: l.cards.gained, spent: l.cards.spent };
  if (l.token) {
    const t = l.token;
    const c = t.count;
    out.token = {
      types: t.types,
      subtypes: t.subtypes,
      count: {
        ...(c.value !== undefined ? { value: c.value } : {}),
        ...(c.each || c.stat || c.text ? { varies: true as const } : {}),
      },
      ...(t.power !== undefined ? { power: t.power } : {}),
      ...(t.toughness !== undefined ? { toughness: t.toughness } : {}),
    };
  }
  return out;
}

/** What a consumer should get back for a read want. */
function expectedWant(w: PlacedWant): ReadWant {
  const out: ReadWant = {
    ability: w.ability,
    from: w.from,
    atMost: w.atMost === true,
    strength: w.strength,
    self: w.self === true,
    opponents: w.opponents === true,
    granted: w.granted === true,
  };
  if (w.event) out.event = w.event;
  if (w.state) out.state = w.state;
  if (w.object) {
    const o = w.object;
    out.object = { kind: o.kind, whose: o.whose, limits: o.limits };
    if (o.types?.length) out.object.types = o.types;
    if (o.alts?.length)
      out.object.alts = o.alts.map((x) => ({
        type: x.type,
        limits: x.limits,
        ...(x.whose ? { whose: x.whose } : {}),
      }));
    const subtypes = [
      ...new Set(
        [...o.limits, ...(o.alts ?? []).flatMap((x) => x.limits)]
          .filter((x) => x.startsWith('subtype:'))
          .map((x) => x.slice('subtype:'.length)),
      ),
    ];
    if (subtypes.length) out.object.subtypes = subtypes;
    if (o.count?.value !== undefined) out.object.count = o.count.value;
  }
  if (w.who) out.who = w.who;
  if (w.threshold !== undefined) out.threshold = w.threshold;
  if (w.counter) out.counter = w.counter;
  if (w.color) out.color = w.color;
  if (w.qualifiers?.length) out.qualifiers = w.qualifiers;
  if (w.spends) out.spends = w.spends;
  if (w.madeBy?.length) out.madeBy = w.madeBy;
  if (w.place) out.place = w.place;
  return out;
}

const REAL = [
  ...new Map(
    [...Object.values(LABEL_CARD), ...Object.values(WANT_CARD)].map((c) => [c.id, c]),
  ).values(),
];

describe('the table form', () => {
  it('round-trips every kept field of every label and read want on the real fixture cards', () => {
    const readings = REAL.map(readingOf);
    const pack = shipped(REAL, readings);
    let labels = 0;
    let wants = 0;
    pack.cards.forEach((card, i) => {
      const r = readings[i]!;
      expect(cardLabelsOf(card), card.name).toEqual(r.labels.map(expectedLabel));
      expect(cardWantsOf(card), card.name).toEqual(
        r.wants.filter((w) => w.unread === undefined).map(expectedWant),
      );
      expect(cardReadWhole(card), card.name).toEqual({
        effects: r.effectsRead,
        wants: r.wants.every((w) => w.unread === undefined),
      });
      labels += r.labels.length;
      wants += r.wants.length;
    });
    // The fixtures are a real sample, not a handful, and they share entries.
    expect(labels).toBeGreaterThan(150);
    expect(wants).toBeGreaterThan(150);
    expect(pack.labelTable!.length).toBeLessThan(labels);
    // The fields the form gained are on real cards.
    const read = pack.cards.flatMap((c) => cardWantsOf(c));
    for (const field of ['spends', 'qualifiers', 'madeBy', 'place'] as const)
      expect(
        read.some((w) => w[field] !== undefined),
        field,
      ).toBe(true);
    expect(read.some((w) => w.granted)).toBe(true);
    expect(read.some((w) => w.place === 'alternative-cost')).toBe(true);
    expect(read.some((w) => w.object?.limits.includes('another'))).toBe(true);
    const ls = pack.cards.flatMap((c) => cardLabelsOf(c));
    for (const field of ['token', 'stats', 'duration', 'cards'] as const)
      expect(
        ls.some((l) => l[field] !== undefined),
        field,
      ).toBe(true);
  });

  it('gives one entry to equal readings only, whatever ability holds them', () => {
    const readings = REAL.map(readingOf);
    const enc = encodeReadings(readings);
    const labelAt = new Map<string, number>();
    const wantAt = new Map<string, number>();
    for (const r of readings) {
      for (const l of r.labels) {
        const key = JSON.stringify(expectedLabel({ ...l, ability: 0 }));
        const i = enc.labelTable.findIndex(
          (e) => JSON.stringify(e) === JSON.stringify(encodeLabel(l)),
        );
        expect(labelAt.get(key) ?? i).toBe(i);
        labelAt.set(key, i);
      }
      for (const w of r.wants) {
        if (w.unread !== undefined) continue;
        const key = JSON.stringify(expectedWant({ ...w, ability: 0 }));
        const i = enc.wantTable.findIndex(
          (e) => JSON.stringify(e) === JSON.stringify(encodeWant(w)),
        );
        expect(wantAt.get(key) ?? i).toBe(i);
        wantAt.set(key, i);
      }
    }
    // Distinct readings, distinct entries.
    expect(new Set(labelAt.values()).size).toBe(labelAt.size);
    expect(new Set(wantAt.values()).size).toBe(wantAt.size);
  });

  it('writes Murder and Archmage Emeritus as their text says', () => {
    const [murder, archmage] = shipped([LABEL_CARD['Murder']!, WANT_CARD['Archmage Emeritus']!])
      .cards as [CardRecord, CardRecord];
    // "Destroy target creature." at instant speed: removal of one opposing creature, once.
    expect(cardLabelEntries(murder)).toEqual([
      { l: 'removal', k: 'destroy', o: ['creature'], f: 'Io' },
    ]);
    expect(cardLabelsOf(murder)).toEqual([
      {
        label: 'removal',
        ability: 0,
        repeatable: false,
        speed: 'instant',
        scope: 'one',
        side: 'opponents',
        kind: 'destroy',
        object: ['creature'],
        limits: [],
        condition: false,
        partial: false,
      },
    ]);
    // "Whenever you cast or copy an instant or sorcery spell, draw a card."
    expect(cardLabelEntries(archmage)).toEqual([
      { l: 'card-advantage', k: 'draw', n: 1, f: 'r', g: [1, 0] },
    ]);
    expect(cardWantsOf(archmage)[0]).toEqual({
      ability: 0,
      from: 'trigger',
      event: 'cast',
      object: { kind: 'spell', whose: 'yours', types: ['instant', 'sorcery'], limits: [] },
      who: 'you',
      atMost: false,
      strength: 'needs',
      self: false,
      opponents: false,
      granted: false,
      place: 'trigger',
    });
    expect(cardWantsOf(archmage).map((w) => w.event)).toEqual(['cast', 'copy']);
    expect(archmage.unread).toBeUndefined();
  });

  it('round-trips every letter and field on made-up records, abilities in any order', () => {
    const label: CardLabel = {
      label: 'removal',
      ability: 2,
      records: [[0, 0]],
      repeatable: true,
      speed: 'sorcery',
      cost: { text: '', parts: [...COST_PARTS], mana: 4 },
      scope: 'several',
      side: 'both',
      object: ['creature', 'planeswalker'],
      limits: ['color:R', 'attacking|blocking'],
      condition: 'if you control a Wizard',
      amount: { value: 'X', text: 'its power' },
      kind: 'burn',
      needs: ['combat'],
      keywords: ['trample', 'flying'],
      face: 1,
      partial: true,
      stats: '+2/+2',
      duration: 'end-of-turn',
      cards: { gained: 2, spent: 1 },
      token: {
        count: { value: 2, text: 'that many' },
        types: ['artifact', 'creature'],
        subtypes: ['Thopter'],
        power: '1',
        toughness: '1',
        colors: ['C'],
        keywords: ['flying'],
      },
    };
    const all: CardLabel = {
      ...label,
      ability: 0,
      speed: 'instant',
      scope: 'all',
      side: 'opponents',
      token: { count: {}, types: [], subtypes: ['Treasure'] },
    };
    expect(encodeLabel(label).f).toBe('rSmbvcp');
    expect(encodeLabel(label)).toMatchObject({
      c: 4,
      d: ['combat'],
      w: ['trample', 'flying'],
      e: 1,
      s: '+2/+2',
      u: 'end-of-turn',
      g: [2, 1],
      t: { t: ['artifact', 'creature'], b: ['Thopter'], p: '1', h: '1', n: 2, f: 'v' },
    });

    const object = {
      kind: 'permanent',
      types: ['creature', 'land'],
      whose: 'opponent' as const,
      select: 'chosen' as const,
      limits: ['subtype:Elf', 'another', 'power<=2'],
      alts: [{ type: 'land', limits: ['subtype:Forest', 'subtype:Elf'], whose: 'any' as const }],
      count: { value: 3 },
      text: '',
    };
    const base = { text: '', start: 0, end: 0, ability: 3 };
    const wants: PlacedWant[] = [
      {
        ...base,
        from: 'condition',
        state: 'control',
        object,
        who: 'opponent',
        threshold: 3,
        atMost: true,
        strength: 'scales',
        self: true,
        madeBy: [0, 2],
        opponents: true,
        color: 'G',
        qualifiers: ['this-turn', 'first-each-turn'],
        place: 'intervening-if',
      },
      {
        ...base,
        ability: 1,
        from: 'cost',
        event: 'sacrifice',
        object: { ...object, whose: 'any' },
        who: 'any',
        strength: 'bonus',
        counter: '+1/+1',
        spends: 'sacrifice',
        granted: true,
        place: 'alternative-cost',
      },
      { ...base, from: 'effect', state: 'graveyard', threshold: 'each', strength: 'drawback' },
      { ...base, ability: 0, from: 'trigger', event: 'dies', who: 'you', strength: 'needs' },
      { ...base, from: 'trigger', strength: 'needs', unread: 'when N' },
    ];
    expect(encodeWant(wants[0]!)).toEqual({
      s: 'control',
      o: 'permanent',
      t: ['creature', 'land'],
      m: ['subtype:Elf', 'another', 'power<=2'],
      x: [{ t: 'land', m: ['subtype:Forest', 'subtype:Elf'], w: 'any' }],
      h: 3,
      f: 'CsoOmxv',
      n: 3,
      c: 'G',
      q: ['this-turn', 'first-each-turn'],
      y: [0, 2],
      w: 'intervening-if',
    });
    expect(encodeWant(wants[1]!)!.f).toBe('PbaAg');
    expect(encodeWant(wants[2]!)!.f).toBe('Edn');
    expect(encodeWant(wants[4]!)).toBe(undefined);

    const labels = [label, all, { ...label, ability: 5 }, { ...all, ability: 2 }];
    const [card] = shipped([LABEL_CARD['Murder']!], [{ labels, wants, effectsRead: true }])
      .cards as [CardRecord];
    // Abilities 2, 0, 5, 2: each change of ability is written once, as -(ability + 1).
    expect(card.L!.filter((n) => n < 0)).toEqual([-3, -1, -6, -3]);
    expect(card.W!.filter((n) => n < 0)).toEqual([-4, -2, -4, -1]);
    expect(cardLabelsOf(card)).toEqual(labels.map(expectedLabel));
    expect(cardWantsOf(card)).toEqual(wants.slice(0, 4).map(expectedWant));
    expect(cardReadWhole(card)).toEqual({ effects: true, wants: false });
    expect(cardWantsOf(card)[0]!.object!.subtypes).toEqual(['Elf', 'Forest']);
  });

  it('numbers entries most used first, so the same readings give the same tables', () => {
    const removal = encodeLabel(readingOf(LABEL_CARD['Murder']!).labels[0]!);
    const readings = REAL.map(readingOf);
    const a = encodeReadings(readings);
    expect(encodeReadings(readings)).toEqual(a);
    const uses = (i: number) =>
      readings
        .flatMap((r) => r.labels)
        .filter((l) => JSON.stringify(encodeLabel(l)) === JSON.stringify(a.labelTable[i])).length;
    for (let i = 1; i < a.labelTable.length; i++)
      expect(uses(i - 1)).toBeGreaterThanOrEqual(uses(i));
    expect(a.labelTable.some((e) => JSON.stringify(e) === JSON.stringify(removal))).toBe(true);
  });

  it('gives every cost part and flag its own letter', () => {
    expect(Object.keys(COST_CODES).sort()).toEqual([...COST_PARTS].sort());
    for (const table of [COST_CODES, LABEL_FLAGS, WANT_FLAGS]) {
      const letters = Object.values(table);
      expect(new Set(letters).size).toBe(letters.length);
      for (const l of letters) expect(l).toMatch(/^[A-Za-z]$/);
    }
  });

  it('reads letters a later pipeline may add without misreading the known ones', () => {
    const pack: DataPack = {
      ...BUILD_PACK,
      reading: HEADER,
      labelTable: [{ l: 'ramp', f: 'rZ', p: 'tQ' }],
      wantTable: [],
      cards: [{ ...LABEL_CARD['Murder']!, L: [0] }],
    };
    new CardIndex(pack);
    expect(cardLabelsOf(pack.cards[0]!)).toEqual([
      {
        label: 'ramp',
        ability: 0,
        repeatable: true,
        scope: 'one',
        side: 'yours',
        limits: [],
        cost: ['tap', 'other'],
        condition: false,
        partial: false,
      },
    ]);
  });

  it('leaves out what a card does not have, and flags what went unread', () => {
    const unreadWant: PlacedWant = {
      text: '',
      start: 0,
      end: 0,
      ability: 0,
      from: 'trigger',
      strength: 'needs',
      unread: 'when N',
    };
    expect(
      encodeReadings([
        { labels: [], wants: [], effectsRead: true },
        { labels: [], wants: [], effectsRead: false },
        { labels: [], wants: [unreadWant], effectsRead: true },
        { labels: [], wants: [unreadWant], effectsRead: false },
      ]),
    ).toEqual({
      labelTable: [],
      wantTable: [],
      cards: [{}, { unread: 1 }, { unread: 2 }, { unread: 3 }],
    });
    expect(cardReadWhole({ unread: 3 })).toEqual({ effects: false, wants: false });
    expect(cardReadWhole({})).toEqual({ effects: true, wants: true });
    expect(cardLabelsOf({})).toEqual([]);
    expect(cardWantsOf({})).toEqual([]);
  });
});

describe('packs with and without the reading', () => {
  const labelled = (): DataPack => shipped(BUILD_PACK.cards);
  const plain = (): DataPack => parsePack(JSON.stringify({ ...BUILD_PACK, schema: 2 }));

  it('parsePack takes both, and an index reads the reading of the labelled one only', () => {
    const a = labelled();
    const b = plain();
    expect(a.reading).toEqual(HEADER);
    expect(b.reading).toBeUndefined();
    expect(a.cards.some((c) => c.L)).toBe(true);
    expect(b.cards.some((c) => c.L || c.W || c.unread)).toBe(false);
    expect(new CardIndex(a).read).toBe(true);
    expect(new CardIndex(b).read).toBe(false);
    expect(a.cards.every(cardIsRead)).toBe(true);
    expect(b.cards.some(cardIsRead)).toBe(false);
  });

  it('reads a pack in a form it does not know, or with a broken reference, as unlabelled', () => {
    const unknown = (pack: DataPack): void => {
      const index = new CardIndex(pack);
      expect(index.read).toBe(false);
      expect(index.dataVersion).toBe(`${pack.version}.s2`);
      for (const c of pack.cards) {
        expect(cardIsRead(c), c.name).toBe(false);
        expect(cardLabelsOf(c)).toEqual([]);
        expect(cardWantsOf(c)).toEqual([]);
      }
    };
    // Through JSON each time, so no card is tied to tables from before.
    const text = JSON.stringify(labelled());
    const later = parsePack(text);
    later.reading = { ...later.reading!, form: READING_FORM + 1 };
    unknown(later);
    const broken = parsePack(text);
    broken.cards.find((c) => c.L)!.L!.push(broken.labelTable!.length);
    unknown(broken);
    const noTables = parsePack(text);
    delete noTables.labelTable;
    unknown(noTables);
    // The inline form packs carried before tables: a `labeller` header, `labels` on each card.
    const inline = parsePack(JSON.stringify(plain()));
    Object.assign(inline, { labeller: { grammar: '4', labels: '1', wants: '1' } });
    for (const c of inline.cards) Object.assign(c, { labels: [{ l: 'removal' }] });
    unknown(inline);
  });

  it('uses no key an older reader knows, and leaves the keys it knows as they were', () => {
    // The keys DataPack and CardRecord had in the 26.0.67 app build, and the
    // inline reading's keys later web builds read.
    const known = {
      pack: ['schema', 'version', 'builtAt', 'cardCount', 'cards', 'labeller'],
      card: [
        ...['id', 'name', 'layout', 'manaCost', 'mv', 'typeLine', 'text', 'colors', 'identity'],
        ...['keywords', 'power', 'toughness', 'loyalty', 'produces', 'types', 'entersTapped'],
        ...['unset', 'commanderLegality', 'gameChanger', 'rank', 'rarity', 'tags', 'faces'],
        ...['flavorNames', 'img', 'labels', 'wants'],
      ],
    };
    const a = labelled();
    const b = plain();
    const added = Object.keys(a).filter((k) => !(k in b));
    expect(added).toEqual(['reading', 'labelTable', 'wantTable']);
    expect(added.filter((k) => known.pack.includes(k))).toEqual([]);
    a.cards.forEach((card, i) => {
      const before = b.cards[i]!;
      const extra = Object.keys(card).filter((k) => !(k in before));
      expect(extra.filter((k) => known.card.includes(k))).toEqual([]);
      for (const k of Object.keys(before))
        expect((card as unknown as Record<string, unknown>)[k]).toEqual(
          (before as unknown as Record<string, unknown>)[k],
        );
    });
  });

  it('builds the same decks from either when no role reads labels, so the fields alone change nothing', () => {
    const withFields = new CardIndex(labelled());
    const without = new CardIndex(plain());
    // Roles are the one consumer of the reading (roles.test.ts); on tags they leave the decks as they were.
    const onTags = {
      ...CONFIG_BUNDLE,
      roles: {
        ...CONFIG_BUNDLE.roles,
        roles: CONFIG_BUNDLE.roles.roles.map(({ labels: _, ...r }) => r),
      },
    };
    for (const size of [60, 40, 20] as const) {
      const request = { size, colors: ['W' as const], settings: SETTINGS, id: 'x', createdAt: 'x' };
      const a = buildDeck(request, bigPool(), withFields, onTags);
      const b = buildDeck(request, bigPool(), without, onTags);
      expect(a.deck.cards, `size ${size}`).toEqual(b.deck.cards);
      expect(a.deck.basics).toEqual(b.deck.basics);
      expect(a.explanation).toEqual(b.explanation);
    }
  });
});
