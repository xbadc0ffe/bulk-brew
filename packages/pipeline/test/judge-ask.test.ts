import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CardRecord } from '@bulk-brew/core';
import {
  hiddenNames,
  openingHands,
  shortNames,
  showDeck,
  SHOWN,
  viewFor,
  type CardSource,
  type JudgeDeck,
} from '../src/judge/ask-deck.ts';
import { likeness } from '../src/judge/ask-jobs.ts';
import { shelfFrom, type Scout } from '../src/judge/ask-shelf.ts';
import { examPath } from '../src/judge/ask-files.ts';
import {
  cloneQuestions,
  commanderQuestions,
  criticQuestions,
  expensiveCopy,
  gradeQuestions,
  notesOf,
  pairQuestions,
  type ExamPair,
  type JobContext,
} from '../src/judge/ask-jobs.ts';
import {
  childEnv,
  claudeArgs,
  jsonIn,
  readAnswers,
  readResult,
  runQuestions,
  type Answer,
  type AskModel,
  type Question,
} from '../src/judge/ask-model.ts';
import {
  compareRuns,
  gradeOf,
  interval,
  pickedSide,
  points,
  scorePairs,
  verdicts,
} from '../src/judge/ask-score.ts';

const card = (c: Partial<CardRecord> & { name: string; typeLine: string }): CardRecord => ({
  id: c.name.toLowerCase().replace(/\W+/g, '-'),
  layout: 'normal',
  mv: 0,
  text: '',
  colors: [],
  identity: [],
  keywords: [],
  types: [],
  tags: [],
  img: '',
  ...c,
});

const CARDS = [
  card({
    name: 'Forest',
    typeLine: 'Basic Land — Forest',
    produces: ['G'],
    text: '({T}: Add {G}.)',
  }),
  card({ name: 'Mountain', typeLine: 'Basic Land — Mountain', produces: ['R'] }),
  card({
    name: 'Bear',
    typeLine: 'Creature — Bear',
    manaCost: '{1}{G}',
    mv: 2,
    colors: ['G'],
    power: '2',
    toughness: '2',
    rarity: 'common',
  }),
  card({
    name: 'Mira, the Quiet Storm',
    typeLine: 'Legendary Creature — Elf Druid',
    manaCost: '{2}{G}',
    mv: 3,
    colors: ['G'],
    identity: ['G'],
    power: '3',
    toughness: '3',
    text: 'Whenever Mira attacks, draw a card.\nStorm Song — Search your library for a card named Bright Lantern.',
  }),
  card({
    name: 'Red Bolt',
    typeLine: 'Instant',
    manaCost: '{R}',
    mv: 1,
    colors: ['R'],
    text: 'Red Bolt deals 3 damage to any target.',
    rarity: 'common',
  }),
  card({
    name: 'Elder Wyrm',
    typeLine: 'Creature — Dragon',
    manaCost: '{5}{G}',
    mv: 6,
    colors: ['G'],
    identity: ['G'],
    rarity: 'rare',
  }),
  card({
    name: 'Vast Hydra',
    typeLine: 'Creature — Hydra',
    manaCost: '{4}{G}',
    mv: 5,
    colors: ['G'],
    identity: ['G'],
    rarity: 'mythic',
  }),
  ...['Ada', 'Bo', 'Cy', 'Di', 'Ed'].map((n) =>
    card({ name: `${n} Leader`, typeLine: 'Legendary Creature — Elf', mv: 3, identity: ['G'] }),
  ),
];
const byId = new Map(CARDS.map((c) => [c.id, c]));
const source: CardSource = {
  get: (id) => byId.get(id),
  find: (name) => CARDS.find((c) => c.name === name),
};
const deck = (list: [string, number][], commander?: string[]): JudgeDeck => ({
  cards: list.map(([id, count]) => ({ id, name: byId.get(id)!.name, count })),
  ...(commander ? { commander } : {}),
});
const GREEN = deck([
  ['forest', 5],
  ['bear', 3],
  ['mira-the-quiet-storm', 1],
]);
const RED = deck([
  ['mountain', 5],
  ['red-bolt', 4],
]);
const PAIR: ExamPair = { id: 'p1', kind: 'wide', size: 40, a: GREEN, b: RED };
const ctx: JobContext = { source, flavor: new Set(['Storm Song']), effort: 'low' };

describe('showing a deck', () => {
  it('counts lands, curve, and color sources, and prints every card', () => {
    const text = showDeck(GREEN, source);
    expect(text).toContain('9 cards: 5 lands, 4 creatures, 0 other spells.');
    expect(text).toContain('Spells by mana value: 2: 3, 3: 1. Average 2.3.');
    expect(text).toContain('Colors: green 4 spells, 5 lands make it.');
    expect(text).toContain('3x Bear | {1}{G} Creature — Bear 2/2');
    expect(text).toContain('Whenever Mira attacks, draw a card.');
  });

  it('shows a commander once, whether or not the list holds it', () => {
    const id = 'mira-the-quiet-storm';
    const inside = showDeck({ ...GREEN, commander: [id] }, source);
    const outside = showDeck(
      deck(
        [
          ['forest', 5],
          ['bear', 3],
        ],
        [id],
      ),
      source,
    );
    expect(inside).toBe(outside);
    expect(inside.match(/Mira, the Quiet Storm/g)).toHaveLength(1);
    expect(showDeck({ ...GREEN, commander: [id] }, source, { hideCommander: true })).not.toContain(
      'Mira',
    );
  });

  it('refuses a card the pack lacks', () => {
    expect(() => showDeck({ cards: [{ id: 'x', name: 'No Such', count: 1 }] }, source)).toThrow(
      'No Such',
    );
  });

  it('hides names everywhere, short names and named cards included', () => {
    const text = showDeck(GREEN, source, {
      view: viewFor([GREEN, RED], source, true, 's', ctx.flavor),
    });
    expect(text).not.toMatch(/Mira|Quiet|Storm|Bright Lantern|x Bear \|/);
    expect(text).toContain('Whenever this card attacks');
    expect(text).toContain('Creature — Bear');
    expect(text).toContain('a card named [name hidden]');
    expect(text).toContain('5x Forest');
  });

  it('gives a card in both decks one stand-in', () => {
    const view = hiddenNames([byId.get('bear')!, byId.get('red-bolt')!, byId.get('bear')!], 's');
    expect(view.name(byId.get('bear')!)).toMatch(/^Card [12]$/);
    expect(view.text(byId.get('red-bolt')!, 'Red Bolt deals 3 damage.')).toBe(
      'this card deals 3 damage.',
    );
  });

  it('keeps creature types out of the short names', () => {
    expect(shortNames('Goblin King', 'Legendary Creature — Goblin')).toEqual(['King']);
    expect(shortNames('Aang, the Last Airbender', 'Legendary Creature — Human')).toContain('Aang');
  });

  it('deals the same hands for the same seed', () => {
    const hands = openingHands(GREEN, source, SHOWN, 'x', 2, 2);
    expect(hands).toEqual(openingHands(GREEN, source, SHOWN, 'x', 2, 2));
    expect(hands.map((h) => h.hand.length)).toEqual([7, 7]);
    expect(hands[0]!.draws).toHaveLength(2);
  });
});

describe('questions', () => {
  it('asks every pair in both orders, with the pair id kept from the model', () => {
    const [ab, ba] = pairQuestions([PAIR], ctx, { shape: 'plain', names: 'shown' });
    expect(ab!.user.indexOf('Bear')).toBeLessThan(ab!.user.indexOf('Red Bolt'));
    expect(ba!.user.indexOf('Bear')).toBeGreaterThan(ba!.user.indexOf('Red Bolt'));
    expect(ab!.system).toBe(ba!.system);
    expect(ab!.system + ab!.user).not.toMatch(/p1|wide/);
  });

  it('hides names in every second pair with --names half', () => {
    const qs = pairQuestions([PAIR, { ...PAIR, id: 'p2' }], ctx, { shape: 'plain', names: 'half' });
    expect(qs.map((q) => q.about.hidden)).toEqual([false, false, true, true]);
  });

  it('puts each deck’s notes under that deck in both orders', () => {
    const answers = ['a', 'b'].map(
      (side) =>
        ({
          about: { ask: 'critic', critic: 'prosecutor', pair: 'p1', side },
          answer: { findings: [{ finding: `weak ${side}`, cards: [], cost: 'high' }] },
        }) as unknown as Answer,
    );
    const [ab, ba] = pairQuestions([PAIR], ctx, {
      shape: 'plain',
      names: 'shown',
      notes: notesOf(answers),
    });
    expect(ab!.user.indexOf('weak a')).toBeLessThan(ab!.user.indexOf('# Deck B'));
    expect(ba!.user.indexOf('weak a')).toBeGreaterThan(ba!.user.indexOf('# Deck B'));
    expect(() =>
      pairQuestions([PAIR], ctx, { shape: 'plain', names: 'shown', notes: new Map() }),
    ).toThrow('no critics');
  });

  it('shows a critic one deck only', () => {
    const qs = criticQuestions([PAIR], ctx, 'shown');
    expect(qs).toHaveLength(6);
    for (const q of qs.filter((x) => x.about.side === 'a'))
      expect(q.user).not.toContain('Red Bolt');
    expect(qs.filter((q) => q.user.includes('Opening hand'))).toHaveLength(2);
  });

  it('grades a deck alone, with a neighbor only in the neighbor test', () => {
    const qs = gradeQuestions(
      [{ id: 'd', deck: GREEN, neighbors: [{ name: 'weak', deck: RED }] }],
      40,
      [RED, GREEN],
      ctx,
      2,
    );
    expect(qs.map((q) => q.id)).toEqual(['d-r1', 'd-r2', 'd-weak']);
    expect(qs[0]!.user).toBe(qs[1]!.user);
    expect(qs[0]!.user).not.toContain('Another new deck');
    expect(qs[2]!.user).toContain('Another new deck');
  });

  it('shows the same cards twice in the clone test', () => {
    const [q] = cloneQuestions([{ id: 'd', deck: GREEN }], 40, ctx, 'plain');
    const [a, b] = q!.user.split('# Deck B');
    const lines = (s: string) =>
      s
        .split('\n')
        .filter((l) => /^\dx /.test(l))
        .sort();
    expect(lines(a!)).toEqual(lines(b!));
  });

  it('swaps the cheapest spells for costly rares in the trap', () => {
    const trap = expensiveCopy(GREEN, source, CARDS, 2, 's');
    const count = (id: string) => trap.cards.find((c) => c.id === id)?.count ?? 0;
    expect([count('bear'), count('elder-wyrm'), count('vast-hydra'), count('forest')]).toEqual([
      1, 1, 1, 5,
    ]);
    expect(GREEN.cards.find((c) => c.id === 'bear')!.count).toBe(3);
  });

  it('leaves out a deck whose colors have too few commanders', () => {
    const lone = { id: 'd', deck: deck([['forest', 5]], ['ada-leader']) };
    expect(commanderQuestions([lone], CARDS.slice(0, 3), ctx)).toEqual([]);
  });

  it('asks for the commander among five without showing which', () => {
    const [q] = commanderQuestions(
      [
        {
          id: 'd',
          deck: deck(
            [
              ['forest', 5],
              ['bear', 3],
            ],
            ['ada-leader'],
          ),
        },
      ],
      CARDS,
      ctx,
    );
    const right = Number(q!.about.right);
    expect(q!.user).toContain(`${right}. Ada Leader`);
    expect(q!.user.split('# The commanders')[0]).not.toContain('Leader');
  });
});

describe('rivals and the shelf', () => {
  it('counts a rare shared type or tag for more than a common one', () => {
    const c = (name: string, type: string, tags: string[]) =>
      card({ name, typeLine: `Legendary Creature — ${type}`, tags });
    const pool = [
      c('One', 'Elf', ['ramp', 'proliferate']),
      c('Two', 'Goblin', ['ramp']),
      c('Three', 'Goblin', ['ramp', 'proliferate']),
      c('Four', 'Elf', ['ramp']),
      c('Five', 'Goblin', ['ramp']),
    ];
    const alike = likeness(pool);
    expect(alike(pool[0]!, pool[2]!)).toBeGreaterThan(alike(pool[0]!, pool[1]!));
    expect(alike(pool[0]!, pool[3]!)).toBeGreaterThan(alike(pool[0]!, pool[1]!));
  });

  it('puts a loser at the low end and a winner at the top, whatever else the judge says', () => {
    const index = { pack: { cards: CARDS }, ...source } as unknown as Parameters<
      typeof shelfFrom
    >[2];
    const scout = (id: string, group: 'strong' | 'weak', known = true): Scout => ({
      id,
      group,
      known,
      deck: GREEN,
    });
    const list = [
      scout('w1', 'weak'),
      scout('w2', 'weak'),
      scout('s1', 'strong'),
      scout('s2', 'strong'),
      scout('s3', 'strong'),
    ];
    const wins = new Map([
      ['w1', 40],
      ['w2', 90],
      ['s1', 20],
      ['s2', 62],
      ['s3', 80],
    ]);
    const ends = (scouts: Scout[]) =>
      shelfFrom(scouts, wins, index)
        .slice(2)
        .map((d) => d.from);
    expect(ends(list)).toEqual(['w1', 's2', 's3']);
    // Nothing known of the groups: the ends come from all of them.
    const [first, , last] = ends(list.map((s) => ({ ...s, known: false })));
    expect([first, last]).toEqual(['s1', 'w2']);
  });
});

describe('the runner', () => {
  let dir: string;
  beforeEach(() => (dir = mkdtempSync(path.join(tmpdir(), 'judge-test-'))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const usage = { tokensIn: 10, cached: 0, tokensOut: 5, thinking: 0, ms: 100 };
  const q = (id: string, user = id): Question => ({
    id,
    system: 's',
    user,
    effort: 'low',
    about: { id },
  });
  const list = ['q1', 'q2', 'q3', 'q4'].map((id) => q(id));
  const ok: AskModel = () =>
    Promise.resolve({ kind: 'ok', text: 'Here: {"pick":"A"}', model: 'm', usage });

  it('stops at the cap and a rerun asks only the rest', async () => {
    const first = await runQuestions(list, { dir, ask: ok, cap: 3, atOnce: 1 });
    expect(first).toMatchObject({ asked: 3, left: 1, stopped: 'cap' });
    const asked: string[] = [];
    const again = await runQuestions(list, {
      dir,
      ask: (x) => (asked.push(x.id), ok(x)),
      cap: 10,
      atOnce: 2,
    });
    expect(asked).toEqual(['q4']);
    expect(again).toMatchObject({ kept: 3, left: 0 });
    expect(readAnswers(dir).map((a) => a.answer)).toEqual(Array(4).fill({ pick: 'A' }));
  });

  it('never goes over the cap with several calls at once', async () => {
    const r = await runQuestions(list, { dir, ask: ok, cap: 2, atOnce: 4 });
    expect(r.asked).toBe(2);
    expect(readdirSync(dir)).toHaveLength(2);
  });

  it('stops at a usage limit and keeps nothing for the failed call', async () => {
    let n = 0;
    const ask: AskModel = (x) =>
      ++n === 2 ? Promise.resolve({ kind: 'limit', message: 'usage limit reached' }) : ok(x);
    const r = await runQuestions(list, { dir, ask, cap: 10, atOnce: 1 });
    expect(r).toMatchObject({ asked: 2, failed: 1, left: 3, stopped: 'limit' });
    expect(readdirSync(dir)).toEqual(['q1.json']);
  });

  it('refuses to mix answers to two versions of a question', async () => {
    await runQuestions([q('q1')], { dir, ask: ok, cap: 1, atOnce: 1 });
    await expect(
      runQuestions([q('q1', 'new')], { dir, ask: ok, cap: 1, atOnce: 1 }),
    ).rejects.toThrow('another question');
  });

  it('gives the model no tools, settings, or session, and the child none of the parent’s', () => {
    const args = claudeArgs({ system: 'sys', effort: 'low' });
    expect(args[args.indexOf('--tools') + 1]).toBe('');
    expect(args[args.indexOf('--setting-sources') + 1]).toBe('');
    for (const f of ['--safe-mode', '--strict-mcp-config', '--no-session-persistence'])
      expect(args).toContain(f);
    expect(args).not.toContain('--bare');
    expect(
      childEnv({ PATH: 'p', CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'x', HOME: 'h' }),
    ).toEqual({
      PATH: 'p',
      HOME: 'h',
    });
  });

  it('reads tokens, errors, and limits from the command’s output', () => {
    const good = JSON.stringify({
      subtype: 'success',
      result: 'hi',
      duration_ms: 5,
      usage: {
        input_tokens: 1,
        cache_creation_input_tokens: 2,
        cache_read_input_tokens: 3,
        output_tokens: 4,
      },
      modelUsage: { m: {} },
    });
    expect(readResult(good, '')).toMatchObject({
      kind: 'ok',
      model: 'm',
      usage: { tokensIn: 6, cached: 3, tokensOut: 4 },
    });
    expect(readResult('', "You've hit your limit").kind).toBe('limit');
    expect(readResult('', 'boom').kind).toBe('error');
    expect(
      readResult(JSON.stringify({ is_error: true, api_error_status: 429, result: 'x' }), '').kind,
    ).toBe('limit');
  });

  it('finds the answer inside words and code fences', () => {
    expect(jsonIn('Sure {not json}\n```json\n{"a": {"b": 1}}\n```')).toEqual({ a: { b: 1 } });
    expect(jsonIn('none')).toBeUndefined();
  });
});

describe('scoring', () => {
  const said = (pair: string, order: string, pick: string, confidence = 60) =>
    ({ about: { pair, order, size: 40 }, answer: { pick, confidence } }) as unknown as Answer;

  it('reads the letter by the order shown', () => {
    expect(pickedSide(said('p', 'ab', 'A'))).toBe('a');
    expect(pickedSide(said('p', 'ba', 'A'))).toBe('b');
    expect(pickedSide(said('p', 'ba', 'C'))).toBeUndefined();
  });

  it('counts a pick that changes with the order as half right', () => {
    const list = verdicts([
      said('p1', 'ab', 'A'),
      said('p1', 'ba', 'B'),
      said('p2', 'ab', 'A', 80),
      said('p2', 'ba', 'A', 55),
    ]);
    expect(points(list[0]!, 'a')).toBe(1);
    expect(points(list[1]!, 'a')).toBe(0.5);
    expect(scorePairs(list, { p1: { better: 'a' }, p2: { better: 'a' } })).toEqual({
      n: 2,
      right: 1.5,
      both: 2,
      same: 1,
      byConfidence: 2,
    });
  });

  it('sets two runs side by side on the pairs and orders both hold', () => {
    const x = verdicts([said('p1', 'ab', 'A'), said('p2', 'ab', 'A'), said('p2', 'ba', 'A')]);
    const y = verdicts([said('p1', 'ab', 'B'), said('p2', 'ab', 'A')]);
    expect(compareRuns(x, y, { p1: { better: 'a' }, p2: { better: 'b' } })).toEqual({
      both: 0,
      first: 1,
      second: 0,
      neither: 1,
      samePick: 1,
    });
  });

  it('gives Wilson intervals', () => {
    const [lo, hi] = interval(70, 100);
    expect(lo).toBeCloseTo(0.604, 2);
    expect(hi).toBeCloseTo(0.781, 2);
  });

  it('grades by the shelf decks beaten', () => {
    expect(gradeOf({ answer: { wins: [80, 60, 50, 20] } } as unknown as Answer)?.grade).toBe(2);
    expect(gradeOf({ answer: { wins: 'x' } } as unknown as Answer)).toBeUndefined();
  });
});

describe('exam files', () => {
  it('never opens the keys, and sealed exams only when told', () => {
    expect(() => examPath('../keys/design-wide')).toThrow('not in the exams folder');
    expect(() => examPath('final-wide')).toThrow('not a design exam');
    expect(() => examPath('choose-wide')).toThrow('--choosing');
    expect(() => examPath('final-wide', false, true)).toThrow('not a design exam');
    expect(examPath('choose-wide', false, true)).toMatch(/choose-wide\.json$/);
    expect(examPath('final-wide', true)).toMatch(/final-wide\.json$/);
    expect(examPath('design-wide')).toMatch(/design-wide\.json$/);
  });
});
