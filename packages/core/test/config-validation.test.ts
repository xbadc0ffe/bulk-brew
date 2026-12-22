import { describe, expect, it } from 'vitest';
import {
  quotasOnLabels,
  resolveQuotas,
  validateConfig,
  type BulkBrewConfig,
} from '../src/config.ts';
import { effectiveQuotas } from '../src/scan.ts';
import { CONFIG } from './config.test.ts';

function clone(): BulkBrewConfig {
  return JSON.parse(JSON.stringify(CONFIG)) as BulkBrewConfig;
}

describe('validateConfig', () => {
  it('rejects unknown clause keys, which would otherwise match every card', () => {
    const c = clone();
    (c.roles.roles[0]!.match[0] as Record<string, unknown>)['anyTag'] = ['spot-removal'];
    expect(validateConfig(c).some((p) => p.includes('unknown key "anyTag"'))).toBe(true);
  });

  it('requires theme floors at every size, so no themed style falls back to the classic builder', () => {
    expect(validateConfig(CONFIG)).toEqual([]);
    const c = clone();
    delete c.themeRules.styles['mill']!.minimums!['40'];
    expect(validateConfig(c)).toEqual(['themeRules.styles.mill.minimums: give floors at 40 cards']);
  });

  it('rejects a clause made only of exclusions', () => {
    const c = clone();
    c.roles.roles[0]!.match = [{ excludeTypeLine: ['Curse'] }];
    expect(validateConfig(c).some((p) => p.includes('needs a positive condition'))).toBe(true);
  });

  it('checks role label clauses: no tags or derived facts, label fields need a label, regular expressions compile', () => {
    const c = clone();
    const labels = (extra: Record<string, unknown>) => {
      c.roles.roles[0]!.labels = [{ anyLabels: ['removal'], ...extra }];
      return validateConfig(c);
    };
    expect(labels({})).toEqual([]);
    expect(labels({ anyTags: ['removal'] })).toEqual([
      'roles.removal.labels[0]: "anyTags" reads tags; a label clause may not',
    ]);
    expect(labels({ derived: 'finisher' })).toEqual([
      'roles.removal.labels[0]: "derived" reads tags; a label clause may not',
    ]);
    expect(labels({ sides: ['mine'] })).toEqual([
      'roles.removal.labels[0].sides: unknown value "mine"',
    ]);
    expect(labels({ notLimits: ['('] })).toEqual([
      'roles.removal.labels[0].notLimits: bad regular expression "("',
    ]);
    expect(labels({ stats: ['('] })).toEqual([
      'roles.removal.labels[0].stats: bad regular expression "("',
    ]);
    expect(labels({ stats: [] })).toEqual([
      'roles.removal.labels[0].stats: must be a non-empty list of strings',
    ]);
    expect(labels({ notSameAbility: { sides: ['yours'] } })).toEqual([
      'roles.removal.labels[0].notSameAbility: must be a clause with "anyLabels"',
    ]);
    expect(labels({ sameAbility: { anyLabels: ['pump'], maxMv: 2 } })).toEqual([
      'roles.removal.labels[0].sameAbility: only label fields, not maxMv',
    ]);
    // A way out is none, one, or one with bounds on its mana; a life cost is a number.
    expect(labels({ unless: false, maxCostLife: 20 })).toEqual([]);
    expect(labels({ unless: { minMana: 2, maxMana: 3 } })).toEqual([]);
    const badUnless =
      'roles.removal.labels[0].unless: must be true, false, or { minMana, maxMana } with numbers';
    expect(labels({ unless: {} })).toEqual([badUnless]);
    expect(labels({ unless: { mana: 2 } })).toEqual([badUnless]);
    expect(labels({ unless: 'yes' })).toEqual([badUnless]);
    expect(labels({ unless: { minMana: 3, maxMana: 2 } })).toEqual([
      'roles.removal.labels[0].unless: minMana is above maxMana',
    ]);
    expect(labels({ maxCostLife: 'lots' })).toEqual([
      'roles.removal.labels[0].maxCostLife: must be a number',
    ]);
    c.roles.roles[0]!.labels = [{ unless: true, excludeTypes: ['land'] }];
    expect(validateConfig(c)).toContain('roles.removal.labels[0]: "unless" needs "anyLabels"');
    // Card fields alone hold as in a matcher, and exclusions sit fine beside a label.
    expect(labels({ excludeTypes: ['land'] })).toEqual([]);
    c.roles.roles[0]!.labels = [{ sides: ['yours'] }];
    expect(validateConfig(c)).toContain('roles.removal.labels[0]: label fields need "anyLabels"');
    c.roles.roles[0]!.labels = [{ excludeTypes: ['land'] }];
    expect(validateConfig(c).some((p) => p.includes('needs a positive condition'))).toBe(true);
  });

  it('rejects empty clauses and negative curve shares', () => {
    const c = clone();
    c.roles.roles[0]!.match = [{}];
    c.curveProfiles.profiles[0]!.shape = [1.2, -0.2, 0, 0, 0, 0, 0];
    const problems = validateConfig(c);
    expect(problems.some((p) => p.includes('empty clause'))).toBe(true);
    expect(problems.some((p) => p.includes('negative'))).toBe(true);
  });

  it('checks archetype type mix overrides against the merged template values', () => {
    const c = clone();
    const a = c.archetypes.archetypes.find((x) => x.kind === 'composition')!;
    a.typeMixOverrides = { creatureMin: 0.95 };
    expect(validateConfig(c).some((p) => p.includes('creatureMin exceeds creatureMax'))).toBe(true);
    // 0.65 fits every template's creatureMax but Commander's 0.6, where the grow builder merges it too.
    a.typeMixOverrides = { creatureMin: 0.65 };
    expect(validateConfig(c)).toEqual([
      `archetypes.${a.id}.typeMixOverrides: creatureMin exceeds creatureMax for size 100`,
    ]);
  });

  it('rejects a land cost above 0, which would reward a tapped or colorless land', () => {
    const c = clone();
    c.landRules.nonbasic.entersTapped = 0.5;
    c.landRules.nonbasic.colorlessOnly = 1;
    c.landRules.colors.entersTappedMulticolor = 0.5;
    expect(validateConfig(c)).toEqual([
      'landRules.nonbasic.entersTapped: must be 0 or less',
      'landRules.nonbasic.colorlessOnly: must be 0 or less',
      'landRules.colors.entersTappedMulticolor: must be 0 or less',
    ]);
  });

  it('rejects deck score weights that are all zero and fractional or negative best fit counts', () => {
    const c = clone();
    c.builderWeights.deckScore.weights = {
      strength: 0,
      roles: 0,
      curve: 0,
      typeMix: 0,
      synergy: 0,
      castability: 0,
    };
    c.builderWeights.bestFit = { synergyCandidates: -1, compositionCandidates: 2.5 };
    const problems = validateConfig(c);
    expect(problems.some((p) => p.includes('must not all be zero'))).toBe(true);
    expect(problems.some((p) => p.includes('builderWeights.bestFit'))).toBe(true);
  });

  it('checks card strength keywords, ranges, and copy caps', () => {
    const c = clone();
    delete (c.cardStrength as Partial<typeof c.cardStrength>).keywords;
    c.cardStrength.body.min = 3;
    c.cardStrength.body.max = -3;
    delete (c.deckTemplates.templates['60'] as Partial<(typeof c.deckTemplates.templates)['60']>)
      .copyCaps;
    const problems = validateConfig(c);
    expect(problems.some((p) => p.includes('cardStrength.keywords'))).toBe(true);
    expect(problems.some((p) => p.includes('cardStrength.body: min'))).toBe(true);
    expect(problems.some((p) => p.includes('copyCaps'))).toBe(true);
  });

  it('checks card strength effect label clauses as role label clauses, and effect labels unique', () => {
    const c = clone();
    const e = c.cardStrength.effects[0]!;
    e.labels = [{ anyLabels: ['removal'], limits: ['('], durations: ['while'], varies: true }];
    c.cardStrength.effects.push({ ...c.cardStrength.effects[1]!, label: e.label });
    expect(validateConfig(c)).toEqual([
      'cardStrength.effects[0].labels[0].limits: bad regular expression "("',
      `cardStrength.effects: duplicate label "${e.label}"`,
    ]);
    c.cardStrength.effects.pop();
    e.labels = [{ anyLabels: ['removal'], anyTags: ['removal'], varies: 'yes' } as never];
    expect(validateConfig(c)).toEqual([
      'cardStrength.effects[0].labels[0]: "anyTags" reads tags; a label clause may not',
      'cardStrength.effects[0].labels[0].varies: must be true or false',
    ]);
  });

  it('reports unknown role ids in quotas', () => {
    const c = clone();
    c.deckTemplates.templates['60']!.roles['notARole'] = { min: 1, target: 1 };
    expect(validateConfig(c).some((p) => p.includes('unknown role "notARole"'))).toBe(true);
  });

  it('checks quota entries: tag numbers in pairs, labels numbers well formed, no other keys', () => {
    const roles60 = (c: BulkBrewConfig) => c.deckTemplates.templates['60']!.roles;
    let c = clone();
    roles60(c)['finisher'] = { min: 3 };
    expect(validateConfig(c)).toEqual([
      'deckTemplates.60.roles.finisher: min and target must be numbers, min at least 0',
    ]);
    c = clone();
    roles60(c)['cardAdvantage'] = { min: 2, target: 4, labels: { min: 3, target: 1 } };
    expect(validateConfig(c)).toEqual([
      'deckTemplates.60.roles.cardAdvantage.labels: min 3 exceeds target 1',
    ]);
    c = clone();
    roles60(c)['cardAdvantage'] = { min: 2, target: 4, label: { min: 1, target: 3 } } as never;
    expect(validateConfig(c)).toContain('deckTemplates.60.roles.cardAdvantage: unknown keys label');
  });

  it('keeps an override to the packs its template entry gives numbers for', () => {
    const c = clone();
    const control = c.archetypes.archetypes.find((a) => a.id === 'control')!;
    control.roleOverrides!['60']['cardAdvantage'] = { min: 4, target: 7 };
    control.roleOverrides!['60']['cardFlow'] = { min: 1, target: 2, labels: { min: 2, target: 4 } };
    expect(validateConfig(c)).toEqual([
      'archetypes.control.roleOverrides.60.cardAdvantage: gives labels numbers only where the template does',
      'archetypes.control.roleOverrides.60.cardFlow: gives tag numbers only where the template does',
    ]);
  });
});

describe('quotas by reading', () => {
  const t60 = CONFIG.deckTemplates.templates['60']!;
  const control = CONFIG.archetypes.archetypes.find((a) => a.id === 'control');

  it('takes the labels numbers only on a pack the labeller read, while some role reads it', () => {
    expect(quotasOnLabels(CONFIG, true)).toBe(true);
    expect(quotasOnLabels(CONFIG, false)).toBe(false);
    const onTags = clone();
    for (const r of onTags.roles.roles) delete r.labels;
    expect(quotasOnLabels(onTags, true)).toBe(false);
  });

  it('reads the labels numbers where an entry gives them', () => {
    // Card flow gives only labels numbers, so it asks nothing of a pack read from tags alone.
    expect(resolveQuotas(t60.roles, false)['cardAdvantage']).toEqual({ min: 2, target: 4 });
    expect(resolveQuotas(t60.roles, false)['cardFlow']).toBeUndefined();
    expect(resolveQuotas(t60.roles, true)['cardAdvantage']).toEqual(
      t60.roles['cardAdvantage']!.labels,
    );
    expect(resolveQuotas(t60.roles, true)['cardFlow']).toEqual(t60.roles['cardFlow']!.labels);
    expect(resolveQuotas(t60.roles, true)['removal']).toEqual(t60.roles['removal']!.labels);
    // An entry with no labels numbers keeps its numbers on either pack.
    expect(resolveQuotas(t60.roles, true)['finisher']).toEqual(t60.roles['finisher']);
  });

  it('applies the archetype overrides before reading them, in template key order', () => {
    const q = effectiveQuotas(t60, control, true);
    expect(q['cardAdvantage']).toEqual(control!.roleOverrides!['60']['cardAdvantage']!.labels);
    // The template's roles first, then the ones only the override names.
    expect(Object.keys(q).slice(0, Object.keys(t60.roles).length)).toEqual(Object.keys(t60.roles));
    expect(effectiveQuotas(t60, control, false)['cardAdvantage']).toEqual({ min: 4, target: 7 });
  });
});
