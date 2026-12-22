// Labels a data pack: every card gets the labeller's reading in the pack's
// compact form (encodeReading in core), and the header the versions of the two
// config files it was read with. `npm run data:build` and `npm run
// labels:apply` both call labelPack, so the same cards and config give the
// same bytes either way.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  cardEffects,
  cardLabels,
  cardWants,
  checkLabeller,
  checkLabels,
  compileGrammar,
  compileLabels,
  CONFIG_FILES,
  encodeReading,
  fullyRead,
  type CardNeedsConfig,
  type CardRecord,
  type CompiledLabelRules,
  type DataPack,
  type Grammar,
  type LabellerConfig,
  type LabellerVersions,
  type LabelsConfig,
  type WantsConfig,
} from '@bulk-brew/core';

export interface PackReader {
  grammar: Grammar;
  rules: CompiledLabelRules;
  versions: LabellerVersions;
}

/** The labeller's two config files and the card needs vocabulary its grammar borrows, as parsed. */
export interface LabellerFiles {
  grammar: unknown;
  labels: unknown;
  needs: CardNeedsConfig;
}

export function readLabellerFiles(configDir: string): LabellerFiles {
  const read = (file: string): unknown =>
    JSON.parse(readFileSync(path.join(configDir, file), 'utf8'));
  return {
    grammar: read('labeller.json'),
    labels: read('labels.json'),
    needs: read(CONFIG_FILES.cardNeeds) as CardNeedsConfig,
  };
}

/** Every problem in the two files, each named by its file; `npm run config:check` prints them too. */
export function labellerProblems(files: LabellerFiles): string[] {
  return [
    ...checkLabeller(files.grammar, files.needs).map((p) => `labeller.json: ${p}`),
    ...checkLabels(files.labels, files.grammar as LabellerConfig).map((p) => `labels.json: ${p}`),
  ];
}

/**
 * The labeller's grammar and label rules from a config folder, checked first.
 * Throws with every problem listed, so a build never writes a pack read with a
 * broken config.
 */
export function loadPackReader(configDir: string): PackReader {
  const files = readLabellerFiles(configDir);
  const problems = labellerProblems(files);
  if (problems.length)
    throw new Error(
      `the labeller's config has ${problems.length} problem(s), so the pack is not labelled:\n  - ${problems.join('\n  - ')}`,
    );
  const grammar = files.grammar as LabellerConfig & { wants: WantsConfig };
  const labels = files.labels as LabelsConfig;
  return {
    grammar: compileGrammar(grammar, files.needs),
    rules: compileLabels(labels, grammar),
    versions: { grammar: grammar.version, labels: labels.version, wants: grammar.wants.version },
  };
}

/** One card with its reading: any old reading dropped, the new fields last. */
export function labelCard(card: CardRecord, r: PackReader): CardRecord {
  const { labels: _labels, wants: _wants, unread: _unread, ...plain } = card;
  const effects = cardEffects(plain, r.grammar);
  return {
    ...plain,
    ...encodeReading(
      cardLabels(effects, r.rules, plain),
      cardWants(plain, effects, r.grammar),
      fullyRead(effects),
    ),
  };
}

/** The pack with every card labelled and the labeller's versions in the header, before the cards. */
export function labelPack(pack: DataPack, r: PackReader): DataPack {
  const { labeller: _labeller, cards, ...head } = pack;
  return { ...head, labeller: r.versions, cards: cards.map((c) => labelCard(c, r)) };
}
