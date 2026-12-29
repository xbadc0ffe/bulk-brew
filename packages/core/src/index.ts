// Public surface of the Bulk Brew core. Everything here is platform-free:
// no DOM, no Node APIs, no network. Shells (web, mobile) call into this.

export * from './types.ts';
export * from './decklist.ts';
export * from './names.ts';
export * from './images.ts';
export * from './pack.ts';
export * from './resolve.ts';
export * from './pool.ts';
export * from './config.ts';
export * from './matchers.ts';
export * from './roles.ts';
export * from './candidates.ts';
export * from './scan.ts';
export * from './lands.ts';
export * from './colors.ts';
export * from './strength.ts';
export * from './card-score.ts';
export * from './builder.ts';
export * from './grow.ts';
export * from './options.ts';
export * from './best-decks.ts';
export * from './commander.ts';
export * from './decks.ts';
export * from './export.ts';
export * from './csv.ts';
export * from './backup.ts';
export * from './display-tags.ts';
export * from './learned.ts';
export * from './plan.ts';
export * from './theme-rules.ts';
export * from './labeller/structure.ts';
export {
  checkLabeller,
  compileGrammar,
  type Grammar,
  type LabellerConfig,
  type Select,
  type Whose,
} from './labeller/grammar.ts';
export type { Amount, EffectObject, ManaSpec, TokenSpec } from './labeller/phrases.ts';
export * from './labeller/effects.ts';
export * from './labeller/labels.ts';
export * from './labeller/wants.ts';
export {
  checkWants,
  compileWants,
  type MakerRule,
  type WantsConfig,
  type WantTemplate,
} from './labeller/wants-grammar.ts';
export * from './reading.ts';
export * from './card-needs.ts';
export * from './needs-wants.ts';
export * from './deck-credits.ts';
export * from './deck-themes.ts';
export * from './replace.ts';
export * from './agreement.ts';
export * from './judge/config.ts';
export * from './judge/mana.ts';
export * from './judge/odds.ts';
export * from './judge/goldfish.ts';
export * from './judge/checks.ts';
export * from './judge/traits.ts';
export * from './judge/results.ts';
