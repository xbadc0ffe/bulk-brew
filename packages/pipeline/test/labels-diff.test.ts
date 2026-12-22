import { describe, expect, it } from 'vitest';
import type { CardEffects, EffectObject, EffectRecord, SentenceEffects } from '@bulk-brew/core';
import {
  compareSnapshots,
  diffReport,
  effectLines,
  sentenceKinds,
  type CardReading,
  type Snapshot,
} from '../src/labels-diff.ts';

/** A hand-made reader record. */
function rec(partial: Partial<EffectRecord> & Pick<EffectRecord, 'verb'>): EffectRecord {
  return { text: '', start: 0, end: 0, ability: 0, sentence: 0, ...partial };
}

function obj(partial: Partial<EffectObject>): EffectObject {
  return { kind: 'creature', whose: 'any', select: 'target', limits: [], text: '', ...partial };
}

function sentence(effects: EffectRecord[], unread?: string): SentenceEffects {
  return { text: '', start: 0, end: 0, normalized: '', effects, ...(unread ? { unread } : {}) };
}

function snap(cards: Record<string, [string, string[]]>, hashes: Record<string, string> = {}) {
  const out: Snapshot = { format: 1, pack: 'p', grammar: '1', cards: {} };
  for (const [id, [name, lines]] of Object.entries(cards))
    out.cards[id] = { name, lines, hash: hashes[id] ?? lines.join('|') } satisfies CardReading;
  return out;
}

const DRAW = 'draw who=you amount=1';
const PUMP = 'pump object=target.any.creature stats=+2/+2 duration=end-of-turn';

describe('effectLines', () => {
  it('writes one line per sentence, quoting values with spaces and nesting granted abilities', () => {
    const e: CardEffects = {
      text: '',
      abilities: [
        {
          face: 0,
          shape: 'spell',
          text: '',
          start: 0,
          end: 0,
          sentences: [
            sentence([
              rec({ verb: 'draw', who: 'you', amount: { value: 2 }, optional: true }),
              rec({
                verb: 'damage',
                object: obj({ kind: 'any', limits: ['another'], count: { value: 2 }, upTo: true }),
                amount: { text: 'that many ; or more' },
              }),
            ]),
            sentence([], 'Do N things.'),
            sentence([
              rec({
                verb: 'grant-ability',
                object: obj({ select: 'each', whose: 'yours' }),
                granted: [
                  {
                    shape: 'activated',
                    text: '',
                    start: 0,
                    end: 0,
                    sentences: [sentence([rec({ verb: 'draw', who: 'you' })]), sentence([])],
                  },
                ],
              }),
            ]),
          ],
        },
      ],
    };
    const lines = effectLines(e);
    expect(lines).toEqual([
      '0.0 draw who=you amount=2 optional ; damage object=target.any.any{another}x<=2 amount="that many ; or more"',
      '0.1 unread: Do N things.',
      '0.2 grant-ability object=each.yours.creature granted=[activated: draw who=you / -]',
    ]);
    // The parser splits records only outside quotes and brackets: the " ; " in
    // the quoted amount is no record break.
    const changed = lines[0]!.replace('amount=2 ', 'amount=3 ').replace(' ; or more', '');
    expect(sentenceKinds(lines[0]!.slice(4), changed.slice(4))).toEqual(['field:amount']);
    expect(sentenceKinds(lines[2]!.slice(4), lines[2]!.slice(4).replace('/ -', '/ draw'))).toEqual([
      'field:granted',
    ]);
  });
});

describe('sentenceKinds', () => {
  it('names a read flip, an unread shape change, a record count, a verb, and each field', () => {
    expect(sentenceKinds(DRAW, DRAW)).toEqual([]);
    expect(sentenceKinds(DRAW, 'unread: Draw a card.')).toEqual(['read-to-unread']);
    expect(sentenceKinds('unread: Draw a card.', DRAW)).toEqual(['unread-to-read']);
    expect(sentenceKinds('unread: A.', 'unread: B.')).toEqual(['unread-shape']);
    expect(sentenceKinds(DRAW, `${DRAW} ; ${PUMP}`)).toEqual(['records']);
    expect(sentenceKinds(PUMP, PUMP.replace('pump', 'shrink'))).toEqual(['verb']);
    expect(
      sentenceKinds(
        PUMP,
        'pump object=target.yours.creature stats=+2/+2 duration=end-of-turn optional',
      ),
    ).toEqual(['field:object', 'field:optional']);
  });
});

describe('compareSnapshots', () => {
  const before = snap(
    {
      a: ['Same', ['0.0 ' + DRAW]],
      b: ['Broke', ['0.0 ' + DRAW, '1.0 ' + PUMP]],
      c: ['Fixed', ['0.0 unread: Draw N cards.']],
      d: ['Verb', ['0.0 ' + PUMP]],
      e: ['Added sentence', ['0.0 ' + DRAW]],
      f: ['Hidden', ['0.0 ' + DRAW]],
      g: ['Gone', []],
      h: ['Verb two', ['0.0 ' + PUMP, '0.1 ' + DRAW]],
    },
    { f: 'old' },
  );
  const after = snap(
    {
      a: ['Same', ['0.0 ' + DRAW]],
      b: ['Broke', ['0.0 ' + DRAW, '1.0 unread: TYPE gets +N/+N.']],
      c: ['Fixed', ['0.0 draw who=you amount=X']],
      d: ['Verb', ['0.0 ' + PUMP.replace('pump', 'shrink')]],
      e: ['Added sentence', ['0.0 ' + DRAW, '0.1 ' + DRAW]],
      f: ['Hidden', ['0.0 ' + DRAW]],
      h: ['Verb two', ['0.0 ' + PUMP.replace('pump', 'shrink'), '0.1 draw who=you amount=2']],
      i: ['New', []],
    },
    { f: 'new' },
  );
  const d = compareSnapshots(before, after);

  it('counts cards and sentences by how they changed', () => {
    expect(d.unchanged).toBe(1);
    expect(d.changed.map((c) => c.id)).toEqual(['b', 'c', 'd', 'e', 'f', 'h']);
    expect(d.newlyFullyRead).toBe(1);
    expect(d.newlyUnread).toBe(1);
    expect(d.readToUnread).toBe(1);
    expect(d.unreadToRead).toBe(1);
    expect(d.added).toEqual(['i']);
    expect(d.removed).toEqual(['g']);
  });

  it('groups cards by kind, largest first, and puts a card in each kind it shows', () => {
    expect(d.groups.map((g) => [g.kind, g.cards.map((c) => c.id)])).toEqual([
      ['verb', ['d', 'h']],
      ['read-to-unread', ['b']],
      ['unread-to-read', ['c']],
      ['sentences', ['e']],
      ['hidden', ['f']],
      ['field:amount', ['h']],
    ]);
    const h = d.changed.find((c) => c.id === 'h')!;
    expect(h.kinds).toEqual(['field:amount', 'verb']);
    expect(h.sentences.map((s) => [s.key, s.kinds])).toEqual([
      ['0.0', ['verb']],
      ['0.1', ['field:amount']],
    ]);
    expect(d.changed.find((c) => c.id === 'e')!.sentences).toEqual([
      { key: '0.1', after: DRAW, kinds: ['sentences'] },
    ]);
  });

  it('reports no change for identical snapshots, the same way twice', () => {
    const same = compareSnapshots(before, before);
    expect(same.changed).toEqual([]);
    expect(same.unchanged).toBe(8);
    const r = diffReport('base', before, before, same, () => new Map());
    expect(r).toContain('No card changed.');
    expect(diffReport('base', before, before, same, () => new Map())).toBe(r);
  });

  it('shows at most 30 examples a kind, with the sentence text and both readings', () => {
    const many: Record<string, [string, string[]]> = {};
    const moved: Record<string, [string, string[]]> = {};
    for (let i = 0; i < 32; i++) {
      const id = `id${String(i).padStart(2, '0')}`;
      many[id] = [`Card ${i}`, ['0.0 ' + PUMP]];
      moved[id] = [`Card ${i}`, ['0.0 ' + PUMP.replace('pump', 'shrink')]];
    }
    const b = snap(many);
    const a = snap(moved);
    const r = diffReport('base', b, a, compareSnapshots(b, a), () => new Map([['0.0', 'Pump.']]));
    expect(r).toContain('## Verb changed (32 cards)');
    expect(r).toContain(`  - 0.0: Pump.\n    - before: \`${PUMP}\``);
    expect(r).toContain('- Card 29 (`id29`)');
    expect(r).not.toContain('- Card 30 (`id30`)');
    expect(r).toContain('- and 2 more');
  });
});
