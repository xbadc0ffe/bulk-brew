import { describe, expect, it } from 'vitest';
import {
  cardStructure,
  type AbilityStructure,
  type CardStructure,
  type TextPart,
} from '../src/labeller/structure.ts';
import { ruleText } from '../src/theme-rules.ts';
import type { CardRecord } from '../src/types.ts';
import { CONFIG } from './config.test.ts';
import { LABEL_CARD } from './label-cards.ts';
import { needsCard } from './needs-cards.ts';
import { structureCard } from './structure-cards.ts';

/** Every part of every ability, named. */
function partsOf(a: AbilityStructure): [string, TextPart][] {
  const out: [string, TextPart][] = [['body', a.body]];
  for (const k of ['cost', 'trigger', 'condition', 'choice'] as const)
    if (a[k]) out.push([k, a[k]]);
  for (const k of a.keywords ?? []) out.push(['keyword', k]);
  for (const s of a.sentences) out.push(['sentence', s]);
  return out;
}

/** The card's structure, after checking that every offset points at its printed text. */
function read(card: CardRecord): CardStructure {
  const st = cardStructure(card, CONFIG);
  const text = ruleText(card);
  expect(st.text).toBe(text);
  for (const a of st.abilities) {
    expect(text.slice(a.start, a.end)).toBe(a.text);
    for (const [, p] of partsOf(a)) {
      expect(text.slice(p.start, p.end)).toBe(p.text);
      expect(p.start).toBeGreaterThanOrEqual(a.body.start);
      expect(p.end).toBeLessThanOrEqual(a.body.end);
    }
  }
  return st;
}

const normalized = (parts: readonly TextPart[] | undefined) =>
  (parts ?? []).map((p) => p.normalized);

describe('the card structure', () => {
  it('reads a line of keywords as keyword abilities, one part each', () => {
    const st = read(structureCard('Mantis Rider'));
    expect(st.abilities).toHaveLength(1);
    const [a] = st.abilities;
    expect(a!.shape).toBe('keyword');
    expect(normalized(a!.keywords)).toEqual(['Flying', 'vigilance', 'haste']);
    expect(a!.keywords!.map((k) => k.start)).toEqual([0, 8, 19]);
    expect(a!.sentences).toEqual([]);
    // One keyword to a line, reminder text removed.
    const nighthawk = read(needsCard('Vampire Nighthawk'));
    expect(nighthawk.abilities.map((x) => x.shape)).toEqual(['keyword', 'keyword', 'keyword']);
    expect(nighthawk.abilities.map((x) => x.body.normalized)).toEqual([
      'Flying',
      'Deathtouch',
      'Lifelink',
    ]);
  });

  it('splits an activated ability at its cost, with the card itself as ~', () => {
    const [a] = read(structureCard('Sakura-Tribe Elder')).abilities;
    expect(a!.shape).toBe('activated');
    expect(a!.cost!.text).toBe('Sacrifice this creature');
    expect(a!.cost!.normalized).toBe('Sacrifice ~');
    expect(normalized(a!.sentences)).toEqual([
      'Search your library for a basic land card, put that card onto the battlefield tapped, then shuffle.',
    ]);
    expect(a!.sentences[0]!.start).toBe('Sacrifice this creature: '.length);
  });

  it('splits a triggered ability into its event, intervening if, and effect', () => {
    const [a] = read(structureCard('Donatello, Turtle Techie')).abilities;
    expect(a!.shape).toBe('triggered');
    // The short name before the comma is the card too.
    expect(a!.trigger!.text).toBe('Donatello enters');
    expect(a!.trigger!.normalized).toBe('~ enters');
    expect(a!.condition!.normalized).toBe('you control an artifact');
    expect(normalized(a!.sentences)).toEqual(['draw a card.']);
  });

  it('reads Saga chapters with their numbers', () => {
    const st = read(needsCard('The Eldest Reborn'));
    expect(st.abilities.map((a) => a.shape)).toEqual(['chapter', 'chapter', 'chapter']);
    expect(st.abilities.map((a) => a.chapters)).toEqual([[1], [2], [3]]);
    expect(st.abilities[1]!.body.normalized).toBe('Each opponent discards a card.');
    expect(st.abilities[1]!.body.start).toBe(st.abilities[1]!.start + 'II — '.length);
  });

  it('gives each Class ability its level', () => {
    const st = read(structureCard('Wizard Class'));
    expect(st.abilities.map((a) => [a.shape, a.level])).toEqual([
      ['static', undefined],
      ['activated', 2],
      ['triggered', 2],
      ['activated', 3],
      ['triggered', 3],
    ]);
    expect(st.abilities[1]!.cost!.normalized).toBe('{2}{U}');
    expect(st.abilities[2]!.trigger!.normalized).toBe('~ becomes level 2');
  });

  it("reads a leveler's headers and stat lines as no ability", () => {
    const st = read(structureCard('Beastbreaker of Bala Ged'));
    expect(st.lines).toBe(6);
    expect(st.abilities.map((a) => [a.text, a.shape, a.level])).toEqual([
      ['Level up {2}{G}', 'keyword', undefined],
      ['Trample', 'keyword', 4],
    ]);
  });

  it('reads a modal spell as a header and its bullets as modes', () => {
    const st = read(structureCard('Abzan Charm'));
    expect(st.abilities.map((a) => [a.shape, a.parent])).toEqual([
      ['modal', undefined],
      ['mode', 0],
      ['mode', 0],
      ['mode', 0],
    ]);
    expect(st.abilities[0]!.choice!.normalized).toBe('Choose one —');
    expect(st.abilities[0]!.sentences).toEqual([]);
    expect(st.abilities[2]!.body.normalized).toBe('You draw two cards and you lose 2 life.');
  });

  it('gives bullets after a triggered "choose one" its trigger as their header', () => {
    const st = read(structureCard('Cosmogrand Zenith'));
    expect(st.abilities.map((a) => [a.shape, a.parent])).toEqual([
      ['triggered', undefined],
      ['mode', 0],
      ['mode', 0],
    ]);
    expect(st.abilities[0]!.trigger!.normalized).toBe('you cast your second spell each turn');
  });

  it('reads Spree modes with their costs', () => {
    const st = read(structureCard('Explosive Derailment'));
    expect(st.abilities.map((a) => [a.shape, a.modeCost])).toEqual([
      ['keyword', undefined],
      ['mode', '+ {2}'],
      ['mode', '+ {2}'],
    ]);
    const mode = st.abilities[1]!;
    expect(mode.body.normalized).toBe('~ deals 4 damage to target creature.');
    expect(mode.body.text).toBe('Explosive Derailment deals 4 damage to target creature.');
  });

  it('reads an adventure as two faces, each name the card itself', () => {
    const st = read(structureCard('Bonecrusher Giant // Stomp'));
    expect(st.abilities.map((a) => a.face)).toEqual([0, 1]);
    const [giant, stomp] = st.abilities;
    expect(giant!.shape).toBe('triggered');
    expect(giant!.trigger!.normalized).toBe('~ becomes the target of a spell');
    expect(normalized(giant!.sentences)).toEqual(["~ deals 2 damage to that spell's controller."]);
    expect(normalized(stomp!.sentences)).toEqual([
      "Damage can't be prevented this turn.",
      '~ deals 2 damage to any target.',
    ]);
    expect(stomp!.sentences[1]!.text).toBe('Stomp deals 2 damage to any target.');
  });

  it('reads a modal double-faced card as two faces', () => {
    const st = read(structureCard('Valakut Awakening // Valakut Stoneforge'));
    expect(st.abilities.map((a) => [a.face, a.text])).toEqual([
      [
        0,
        'Put any number of cards from your hand on the bottom of your library, then draw that many cards plus one.',
      ],
      [1, 'This land enters tapped.'],
      [1, '{T}: Add {R}.'],
    ]);
    expect(st.abilities[1]!.body.normalized).toBe('~ enters tapped.');
    expect(st.abilities[2]!.shape).toBe('activated');
    expect(st.abilities[2]!.cost!.normalized).toBe('{T}');
  });

  it('sets an ability word aside', () => {
    const [a] = read(structureCard('Evolution Sage')).abilities;
    expect(a!.abilityWord).toBe('Landfall');
    expect(a!.shape).toBe('triggered');
    expect(a!.body.normalized).toBe('Whenever a land you control enters, proliferate.');
    expect(a!.trigger!.normalized).toBe('a land you control enters');
    // The reminder text is gone.
    expect(normalized(a!.sentences)).toEqual(['proliferate.']);
  });

  it('keeps a trigger that ends in a villainous choice whole', () => {
    // "At the beginning of your end step, ... Then each opponent who lost 3 or more life this
    // turn faces a villainous choice — You draw a card, or that player discards a card."
    const st = read(LABEL_CARD['Davros, Dalek Creator']!);
    const a = st.abilities.find((x) => /villainous/.test(x.text))!;
    expect(a.abilityWord).toBeUndefined();
    expect(a.shape).toBe('triggered');
  });

  it('is cached per card and config', () => {
    const card = structureCard('Evolution Sage');
    expect(cardStructure(card, CONFIG)).toBe(cardStructure(card, CONFIG));
  });
});
