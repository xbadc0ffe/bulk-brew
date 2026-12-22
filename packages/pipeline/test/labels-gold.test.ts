import { describe, expect, it } from 'vitest';
import type { EffectObject, EffectRecord } from '@bulk-brew/core';
import {
  alignSentences,
  alignText,
  compareLabels,
  compareSentence,
  compareWants,
  keywordLineDoes,
  labelsWantsSummary,
  recordDiffs,
  setSummary,
  subtypesOf,
  type CardLW,
  type GoldCard,
  type GoldRecord,
  type ReaderLabel,
  type ReaderWant,
  type Scored,
} from '../src/labels-gold.ts';

/** A hand-made reader record. */
function rec(partial: Partial<EffectRecord> & Pick<EffectRecord, 'verb'>): EffectRecord {
  return { text: '', start: 0, end: 0, ability: 0, sentence: 0, ...partial };
}

function obj(partial: Partial<EffectObject>): EffectObject {
  return { kind: 'creature', whose: 'any', select: 'target', limits: [], text: '', ...partial };
}

describe('recordDiffs', () => {
  it('matches when every stated field agrees, and ignores fields the gold leaves out', () => {
    const want: GoldRecord = { verb: 'draw', who: 'you', amount: 1 };
    expect(recordDiffs(want, rec({ verb: 'draw', who: 'you', amount: { value: 1 } }))).toEqual([]);
    expect(
      recordDiffs({ verb: 'destroy' }, rec({ verb: 'destroy', object: obj({ select: 'each' }) })),
    ).toEqual([]);
  });

  it('names each stated field that differs, objects by path', () => {
    const want: GoldRecord = {
      verb: 'pump',
      stats: '+1/+1',
      duration: 'end-of-turn',
      object: { kind: 'creature', select: 'target', whose: 'any' },
    };
    const got = rec({
      verb: 'pump',
      stats: '+1/+0',
      duration: { kind: 'while' },
      object: obj({ select: 'each' }),
    });
    expect(recordDiffs(want, got)).toEqual(['duration', 'stats', 'object.select']);
    expect(
      recordDiffs({ verb: 'tap', object: { select: 'target' } }, rec({ verb: 'tap' })),
    ).toEqual(['object']);
  });

  it('compares keywords and types as sets, case ignored', () => {
    expect(
      recordDiffs(
        { verb: 'grant-keyword', keywords: ['trample', 'haste'] },
        rec({ verb: 'grant-keyword', keywords: ['Haste', 'trample'] }),
      ),
    ).toEqual([]);
    expect(
      recordDiffs(
        { verb: 'exile', object: { types: ['artifact', 'enchantment'] } },
        rec({ verb: 'exile', object: obj({ kind: 'permanent', types: ['artifact'] }) }),
      ),
    ).toEqual(['object.types']);
  });

  it('reads a token’s count, stats, keywords and tapped flag when the record has none', () => {
    const token = {
      count: { value: 2 as const },
      power: '2',
      toughness: '3',
      types: ['creature'],
      subtypes: ['Minotaur'],
      keywords: ['haste'],
      tapped: true as const,
      text: '',
    };
    expect(
      recordDiffs(
        { verb: 'create-token', amount: 2, stats: '2/3', keywords: ['haste'], tapped: true },
        rec({ verb: 'create-token', token }),
      ),
    ).toEqual([]);
    expect(
      recordDiffs({ verb: 'create-token', amount: 3 }, rec({ verb: 'create-token', token })),
    ).toEqual(['amount']);
  });

  it('reads an attacking flag from the token or from the record', () => {
    const token = { count: { value: 1 as const }, types: ['creature'], subtypes: [], text: '' };
    expect(
      recordDiffs(
        { verb: 'create-token', attacking: true },
        rec({ verb: 'create-token', token: { ...token, attacking: true } }),
      ),
    ).toEqual([]);
    expect(
      recordDiffs({ verb: 'create-token', attacking: true }, rec({ verb: 'create-token', token })),
    ).toEqual(['attacking']);
    const put = { ...rec({ verb: 'put-onto-battlefield' }), attacking: true as const };
    expect(recordDiffs({ verb: 'put-onto-battlefield', attacking: true }, put)).toEqual([]);
    expect(
      recordDiffs(
        { verb: 'put-onto-battlefield', attacking: true },
        rec({ verb: 'put-onto-battlefield' }),
      ),
    ).toEqual(['attacking']);
  });

  it('reads "for-each" as an amount that counts something', () => {
    const each = obj({ kind: 'permanent', select: 'each' });
    expect(
      recordDiffs({ verb: 'draw', amount: 'for-each' }, rec({ verb: 'draw', amount: { each } })),
    ).toEqual([]);
    expect(
      recordDiffs(
        { verb: 'draw', amount: 'for-each' },
        rec({ verb: 'draw', amount: { value: 1 } }),
      ),
    ).toEqual(['amount']);
  });
});

describe('compareSentence', () => {
  const draw = rec({ verb: 'draw', who: 'you', amount: { value: 1 } });
  const want = { text: 'Draw a card.', effects: [{ verb: 'draw', who: 'you', amount: 1 }] };

  it('sorts a sentence into its outcome', () => {
    expect(compareSentence(want, { effects: [draw] }).outcome).toBe('match');
    expect(compareSentence(want, { effects: [], unread: 'draw N' }).outcome).toBe('unread');
    expect(compareSentence(want, undefined).outcome).toBe('missing');
    const nothing = { text: 'Otherwise, suspect it.', effects: null };
    expect(compareSentence(nothing, { effects: [draw] }).outcome).toBe('over-read');
    expect(compareSentence(nothing, { effects: [], unread: 'x' }).outcome).toBe('agreed-unread');
    expect(compareSentence(nothing, { effects: [] }).outcome).toBe('agreed-unread');
  });

  it('counts an extra or a missing record as wrong, and names the fields', () => {
    expect(compareSentence(want, { effects: [draw, draw] })).toEqual({
      outcome: 'wrong',
      fields: ['count'],
    });
    expect(compareSentence(want, { effects: [] })).toEqual({ outcome: 'wrong', fields: ['count'] });
    expect(compareSentence(want, { effects: [rec({ verb: 'draw', who: 'each-player' })] })).toEqual(
      { outcome: 'wrong', fields: ['amount', 'who'] },
    );
  });
});

describe('aligning sentences', () => {
  const names = [/(?<![\w'])Mad Dog(?![\w])/g];
  const self = /\b[Tt]his (?:creature)\b/g;

  it('reads the card’s names and self nouns as ~, case and spacing ignored', () => {
    expect(alignText('Mad Dog  gets +1/+1 .', names, self)).toBe('~ gets +1/+1.');
    expect(alignText('This creature gets +1/+1.', names, self)).toBe('~ gets +1/+1.');
  });

  it('aligns in card order, takes a written-out trigger, and joins a split sentence', () => {
    const reader = [
      { key: 'draw a card.' },
      { key: 'scry 2.' },
      { key: 'draw a card.' },
      { key: 'it becomes a 2/2 with "flying."' },
      { key: "it's still a land." },
    ];
    expect(
      alignSentences(
        [
          'draw a card.',
          'when ~ enters, scry 2.',
          'draw a card.',
          'it becomes a 2/2 with "flying." it\'s still a land.',
          'gain 3 life.',
        ],
        reader,
      ),
    ).toEqual([[0], [1], [2], [3, 4], undefined]);
  });
});

describe('comparing labels', () => {
  const label = (p: Partial<ReaderLabel> & Pick<ReaderLabel, 'label'>): ReaderLabel => ({
    ability: 0,
    repeatable: false,
    scope: 'one',
    side: 'opponents',
    ...p,
  });

  it('finds a label of the same name on the same ability, checking only stated attributes', () => {
    const r = compareLabels(
      [{ label: 'removal', ability: 0, side: 'opponents', kind: 'destroy' }],
      [],
      [label({ label: 'removal', kind: 'destroy', scope: 'several' })],
    );
    expect(r.expected.map((e) => e.outcome)).toEqual(['found']);
    expect(r.extra).toEqual([]);
  });

  it('tells a missing label from one with an attribute wrong, and pairs exact matches first', () => {
    const got = [
      label({ label: 'pump', side: 'yours', kind: 'keyword' }),
      label({ label: 'pump', side: 'yours', kind: 'stats' }),
      label({ label: 'removal', ability: 1, side: 'both' }),
    ];
    const r = compareLabels(
      [
        { label: 'pump', ability: 0, kind: 'stats' },
        { label: 'pump', ability: 0, kind: 'keyword' },
        { label: 'removal', ability: 1, side: 'opponents' },
        { label: 'tempo', ability: 0 },
      ],
      [],
      got,
    );
    expect(r.expected.map((e) => [e.outcome, e.fields])).toEqual([
      ['found', []],
      ['found', []],
      ['attribute', ['side']],
      ['missing', []],
    ]);
  });

  it('counts a notLabels label anywhere or on its ability as false, and others as extra', () => {
    const got = [
      label({ label: 'removal' }),
      label({ label: 'tempo', ability: 2 }),
      label({ label: 'mill' }),
    ];
    const r = compareLabels(
      [],
      [
        { label: 'removal', why: 'x' },
        { label: 'tempo', ability: 1, why: 'x' },
      ],
      got,
    );
    expect(r.falseLabels.map((f) => f.got.label)).toEqual(['removal']);
    expect(r.extra.map((g) => g.label)).toEqual(['tempo', 'mill']);
  });
});

describe('comparing wants', () => {
  const want = (p: Partial<ReaderWant>): ReaderWant => ({
    ability: 0,
    from: 'trigger',
    event: 'enters',
    strength: 'needs',
    ...p,
  });

  it('reads subtypes from limits and alternatives', () => {
    expect(
      subtypesOf(
        obj({
          limits: ['subtype:Goblin|Elf'],
          alts: [{ type: 'artifact', limits: ['subtype:Vehicle'] }],
        }),
      ),
    ).toEqual(['Goblin', 'Elf', 'Vehicle']);
  });

  it('matches on ability, place, event or state and strength, then checks stated fields', () => {
    const got = [
      want({ who: 'you', object: obj({ kind: 'creature', limits: ['subtype:Elf'] }) }),
      { ability: 0, from: 'cost', state: 'control', strength: 'needs', who: 'you' } as ReaderWant,
      want({ ability: 1, strength: 'bonus' }),
    ];
    const r = compareWants(
      [
        {
          ability: 0,
          from: 'trigger',
          event: 'enters',
          strength: 'needs',
          object: { subtypes: ['Elf'] },
        },
        { ability: 0, from: 'cost', state: 'control', strength: 'needs', self: true },
        { ability: 1, from: 'trigger', event: 'enters', strength: 'needs' },
      ],
      false,
      got,
    );
    expect(r.expected.map((e) => [e.outcome, e.fields])).toEqual([
      ['found', []],
      ['field', ['self']],
      ['missing', []],
    ]);
    expect(r.extra.length).toBe(1);
  });

  it('counts a want a noWants card does not meet itself as false, and leaves unread pieces apart', () => {
    const r = compareWants([], true, [
      want({ self: true }),
      want({ event: 'dies' }),
      want({ unread: 'x' }),
    ]);
    expect(r.falseWants.map((w) => w.event)).toEqual(['dies']);
    expect(r.unread.length).toBe(1);
    expect(r.extra.map((w) => w.self)).toEqual([true]);
  });

  it('summarises counts with no card name', () => {
    const card: GoldCard = { name: 'Secret Card', oracleId: 'x', abilities: [], noWants: true };
    const lw: CardLW[] = [
      {
        card,
        labels: compareLabels([{ label: 'removal', ability: 0 }], [], [label0('removal')]),
        wants: compareWants([], true, [want({ event: 'dies' })]),
        gotLabels: [],
        gotWants: [],
      },
    ];
    const text = labelsWantsSummary(lw).join('\n');
    expect(text).toContain('Expected labels 1: found 1');
    expect(text).toContain('False wants');
    expect(text).toContain('1, on 1 of 1 such cards');
    expect(text).not.toContain('Secret Card');
  });
});

function label0(name: string): ReaderLabel {
  return { label: name, ability: 0, repeatable: false, scope: 'one', side: 'opponents' };
}

describe('keyword lines in the sample', () => {
  const table = [
    { keyword: 'cycling', text: 'x' },
    { keyword: 'basic landcycling', text: 'x' },
    { keyword: 'flying' },
    { keyword: 'kicker' },
  ];

  it('takes a line whose keyword the table reads as an ability, by the longest entry', () => {
    expect(keywordLineDoes([{ text: 'Cycling {2}' }], table)).toBe(true);
    expect(keywordLineDoes([{ text: 'Basic landcycling {1}{G}' }], table)).toBe(true);
    expect(keywordLineDoes([{ text: 'Flying' }, { text: 'Cycling—Pay 2 life' }], table)).toBe(true);
  });

  it('leaves out a keyword the card simply has, one that stands for nothing, and an unknown one', () => {
    expect(keywordLineDoes([{ text: 'Flying' }, { text: 'Kicker {2}' }], table)).toBe(false);
    expect(keywordLineDoes([{ text: 'Cyclingfoo' }, { text: 'Landwalk' }], table)).toBe(false);
  });
});

describe('the summary of a set', () => {
  const card = (name: string): GoldCard => ({ name, oracleId: name, abilities: [] });
  const scored = (name: string, outcome: Scored['result']['outcome'], fields: string[] = []) => ({
    card: card(name),
    band: 'common',
    ability: 0,
    shape: 'spell',
    readerShape: 'static',
    sentence: { text: 'Draw a card.', effects: [{ verb: 'draw' }] },
    result: { outcome, fields },
  });
  const rows: Scored[] = [
    scored('Alpha Card', 'match'),
    scored('Beta Card', 'wrong', ['amount', 'who']),
    scored('Gamma Card', 'wrong', ['amount']),
    scored('Delta Card', 'unread'),
  ];
  const set = { title: 'A set', misses: 'misses.md' };

  it('counts outcomes, precision and fields', () => {
    const text = setSummary({ ...set, heldOut: false }, rows).join('\n');
    expect(text).toContain('Precision 33.3%. Cards whose every gold sentence agrees');
    expect(text).toContain('1 of 4 (25.0%)');
    expect(text).toMatch(/\| amount +\| 2 +\| Beta Card; Gamma Card \|/);
    expect(text).toContain('Alpha Card: spell vs static');
  });

  it('names no card for a held-out set', () => {
    const text = setSummary({ ...set, heldOut: true }, rows).join('\n');
    expect(text).toContain('Precision 33.3%.');
    expect(text).toMatch(/\| amount +\| 2 +\|/);
    expect(text).toContain("differs from the gold's (not part of the counts above): 4.");
    for (const r of rows) expect(text).not.toContain(r.card.name);
  });
});
