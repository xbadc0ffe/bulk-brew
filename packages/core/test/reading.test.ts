// The labeller's reading as the data pack carries it (reading.ts): the compact
// form round-trips every field it keeps, on real cards and on made-up records
// that set every letter; packs with and without it read the same.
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
import { cardWants, type CardWant } from '../src/labeller/wants.ts';
import { CardIndex, parsePack } from '../src/pack.ts';
import {
  cardLabelsOf,
  cardReadWhole,
  cardWantsOf,
  COST_CODES,
  encodeLabel,
  encodeReading,
  encodeWant,
  LABEL_FLAGS,
  WANT_FLAGS,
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

function readingOf(card: CardRecord): CardRecord {
  const e = cardEffects(card, GRAMMAR);
  return {
    ...card,
    ...encodeReading(cardLabels(e, RULES, card), cardWants(card, e, GRAMMAR), fullyRead(e)),
  };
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
  return out;
}

/** What a consumer should get back for a read want. */
function expectedWant(w: CardWant): ReadWant {
  const out: ReadWant = {
    ability: w.ability,
    from: w.from,
    atMost: w.atMost === true,
    strength: w.strength,
    self: w.self === true,
    opponents: w.opponents === true,
  };
  if (w.event) out.event = w.event;
  if (w.state) out.state = w.state;
  if (w.object) {
    const o = w.object;
    out.object = { kind: o.kind, whose: o.whose };
    if (o.types?.length) out.object.types = o.types;
    const subtypes = [
      ...new Set(
        [...o.limits, ...(o.alts ?? []).flatMap((x) => x.limits)]
          .filter((x) => x.startsWith('subtype:'))
          .map((x) => x.slice('subtype:'.length)),
      ),
    ];
    if (subtypes.length) out.object.subtypes = subtypes;
  }
  if (w.who) out.who = w.who;
  if (w.threshold !== undefined) out.threshold = w.threshold;
  if (w.counter) out.counter = w.counter;
  return out;
}

const REAL = [
  ...new Map(
    [...Object.values(LABEL_CARD), ...Object.values(WANT_CARD)].map((c) => [c.id, c]),
  ).values(),
];

describe('the compact reading', () => {
  it('round-trips every kept field of every label and read want on the real fixture cards', () => {
    let labels = 0;
    let wants = 0;
    for (const card of REAL) {
      const e = cardEffects(card, GRAMMAR);
      const ls = cardLabels(e, RULES, card);
      const ws = cardWants(card, e, GRAMMAR);
      // Through JSON, as the pack ships it.
      const shipped = JSON.parse(JSON.stringify(readingOf(card))) as CardRecord;
      expect(cardLabelsOf(shipped), card.name).toEqual(ls.map(expectedLabel));
      expect(cardWantsOf(shipped), card.name).toEqual(
        ws.filter((w) => w.unread === undefined).map(expectedWant),
      );
      expect(cardReadWhole(shipped), card.name).toEqual({
        effects: fullyRead(e),
        wants: ws.every((w) => w.unread === undefined),
      });
      labels += ls.length;
      wants += ws.length;
    }
    // The fixtures are a real sample, not a handful.
    expect(labels).toBeGreaterThan(150);
    expect(wants).toBeGreaterThan(150);
  });

  it('writes Murder and Archmage Emeritus as their text says', () => {
    // "Destroy target creature." at instant speed: removal of one opposing creature, once.
    expect(readingOf(LABEL_CARD['Murder']!).labels).toEqual([
      { l: 'removal', k: 'destroy', o: ['creature'], f: 'Io' },
    ]);
    expect(cardLabelsOf(readingOf(LABEL_CARD['Murder']!))).toEqual([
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
    const archmage = readingOf(WANT_CARD['Archmage Emeritus']!);
    expect(archmage.labels).toEqual([{ l: 'card-advantage', k: 'draw', n: 1, f: 'r' }]);
    expect(archmage.wants).toEqual([
      { e: 'cast', o: 'spell', t: ['instant', 'sorcery'] },
      { e: 'copy', o: 'spell', t: ['instant', 'sorcery'] },
    ]);
    expect(cardWantsOf(archmage)[0]).toEqual({
      ability: 0,
      from: 'trigger',
      event: 'cast',
      object: { kind: 'spell', whose: 'yours', types: ['instant', 'sorcery'] },
      who: 'you',
      atMost: false,
      strength: 'needs',
      self: false,
      opponents: false,
    });
    expect(archmage.unread).toBeUndefined();
  });

  it('round-trips every letter on made-up records', () => {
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
    };
    const all: CardLabel = { ...label, speed: 'instant', scope: 'all', side: 'opponents' };
    for (const l of [label, all])
      expect(cardLabelsOf({ labels: [encodeLabel(l)] })).toEqual([expectedLabel(l)]);
    expect(encodeLabel(label).f).toBe('rSmbvcp');
    // Keys added later keep the old ones' meanings: an older reader ignores them.
    expect(encodeLabel(label)).toMatchObject({
      c: 4,
      d: ['combat'],
      w: ['trample', 'flying'],
      e: 1,
      a: 2,
    });

    const object = {
      kind: 'permanent',
      types: ['creature', 'land'],
      whose: 'opponent' as const,
      select: 'chosen' as const,
      limits: ['subtype:Elf', 'another'],
      alts: [{ type: 'land', limits: ['subtype:Forest', 'subtype:Elf'] }],
      text: '',
    };
    const base = { text: '', start: 0, end: 0, ability: 3 };
    const wants: CardWant[] = [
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
        opponents: true,
      },
      {
        ...base,
        from: 'cost',
        event: 'sacrifice',
        object: { ...object, whose: 'any' },
        who: 'any',
        strength: 'bonus',
        counter: '+1/+1',
      },
      { ...base, from: 'effect', state: 'graveyard', threshold: 'each', strength: 'drawback' },
      { ...base, from: 'trigger', event: 'dies', who: 'you', strength: 'needs' },
    ];
    for (const w of wants)
      expect(cardWantsOf({ wants: [encodeWant(w)!] })).toEqual([expectedWant(w)]);
    expect(encodeWant(wants[0]!)).toEqual({
      s: 'control',
      o: 'permanent',
      t: ['creature', 'land'],
      b: ['Elf', 'Forest'],
      f: 'CsoOmxv',
      n: 3,
      a: 3,
    });
    expect(encodeWant(wants[2]!)!.f).toBe('Edn');
    expect(encodeWant({ ...base, from: 'trigger', strength: 'needs', unread: 'when N' })).toBe(
      undefined,
    );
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
    expect(cardLabelsOf({ labels: [{ l: 'ramp', f: 'rZ', p: 'tQ' }] })).toEqual([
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
    expect(encodeReading([], [], true)).toEqual({});
    expect(encodeReading([], [], false)).toEqual({ unread: 1 });
    const unreadWant: CardWant = {
      text: '',
      start: 0,
      end: 0,
      ability: 0,
      from: 'trigger',
      strength: 'needs',
      unread: 'when N',
    };
    expect(encodeReading([], [unreadWant], true)).toEqual({ unread: 2 });
    expect(encodeReading([], [unreadWant], false)).toEqual({ unread: 3 });
    expect(cardReadWhole({ unread: 3 })).toEqual({ effects: false, wants: false });
    expect(cardReadWhole({})).toEqual({ effects: true, wants: true });
    expect(cardLabelsOf({})).toEqual([]);
    expect(cardWantsOf({})).toEqual([]);
  });
});

describe('packs with and without the reading', () => {
  const labelled: DataPack = {
    ...BUILD_PACK,
    schema: 2,
    labeller: { grammar: '4', labels: '1', wants: '1' },
    cards: BUILD_PACK.cards.map(readingOf),
  };
  const plain: DataPack = { ...BUILD_PACK, schema: 2 };

  it('parsePack takes both', () => {
    const a = parsePack(JSON.stringify(labelled));
    const b = parsePack(JSON.stringify(plain));
    expect(a.labeller).toEqual({ grammar: '4', labels: '1', wants: '1' });
    expect(b.labeller).toBeUndefined();
    expect(a.cards.some((c) => c.labels)).toBe(true);
    expect(b.cards.some((c) => c.labels || c.wants || c.unread)).toBe(false);
  });

  it('builds the same decks from either when no role reads labels, so the fields alone change nothing', () => {
    const withFields = new CardIndex(parsePack(JSON.stringify(labelled)));
    const without = new CardIndex(parsePack(JSON.stringify(plain)));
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
