// Short, plain tags for showing and filtering cards ("Removal", "Card
// advantage", "+1/+1"). Judgment lives in config/display-tags.json; this file
// only evaluates it. Display tags never affect a build.

import {
  checkLabelMatcher,
  checkMatcher,
  type BulkBrewConfig,
  type LabelClause,
  type Matcher,
  type RoleDef,
} from './config.ts';
import type { CardFacts } from './candidates.ts';
import { themeCredit } from './card-needs.ts';
import { cardThemeSides } from './deck-themes.ts';
import { cardMeets } from './roles.ts';
import type { CardRecord, DeckSize } from './types.ts';

export interface DisplayTagDef {
  id: string;
  /** One or two words, shown in a bubble. */
  label: string;
  description: string;
  /** Config role ids that count for this tag. */
  roles?: string[];
  /**
   * Config role ids that do not give the tag but, in a deck view, take it
   * away from a card that holds one and earns none there. For a tag defined
   * more narrowly than its role, so the role cannot widen it.
   */
  earnRoles?: string[];
  /** Archetype ids whose setup or payoff jobs (theme rules) count for this tag. */
  styles?: string[];
  /** Tagger slugs, keywords, or types that count for this tag: a pack without the reading, and the fallback. */
  match?: Matcher;
  /** Label clauses that count for this tag where the pack carries the reading (roles.ts `cardMeets`). */
  labels?: LabelClause[];
  /** A role whose label clauses count for this tag too, read from config/roles.json so the two never drift. */
  roleLabels?: string;
}

export interface DisplayTagsConfig {
  version: string;
  tags: DisplayTagDef[];
}

/**
 * Display tags that apply to a card, in config order. A role or style counts
 * first: a style through the theme rules' setup or payoff job at the deck's
 * size (60 outside a deck). Otherwise the tag's own definition decides, read
 * like a role's: its label clauses where the pack carries the reading, and
 * its tag matcher on a pack without it or for a card not read whole. In a
 * deck view (`deck`), a tag the card has through a role or a style shows only
 * when it earns one of them there; one it has through its own definition
 * shows unless the card holds an `earnRoles` role and earns none there.
 */
export function displayTagsFor(
  card: CardRecord,
  facts: CardFacts,
  tags: DisplayTagsConfig,
  config: BulkBrewConfig,
  deck?: { earned: (credit: string) => boolean; size: DeckSize },
): DisplayTagDef[] {
  const sides = cardThemeSides(config, facts, deck?.size);
  const earned = deck?.earned;
  return tags.tags.filter((t) => {
    const credits = [
      ...(t.roles?.filter((r) => facts.roles.includes(r)) ?? []),
      ...sides.filter((s) => t.styles?.includes(s.style)).map((s) => themeCredit(s.style, s.as)),
    ];
    if (credits.length > 0) return !earned || credits.some(earned);
    if (!t.match || !cardMeets(card, t.match, displayTagLabels(t, config))) return false;
    const held = t.earnRoles?.filter((r) => facts.roles.includes(r)) ?? [];
    return !earned || held.length === 0 || held.some(earned);
  });
}

const joined = new WeakMap<DisplayTagDef, { roles: RoleDef[]; clauses?: LabelClause[] }>();

/**
 * A tag's label clauses: those of its `roleLabels` role, then its own `labels`;
 * undefined when it has none. Joined once per tag and roles config.
 */
export function displayTagLabels(
  t: DisplayTagDef,
  config: BulkBrewConfig,
): LabelClause[] | undefined {
  if (t.roleLabels === undefined) return t.labels;
  const roles = config.roles.roles;
  let j = joined.get(t);
  if (!j || j.roles !== roles) {
    const role = roles.find((r) => r.id === t.roleLabels);
    const clauses = [...(role?.labels ?? []), ...(t.labels ?? [])];
    j = { roles, ...(clauses.length ? { clauses } : {}) };
    joined.set(t, j);
  }
  return j.clauses;
}

/** Every Tagger slug the display tags reference, for checking against the pack. */
export function displayTagReferences(tags: DisplayTagsConfig): Set<string> {
  const out = new Set<string>();
  for (const t of tags.tags)
    for (const clause of t.match ?? [])
      for (const slug of [
        ...(clause.anyTags ?? []),
        ...(clause.allTags ?? []),
        ...(clause.excludeTags ?? []),
      ])
        out.add(slug);
  return out;
}

/** Problems with the display tags; empty when they are valid. */
export function validateDisplayTags(tags: DisplayTagsConfig, config: BulkBrewConfig): string[] {
  const problems: string[] = [];
  const roles = new Set(config.roles.roles.map((r) => r.id));
  const styles = new Set(config.archetypes.archetypes.map((a) => a.id));
  const ids = new Set<string>();
  const labels = new Set<string>();
  for (const t of tags.tags) {
    if (ids.has(t.id)) problems.push(`display tag ${t.id}: duplicate id`);
    if (labels.has(t.label)) problems.push(`display tag ${t.id}: duplicate label ${t.label}`);
    ids.add(t.id);
    labels.add(t.label);
    if (!t.roles?.length && !t.styles?.length && !t.match?.length)
      problems.push(`display tag ${t.id}: needs roles, styles, or match`);
    for (const r of [...(t.roles ?? []), ...(t.earnRoles ?? [])])
      if (!roles.has(r)) problems.push(`display tag ${t.id}: unknown role ${r}`);
    if (t.earnRoles?.length && !t.match?.length)
      problems.push(`display tag ${t.id}: earnRoles need a match to check`);
    for (const s of t.styles ?? [])
      if (!styles.has(s)) problems.push(`display tag ${t.id}: unknown style ${s}`);
    if (t.match !== undefined) checkMatcher(`display tag ${t.id}: match`, t.match, problems);
    if (t.labels !== undefined)
      checkLabelMatcher(`display tag ${t.id}: labels`, t.labels, problems);
    if (t.roleLabels !== undefined) {
      const role = config.roles.roles.find((r) => r.id === t.roleLabels);
      if (!role) problems.push(`display tag ${t.id}: roleLabels: unknown role ${t.roleLabels}`);
      else if (!role.labels?.length)
        problems.push(`display tag ${t.id}: roleLabels: role ${t.roleLabels} has no label clauses`);
    }
    // Labels replace the tag matcher only where the pack carries the reading; elsewhere the matcher decides.
    if ((t.labels !== undefined || t.roleLabels !== undefined) && !t.match?.length)
      problems.push(`display tag ${t.id}: labels need a match to fall back on`);
  }
  return problems;
}
