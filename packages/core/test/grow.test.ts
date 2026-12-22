import { describe, expect, it } from 'vitest';
import { BuildError, buildDeck } from '../src/builder.ts';
import { factsFor, listCandidates } from '../src/candidates.ts';
import { validateConfig, type BulkBrewConfig } from '../src/config.ts';
import { commitDeck } from '../src/decks.ts';
import { deckToDecklist } from '../src/export.ts';
import { unsupportedCards } from '../src/deck-credits.ts';
import { growBuilds, growViability } from '../src/grow.ts';
import { CardIndex } from '../src/pack.ts';
import { scanPool } from '../src/scan.ts';
import { countTheme, matchCard, themeRulesFor, type ThemeFloor } from '../src/theme-rules.ts';
import type { BuildRequest, BuildResult, CardRecord, Deck, DeckSize, Pool } from '../src/types.ts';
import { bigPool, PACK, SETTINGS } from './builder-fixtures.ts';
import { CONFIG } from './config.test.ts';

// A made-up blue pack whose oracle text the shipped Graveyard, Aristocrats,
// and Mill rules read as people would: looters, self-mill, reanimation, a
// removal spell with a surveil rider, a card that does both jobs, sacrifice
// outlets and fodder, and opponent mill.

let n = 0;
function card(
  partial: Partial<CardRecord> & Pick<CardRecord, 'name'> & { noStats?: boolean },
): CardRecord {
  n++;
  const { noStats, ...rest } = partial;
  const out: CardRecord = {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    layout: 'normal',
    mv: 2,
    manaCost: '{1}{U}',
    typeLine: 'Creature — Human',
    text: '',
    colors: ['U'],
    identity: ['U'],
    keywords: [],
    types: ['creature'],
    tags: [],
    img: 'x',
    power: '2',
    toughness: '2',
    ...rest,
  };
  if (noStats) {
    delete out.power;
    delete out.toughness;
  }
  return out;
}

const spell = (
  name: string,
  mv: number,
  tags: string[],
  text: string,
  type: 'Sorcery' | 'Instant' = 'Sorcery',
  rank?: number,
) =>
  card({
    name,
    mv,
    manaCost: `{${mv - 1}}{U}`,
    typeLine: type,
    types: [type === 'Sorcery' ? 'sorcery' : 'instant'],
    noStats: true,
    tags,
    text,
    ...(rank ? { rank } : {}),
  });

const LOOT = '{T}: Draw a card, then discard a card.';
const REANIMATE = 'Return target creature card from your graveyard to the battlefield.';

interface FakeOptions {
  /** Looter cards (repeatable setup, weight 2). */
  looters?: number;
  /** Copies of each looter in the pool. */
  looterCopies?: number;
  /** One-shot self-mill sorceries (setup, weight 1). */
  mill?: number;
  /** Reanimation spells (payoff, weight 1). */
  payoffs?: number;
  /** The card that is both setup and payoff. */
  dual?: boolean;
  /** Sacrifice outlets, fodder, and death payoffs for Aristocrats. */
  aristocrats?: boolean;
  /** Opponent mill: a Ruin Crab, tap millers, one-shots, and with `millPayoffs` a payoff. */
  millOpponent?: boolean;
  millPayoffs?: boolean;
  /** A popular removal creature that also mills the opponent. */
  millRemoval?: boolean;
  /** Vanilla creatures per mana value 1 to 6. */
  creatures?: number;
  /** Copies of every other card. */
  copies?: number;
}

function fakePool(o: FakeOptions = {}) {
  const copies = o.copies ?? 4;
  const cards: { card: CardRecord; qty: number }[] = [];
  const put = (c: CardRecord, qty = copies) => {
    cards.push({ card: c, qty });
    return c;
  };
  const looters = Array.from({ length: o.looters ?? 2 }, (_, i) =>
    put(
      card({ name: `Looter ${i}`, tags: ['repeatable-loot', 'loot'], text: LOOT }),
      o.looterCopies ?? copies,
    ),
  );
  const mills = Array.from({ length: o.mill ?? 3 }, (_, i) =>
    put(spell(`Mill Spell ${i}`, 2, ['mill-self'], 'Mill three cards.')),
  );
  // Popular cards are strong: the first payoff is the best.
  const payoffs = Array.from({ length: o.payoffs ?? 4 }, (_, i) =>
    put(spell(`Reanimate ${i}`, 3, ['reanimate-creature'], REANIMATE, 'Sorcery', 100 + i * 2000)),
  );
  const rider = put(
    spell(
      'Surveil Removal',
      2,
      ['mill-self', 'removal-creature', 'removal', 'spot-removal'],
      'Destroy target creature.\nSurveil 1.',
      'Instant',
    ),
  );
  const dual =
    o.dual === false
      ? undefined
      : put(
          spell(
            'Dual Spell',
            4,
            ['mill-self', 'reanimate-creature'],
            'Mill three cards, then return up to one target creature card from your graveyard to the battlefield.',
          ),
        );
  if (o.aristocrats) {
    put(card({ name: 'Altar Imp', text: 'Sacrifice another creature: Draw a card.' }));
    for (let i = 0; i < 2; i++)
      put(card({ name: `Dying Wisp ${i}`, mv: 1, text: 'When this creature dies, draw a card.' }));
    for (let i = 0; i < 2; i++)
      put(
        card({
          name: `Drain Ghost ${i}`,
          mv: 3,
          text: 'Whenever another creature you control dies, each opponent loses 1 life.',
        }),
      );
  }
  // A popular creature that removes a creature and mills the opponent every turn.
  const millRemoval = o.millRemoval
    ? put(
        card({
          name: 'Grinding Warden',
          mv: 3,
          manaCost: '{2}{U}',
          tags: ['mill-opponent', 'removal-creature', 'removal', 'spot-removal'],
          text: 'When this creature enters, destroy target creature an opponent controls.\n{T}: Each opponent mills two cards.',
          rank: 10,
        }),
      )
    : undefined;
  let crab: CardRecord | undefined;
  if (o.millOpponent) {
    // Ruin Crab: cheap, popular, and useless without a reason to mill the opponent.
    crab = put(
      card({
        name: 'Shore Crab',
        mv: 1,
        manaCost: '{U}',
        power: '0',
        toughness: '3',
        tags: ['mill-opponent'],
        text: 'Whenever a land you control enters, each opponent mills three cards.',
        rank: 50,
      }),
    );
    put(
      card({
        name: 'Tide Miller',
        tags: ['mill-opponent'],
        text: '{T}: Each opponent mills two cards.',
      }),
    );
    put(spell('Brain Flood', 2, ['mill-opponent'], 'Each opponent mills four cards.'));
    if (o.millPayoffs)
      put(
        card({
          name: 'Archive Ghoul',
          mv: 3,
          tags: ['synergy-mill'],
          text: "This creature gets +1/+1 for each card in your opponents' graveyards.",
        }),
      );
  }
  for (let i = 0; i < 6; i++) {
    put(
      spell(
        `Removal ${i}`,
        2,
        ['removal-creature', 'removal', 'spot-removal'],
        'Destroy target creature.',
        'Instant',
      ),
    );
    put(spell(`Draw ${i}`, 3, ['pure-draw', 'draw'], 'Draw two cards.'));
  }
  for (let mv = 1; mv <= 6; mv++)
    for (let i = 0; i < (o.creatures ?? 5); i++)
      put(
        card({
          name: `Creature ${mv}-${i}`,
          mv,
          manaCost: `{${mv - 1}}{U}`,
          power: String(mv),
          toughness: String(mv),
        }),
      );
  put(
    card({
      name: 'Island',
      mv: 0,
      manaCost: '',
      typeLine: 'Basic Land — Island',
      types: ['land'],
      colors: [],
      noStats: true,
      text: '({T}: Add {U}.)',
    }),
  );
  return pack(cards, { looters, mills, payoffs, rider, dual, crab, millRemoval });
}

/**
 * 33 spells, most of them cheap, and Graveyard one looter short: too few spells for
 * the grow fill's land slack, enough for today's builder, whose best fit reads the
 * pool as Graveyard. Two big threats make today's Midrange buildable; one does not.
 */
function thinPool(giants: number) {
  const cards: { card: CardRecord; qty: number }[] = [];
  const put = (c: CardRecord, qty: number) => cards.push({ card: c, qty });
  put(card({ name: 'Thin Looter', tags: ['repeatable-loot', 'loot'], text: LOOT }), 1);
  for (let i = 0; i < 2; i++) {
    put(spell(`Thin Mill ${i}`, 2, ['mill-self'], 'Mill three cards.'), 4);
    put(spell(`Thin Reanimate ${i}`, 3, ['reanimate-creature'], REANIMATE, 'Sorcery', 100), 4);
    put(
      spell(
        `Thin Removal ${i}`,
        2,
        ['removal-creature', 'removal', 'spot-removal'],
        'Destroy target creature.',
        'Instant',
      ),
      4,
    );
  }
  put(spell('Thin Draw', 3, ['pure-draw', 'draw'], 'Draw two cards.'), 2);
  put(card({ name: 'Thin Bear', mv: 1, manaCost: '{U}', power: '1', toughness: '1' }), 4);
  if (giants < 2)
    put(card({ name: 'Thin Single', mv: 1, manaCost: '{U}', power: '1', toughness: '2' }), 1);
  for (let i = 0; i < giants; i++)
    put(
      card({ name: `Thin Giant ${i}`, mv: 6, manaCost: '{5}{U}', power: '6', toughness: '6' }),
      1,
    );
  put(
    card({
      name: 'Island',
      mv: 0,
      manaCost: '',
      typeLine: 'Basic Land — Island',
      types: ['land'],
      colors: [],
      noStats: true,
      text: '({T}: Add {U}.)',
    }),
    4,
  );
  return pack(cards, {});
}

function pack<T>(cards: { card: CardRecord; qty: number }[], extra: T) {
  const index = new CardIndex({
    schema: 2,
    version: 'test',
    builtAt: 'test',
    cardCount: cards.length,
    cards: cards.map((c) => c.card),
  });
  const pool: Pool = { entries: {}, updatedAt: 'test' };
  for (const c of cards) pool.entries[c.card.id] = { cardId: c.card.id, qty: c.qty };
  return { index, pool, ...extra };
}

type Fake = { index: CardIndex; pool: Pool };

function request(size: DeckSize, style?: string, more: Partial<BuildRequest> = {}): BuildRequest {
  return {
    size,
    colors: ['U'],
    settings: SETTINGS,
    id: 'test',
    createdAt: 'test',
    ...(style ? { style, requireStyle: true } : {}),
    ...more,
  };
}

function build(f: Fake, style?: string, size: DeckSize = 60, more: Partial<BuildRequest> = {}) {
  return buildDeck(request(size, style, more), f.pool, f.index, CONFIG);
}

function total(deck: Deck): number {
  return (
    deck.cards.reduce((k, c) => k + c.qty, 0) +
    Object.values(deck.basics).reduce((k, q) => k + (q ?? 0), 0)
  );
}

function copiesOf(deck: Deck, id: string | undefined): number {
  return deck.cards.find((c) => c.cardId === id)?.qty ?? 0;
}

const RULES = themeRulesFor(CONFIG);

/** The deck's spells (commander left out) counted by the shipped rules. */
function themeCount(r: BuildResult, index: CardIndex, style: string, size: DeckSize = 60) {
  return countTheme(
    r.deck.cards
      .filter((c) => c.cardId !== r.deck.commander)
      .map((c) => ({ card: index.get(c.cardId)!, qty: c.qty })),
    RULES.styles.get(style)!,
    size as 60,
  );
}

function floorAt(style: string, size: DeckSize): ThemeFloor {
  const m = RULES.styles.get(style)!.minimums![`${size as 60}`]!;
  return Array.isArray(m) ? m[0]! : m;
}

describe('grow builder: a requested theme', () => {
  it('meets every floor of the shipped Graveyard rules, every payoff covered, legal and exact', () => {
    const f = fakePool();
    const r = build(f, 'graveyard');
    expect(r.explanation.builder).toBe('grow');
    expect(r.deck.archetype).toBe('graveyard');
    expect(r.deck.name).toBe('Blue Graveyard 60');
    expect(total(r.deck)).toBe(60);
    for (const c of r.deck.cards) expect(c.qty).toBeLessThanOrEqual(4);
    const floor = floorAt('graveyard', 60);
    const t = themeCount(r, f.index, 'graveyard');
    expect(t.setupWeighted).toBeGreaterThanOrEqual(floor.setupWeight!);
    expect(t.repeatableSetupCopies).toBeGreaterThanOrEqual(floor.repeatable!);
    expect(t.payoffWeighted).toBeGreaterThanOrEqual(floor.payoffWeight!);
    // Every payoff covered: setup weight at least the floors' ratio times payoff weight.
    const ratio = floor.setupWeight! / floor.payoffWeight!;
    expect(t.setupWeighted + 1e-9).toBeGreaterThanOrEqual(ratio * t.payoffWeighted);
    expect(r.explanation.notes[0]).toBe('Built Graveyard as asked.');
    expect(r.explanation.notes[1]).toMatch(/^Graveyard minimums met: setup weight /);
    expect(r.deck.cards.some((c) => c.why?.startsWith('Payoff: reanimation'))).toBe(true);
    expect(r.deck.cards.some((c) => c.why?.startsWith('Setup: looter'))).toBe(true);
  });

  it('seeds payoffs whose needs come from cards the fill adds later (the second try)', () => {
    // "Return target creature card from your graveyard" needs creature cards to return: ten
    // creatures at 60, none of them in the deck while its payoffs are seeded. The first
    // try, holding each pick to the deck so far, cannot start; the second takes what the
    // pool can pay for, and the finished deck must earn every payoff it counts.
    const f = fakePool();
    const r = build(f, 'graveyard');
    const creatures = r.deck.cards
      .filter((c) => f.index.get(c.cardId)!.types.includes('creature'))
      .reduce((n, c) => n + c.qty, 0);
    expect(creatures).toBeGreaterThanOrEqual(10);
    expect(
      r.deck.cards.filter((c) => c.why?.startsWith('Payoff: reanimation')).length,
    ).toBeGreaterThan(0);
    expect(unsupportedCards(r.deck, f.index, CONFIG)).toEqual([]);
  });

  it('counts a card meeting both jobs once and never a rider as setup', () => {
    const f = fakePool();
    const style = RULES.styles.get('graveyard')!;
    const dual = matchCard(f.dual!, style, 60);
    expect(dual).toMatchObject({ dual: true });
    expect(matchCard(f.rider, style, 60)).toBeUndefined();
    const r = build(f, 'graveyard');
    const t = themeCount(r, f.index, 'graveyard');
    const onSetup = t.setup.some((l) => l.name === 'Dual Spell');
    const onPayoff = t.payoff.some((l) => l.name === 'Dual Spell');
    expect(onSetup && onPayoff).toBe(false);
    expect(t.setup.some((l) => l.name === 'Surveil Removal')).toBe(false);
    const rider = r.deck.cards.find((c) => c.cardId === f.rider.id);
    if (rider) expect(rider.why).not.toMatch(/^Setup/);
  });

  it('keeps payoffs the setup cannot cover out of the deck', () => {
    // One looter card (8 setup weight) against 32 payoff weight in the pool.
    const f = fakePool({ looters: 1, mill: 0, dual: false, payoffs: 8 });
    const r = build(f, 'graveyard');
    expect(r.deck.archetype).toBe('graveyard');
    const t = themeCount(r, f.index, 'graveyard');
    const floor = floorAt('graveyard', 60);
    expect(t.setupWeighted + 1e-9).toBeGreaterThanOrEqual(
      (floor.setupWeight! / floor.payoffWeight!) * t.payoffWeighted,
    );
    expect(t.payoffCopies).toBeLessThan(32);
    // A plain deck from a pool with no graveyard setup carries no reanimation.
    const bare = fakePool({ looters: 0, mill: 0, dual: false, payoffs: 8 });
    const plain = build(bare, 'midrange');
    expect(plain.deck.archetype).toBe('midrange');
    for (const p of bare.payoffs) expect(copiesOf(plain.deck, p.id)).toBe(0);
  });

  it('keeps opponent mill out of decks without a Mill payoff, and lets it into Mill', () => {
    const f = fakePool({ millOpponent: true, millPayoffs: true });
    expect(copiesOf(build(f, 'graveyard').deck, f.crab!.id)).toBe(0);
    const plain = fakePool({ millOpponent: true });
    expect(copiesOf(build(plain, 'midrange').deck, plain.crab!.id)).toBe(0);
    expect(copiesOf(build(plain, 'aggro').deck, plain.crab!.id)).toBe(0);
    const mill = build(f, 'mill');
    expect(mill.deck.archetype).toBe('mill');
    expect(copiesOf(mill.deck, f.crab!.id)).toBeGreaterThan(0);
  });

  it('lets opponent mill in when the card also fills a spell role', () => {
    const f = fakePool({ millOpponent: true, millRemoval: true });
    // Mill setup by the rules, and removal, which does something in any game.
    expect(matchCard(f.millRemoval!, RULES.styles.get('mill')!, 60)).toMatchObject({
      as: 'setup',
    });
    for (const style of ['graveyard', 'midrange']) {
      const deck = build(f, style).deck;
      expect(copiesOf(deck, f.millRemoval!.id)).toBeGreaterThan(0);
      expect(copiesOf(deck, f.crab!.id)).toBe(0);
    }
  });

  it('builds the same deck twice, with no clock or random values in it', () => {
    const f = fakePool({ aristocrats: true });
    const a = build(f, 'graveyard');
    expect(build(f, 'graveyard')).toEqual(a);
    expect(JSON.stringify(a)).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
    expect(a.deck.createdAt).toBe('test');
  });

  it('passes the final checks and commits and exports like any deck', () => {
    const f = fakePool();
    const r = build(f, 'graveyard');
    const committed = commitDeck(f.pool, r.deck, SETTINGS, f.index, CONFIG, 'now');
    expect(committed.deck.committed).toBe(true);
    const text = deckToDecklist(r.deck, f.index, CONFIG);
    const counted = text
      .split('\n')
      .filter((l) => /^\d+ /.test(l))
      .reduce((k, l) => k + Number(l.split(' ')[0]), 0);
    expect(counted).toBe(60);
    // No classic deck score; the theme as the builder counted it against its floors.
    expect(r.explanation.score).toBeUndefined();
    expect(r.explanation.theme?.style).toBe('graveyard');
    for (const f of r.explanation.theme!.floors) expect(f.have).toBeGreaterThanOrEqual(f.need);
    expect(r.explanation.curve).toHaveLength(8);
    expect(r.explanation.notes.at(-1)).toMatch(/^25 lands|^\d+ lands: average cost/);
    expect(r.deck.learnedVersion).toBeUndefined();
  });
});

describe('grow builder: the nearest rule', () => {
  // One looter copy: 1 of 2 repeatable setup, so Graveyard is short.
  const short = { looters: 1, looterCopies: 1 };

  it('builds the nearest kin the pool supports, named for what it is', () => {
    const f = fakePool({ ...short, aristocrats: true });
    // Asked for by the player: answered, never refused.
    const r = build(f, 'graveyard');
    expect(r.explanation.builder).toBe('grow');
    expect(r.deck.archetype).toBe('aristocrats');
    expect(r.deck.name).toBe('Blue Aristocrats 60');
    expect(r.explanation.nearest).toEqual({
      requested: 'graveyard',
      lacks: 'few repeatable ways to fill the graveyard (1 of 2)',
    });
    expect(r.explanation.notes[0]).toBe(
      'Asked for Graveyard: your bulk list has few repeatable ways to fill the graveyard (1 of 2). Built Aristocrats instead.',
    );
    expect(r.explanation.notes[1]).toMatch(/^Aristocrats minimums met: /);
    expect(total(r.deck)).toBe(60);
    // One plan of a list, not asked for by name: refused, so the list drops it.
    expect(() => build(f, 'graveyard', 60, { requireStyle: false })).toThrow(
      'Not enough cards to build Graveyard: your bulk list has few repeatable ways to fill the graveyard (1 of 2).',
    );
  });

  it('falls back to best fit with the note when no kin can be built', () => {
    // Aristocrats' kin are Tokens (none here) and Graveyard (short).
    const f = fakePool(short);
    const r = build(f, 'aristocrats');
    expect(r.explanation.builder).toBe('grow');
    expect(r.deck.archetype).not.toBe('aristocrats');
    expect(r.deck.archetype).toBe(build(f, undefined).deck.archetype);
    expect(r.explanation.nearest?.requested).toBe('aristocrats');
    expect(r.explanation.nearest?.lacks).toContain(
      'few creatures to sacrifice and ways to sacrifice them',
    );
    expect(r.explanation.notes[0]).toMatch(
      /^Asked for Aristocrats: your bulk list has few creatures .* instead, the best fit for this bulk list\.$/,
    );
    expect(r.deck.explanation).toBe(r.explanation);
    expect(total(r.deck)).toBe(60);
  });

  it('never answers with a best fit that carries the asked-for name', () => {
    // Today's matchers read this pool as Graveyard; the rules find it short, so a plain shape answers.
    const f = fakePool(short);
    const r = build(f, 'graveyard');
    expect(r.explanation.builder).toBe('grow');
    expect(['midrange', 'aggro', 'control']).toContain(r.deck.archetype);
    expect(r.explanation.nearest?.lacks).toBe('few repeatable ways to fill the graveyard (1 of 2)');
    expect(r.explanation.notes[0]).toMatch(
      /^Asked for Graveyard: .* Built (Midrange|Aggro|Control) instead, the best fit for this bulk list\.$/,
    );
  });

  it('answers with a shape of the classic builder when this one cannot fill a shape either', () => {
    const f = thinPool(2);
    // Best fit: the plain shapes from the classic builder, scored by the picker like any plan.
    const fit = build(f, undefined);
    expect(fit.explanation.builder).toBe('classic');
    expect(['midrange', 'aggro', 'control']).toContain(fit.deck.archetype);
    expect(fit.explanation.pick?.ranked?.[0]?.style).toBe(fit.deck.archetype);
    const r = build(f, 'graveyard');
    // Its reanimation spells need creature cards to return: seven or eight creatures in the pool pay for none.
    expect(r.explanation.builder).toBe('classic');
    expect(r.deck.archetype).toBe(fit.deck.archetype);
    expect(r.deck.cards).toEqual(fit.deck.cards);
    expect(r.explanation.nearest).toEqual({
      requested: 'graveyard',
      lacks: 'few cards that use a full graveyard (0 of 6)',
    });
    expect(r.explanation.notes[0]).toMatch(
      /^Asked for Graveyard: your bulk list has few cards that use a full graveyard \(0 of 6\)\. Built (Midrange|Aggro|Control) instead, the best fit for this bulk list\.$/,
    );
    expect(r.deck.explanation).toBe(r.explanation);
    expect(total(r.deck)).toBe(60);
    // With no shape either builder can fill, best fit is the classic builder's own, and a
    // request for the short style is refused with what the pool lacks.
    const thinner = thinPool(1);
    const last = build(thinner, undefined);
    expect(last.explanation.builder).toBe('classic');
    expect(last.deck.archetype).toBe('graveyard');
    // Scored by the picker as its style's plan, so it ranks with the other decks: a
    // Graveyard deck from a pool with no graveyard payoff scores nothing.
    expect(last.explanation.pick).toMatchObject({ score: 0, margin: 0 });
    expect(() => build(thinner, 'graveyard')).toThrow(BuildError);
    expect(() => build(thinner, 'graveyard')).toThrow(
      'Not enough cards to build Graveyard: your bulk list has few cards that use a full graveyard (0 of 6).',
    );
  });
});

describe('grow builder: plain shapes', () => {
  const index = new CardIndex(PACK);
  const shape = (style: string) =>
    buildDeck(
      { size: 60, colors: ['W'], settings: SETTINGS, style, requireStyle: true },
      bigPool(),
      index,
      CONFIG,
    );

  it('builds Aggro by name as an aggro deck', () => {
    const aggro = shape('aggro');
    const control = shape('control');
    expect(aggro.explanation.builder).toBe('grow');
    expect(aggro.deck.archetype).toBe('aggro');
    expect(aggro.deck.name).toBe('White Aggro 60');
    const min = CONFIG.archetypes.archetypes.find((a) => a.id === 'aggro')!.roleOverrides!['60']
      .earlyCreature!.min!;
    expect(aggro.explanation.roles['earlyCreature']!.have).toBeGreaterThanOrEqual(min);
    expect(aggro.explanation.lands.averageMv).toBeLessThan(control.explanation.lands.averageMv);
    expect(total(aggro.deck)).toBe(60);
  });
});

describe('grow builder: the commander counts once', () => {
  // A commander that reanimates is a Graveyard payoff of weight 1.
  const lead = card({
    name: 'Grave Captain, the Returned',
    mv: 4,
    manaCost: '{3}{U}',
    typeLine: 'Legendary Creature — Zombie Wizard',
    tags: ['reanimate-creature'],
    text: 'Whenever this creature attacks, return target creature card from your graveyard to the battlefield.',
  });

  function singleton(payoffs: number) {
    const f = fakePool({ looters: 8, payoffs, mill: 0, dual: false, creatures: 6, copies: 1 });
    const cards = [...Object.values(f.pool.entries)].map((e) => ({
      card: f.index.get(e.cardId)!,
      qty: e.cardId === f.index.find('Island')!.id ? 40 : 1,
    }));
    return pack([...cards, { card: lead, qty: 1 }], { payoffs: f.payoffs });
  }

  it('credits its job once in the pool tally', () => {
    const f = singleton(8);
    const cands = listCandidates(f.pool, f.index, CONFIG, SETTINGS, ['U'], 100).filter(
      (c) => c.facts.card.id !== lead.id,
    );
    const without = growViability(cands, CONFIG, 100).graveyard!;
    const withLead = growViability(cands, CONFIG, 100, factsFor(f.index, CONFIG, lead)).graveyard!;
    const payoff = (v: typeof without) => v.short.find((s) => s.floor === 'payoffWeight')!.have;
    expect(payoff(without)).toBe(8);
    expect(payoff(withLead)).toBe(9);
    expect(withLead.viable).toBe(false);
  });

  it('credits it once in the deck it builds', () => {
    const f = singleton(12);
    const r = buildDeck(
      { ...request(100, 'graveyard'), colors: [], commander: lead.id },
      f.pool,
      f.index,
      CONFIG,
    );
    expect(r.explanation.builder).toBe('grow');
    expect(r.deck.archetype).toBe('graveyard');
    expect(r.deck.name).toBe('Grave Captain Graveyard 100');
    expect(r.deck.cards[0]).toMatchObject({ cardId: lead.id, why: 'Commander' });
    expect(total(r.deck)).toBe(100);
    const spells = themeCount(r, f.index, 'graveyard', 100).payoffWeighted;
    const noted = /payoff weight ([\d.]+) of/.exec(r.explanation.notes[1]!)?.[1];
    expect(Number(noted)).toBe(spells + 1);
  });
});

describe('grow builder: routing', () => {
  const index = new CardIndex(PACK);
  const run = (req: Partial<BuildRequest>) =>
    buildDeck(
      { size: 60, colors: ['W'], settings: SETTINGS, ...req } as BuildRequest,
      bigPool(),
      index,
      CONFIG,
    );

  it('takes best fit and every style at every size but secondary styles and tribes', () => {
    expect(run({ style: 'tokens', requireStyle: true }).explanation.builder).toBe('grow');
    expect(run({ style: 'tokens', requireStyle: true, size: 40 }).explanation.builder).toBe('grow');
    expect(run({}).explanation.builder).toBe('grow');
    expect(run({ size: 40 }).explanation.builder).toBe('grow');
    expect(run({}).explanation.pick?.ranked?.length).toBeGreaterThan(1);
    expect(run({ style: 'tokens' }).explanation.builder).toBe('grow');
    // 20-card packets too, best fit ranked by the plan picker.
    expect(run({ size: 20 }).explanation.builder).toBe('grow');
    expect(run({ size: 20 }).explanation.pick?.ranked?.length).toBeGreaterThan(1);
    expect(run({ style: 'tokens', requireStyle: true, size: 20 }).explanation.builder).toBe('grow');
    expect(
      run({ style: 'tokens', secondary: 'aggro', requireStyle: true }).explanation.builder,
    ).toBe('classic');
    expect(
      run({ style: 'tokens', secondary: 'aggro', requireStyle: true, size: 20 }).explanation
        .builder,
    ).toBe('classic');
    const tribe: Partial<BuildRequest> = { style: 'tribal:Human', requireStyle: true };
    expect(growBuilds({ size: 60, colors: ['W'], settings: SETTINGS, ...tribe }, CONFIG)).toBe(
      false,
    );
    // The classic path declines a tribe outside Commander, as before.
    expect(() => run(tribe)).toThrow(BuildError);
  });

  it('pads a thin 20-card packet with lands rather than turning to the classic builder', () => {
    // Eleven one-drop copies: the land formula asks for 7 lands, and the pool fills 11 spell slots.
    const ids = [0, 1, 2, 3, 4, 5].map((i) => `w-creature-1-${i}`);
    const pool: Pool = {
      entries: Object.fromEntries(ids.map((id, i) => [id, { cardId: id, qty: i < 5 ? 2 : 1 }])),
      updatedAt: 't',
    };
    expect(scanPool(pool, index, CONFIG, SETTINGS, 20, ['W']).possible).toBe(true);
    for (const style of [undefined, 'aggro']) {
      const r = buildDeck(
        { size: 20, colors: ['W'], settings: SETTINGS, ...(style ? { style } : {}) },
        pool,
        index,
        CONFIG,
      );
      expect(r.explanation.builder).toBe('grow');
      expect(r.explanation.lands.count).toBe(9);
    }
  });

  it('says what a 20-card packet lacks when no plan fills it', () => {
    // Three- and four-drops ask for 8 lands, and with basics tracked the pool holds 7 Plains:
    // enough for the scan, which pads a deck of 13 or more spells with 7 lands.
    const ids = [3, 4].flatMap((mv) => [0, 1, 2, 3, 4, 5].map((i) => `w-creature-${mv}-${i}`));
    const pool: Pool = {
      entries: Object.fromEntries([
        ...ids.map((id) => [id, { cardId: id, qty: 2 }]),
        ['plains', { cardId: 'plains', qty: 7 }],
      ]),
      updatedAt: 't',
    };
    const tracked = { ...SETTINGS, unlimitedBasics: false };
    expect(scanPool(pool, index, CONFIG, tracked, 20, ['W']).possible).toBe(true);
    const req = { size: 20 as const, colors: ['W' as const], settings: tracked };
    expect(() => buildDeck(req, pool, index, CONFIG)).toThrow(
      /^Not enough cards for a 20-card White deck: too few lands \(.+\)\.$/,
    );
    expect(() => buildDeck({ ...req, style: 'aggro' }, pool, index, CONFIG)).toThrow(
      /^Not enough cards for a 20-card Aggro deck: too few lands \(.+\)\.$/,
    );
  });
});

describe('grow config', () => {
  it('rejects constants outside the ranges their meaning allows', () => {
    const c = JSON.parse(JSON.stringify(CONFIG)) as BulkBrewConfig;
    c.builderWeights.grow.nearMargin = 1.5;
    c.builderWeights.grow.setupTarget = 1;
    (c.builderWeights.grow as unknown as Record<string, unknown>)['fullSlot'] = 'half';
    const problems = validateConfig(c);
    expect(problems).toContain('builderWeights.grow.nearMargin: must be a number from 0 to 1');
    expect(problems).toContain('builderWeights.grow.setupTarget: must be above 1');
    expect(problems).toContain('builderWeights.grow.fullSlot: must be a number from 0 to 1');
    const { grow: _grow, ...rest } = c.builderWeights;
    const missing = { ...c, builderWeights: rest as BulkBrewConfig['builderWeights'] };
    expect(validateConfig(missing)).toContain('builderWeights.grow: missing');
    expect(validateConfig(CONFIG)).toEqual([]);
  });
});

describe('growViability and the scan', () => {
  const at = (o: FakeOptions, size: DeckSize = 60) => {
    const f = fakePool(o);
    return listCandidates(f.pool, f.index, CONFIG, SETTINGS, ['U'], size);
  };

  it('tells viable, short, and out apart with the phrase for the floor missed most', () => {
    const near = CONFIG.builderWeights.grow.nearMargin;
    const viable = growViability(at({}), CONFIG, 60).graveyard!;
    expect(viable).toMatchObject({ viable: true, short: [], lacks: '' });
    expect(viable.margin).toBeGreaterThanOrEqual(1);

    const short = growViability(at({ looters: 1, looterCopies: 1 }), CONFIG, 60).graveyard!;
    expect(short.viable).toBe(false);
    expect(short.margin).toBeGreaterThanOrEqual(near);
    expect(short.margin).toBeLessThan(1);
    expect(short.short).toEqual([{ floor: 'repeatable', have: 1, need: 2 }]);
    expect(short.lacks).toBe('few repeatable ways to fill the graveyard (1 of 2)');

    const out = growViability(at({ looters: 0, mill: 0, dual: false }), CONFIG, 60).graveyard!;
    expect(out.viable).toBe(false);
    expect(out.margin).toBeLessThan(near);
    expect(out.lacks).toBe('few cards that fill your graveyard (0 of 8)');
  });

  it('reports the rules at every size, a plain shape viable wherever the size builds', () => {
    const f = fakePool();
    for (const size of [60, 40, 20] as const) {
      const scan = scanPool(f.pool, f.index, CONFIG, SETTINGS, size, ['U']);
      const gy = scan.archetypes.find((a) => a.archetype === 'graveyard')!;
      expect(gy.rules).toMatchObject({ viable: true, lacks: '' });
      expect(scan.archetypes.find((a) => a.archetype === 'midrange')!.rules).toEqual({
        viable: true,
        margin: 1,
        lacks: '',
        floors: [],
      });
    }
  });
});
