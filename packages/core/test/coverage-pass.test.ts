// The labeller's coverage pass: shapes the effects layer reads by rule, each checked on cards
// that share it, with expectations written from the printed text (docs/guides/labels.md).
import { describe, expect, it } from 'vitest';
import cardNeeds from '../../../config/card-needs.json';
import labeller from '../../../config/labeller.json';
import labelsConfig from '../../../config/labels.json';
import type { CardNeedsConfig } from '../src/card-needs.ts';
import { cardEffects, type CardEffects, type EffectRecord } from '../src/labeller/effects.ts';
import { compileGrammar, type LabellerConfig } from '../src/labeller/grammar.ts';
import { cardLabels, compileLabels, type LabelsConfig } from '../src/labeller/labels.ts';
import { cardWants } from '../src/labeller/wants.ts';
import type { CardRecord } from '../src/types.ts';
import { COVERAGE_CARD } from './coverage-cards.ts';

const NEEDS = cardNeeds as unknown as CardNeedsConfig;
const LABELLER = labeller as unknown as LabellerConfig;
const GRAMMAR = compileGrammar(LABELLER, NEEDS);
const RULES = compileLabels(labelsConfig as unknown as LabelsConfig, LABELLER);

function card(name: string): CardRecord {
  const c = COVERAGE_CARD[name];
  if (!c) throw new Error(`no fixture record for ${name}`);
  return c;
}

const read = (name: string): CardEffects => cardEffects(card(name), GRAMMAR);
const records = (name: string): EffectRecord[] =>
  read(name).abilities.flatMap((a) => a.sentences.flatMap((s) => s.effects));
const unread = (name: string): string[] =>
  read(name).abilities.flatMap((a) =>
    a.sentences.flatMap((s) => (s.unread !== undefined ? [s.text] : [])),
  );
const labels = (name: string) => cardLabels(read(name), RULES, card(name));
const wants = (name: string) => cardWants(card(name), read(name), GRAMMAR);

describe('damage divided among targets', () => {
  it('reads how many targets the damage is divided among', () => {
    // "2 damage divided as you choose among one or two targets": at most two.
    const [bolt] = records('Forked Bolt');
    expect(bolt!.verb).toBe('damage');
    expect(bolt!.object?.count?.value).toBe(2);
    expect(bolt!.object?.upTo).toBe(true);
    // "X damage divided as you choose among any number of targets": no number at all.
    const [thunder] = records('Rolling Thunder');
    expect(thunder!.object?.count).toBeUndefined();
    expect(thunder!.object?.upTo).toBe(true);
    // "X damage divided evenly, rounded down, among any number of targets".
    const fire = records('Fireball').find((r) => r.verb === 'damage');
    expect(fire?.object?.upTo).toBe(true);
    expect(unread('Fireball')).toEqual([]);
  });

  it('labels damage among several targets as reaching several', () => {
    for (const name of ['Forked Bolt', 'Rolling Thunder']) {
      const removal = labels(name).find((l) => l.label === 'removal');
      expect(removal?.scope, name).toBe('several');
    }
  });

  it('reads counters distributed among one or two other targets', () => {
    const [put] = records('Cloudspire Skycycle').filter((r) => r.verb === 'put-counters');
    expect(put!.object?.count?.value).toBe(2);
    expect(put!.object?.upTo).toBe(true);
    expect(put!.object?.limits).toContain('another');
    // "Up to that many +1/+1 counters ... among any number of other target creatures".
    expect(unread('Lathiel, the Bounteous Dawn')).toEqual([]);
  });
});

describe('the times rider', () => {
  it('reads "incubate 2 twice" as two Incubators with two counters each', () => {
    const inc = records('Glissa, Herald of Predation').find((r) => r.detail === 'incubate');
    expect(inc?.token?.count).toEqual({ value: 2 });
    expect(inc?.amount).toEqual({ value: 2 });
    // "Incubate X twice, where X is the number of lands you control".
    const dawn = records('Glistening Dawn').find((r) => r.detail === 'incubate');
    expect(dawn?.token?.count).toEqual({ value: 2 });
  });

  it('leaves a cast of one card repeated four times unread', () => {
    expect(unread('The Octopus Official')).toContain(
      'If only one card remains, you may cast it without paying its mana cost four times.',
    );
  });
});

describe('a count of the player the effect names', () => {
  const each = (name: string) => records(name).find((r) => r.amount?.each)!.amount!.each!;

  it("counts that player's own lands, not everyone's", () => {
    // "Deals damage to that player equal to the number of snow lands they control".
    expect(each('Cold Snap').limits).toContain('named-player');
    // "Equal to the number of nonbasic lands that player controls", of a target player.
    expect(each('Anathemancer').limits).toContain('named-player');
    // "To each opponent equal to the number of lands that player controls": an opponent's.
    expect(each('Treacherous Terrain').whose).toBe('opponent');
  });

  it('wants no lands of a deck for a count of whichever player it hits', () => {
    // Cold Snap hits each player in turn, you too: your snow lands only hurt you.
    expect(wants('Cold Snap').some((w) => w.state === 'control')).toBe(false);
    // Anathemancer aims at a player, an opponent in play: their lands, not yours.
    expect(
      wants('Anathemancer')
        .filter((w) => w.state === 'control')
        .every((w) => w.opponents),
    ).toBe(true);
  });
});

describe('a qualifier after a list of card types', () => {
  it('gives a creature-only qualifier to the creature alone', () => {
    // "Destroy target artifact, enchantment, or creature with flying".
    const o = records('Airship Crash')[0]!.object!;
    expect(o.limits).toEqual([]);
    expect(o.alts).toEqual([
      { type: 'artifact', limits: [] },
      { type: 'enchantment', limits: [] },
      { type: 'creature', limits: ['keyword:flying'] },
    ]);
    // "Exile target artifact, enchantment, or creature with power 4 or greater".
    const x = records('Exorcise')[0]!.object!;
    expect(x.alts?.map((a) => a.limits)).toEqual([[], [], ['power>=4']]);
  });
});

describe('the same is true for other keywords', () => {
  it('reads one copy for each keyword, its condition naming that keyword', () => {
    const copies = records('Soulflayer').filter((r) => r.copyOf);
    expect(copies.map((r) => r.keywords?.[0])).toEqual([
      'first strike',
      'double strike',
      'deathtouch',
      'haste',
      'hexproof',
      'indestructible',
      'lifelink',
      'reach',
      'trample',
      'vigilance',
    ]);
    expect(copies[0]!.conditions?.[0]?.reads).toBe(
      "a creature card with first strike was exiled with this creature's delve ability",
    );
    expect(unread('Soulflayer')).toEqual([]);
    const trample = labels('Soulflayer').find((l) => l.keywords?.includes('trample'));
    expect(trample?.label).toBe('pump');
    expect(trample?.condition).toMatch(/with trample was exiled/);
  });

  it('keeps what the copied record names, and acts as often as it does', () => {
    // "It enters with a flying counter on it if ... The same is true for first strike, ...":
    // each counter goes on the card, once, as it enters.
    const copies = records('Indominus Rex, Alpha').filter((r) => r.copyOf);
    expect(copies.length).toBe(11);
    expect(copies.every((r) => r.object?.select === 'self')).toBe(true);
    const counters = labels('Indominus Rex, Alpha').filter((l) => l.ability === 0);
    expect(counters.length).toBeGreaterThan(0);
    expect(counters.every((l) => !l.repeatable)).toBe(true);
  });

  it('leaves a copy unread when its condition names an object, not a keyword', () => {
    // "Each opponent who controls more creatures than you can't cast creature spells. The same
    // is true for artifacts and enchantments": the condition would count artifacts.
    expect(unread('Ward of Bones')).toEqual(['The same is true for artifacts and enchantments.']);
  });
});
