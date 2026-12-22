import { describe, expect, it } from 'vitest';
import { validateConfig, type BulkBrewConfig } from '../src/config.ts';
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
    expect(labels({ notSameAbility: { sides: ['yours'] } })).toEqual([
      'roles.removal.labels[0].notSameAbility: must be a clause with "anyLabels"',
    ]);
    expect(labels({ sameAbility: { anyLabels: ['pump'], maxMv: 2 } })).toEqual([
      'roles.removal.labels[0].sameAbility: only label fields, not maxMv',
    ]);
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

  it('reports unknown role ids in quotas', () => {
    const c = clone();
    c.deckTemplates.templates['60']!.roles['notARole'] = { min: 1, target: 1 };
    expect(validateConfig(c).some((p) => p.includes('unknown role "notARole"'))).toBe(true);
  });
});
