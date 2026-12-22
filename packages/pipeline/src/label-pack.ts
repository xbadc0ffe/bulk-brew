// Labels a data pack: every card's reading goes into the pack's compact form
// (encodeReadings in core: the label and want tables, each card's references),
// and the header gets the form and the versions of the two config files it
// was read with. `npm run data:build` and `npm run labels:apply` both call
// labelPack, so the same cards and config give the same bytes either way.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  cardEffects,
  cardLabels,
  checkLabeller,
  checkLabels,
  compileGrammar,
  compileLabels,
  CONFIG_FILES,
  encodeReadings,
  fullyRead,
  placedWants,
  READING_FORM,
  readWants,
  type CardNeedsConfig,
  type CardReading,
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

/** One card as the labeller reads it. */
export function cardReading(card: CardRecord, r: PackReader): CardReading {
  const effects = cardEffects(card, r.grammar);
  return {
    labels: cardLabels(effects, r.rules, card),
    wants: placedWants(readWants(card, effects, r.grammar)),
    effectsRead: fullyRead(effects),
  };
}

/** A card's reading in this form and in the inline one packs carried before the tables. */
const READING_KEYS = new Set(['L', 'W', 'unread', 'labels', 'wants']);

/** A card without any reading, so a pack can be labelled again. */
function plainCard(card: CardRecord): CardRecord {
  // String keys only: an index's tie to the old tables (a symbol key, reading.ts) must not carry over.
  return Object.fromEntries(
    Object.entries(card).filter(([k]) => !READING_KEYS.has(k)),
  ) as unknown as CardRecord;
}

/**
 * The pack with every card labelled: the header's reading and the two tables
 * before the cards, and each card's references last. Any earlier reading, in
 * any form, is dropped first.
 */
export function labelPack(pack: DataPack, r: PackReader): DataPack {
  const {
    reading: _reading,
    labelTable: _labelTable,
    wantTable: _wantTable,
    labeller: _labeller,
    cards,
    ...head
  } = pack as DataPack & { labeller?: unknown };
  const plain = cards.map(plainCard);
  const encoded = encodeReadings(plain.map((c) => cardReading(c, r)));
  return {
    ...head,
    reading: { form: READING_FORM, ...r.versions },
    labelTable: encoded.labelTable,
    wantTable: encoded.wantTable,
    cards: plain.map((c, i) => ({ ...c, ...encoded.cards[i] })),
  };
}
