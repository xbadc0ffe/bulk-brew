import { describe, expect, it } from 'vitest';
import deckTemplates from '../../../config/deck-templates.json';
import curveProfiles from '../../../config/curve-profiles.json';
import roles from '../../../config/roles.json';
import archetypes from '../../../config/archetypes.json';
import synergyRules from '../../../config/synergy-rules.json';
import landRules from '../../../config/land-rules.json';
import builderWeights from '../../../config/builder-weights.json';
import cardStrength from '../../../config/card-strength.json';
import themeRules from '../../../config/theme-rules.json';
import cardNeeds from '../../../config/card-needs.json';
import themeBulk from '../../../config/theme-bulk.json';
import cardScore from '../../../config/card-score.json';
import learnedPlans from '../../../config/learned/plans.json';
import learnedTags from '../../../config/learned/tags.json';
import settingsDefaults from '../../../config/settings.defaults.json';
import {
  archetypeById,
  configVersion,
  collectTagReferences,
  curveProfileFor,
  templateFor,
  validateConfig,
  validateSettings,
  type BulkBrewConfig,
} from '../src/config.ts';

export const CONFIG = {
  deckTemplates,
  curveProfiles,
  roles,
  archetypes,
  synergyRules,
  landRules,
  builderWeights,
  cardStrength,
  themeRules,
  cardNeeds,
  themeBulk,
  learned: { plans: learnedPlans, tags: learnedTags },
  cardScore,
} as unknown as BulkBrewConfig;

/** The shipped config without the learned data: the hand-set minimums and best fit by deck score. */
export const HAND_CONFIG: BulkBrewConfig = (() => {
  const { learned: _learned, ...rest } = CONFIG;
  return rest;
})();

describe('shipped config', () => {
  it('validates with no problems', () => {
    expect(validateConfig(CONFIG)).toEqual([]);
  });

  it('has a template, default curve profile, and fallback archetype for every size', () => {
    for (const size of [60, 40, 20] as const) {
      const t = templateFor(CONFIG, size);
      expect(t.size).toBe(size);
      expect(curveProfileFor(CONFIG, t.curveProfile).shape).toHaveLength(7);
      expect(t.baseLands).toBeGreaterThanOrEqual(t.landFormula.min);
      expect(t.baseLands).toBeLessThanOrEqual(t.landFormula.max);
    }
    expect(archetypeById(CONFIG, 'midrange').kind).toBe('composition');
  });

  it('references tags in every synergy archetype', () => {
    expect(collectTagReferences(CONFIG).size).toBeGreaterThan(40);
  });

  it('joins file versions into one string', () => {
    expect(configVersion(CONFIG)).toMatch(
      /^t\d+\.c\d+\.r\d+\.a\d+\.s\d+\.l\d+\.w\d+\.k\d+\.h\d+\.n\d+\.q[0-9a-z]+\.p[0-9a-z]+\.g[0-9a-z]+$/,
    );
  });
});

/** Deep copy without DOM or Node globals, since the core targets plain ES. */
function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

describe('validateConfig', () => {
  it('reports unknown roles, bad shapes, and missing versions', () => {
    const broken = clone(CONFIG);
    broken.deckTemplates.templates['60']!.roles['notARole'] = { min: 1, target: 2 };
    broken.curveProfiles.profiles[0]!.shape = [1, 0, 0];
    broken.archetypes.archetypes[0]!.curveProfile = 'nope';
    const problems = validateConfig(broken);
    expect(problems.some((p) => p.includes('unknown role "notARole"'))).toBe(true);
    expect(problems.some((p) => p.includes('shape needs 7 numbers'))).toBe(true);
    expect(problems.some((p) => p.includes('unknown curve profile "nope"'))).toBe(true);

    const noVersion = clone(CONFIG);
    noVersion.roles.version = '';
    expect(validateConfig(noVersion)).toEqual(['roles: version must be a non-empty string']);
  });

  it('rejects clauses that only exclude', () => {
    const broken = clone(CONFIG);
    broken.roles.roles[0]!.match = [{ excludeTags: ['x'] }];
    expect(validateConfig(broken).some((p) => p.includes('needs a positive condition'))).toBe(true);
  });

  it('reports role overrides for a size the builder never reads, and bad number words', () => {
    const broken = clone(CONFIG);
    const aggro = broken.archetypes.archetypes.find((a) => a.id === 'aggro')!;
    (aggro.roleOverrides as Record<string, unknown>)['100'] = {};
    broken.cardNeeds.vocabulary.numbers['two'] = 2.5;
    const problems = validateConfig(broken);
    expect(problems).toContain('archetypes.aggro.roleOverrides: size "100" is not 60, 40, or 20');
    expect(problems).toContain(
      'cardNeeds: vocabulary.numbers.two: must be a whole number of 0 or more',
    );
  });

  it('checks the tags the land code and the theme tag credits read', () => {
    const refs = collectTagReferences(CONFIG);
    for (const t of ['fetchland', 'tutor-land-basic-forest', 'utility-land', 'draft-matters'])
      expect(refs.has(t)).toBe(true);
    const credited = clone(CONFIG);
    credited.cardNeeds.credits.themeTags['not-a-tag'] = '\\bx\\b';
    expect(collectTagReferences(credited).has('not-a-tag')).toBe(true);
  });

  it('checks the tags the learned config weighs and pairs', () => {
    const learned = clone(CONFIG);
    learned.learned!.tags.fit['aristocrats'] = { 'fit-tag': 2 };
    learned.learned!.tags.pairs.push(['pair-a', 'pair-b', 2]);
    const refs = collectTagReferences(learned);
    for (const t of ['fit-tag', 'pair-a', 'pair-b']) expect(refs.has(t)).toBe(true);
  });
});

describe('validateSettings', () => {
  it('passes the shipped defaults and reports bad values', () => {
    expect(validateSettings(settingsDefaults)).toEqual([]);
    const bad = { ...clone(settingsDefaults), showArt: 'no', rarities: ['common', 'special'] };
    bad.maxCopies['60'] = 0;
    expect(validateSettings(bad)).toEqual([
      'settings.maxCopies.60: must be a whole number of at least 1',
      'settings.showArt: must be true or false',
      'settings.rarities: must be a list of common, uncommon, rare, mythic',
    ]);
  });
});
