// Review arm: the current builder with theme jobs back on their tag and text
// rules, as a pack without the reading reads them, while roles, strength,
// card needs, and lands keep the labeller's reading. Each style's `labels`
// block (the tribe template's too) is left out, and the bulk baseline's `read`
// block is computed again from the pack with those rules, so a pool's
// richness reads both sides of its ratio the same way. REVIEW_TAGS_STYLES
// names the styles to take back ("tokens,tribes"; "aristocrats.payoff" for one
// side); by default every style. docs/evaluation.md, "Theme jobs on the reading".

import {
  buildDeck,
  type BulkBrewConfig,
  type ThemeRulesFile,
  type ThemeStyleRules,
} from '@bulk-brew/core';
import { computeThemeBulk } from '../../theme-bulk.ts';
import type { BuilderVersion, PrepareContext } from '../version.ts';
import { headNotes, toBuildRequest, toBuiltDeck } from './head.ts';

/** The styles and sides REVIEW_TAGS_STYLES names, or every one ("all"). */
export function tagsStyles(env = process.env.REVIEW_TAGS_STYLES): string[] | 'all' {
  const list = (env ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
  return list.length === 0 || list.includes('all') ? 'all' : [...new Set(list)].sort();
}

/** A style's rules with the named sides of its `labels` left out (all of them for its bare id). */
function withoutLabels(s: ThemeStyleRules, id: string, pick: string[] | 'all'): ThemeStyleRules {
  if (!s.labels) return s;
  const whole = pick === 'all' || pick.includes(id);
  const sides = whole
    ? ['setup', 'payoff']
    : ['setup', 'payoff'].filter((x) => pick.includes(`${id}.${x}`));
  if (sides.length === 0) return s;
  const labels = { ...s.labels };
  for (const side of sides) delete labels[side as 'setup' | 'payoff'];
  const { labels: _, ...rest } = s;
  // Exclusions alone give nothing: a block with no side left goes whole.
  return labels.setup || labels.payoff ? { ...rest, labels } : rest;
}

/** The theme rules with the named styles' label rules left out ("tribes" names the tribe template). */
export function rulesOnTags(rules: ThemeRulesFile, pick: string[] | 'all'): ThemeRulesFile {
  const styles = Object.fromEntries(
    Object.entries(rules.styles).map(([id, s]) => [id, withoutLabels(s, id, pick)]),
  );
  return {
    ...rules,
    styles,
    ...(rules.tribes ? { tribes: withoutLabels(rules.tribes, 'tribes', pick) } : {}),
  };
}

const cache = new WeakMap<object, Map<string, BulkBrewConfig>>();

/** The config with the named theme jobs on tags and a baseline computed for them, once per config and pick. */
export function configOnTags(ctx: PrepareContext, pick = tagsStyles()): BulkBrewConfig {
  const key = pick === 'all' ? 'all' : pick.join(',');
  let byPick = cache.get(ctx.config);
  if (!byPick) cache.set(ctx.config, (byPick = new Map()));
  let out = byPick.get(key);
  if (!out) {
    const { themeBulk: _, ...rest } = ctx.config;
    const config: BulkBrewConfig = {
      ...rest,
      themeRules: rulesOnTags(ctx.config.themeRules, pick),
    };
    out = ctx.config.themeBulk
      ? { ...config, themeBulk: computeThemeBulk(ctx.index.pack, config) }
      : config;
    byPick.set(key, out);
  }
  return out;
}

const tags: BuilderVersion = {
  id: 'tags',
  label: 'Current builder, theme jobs on tags',
  notes:
    "buildDeck from the current core and config with the theme rules' label rules left out (the styles REVIEW_TAGS_STYLES names, else all) and the bulk baseline's reading block computed for those rules; every other reader keeps the reading. Ignores the seed.",
  prepare(ctx) {
    const pick = tagsStyles();
    configOnTags(ctx, pick);
    return `${headNotes(ctx)} Theme jobs on tags: ${pick === 'all' ? 'all' : pick.join(', ')}.`;
  },
  build(ctx) {
    const config = configOnTags(ctx);
    return toBuiltDeck(
      buildDeck(toBuildRequest(ctx.request, ctx.settings), ctx.pool, ctx.index, config),
    );
  },
};

export default tags;
