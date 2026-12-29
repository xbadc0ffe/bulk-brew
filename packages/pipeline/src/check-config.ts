// Entry point for `npm run config:check`. Validates the config bundle and
// checks that the bulk baseline was built from the pinned data pack, then,
// when a built data pack is present, verifies every tag slug exists and
// reports how many mono-color cards each role and archetype matches per
// color, so unproductive tags and thin themes are visible before building.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CONFIG_FILES,
  LEARNED_FILES,
  CARD_SCORE_FILE,
  THEME_BULK_FILE,
  cardHasRole,
  cardMatches,
  collectTagReferences,
  configVersion,
  displayTagReferences,
  displayTagsFor,
  factsFor,
  CardIndex,
  landLabelClauses,
  validateConfig,
  validateDisplayTags,
  validateSettings,
  type DisplayTagsConfig,
  type BulkBrewConfig,
  type CardRecord,
  type Color,
  type DataManifest,
  type DataPack,
  type LabellerConfig,
  type LabelClause,
  type LabelsConfig,
  type WantsConfig,
} from '@bulk-brew/core';
import { PACK_FILE } from './build.ts';
import { labellerProblems, readLabellerFiles } from './label-pack.ts';
import { loadTagPins, TAG_IDS_FILE } from './tag-pins.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CONFIG_DIR = path.join(ROOT, 'config');
const PACK_PATH = path.join(ROOT, 'data', 'packs', PACK_FILE);
/** The pinned data pack, committed. */
export const MANIFEST_PATH = path.join(ROOT, 'data', 'manifest.json');

export function pinnedPackVersion(): string {
  return (JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as DataManifest).version;
}

/**
 * Why the bulk baseline does not fit the pinned pack, or undefined when it
 * does or there is none. It compares with the pin, not with data/packs/, so
 * the weekly refresh can check a newly built pack before pinning it and
 * rebuilding the baseline.
 */
export function themeBulkPinProblem(config: BulkBrewConfig, pinned: string): string | undefined {
  const built = config.themeBulk?.dataVersion;
  if (built === undefined || built === pinned) return undefined;
  return `config/${THEME_BULK_FILE} was built from data pack ${built}, but data/manifest.json pins ${pinned}; run npm run data:pull, then npm run theme:bulk`;
}

/** The pack's reading versions as the bulk baseline records them ("f1.g8.l5.w3"). */
export function readingKey(pack: Pick<DataPack, 'reading'>): string | undefined {
  const r = pack.reading;
  return r ? `f${r.form}.g${r.grammar}.l${r.labels}.w${r.wants}` : undefined;
}

/**
 * Why the bulk baseline over the reading does not fit a pack of the pinned
 * version, or undefined when it does. A pack without the reading reads the
 * baseline without it, so it needs none.
 */
export function themeBulkReadingProblem(
  config: BulkBrewConfig,
  pack: Pick<DataPack, 'reading'>,
): string | undefined {
  const key = readingKey(pack);
  const built = config.themeBulk?.read?.reading;
  if (!key || !config.themeBulk || built === key) return undefined;
  return built
    ? `config/${THEME_BULK_FILE} was read with the reading ${built}, but data/packs/cards.json carries ${key}; run npm run theme:bulk`
    : `config/${THEME_BULK_FILE} has no baseline over the reading data/packs/cards.json carries (${key}); run npm run theme:bulk`;
}

const COLORS: (Color | 'C')[] = ['W', 'U', 'B', 'R', 'G', 'C'];

export function loadConfigDir(dir: string): BulkBrewConfig {
  const bundle: Record<string, unknown> = {};
  for (const [key, file] of Object.entries(CONFIG_FILES)) {
    bundle[key] = JSON.parse(readFileSync(path.join(dir, file), 'utf8'));
  }
  // The learned config is optional: config/learned/ appears once npm run learn:build has run.
  const learned: Record<string, unknown> = {};
  for (const [key, file] of Object.entries(LEARNED_FILES)) {
    const p = path.join(dir, 'learned', file);
    if (existsSync(p)) learned[key] = JSON.parse(readFileSync(p, 'utf8'));
  }
  if (Object.keys(learned).length === Object.keys(LEARNED_FILES).length) bundle.learned = learned;
  // So is the bulk baseline, written by npm run theme:bulk.
  const bulk = path.join(dir, THEME_BULK_FILE);
  if (existsSync(bulk)) bundle.themeBulk = JSON.parse(readFileSync(bulk, 'utf8'));
  // And the card score, which no builder reads (npm run score:compare).
  const score = path.join(dir, CARD_SCORE_FILE);
  if (existsSync(score)) bundle.cardScore = JSON.parse(readFileSync(score, 'utf8'));
  return bundle as unknown as BulkBrewConfig;
}

/**
 * Label ids and kinds in the roles' and strength effects' label clauses, the
 * card needs pairing's, and the display tags' when given, that labels.json does not have, and want events and states that the
 * wants vocabulary (labeller.json `wants`) does not have, when given. A kind is
 * checked only for a label whose rules all set it by name.
 */
export function roleLabelProblems(
  config: BulkBrewConfig,
  labels: LabelsConfig,
  displayTags?: DisplayTagsConfig,
  wants?: Pick<WantsConfig, 'events' | 'states'>,
): string[] {
  const known = new Map<string, Set<string> | undefined>();
  for (const l of labels.labels) {
    const rules = l.rules ?? [];
    const fixed = !l.reader && rules.every((r) => !r.set?.kindOf);
    known.set(
      l.label,
      fixed ? new Set(rules.flatMap((r) => (r.set?.kind ? [r.set.kind] : []))) : undefined,
    );
  }
  const problems: string[] = [];
  const check = (where: string, c: LabelClause) => {
    for (const id of c.anyLabels ?? []) {
      if (!known.has(id)) problems.push(`${where}.anyLabels: no label "${id}" in labels.json`);
      const kinds = known.get(id);
      if (!kinds) continue;
      for (const k of [...(c.kinds ?? []), ...(c.notKinds ?? [])])
        if (!(c.anyLabels ?? []).some((x) => known.get(x)?.has(k) ?? true))
          problems.push(`${where}: no label in "${c.anyLabels!.join(', ')}" has kind "${k}"`);
    }
    // labellerProblems reports a wants vocabulary that is not there.
    if (!wants?.events || !wants.states || !c.want) return;
    for (const e of c.want.events ?? [])
      if (!Object.hasOwn(wants.events, e))
        problems.push(`${where}.want.events: no event "${e}" in the wants`);
    for (const s of c.want.states ?? [])
      if (!Object.hasOwn(wants.states, s))
        problems.push(`${where}.want.states: no state "${s}" in the wants`);
  };
  const owners = [
    ...config.roles.roles.map((r) => ({ where: `roles.${r.id}`, labels: r.labels })),
    ...config.cardStrength.effects.map((e, i) => ({
      where: `card-strength.effects[${i}]`,
      labels: e.labels,
    })),
    ...(displayTags?.tags ?? []).map((t) => ({ where: `display-tags.${t.id}`, labels: t.labels })),
    // The card needs pairing's labels that supply a resource; its wants follow.
    ...(config.cardNeeds.wants?.supply ?? []).map((s, i) => ({
      where: `card-needs.wants.supply[${i}]`,
      labels: s.labels,
    })),
    ...landLabelClauses(config.landRules).map(([where, labels]) => ({ where, labels })),
    // Each theme job's rules over the reading, the tribe template's included.
    ...[
      ...Object.entries(config.themeRules.styles),
      ...(config.themeRules.tribes ? [['tribes', config.themeRules.tribes] as const] : []),
    ].flatMap(([id, style]) =>
      (['setup', 'payoff', 'exclude'] as const).flatMap((side) =>
        (style.labels?.[side] ?? []).map((r, i) => ({
          where: `theme-rules.${id}.labels.${side}[${i}]`,
          labels: r.labels,
        })),
      ),
    ),
  ];
  for (const o of owners)
    o.labels?.forEach((c, i) => {
      const w = `${o.where}.labels[${i}]`;
      check(w, c);
      if (c.sameAbility) check(`${w}.sameAbility`, c.sameAbility);
      if (c.notSameAbility) check(`${w}.notSameAbility`, c.notSameAbility);
      if (c.notSameCard) check(`${w}.notSameCard`, c.notSameCard);
      if (c.abilityWant) check(`${w}.abilityWant`, { want: c.abilityWant });
      if (c.notAbilityWant) check(`${w}.notAbilityWant`, { want: c.notAbilityWant });
    });
  config.cardNeeds.wants?.pairs.forEach((p, i) =>
    check(`card-needs.wants.pairs[${i}]`, { want: p.want }),
  );
  config.cardNeeds.wants?.ordinary?.forEach((want, i) =>
    check(`card-needs.wants.ordinary[${i}]`, { want }),
  );
  config.cardNeeds.wants?.soft?.forEach((s, i) =>
    check(`card-needs.wants.soft[${i}]`, { want: s.want }),
  );
  return [...new Set(problems)];
}

function colorOf(card: CardRecord): Color | 'C' {
  return card.identity[0] ?? 'C';
}

function countRow(label: string, counts: Record<string, number>): string {
  const cells = COLORS.map((c) => `${c}${String(counts[c] ?? 0).padStart(5)}`).join(' ');
  return `  ${label.padEnd(28)} ${cells}`;
}

function main(): number {
  const config = loadConfigDir(CONFIG_DIR);
  const displayTags = JSON.parse(
    readFileSync(path.join(CONFIG_DIR, 'display-tags.json'), 'utf8'),
  ) as DisplayTagsConfig;
  const settings: unknown = JSON.parse(
    readFileSync(path.join(CONFIG_DIR, 'settings.defaults.json'), 'utf8'),
  );
  // The labeller's files are not part of the builder's config or its version: only the pipeline reads them.
  const labeller = readLabellerFiles(CONFIG_DIR);
  const g = labeller.grammar as LabellerConfig & { wants: WantsConfig };
  const problems = [
    ...validateConfig(config),
    ...validateDisplayTags(displayTags, config),
    ...validateSettings(settings),
    ...labellerProblems(labeller),
    ...roleLabelProblems(config, labeller.labels as LabelsConfig, displayTags, g.wants),
  ];
  if (problems.length) {
    console.error(`config has ${problems.length} problem(s):`);
    for (const p of problems) console.error(`  - ${p}`);
    return 1;
  }
  console.log(`config ${configVersion(config)} is valid`);
  console.log(
    `labeller config is valid: grammar ${g.version}, wants ${g.wants.version}, labels ${(labeller.labels as LabelsConfig).version}`,
  );

  const pinned = pinnedPackVersion();
  const bulkProblem = themeBulkPinProblem(config, pinned);
  if (bulkProblem) {
    console.error(bulkProblem);
    return 1;
  }
  console.log(
    config.themeBulk
      ? `config/${THEME_BULK_FILE} was built from the pinned data pack ${pinned}`
      : `no config/${THEME_BULK_FILE}; run npm run theme:bulk`,
  );

  if (!existsSync(PACK_PATH)) {
    console.log(
      'no data pack at data/packs/cards.json; skipping tag checks (run npm run data:build)',
    );
    return 0;
  }
  const pack = JSON.parse(readFileSync(PACK_PATH, 'utf8')) as DataPack;
  // The weekly refresh checks a new pack here before pinning it; the tag checks read this one.
  if (pack.version !== pinned)
    console.log(
      `data/packs holds pack ${pack.version}, not the pinned ${pinned}; the checks below read ${pack.version}`,
    );
  // A new pack in the weekly refresh gets its baseline after it is pinned.
  const readingProblem =
    pack.version === pinned ? themeBulkReadingProblem(config, pack) : undefined;
  if (readingProblem) {
    console.error(readingProblem);
    return 1;
  }
  console.log(
    pack.reading
      ? `the bulk baseline over the reading matches the pack's reading ${readingKey(pack)}`
      : 'the pack carries no reading: decks read the bulk baseline without it',
  );
  const mono = pack.cards.filter((c) => c.identity.length <= 1 && !c.unset);

  const universe = new Set<string>();
  for (const c of pack.cards) for (const t of c.tags) universe.add(t);
  const referenced = new Set([
    ...collectTagReferences(config),
    ...displayTagReferences(displayTags),
  ]);
  const pins = loadTagPins(CONFIG_DIR);
  const unpinned = [...referenced].filter((t) => !pins.has(t)).sort();
  if (unpinned.length) {
    console.error(
      `${unpinned.length} tag(s) referenced in config have no id in config/${TAG_IDS_FILE}; run npm run tags:pin: ${unpinned.join(', ')}`,
    );
    return 1;
  }
  const missing = [...referenced].filter((t) => !universe.has(t)).sort();
  if (missing.length) {
    console.error(`${missing.length} tag(s) referenced in config do not exist in the pack:`);
    for (const t of missing) console.error(`  - ${t}`);
    return 1;
  }
  console.log(
    `all ${referenced.size} referenced tags exist in the pack (${universe.size} tags total)`,
  );

  const index = new CardIndex(pack);
  console.log(`
display tag matches among ${mono.length} mono-color cards:`);
  for (const tag of displayTags.tags) {
    const counts: Record<string, number> = {};
    for (const c of mono)
      if (
        displayTagsFor(c, factsFor(index, config, c), displayTags, config).some(
          (t) => t.id === tag.id,
        )
      )
        counts[colorOf(c)] = (counts[colorOf(c)] ?? 0) + 1;
    console.log(countRow(tag.label, counts));
  }

  console.log(
    `\nrole matches among ${mono.length} mono-color cards (${index.read ? 'labels where a role has them' : 'tags: the pack has no labels'}):`,
  );
  for (const role of config.roles.roles) {
    const counts: Record<string, number> = {};
    for (const c of mono)
      if (cardHasRole(c, role)) counts[colorOf(c)] = (counts[colorOf(c)] ?? 0) + 1;
    console.log(countRow(role.id, counts));
  }

  console.log('\nsynergy archetype enablers / payoffs:');
  for (const a of config.archetypes.archetypes) {
    if (a.kind !== 'synergy') continue;
    const en: Record<string, number> = {};
    const pay: Record<string, number> = {};
    for (const c of mono) {
      const col = colorOf(c);
      if (cardMatches(c, a.enablers)) en[col] = (en[col] ?? 0) + 1;
      if (cardMatches(c, a.payoffs)) pay[col] = (pay[col] ?? 0) + 1;
    }
    console.log(countRow(`${a.id} enablers`, en));
    console.log(countRow(`${a.id} payoffs`, pay));
  }

  let unmatched = 0;
  for (const c of mono) {
    if (c.types.includes('land')) continue;
    if (!config.roles.roles.some((r) => cardHasRole(c, r))) unmatched++;
  }
  console.log(`\n${unmatched} mono-color nonland cards match no role (filler by tiebreaks)`);
  return 0;
}

// Run only when invoked as a script, so loadConfigDir can be imported elsewhere.
if (process.argv[1]?.replace(/\\/g, '/').endsWith('/check-config.ts')) {
  process.exitCode = main();
}
