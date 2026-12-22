// Misreads the fresh card checks of the consumers found, each fixed by a rule shared by every
// card of its shape (docs/guides/labels.md), on real cards (fresh-checks-cards.ts).
import { describe, expect, it } from 'vitest';
import cardNeeds from '../../../config/card-needs.json';
import labeller from '../../../config/labeller.json';
import labelsConfig from '../../../config/labels.json';
import type { CardNeedsConfig } from '../src/card-needs.ts';
import { cardEffects } from '../src/labeller/effects.ts';
import { compileGrammar, type LabellerConfig } from '../src/labeller/grammar.ts';
import {
  cardLabels,
  compileLabels,
  type CardLabel,
  type LabelsConfig,
} from '../src/labeller/labels.ts';
import { FRESH_CARD } from './fresh-checks-cards.ts';

const GRAMMAR = compileGrammar(
  labeller as unknown as LabellerConfig,
  cardNeeds as unknown as CardNeedsConfig,
);
const RULES = compileLabels(
  labelsConfig as unknown as LabelsConfig,
  labeller as unknown as LabellerConfig,
);

function labelsOf(name: string, label?: string): CardLabel[] {
  const c = FRESH_CARD[name];
  if (!c) throw new Error(`no fixture card ${name}`);
  return cardLabels(cardEffects(c, GRAMMAR), RULES, c).filter((l) => !label || l.label === label);
}

describe('answers', () => {
  it('reads damage prevented from a target named only in an amount as tempo', () => {
    expect(labelsOf('Dazzling Reflection', 'tempo')[0]).toMatchObject({
      kind: 'prevent',
      side: 'opponents',
      object: ['creature'],
    });
  });

  it('gives no steal for control an opponent gains', () => {
    const steals = labelsOf('Captivating Glance', 'steal');
    expect(steals).toHaveLength(1);
    expect(steals[0]?.condition).toBe('if you win');
  });

  it('reads an exchange of control as its own kind of steal', () => {
    expect(labelsOf('Confusion in the Ranks', 'steal')[0]?.kind).toBe('exchange');
  });

  it('lets Equipment attached to the target ride with its removal', () => {
    expect(labelsOf('Blastfire Bolt', 'sweeper')).toEqual([]);
    expect(labelsOf('Blastfire Bolt', 'removal')[0]?.kind).toBe('burn');
  });

  it('reads a toughness loss that leaves the creature alive as a pump', () => {
    expect(labelsOf('Blood Lust', 'removal')).toEqual([]);
    expect(labelsOf('Blood Lust', 'pump').map((l) => l.stats)).toEqual(['+4/-4', '+4/-X']);
  });

  it('reads counters put on whatever a trigger names as on all of them', () => {
    expect(labelsOf('Temporal Distortion', 'lockdown')).toEqual([]);
    expect(labelsOf('Temporal Distortion', 'stax')[0]).toMatchObject({
      kind: 'freeze',
      scope: 'all',
      side: 'both',
    });
  });

  it('reads a return of your own permanent on a branch as a blink of yours', () => {
    expect(labelsOf('Unyielding Gatekeeper', 'removal')[0]?.side).toBe('opponents');
    expect(labelsOf('Unyielding Gatekeeper', 'blink')[0]).toMatchObject({ side: 'yours' });
    expect(labelsOf('Unyielding Gatekeeper', 'blink')[0]?.condition).toBeUndefined();
    expect(labelsOf('Unyielding Gatekeeper', 'token-maker')[0]?.side).toBe('opponents');
    expect(labelsOf('Parting Gust', 'blink')[0]).toMatchObject({
      side: 'yours',
      choice: "if the gift wasn't promised",
    });
  });
});

describe('cards', () => {
  it('counts the half of a pile split you keep', () => {
    expect(labelsOf('Fact or Fiction', 'card-advantage')[0]?.cards).toEqual({
      gained: 3,
      spent: 0,
    });
    expect(labelsOf('Steam Augury', 'card-advantage')[0]?.cards).toEqual({ gained: 2, spent: 0 });
    expect(labelsOf('Split the Spoils', 'card-advantage')[0]).toMatchObject({
      kind: 'regrowth',
      cards: { gained: 2, spent: 0 },
    });
    expect(labelsOf('Truth or Tale', 'card-flow')[0]?.cards).toEqual({ gained: 1, spent: 0 });
  });

  it('counts an enter draw given to every Sliver once', () => {
    expect(labelsOf('Dormant Sliver', 'card-advantage')).toEqual([]);
    expect(labelsOf('Dormant Sliver', 'card-flow')[0]?.cards).toEqual({ gained: 1, spent: 0 });
  });

  it('leaves a sure return unconditional beside its backup draw', () => {
    const l = labelsOf('Roots of Wisdom', 'card-advantage')[0];
    expect(l?.kind).toBe('regrowth');
    expect(l?.condition).toBeUndefined();
  });

  it("reads a draw on the card's own mutating as once", () => {
    expect(labelsOf('Dreamtail Heron', 'card-flow')[0]?.repeatable).toBe(false);
  });
});

describe('mana and bodies', () => {
  it("reads a Heartwood token's mana as ramp", () => {
    expect(labelsOf('Heartwood Crafter // Soul Tether', 'ramp').some((l) => l.face === 1)).toBe(
      true,
    );
  });

  it('gives no ramp for mana stored in counters bought with more mana', () => {
    expect(labelsOf('Iceberg', 'ramp')).toEqual([]);
  });

  it('reads haste the turn the card enters as one turn', () => {
    const haste = labelsOf('Keldon Strike Team', 'pump')[0];
    expect(haste).toMatchObject({ repeatable: false, duration: 'end-of-turn' });
    expect(haste?.condition).toBeUndefined();
  });

  it('reads counters a card returns with as once', () => {
    expect(labelsOf('Phoenix Chick', 'counters')[0]?.repeatable).toBe(false);
    expect(labelsOf('Phoenix Chick', 'recursion')[0]?.repeatable).toBe(true);
  });
});
