import { describe, expect, it } from 'vitest';
import {
  cardTraits,
  deckTraits,
  FAMILIES,
  judgeByResults,
  scoreOf,
  type CardRecord,
  type DeckCards,
  type JudgeResultsConfig,
} from '../src/index.ts';
import judgeResults from '../../../config/judge-results.json';

const config = judgeResults as unknown as JudgeResultsConfig;

function card(id: string, over: Partial<CardRecord> = {}): CardRecord {
  return {
    id,
    name: id,
    layout: 'normal',
    manaCost: '{1}{G}',
    mv: 2,
    typeLine: 'Creature \u2014 Bear',
    text: '',
    colors: ['G'],
    identity: ['G'],
    keywords: [],
    power: '2',
    toughness: '2',
    types: ['creature'],
    rarity: 'common',
    tags: [],
    img: '',
    ...over,
  };
}
const basic = (id: string, color: 'G' | 'R') =>
  card(id, {
    typeLine: 'Basic Land',
    types: ['land'],
    mv: 0,
    manaCost: '',
    colors: [],
    identity: [color],
    produces: [color],
  });
const forest = basic('forest', 'G');
const mountain = basic('mountain', 'R');
const bears = (n: number, over?: Partial<CardRecord>) =>
  Array.from({ length: n }, (_, i) => [card(`bear-${i}`, over), 1] as const);
const deck: DeckCards = [...bears(23), [forest, 17]];

describe('the results model', () => {
  it('gives every weighed trait a family, once', () => {
    const all = FAMILIES.flatMap((f) => Object.keys(f.traits));
    expect(new Set(all).size).toBe(all.length);
    for (const t of Object.keys(config.weights)) expect(all).toContain(t);
    for (const t of Object.keys(deckTraits(deck))) expect(all).toContain(t);
  });

  it('gives no weight to rarity', () => {
    for (const t of ['uncommon', 'rare', 'mythic', 'legendary'])
      expect(config.weights[t] ?? 0).toBe(0);
  });

  it('reads the same deck the same in any order and under any name', () => {
    const other = [...deck].reverse().map(([c, n]) => [{ ...c, name: `x${c.name}` }, n] as const);
    expect(judgeByResults(other, 40, config)).toEqual(judgeByResults(deck, 40, config));
  });

  it('does not read popularity or tags', () => {
    const known = bears(1, { rank: 1, tags: ['removal', 'staple'] })[0]![0];
    expect(cardTraits(known)).toEqual(cardTraits(card('bear-0')));
  });

  it('reads body and keywords against the cost', () => {
    const big = cardTraits(card('big', { power: '4', toughness: '1', keywords: ['Flying'] }));
    expect(big).toMatchObject({ power: 2, toughness: -1, flying: 1, flyingPower: 4 });
  });

  it('prefers better bodies, and lands that pay for the spells', () => {
    const score = (cards: DeckCards) => judgeByResults(cards, 40, config).score;
    expect(score([...bears(23, { power: '3' }), [forest, 17]])).toBeGreaterThan(score(deck));
    expect(score([...bears(23), [forest, 9], [mountain, 8]])).toBeLessThan(score(deck));
  });

  it('gives no credit for lands far outside the range it learned', () => {
    const at = (lands: number) =>
      judgeByResults([...bears(40 - lands), [forest, lands]], 40, config).score;
    expect(at(10)).toBeLessThan(at(16));
    expect(at(24)).toBeLessThan(at(17));
  });

  it('states two or three reasons that agree with their points', () => {
    const { reasons, place } = judgeByResults(deck, 40, config);
    expect(reasons.length).toBeGreaterThanOrEqual(2);
    expect(reasons.length).toBeLessThanOrEqual(3);
    for (const r of reasons) {
      expect(r.text.startsWith(r.points > 0 ? 'Helps' : 'Hurts')).toBe(true);
      expect(r.text).not.toMatch(/\u2014|undefined|NaN/);
    }
    expect(place).toBeGreaterThanOrEqual(0);
    expect(place).toBeLessThanOrEqual(100);
  });

  it('holds a trait to the range it was fitted in', () => {
    const model = { weights: { meanCost: 1 }, ranges: { meanCost: [2, 4] as [number, number] } };
    expect(scoreOf({ meanCost: 9 }, model)).toBe(4);
  });
});
