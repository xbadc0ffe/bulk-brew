// The config bundle and default settings, imported from config/ at build
// time: config ships with each build of the app and changes only with a new
// build. Only the card data and learned data update by themselves (packUpdate.ts).

import {
  checkJudgeConfig,
  validateConfig,
  validateDisplayTags,
  type BulkBrewConfig,
  type DisplayTagsConfig,
  type JudgeConfig,
  type Settings,
} from '@bulk-brew/core';
import deckTemplates from '../../../../config/deck-templates.json';
import curveProfiles from '../../../../config/curve-profiles.json';
import roles from '../../../../config/roles.json';
import archetypes from '../../../../config/archetypes.json';
import synergyRules from '../../../../config/synergy-rules.json';
import landRules from '../../../../config/land-rules.json';
import builderWeights from '../../../../config/builder-weights.json';
import cardStrength from '../../../../config/card-strength.json';
import themeRules from '../../../../config/theme-rules.json';
import cardNeeds from '../../../../config/card-needs.json';
import themeBulk from '../../../../config/theme-bulk.json';
import settingsDefaults from '../../../../config/settings.defaults.json';
import displayTags from '../../../../config/display-tags.json';
import judge from '../../../../config/judge.json';
import learnedPlans from '../../../../config/learned/plans.json';
import learnedTags from '../../../../config/learned/tags.json';

export const CONFIG: BulkBrewConfig = {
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
} as unknown as BulkBrewConfig;

/** The short tags shown on cards and offered as filters. Never read by the builder. */
export const DISPLAY_TAGS = displayTags as unknown as DisplayTagsConfig;

/** The judge's limits, for the deck check. Not in CONFIG: no builder reads it, and no deck records it. */
export const JUDGE = judge as unknown as JudgeConfig;

/** Problems found in the shipped config; empty when it is valid. */
export const CONFIG_PROBLEMS: string[] = [
  ...validateConfig(CONFIG),
  ...validateDisplayTags(DISPLAY_TAGS, CONFIG),
  ...checkJudgeConfig(JUDGE),
];

if (CONFIG_PROBLEMS.length > 0) {
  console.error(`Bulk Brew config has ${CONFIG_PROBLEMS.length} problem(s):`, CONFIG_PROBLEMS);
}

export const DEFAULT_SETTINGS: Settings = settingsDefaults as unknown as Settings;
