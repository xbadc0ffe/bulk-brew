// The judge's part A: mana reading and draw odds against counting by hand,
// the goldfish game's rules, and each check on a sound deck and a broken one.

import { describe, expect, it } from 'vitest';
import cardNeeds from '../../../config/card-needs.json';
import judgeFile from '../../../config/judge.json';
import labeller from '../../../config/labeller.json';
import labelsConfig from '../../../config/labels.json';
import type { CardNeedsConfig } from '../src/card-needs.ts';
import { configVersion } from '../src/config.ts';
import {
  bodyOverPlain,
  checkDeck,
  colorOdds,
  judgeDeckOf,
  soundAlone,
  standingKeywords,
  type JudgeDeck,
} from '../src/judge/checks.ts';
import { checkJudgeConfig, CHECK_IDS, loadJudgeConfig } from '../src/judge/config.ts';
import {
  applyAction,
  autoAction,
  canCast,
  goldfishCard,
  goldfishDeck,
  legalActions,
  newGame,
  playGames,
  type GoldfishAction,
  type GoldfishDeck,
  type GoldfishState,
} from '../src/judge/goldfish.ts';
import {
  ANY_COLOR,
  castCosts,
  MANA_BITS,
  manaMaker,
  parseCost,
  tapMana,
} from '../src/judge/mana.ts';
import { drawChance, pipOdds, type SourceGroup } from '../src/judge/odds.ts';
import { cardEffects, fullyRead } from '../src/labeller/effects.ts';
import { compileGrammar, type LabellerConfig } from '../src/labeller/grammar.ts';
import { cardLabels, compileLabels, type LabelsConfig } from '../src/labeller/labels.ts';
import { readWants } from '../src/labeller/wants.ts';
import { CardIndex } from '../src/pack.ts';
import { encodeReadings, placedWants, READING_FORM } from '../src/reading.ts';
import type { CardRecord, Deck, DeckSize } from '../src/types.ts';
import { CONFIG } from './config.test.ts';
import { JUDGE_CARD } from './judge-cards.ts';

const LABELLER = labeller as unknown as LabellerConfig;
const GRAMMAR = compileGrammar(LABELLER, cardNeeds as unknown as CardNeedsConfig);
const RULES = compileLabels(labelsConfig as unknown as LabelsConfig, LABELLER);
const JUDGE = loadJudgeConfig(judgeFile);

/** The fixture cards labelled and tied to their tables, as a pack holds them. */
const index = (() => {
  const records = Object.values(JUDGE_CARD);
  const enc = encodeReadings(
    records.map((card) => {
      const e = cardEffects(card, GRAMMAR);
      return {
        labels: cardLabels(e, RULES, card),
        wants: placedWants(readWants(card, e, GRAMMAR)),
        effectsRead: fullyRead(e),
      };
    }),
  );
  return new CardIndex({
    schema: 2,
    version: '2026-12-21',
    builtAt: '2026-12-21T00:00:00Z',
    cardCount: records.length,
    cards: records.map((c, i) => ({ ...c, ...enc.cards[i] })),
    reading: { form: READING_FORM, grammar: '1', labels: '1', wants: '1' },
    labelTable: enc.labelTable,
    wantTable: enc.wantTable,
  });
})();

const card = (name: string): CardRecord => {
  const c = index.find(name);
  if (!c) throw new Error(`no fixture card ${name}`);
  return c;
};
const { W, U, B, R, G, C } = MANA_BITS as Record<'W' | 'U' | 'B' | 'R' | 'G' | 'C', number>;

type List = [string, number][];
const deckOf = (size: DeckSize, list: List, commanders: string[] = []): JudgeDeck => ({
  size,
  cards: list.map(([name, qty]) => ({ card: card(name), qty })),
  commanders: commanders.map(card),
});

describe('mana', () => {
  it('reads costs into pips, generic mana, and X', () => {
    expect(parseCost('{2}{G}{G}')).toEqual({ pips: [G, G], generic: 2, x: 0 });
    expect(parseCost('{1}{G/W}')).toEqual({ pips: [G | W], generic: 1, x: 0 });
    expect(parseCost('{X}{R}')).toEqual({ pips: [R], generic: 0, x: 1 });
    // Phyrexian mana costs life, and {2/W} can be paid with any two.
    expect(parseCost('{G/P}{2/W}')).toEqual({ pips: [], generic: 2, x: 0 });
  });

  it('reads what a permanent taps for', () => {
    expect(tapMana(card('Forest'))).toEqual([G]);
    expect(tapMana(card('Sol Ring'))).toEqual([C, C]);
    expect(tapMana(card('Simic Growth Chamber')).sort((a, b) => a - b)).toEqual([U, G]);
    expect(tapMana(card('Adarkar Wastes'))).toEqual([W | U | C]);
    // {1}, {T}: Add {W}{U} is one mana more than it costs.
    expect(tapMana(card('Azorius Signet'))).toEqual([W | U]);
  });

  it('tells lands, fetch lands, permanents, land ramp, and Treasure apart', () => {
    expect(manaMaker(card('Evolving Wilds'))).toEqual({ mask: ANY_COLOR, kind: 'fetch' });
    expect(manaMaker(card('Llanowar Elves'))).toEqual({ mask: G, kind: 'permanent' });
    expect(manaMaker(card('Rampant Growth'))).toEqual({ mask: ANY_COLOR, kind: 'landRamp' });
    expect(manaMaker(card('Strike It Rich'))?.kind).toBe('token');
    expect(manaMaker(card('Grizzly Bears'))).toBeUndefined();
  });

  it('gives a split card a cost for each half', () => {
    expect(castCosts(card('Assault // Battery'))).toHaveLength(2);
    expect(castCosts(card('Kitchen Finks'))).toEqual([{ pips: [G | W, G | W], generic: 1, x: 0 }]);
  });
});

/** Every hand of `seen` cards counted one by one: slow and plain, to check the fast sum against. */
function countHands(
  deck: number,
  groups: SourceGroup[],
  pips: number[],
  mana: number,
  seen: number,
) {
  const cards = groups.flatMap((g) => Array.from({ length: g.copies }, () => g.mask));
  while (cards.length < deck) cards.push(0);
  const pays = (left: number[], hand: number[]): boolean =>
    left.length === 0 ||
    hand.some(
      (m, i) =>
        (m & left[0]!) !== 0 &&
        pays(
          left.slice(1),
          hand.filter((_, j) => j !== i),
        ),
    );
  let all = 0;
  let any = 0;
  let hit = 0;
  const walk = (at: number, hand: number[]) => {
    if (hand.length === seen) {
      all++;
      const sources = hand.filter((m) => m > 0);
      if (sources.length < mana) return;
      any++;
      if (pays(pips, sources)) hit++;
      return;
    }
    for (let i = at; i < cards.length; i++) walk(i + 1, [...hand, cards[i]!]);
  };
  walk(0, []);
  return { mana: any / all, colors: hit / any };
}

describe('draw odds', () => {
  it('matches the textbook chance of four lands on turn four', () => {
    // 17 lands in 40 cards, ten seen: the sum of C(17,k)*C(23,10-k)/C(40,10) from k = 4.
    expect(drawChance(40, 17, 10, 4)).toBeCloseTo(0.70693, 5);
    expect(drawChance(40, 0, 10)).toBe(0);
    expect(drawChance(5, 5, 5, 5)).toBeCloseTo(1, 10);
  });

  it.each<[string, SourceGroup[], number[], number]>([
    [
      'one color',
      [
        { mask: W, copies: 3 },
        { mask: U, copies: 3 },
      ],
      [W],
      2,
    ],
    [
      'two pips of one color',
      [
        { mask: W, copies: 4 },
        { mask: U, copies: 2 },
      ],
      [W, W],
      2,
    ],
    // A land of both colors pays one of the two pips, never both.
    [
      'two colors and a dual',
      [
        { mask: W, copies: 2 },
        { mask: U, copies: 2 },
        { mask: W | U, copies: 2 },
      ],
      [W, U],
      2,
    ],
    [
      'a hybrid pip',
      [
        { mask: W, copies: 2 },
        { mask: G, copies: 1 },
        { mask: B, copies: 3 },
      ],
      [W | G, W],
      2,
    ],
    [
      'three colors',
      [
        { mask: W | U, copies: 2 },
        { mask: U | B, copies: 2 },
        { mask: B, copies: 2 },
      ],
      [W, U, B],
      3,
    ],
  ])('counts %s as hand by hand counting does', (_, groups, pips, mana) => {
    const slow = countHands(12, groups, pips, mana, 5);
    const fast = pipOdds(12, groups, pips, mana, 5);
    expect(fast.mana).toBeCloseTo(slow.mana, 10);
    expect(fast.colors).toBeCloseTo(slow.colors, 10);
  });
});

/** A game brought to a given hand on turn one, with a library to match. */
function gameWith(list: List, hand: string[], commanders: string[] = []) {
  const deck = goldfishDeck(deckOf(commanders.length ? 100 : 60, list, commanders));
  const at = (name: string) => deck.cards.findIndex((c) => c.name === name);
  const fresh = newGame(deck, 1);
  const start = applyAction(deck, { ...fresh, hand: hand.map(at) }, { type: 'keep' });
  return { deck, at, start };
}
const play = (deck: GoldfishDeck, s: GoldfishState, ...actions: GoldfishAction[]) =>
  actions.reduce((state, a) => applyAction(deck, state, a), s);

describe('goldfish cards', () => {
  it('plays mana, creatures, draw, tokens, and land ramp from the reading', () => {
    expect(goldfishCard(card('Divination'), 1).once).toEqual({ draw: 2 });
    expect(goldfishCard(card('Raise the Alarm'), 1).once?.tokens).toMatchObject({
      count: 2,
      power: 1,
    });
    expect(goldfishCard(card('Phyrexian Arena'), 1).each).toEqual({ draw: 1 });
    expect(goldfishCard(card('Cultivate'), 1).once).toMatchObject({
      lands: 1,
      landsToHand: 1,
      landsTapped: true,
    });
    // Flashback is not played: one use draws two and discards two.
    expect(goldfishCard(card('Faithless Looting'), 1).once).toEqual({ draw: 2, discard: 2 });
    expect(goldfishCard(card('Raging Goblin'), 1)).toMatchObject({ power: 1, haste: true });
  });

  it('says which cards it plays only in part, and which only cost mana', () => {
    expect(goldfishCard(card('Grizzly Bears'), 1)).toMatchObject({
      simplified: false,
      blank: false,
    });
    expect(goldfishCard(card('Serra Angel'), 1)).toMatchObject({ simplified: false, blank: false });
    expect(goldfishCard(card('Murder'), 1)).toMatchObject({ simplified: true, blank: true });
    expect(goldfishCard(card('Elvish Archdruid'), 1)).toMatchObject({
      simplified: true,
      blank: false,
    });
    const deck = goldfishDeck(
      deckOf(60, [
        ['Forest', 24],
        ['Grizzly Bears', 27],
        ['Murder', 9],
      ]),
    );
    expect(deck.blank).toBeCloseTo(0.25);
    expect(deck.simplified).toBeCloseTo(0.25);
  });
});

describe('goldfish game', () => {
  const LIST: List = [
    ['Forest', 20],
    ['Mountain', 4],
    ['Grizzly Bears', 12],
    ['Raging Goblin', 12],
    ['Rampant Growth', 4],
    ['Sol Ring', 4],
    ['Colossal Dreadmaw', 4],
  ];

  it('never changes the state it is given', () => {
    const deck = goldfishDeck(deckOf(60, LIST));
    let s = newGame(deck, 7);
    for (let i = 0; i < 60 && s.phase !== 'over'; i++) {
      const before = JSON.parse(JSON.stringify(s)) as GoldfishState;
      const next = applyAction(deck, s, autoAction(deck, s));
      expect(s).toEqual(before);
      s = next;
    }
    expect(s.turn).toBeGreaterThan(5);
  });

  it('is plain data that a saved game can be picked up from', () => {
    const deck = goldfishDeck(deckOf(60, LIST));
    const run = (s: GoldfishState, n: number) => {
      for (let i = 0; i < n; i++) s = applyAction(deck, s, autoAction(deck, s));
      return s;
    };
    const mid = run(newGame(deck, 3), 12);
    expect(run(JSON.parse(JSON.stringify(mid)) as GoldfishState, 15)).toEqual(run(mid, 15));
  });

  it('lets the automatic player do only what is legal, and keeps every card somewhere', () => {
    const deck = goldfishDeck(
      deckOf(60, [...LIST.slice(0, 5), ['Cultivate', 4], ['Faithless Looting', 4]]),
    );
    for (let seed = 0; seed < 30; seed++) {
      let s = newGame(deck, seed, seed % 2 === 1);
      for (let i = 0; i < 80 && s.phase !== 'over'; i++) {
        const a = autoAction(deck, s);
        expect(legalActions(deck, s)).toContainEqual(a);
        s = applyAction(deck, s, a);
        const held = s.battlefield.filter((p) => p.card >= 0).length;
        expect(s.library.length + s.hand.length + s.graveyard.length + held).toBe(deck.size);
      }
    }
  });

  it('refuses what is not legal', () => {
    const { deck, at, start } = gameWith(LIST, [
      'Forest',
      'Forest',
      'Colossal Dreadmaw',
      'Mountain',
    ]);
    expect(play(deck, start, { type: 'cast', card: at('Colossal Dreadmaw') })).toBe(start);
    const one = play(deck, start, { type: 'land', card: at('Forest') });
    expect(play(deck, one, { type: 'land', card: at('Mountain') })).toBe(one);
    expect(play(deck, one, { type: 'keep' })).toBe(one);
    expect(play(deck, one, { type: 'cast', card: at('Raging Goblin') })).toBe(one);
  });

  it('pays colors, taps lands, and makes creatures wait a turn unless they have haste', () => {
    const { deck, at, start } = gameWith(LIST, [
      'Mountain',
      'Forest',
      'Raging Goblin',
      'Grizzly Bears',
    ]);
    let s = play(deck, start, { type: 'land', card: at('Mountain') });
    expect(canCast(deck, s, at('Grizzly Bears'))).toBe(false);
    s = play(deck, s, { type: 'cast', card: at('Raging Goblin') });
    expect(s.battlefield[0]!.tapped).toBe(true);
    s = play(deck, s, { type: 'attack' });
    expect(s.damage).toBe(1);
    s = play(deck, s, { type: 'end' }, { type: 'land', card: at('Forest') });
    s = play(deck, s, { type: 'cast', card: at('Grizzly Bears') }, { type: 'attack' });
    // The Bears came in this turn: only the Goblin attacks.
    expect(s.damage).toBe(2);
    expect(s.manaSpent).toBe(3);
  });

  it('gives Sol Ring two mana, which cannot pay a color', () => {
    const { deck, at, start } = gameWith(LIST, [
      'Forest',
      'Sol Ring',
      'Grizzly Bears',
      'Grizzly Bears',
    ]);
    let s = play(
      deck,
      start,
      { type: 'land', card: at('Forest') },
      { type: 'cast', card: at('Sol Ring') },
    );
    // {1}{G}: the ring has two colorless mana, and the Forest is tapped.
    expect(canCast(deck, s, at('Grizzly Bears'))).toBe(false);
    s = play(deck, s, { type: 'end' });
    expect(canCast(deck, s, at('Grizzly Bears'))).toBe(true);
  });

  it('searches for a land, tapped, and only one it can find', () => {
    const { deck, at, start } = gameWith(LIST, ['Forest', 'Forest', 'Rampant Growth']);
    let s = play(deck, start, { type: 'land', card: at('Forest') }, { type: 'end' });
    s = play(
      deck,
      s,
      { type: 'land', card: at('Forest') },
      { type: 'cast', card: at('Rampant Growth') },
    );
    expect(legalActions(deck, s)).toEqual([
      ...[at('Forest'), at('Mountain')]
        .sort((a, b) => a - b)
        .map((c) => ({ type: 'find', card: c })),
      { type: 'find', card: -1 },
    ]);
    s = play(deck, s, { type: 'find', card: at('Mountain') });
    expect(s.battlefield).toHaveLength(3);
    expect(s.battlefield[2]).toMatchObject({ card: at('Mountain'), tapped: true });
    expect(s.owed).toEqual([]);
  });

  it('takes a mulligan to seven and puts cards on the bottom, the first one free in Commander', () => {
    const sixty = goldfishDeck(deckOf(60, LIST));
    let s = play(sixty, newGame(sixty, 5), { type: 'mulligan' }, { type: 'keep' });
    expect(s.hand).toHaveLength(7);
    expect(s.owed).toEqual([{ kind: 'bottom', count: 1 }]);
    const down = s.hand[0]!;
    s = play(sixty, s, { type: 'bottom', card: down });
    expect(s.hand).toHaveLength(6);
    expect(s.library[0]).toBe(down);
    expect(s.turn).toBe(1);
    const hundred = goldfishDeck(deckOf(100, [['Plains', 99]], ['Isamaru, Hound of Konda']));
    s = play(hundred, newGame(hundred, 5), { type: 'mulligan' }, { type: 'keep' });
    expect(s.owed).toEqual([]);
    expect(s.hand).toHaveLength(7);
  });

  it('casts the commander from the command zone', () => {
    const { deck, at, start } = gameWith([['Plains', 99]], ['Plains'], ['Isamaru, Hound of Konda']);
    const s = play(
      deck,
      start,
      { type: 'land', card: at('Plains') },
      { type: 'cast', card: at('Isamaru, Hound of Konda') },
    );
    expect(s.command).toEqual([]);
    expect(s.battlefield).toHaveLength(2);
  });

  it('discards down to seven before the next turn, with nothing else allowed', () => {
    const { deck, at, start } = gameWith(
      LIST,
      Array.from({ length: 9 }, () => 'Colossal Dreadmaw'),
    );
    const s = play(deck, start, { type: 'end' });
    expect(s.turn).toBe(1);
    expect(legalActions(deck, s)).toEqual([{ type: 'discard', card: at('Colossal Dreadmaw') }]);
    const next = play(
      deck,
      s,
      ...Array.from({ length: 2 }, (): GoldfishAction => ({
        type: 'discard',
        card: at('Colossal Dreadmaw'),
      })),
    );
    expect(next.turn).toBe(2);
    expect(next.hand).toHaveLength(8);
  });

  it('gives the same report for the same seed, however the deck is listed', () => {
    const options = { games: 100, turns: 7, seed: 4 };
    const one = playGames(goldfishDeck(deckOf(60, LIST)), options);
    const other = playGames(goldfishDeck(deckOf(60, [...LIST].reverse())), options);
    expect(other).toEqual(one);
    expect(playGames(goldfishDeck(deckOf(60, LIST)), { ...options, seed: 5 })).not.toEqual(one);
  });

  it('draws lands as often as the exact odds say', () => {
    const r = playGames(
      goldfishDeck(
        deckOf(60, [
          ['Forest', 24],
          ['Grizzly Bears', 36],
        ]),
      ),
      { games: 4000, turns: 4 },
    );
    const keep = drawChance(60, 24, 7, 2) - drawChance(60, 24, 7, 6);
    expect(r.badHands).toBeCloseTo(1 - keep, 1);
    expect(r.blank).toBe(0);
  });
});

/** A plain two-color deck that every check should pass. */
const SOUND: Record<'100' | '60' | '40' | '20', List> = {
  '100': [
    ['Plains', 37],
    ['Relentless Rats', 0],
  ],
  '60': [
    ['Plains', 12],
    ['Forest', 12],
    ['Savannah Lions', 4],
    ['Grizzly Bears', 4],
    ['Llanowar Elves', 4],
    ['Serra Angel', 4],
    ['Raise the Alarm', 4],
    ['Colossal Dreadmaw', 4],
    ['Rampant Growth', 4],
    ['Disenchant', 4],
    ['Kitchen Finks', 4],
  ],
  '40': [
    ['Plains', 8],
    ['Forest', 9],
    ['Savannah Lions', 4],
    ['Grizzly Bears', 6],
    ['Serra Angel', 3],
    ['Raise the Alarm', 3],
    ['Colossal Dreadmaw', 3],
    ['Disenchant', 2],
    ['Kitchen Finks', 2],
  ],
  '20': [
    ['Plains', 8],
    ['Savannah Lions', 4],
    ['Serra Angel', 2],
    ['Raise the Alarm', 4],
    ['Disenchant', 2],
  ],
};

/** The list with some copies changed, a new card added at the end. */
const change = (list: List, ...by: List): List => {
  const out = new Map(list);
  for (const [name, n] of by) out.set(name, (out.get(name) ?? 0) + n);
  return [...out].filter(([, n]) => n > 0);
};
const found = (deck: JudgeDeck, all = false) => checkDeck(deck, CONFIG, JUDGE, { all });
const ids = (deck: JudgeDeck, all = false) => found(deck, all).map((f) => f.id);

describe('checks', () => {
  it('calls the land count broken at 60 when a quarter of the lands are gone, not three', () => {
    const bears = (lands: number) =>
      deckOf(60, [
        ['Forest', lands],
        ['Grizzly Bears', 60 - lands],
      ]);
    expect(ids(bears(20))).not.toContain('far-too-few-lands');
    expect(ids(bears(15))).toContain('far-too-few-lands');
    expect(ids(bears(30))).not.toContain('far-too-many-lands');
    expect(ids(bears(30), true)).toContain('far-too-many-lands');
  });

  it('has nothing to say about a sound deck', () => {
    expect(found(deckOf(60, SOUND['60']))).toEqual([]);
    expect(found(deckOf(40, SOUND['40']))).toEqual([]);
    expect(found(deckOf(20, SOUND['20']))).toEqual([]);
  });

  it('finds decks that break the rules', () => {
    expect(ids(deckOf(60, change(SOUND['60'], ['Plains', 1])))).toEqual(['deck-size']);
    const five = found(deckOf(60, change(SOUND['60'], ['Grizzly Bears', 1], ['Plains', -1])));
    expect(five).toEqual([
      {
        id: 'copies',
        severity: 'illegal',
        reason: '5 copies of Grizzly Bears, where a 60-card deck may hold 4.',
        cards: [card('Grizzly Bears').id],
      },
    ]);
    // Limited has no copy limit, and Relentless Rats lifts it anywhere.
    expect(ids(deckOf(40, SOUND['40']))).toEqual([]);
    expect(
      ids(
        deckOf(60, [
          ['Swamp', 24],
          ['Relentless Rats', 36],
        ]),
      ).includes('copies'),
    ).toBe(false);
  });

  it('holds Commander to one copy, the commander colors, and the ban list', () => {
    const deck = deckOf(
      100,
      [
        ['Plains', 95],
        ['Serra Angel', 2],
        ['Grizzly Bears', 1],
        ['Black Lotus', 1],
      ],
      ['Isamaru, Hound of Konda'],
    );
    const legal = found(deck).filter((f) => f.severity === 'illegal');
    expect(legal.map((f) => f.id)).toEqual(['copies', 'banned', 'identity']);
    expect(legal[2]!.reason).toBe("1 card is outside the commander's colors: Grizzly Bears.");
  });

  it('finds too few and too many lands, with what real decks run in the reason', () => {
    const few = found(deckOf(40, change(SOUND['40'], ['Forest', -3], ['Grizzly Bears', 3])));
    expect(few.map((f) => f.id)).toContain('few-lands');
    expect(few[0]!.reason).toBe(
      '14 lands is low: real decks with costs like these run about 17. You will often be short of mana.',
    );
    expect(ids(deckOf(40, change(SOUND['40'], ['Forest', 3], ['Grizzly Bears', -3])))).toEqual([
      'many-lands',
    ]);
  });

  it('runs a check only at the sizes it passed its exam at, unless asked for all', () => {
    const deck = deckOf(
      60,
      change(SOUND['60'], ['Forest', -5], ['Plains', -3], ['Lightning Bolt', 8]),
    );
    expect(JUDGE.checks['few-lands']).not.toContain(60);
    expect(ids(deck)).not.toContain('few-lands');
    expect(ids(deck, true)).toContain('few-lands');
  });

  it('finds cards of a color the deck cannot make', () => {
    const deck = deckOf(60, change(SOUND['60'], ['Murder', 2], ['Disenchant', -2]));
    const [f] = found(deck);
    expect(f).toMatchObject({ id: 'colors', severity: 'serious', cards: [card('Murder').id] });
    expect(f!.reason).toContain('almost no games');
    // Sources of both colors: every spell of the sound deck is on time.
    for (const c of colorOdds(deckOf(60, SOUND['60']), JUDGE))
      expect(c.chance).toBeGreaterThan(0.75);
  });

  it('finds a color with too few lands even when no single card is hopeless', () => {
    const f = found(deckOf(60, change(SOUND['60'], ['Plains', -9], ['Forest', 9])));
    expect(f.map((x) => x.id)).toContain('colors');
    expect(f.find((x) => x.id === 'colors')!.reason).toMatch(/\d+%/);
  });

  it('finds a payoff with nothing to pay it, and leaves it alone once there is', () => {
    const base = change(SOUND['60'], ['Llanowar Elves', -4], ['Savannah Lions', 0]);
    const lone = change(base, ['Elvish Archdruid', 1], ['Grizzly Bears', 0], ['Forest', 3]);
    const f = found(deckOf(60, lone));
    expect(f.map((x) => x.id)).toEqual(['needs']);
    expect(f[0]!.cards).toEqual([card('Elvish Archdruid').id]);
    expect(f[0]!.reason).toBe(
      '1 card has nothing to work with in this deck: Elvish Archdruid (wants Elves).',
    );
    // With its Elves back it works.
    const fed = change(SOUND['60'], ['Elvish Archdruid', 1], ['Grizzly Bears', -1]);
    expect(ids(deckOf(60, fed))).toEqual([]);
  });

  /** The cards the setup check names when each is alone among 39 Forests. */
  const named = (name: string) =>
    found(
      deckOf(40, [
        ['Forest', 39],
        [name, 1],
      ]),
      true,
    ).some((f) => f.id === 'needs');

  it('does not name a creature that is a sound play with nothing to help it', () => {
    // A 5/5 trampler for four, and a 2/4 flyer for four.
    expect(named('Devil Dinosaur')).toBe(false);
    expect(named('Moonstone, Harsh Mistress')).toBe(false);
    // Plain bodies, and one with too little power to win a game.
    expect(named('Myr Galvanizer')).toBe(true);
    expect(named('Elvish Archdruid')).toBe(true);
    expect(named('Youthful Valkyrie')).toBe(true);
    // A 2/1 flyer for one, which cannot attack without a Knight or Soldier.
    expect(named('War Falcon')).toBe(true);
  });

  it('knows what is no help: the lord itself as a target, or as a card from the hand', () => {
    expect(named('Merfolk Sovereign')).toBe(true);
    expect(named('Incandescent Soulstoke')).toBe(true);
    // "A Food token or a Treasure token": nothing the deck has to bring.
    expect(named('Tireless Provisioner')).toBe(false);
  });

  it('prices a body against a plain creature of its mana value', () => {
    const { body } = JUDGE.needs;
    expect(standingKeywords(card('Serra Angel').text)).toEqual(['flying', 'vigilance']);
    // Keywords given to others, or on a line with other words, are not its own.
    expect(standingKeywords(card('Devil Dinosaur').text)).toEqual(['trample']);
    expect(bodyOverPlain(card('Grizzly Bears'), body)).toBeCloseTo(0, 5);
    expect(bodyOverPlain(card('Murder'), body)).toBeUndefined();
    expect(soundAlone(card('Serra Angel'), body)).toBe(true);
    expect(soundAlone(card('Grizzly Bears'), body)).toBe(false);
  });

  it('finds a cost the deck cannot pay', () => {
    const red = change(
      [
        ['Mountain', 24],
        ['Lightning Bolt', 4],
      ],
      ['Goblin Grenade', 4],
      ['Serra Angel', 0],
    );
    expect(ids(deckOf(60, red))).toContain('needs');
    expect(ids(deckOf(60, change(red, ['Raging Goblin', 4])))).not.toContain('needs');
  });

  it('finds a deck whose hand fills up with cards it cannot pay for', () => {
    const heavy = found(
      deckOf(60, [
        ['Forest', 24],
        ['Colossal Dreadmaw', 36],
      ]),
    );
    expect(heavy.map((f) => f.id)).toContain('stuck');
  });

  it('gives a number in the reasons, names their cards, and uses no long dashes', () => {
    const broken = deckOf(40, [
      ['Island', 9],
      ['Colossal Dreadmaw', 29],
      ['Goblin Grenade', 1],
    ]);
    const all = found(broken, true);
    expect(all.length).toBeGreaterThan(4);
    for (const f of all) {
      expect(f.reason).toMatch(/\d/);
      expect(f.reason).not.toMatch(/[\u2013\u2014]/);
      // The app links names to cards, so the first card of a finding is in its text.
      if (f.cards.length) expect(f.reason).toContain(index.get(f.cards[0]!)!.name);
    }
  });

  it('reads the same deck the same way in any order', () => {
    const list = change(SOUND['40'], ['Murder', 2], ['Forest', -2]);
    expect(found(deckOf(40, [...list].reverse()), true)).toEqual(found(deckOf(40, list), true));
  });

  it('survives an empty deck and one without lands', () => {
    expect(ids(deckOf(60, []))).toContain('deck-size');
    expect(ids(deckOf(40, [['Grizzly Bears', 40]]), true)).toContain('few-lands');
  });

  it('reads a saved deck: basics by color, the commander once', () => {
    const saved: Deck = {
      id: 'd',
      name: 'Test',
      size: 100,
      color: 'W',
      archetype: 'midrange',
      commander: card('Isamaru, Hound of Konda').id,
      cards: [
        { cardId: card('Isamaru, Hound of Konda').id, qty: 1 },
        { cardId: card('Serra Angel').id, qty: 1 },
      ],
      basics: { W: 98 },
      committed: false,
      createdAt: '',
      configVersion: '',
      dataVersion: '',
    };
    const deck = judgeDeckOf(saved, index, CONFIG);
    expect(deck.commanders).toEqual([card('Isamaru, Hound of Konda')]);
    expect(deck.cards.map((c) => [c.card.name, c.qty])).toEqual([
      ['Serra Angel', 1],
      ['Plains', 98],
    ]);
    expect(ids(deck)).not.toContain('deck-size');
  });
});

describe('config/judge.json', () => {
  it('is sound, and names every check', () => {
    expect(checkJudgeConfig(judgeFile)).toEqual([]);
    expect(Object.keys(JUDGE.checks).sort()).toEqual([...CHECK_IDS].sort());
  });

  it('reports what is wrong with a broken file', () => {
    const broken = {
      ...judgeFile,
      checks: { ...judgeFile.checks, 'few-lands': [50], made: [60] },
      stuck: { '100': 1 },
      needs: { ...judgeFile.needs, body: { ...judgeFile.needs.body, keywords: { flying: 'x' } } },
    };
    const problems = checkJudgeConfig(broken);
    expect(problems).toContain('checks.few-lands must list deck sizes');
    expect(problems).toContain('checks.made is no check');
    expect(problems).toContain('stuck.60 must be a number from 0 to 100');
    expect(problems).toContain('needs.body.keywords.flying must be a number from -10 to 10');
    expect(() => loadJudgeConfig(broken)).toThrow(/config\/judge\.json/);
    expect(checkJudgeConfig(null)).toEqual(['judge config is not an object']);
  });

  it('is no part of the builder: not in its config, nor in the version decks record', () => {
    expect(Object.keys(CONFIG)).not.toContain('judge');
    expect(configVersion(CONFIG)).not.toMatch(/j\d/);
  });
});
