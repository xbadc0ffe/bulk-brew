// A blind gold set for the labeller's effects layer (PLAN-labeller.md, layer 2):
// 200 cards whose correct readings were written by hand from their rules text
// and the verb definitions alone, before the reader was run on them. The
// `--sample` mode picks the cards and prints only what a writer may see; it
// never runs the reader.
//
// Usage: npm run labels:gold -- --sample   (the cards, to write expectations for)

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { effectStructure, parsePack, type CardRecord } from '@bulk-brew/core';
import { PACK_FILE } from './build.ts';
import { loadConfigDir } from './check-config.ts';
import { ROOT } from './corpus.ts';

const PACK_PATH = path.join(ROOT, 'data', 'packs', PACK_FILE);
const SEED = 771234;
/** How many cards of each rarity band the sample takes. */
const BANDS: { name: string; rarities: string[]; take: number }[] = [
  { name: 'common', rarities: ['common'], take: 80 },
  { name: 'uncommon', rarities: ['uncommon'], take: 70 },
  { name: 'rare', rarities: ['rare', 'mythic'], take: 50 },
];

/** mulberry32, as make-eval-pools.ts uses it: small, fast, and good enough for sampling. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The rarity band a card is sampled in, by its lowest printed rarity. */
export function bandOf(card: CardRecord): string | undefined {
  return BANDS.find((b) => card.rarity && b.rarities.includes(card.rarity))?.name;
}

/**
 * The gold set's cards: not from Un-sets, with at least one effect sentence by
 * the structure layer, and spread over the rarity bands. Each band is shuffled
 * in oracle id order with one seeded generator, so the pick is deterministic.
 * The effects layer is never consulted.
 */
export function sampleCards(cards: CardRecord[]): CardRecord[] {
  const config = loadConfigDir(path.join(ROOT, 'config'));
  const eligible = cards
    .filter(
      (c) => !c.unset && effectStructure(c, config).abilities.some((a) => a.sentences.length > 0),
    )
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const rand = prng(SEED);
  const out: CardRecord[] = [];
  for (const band of BANDS) {
    const pool = eligible.filter((c) => bandOf(c) === band.name);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
    out.push(...pool.slice(0, band.take));
  }
  return out;
}

function printSample(cards: CardRecord[]): void {
  const lines: string[] = [];
  cards.forEach((c, i) => {
    lines.push(`## ${i + 1}. ${c.name}`);
    lines.push(`- oracle id: ${c.id}`);
    lines.push(`- type line: ${c.typeLine}`);
    lines.push(`- mana cost: ${c.manaCost ?? ''}`);
    lines.push('');
    lines.push(c.text);
    lines.push('');
  });
  console.log(lines.join('\n'));
}

function main(): number {
  const pack = parsePack(readFileSync(PACK_PATH, 'utf8'));
  if (process.argv.includes('--sample')) {
    printSample(sampleCards(pack.cards));
    return 0;
  }
  console.error('Usage: npm run labels:gold -- --sample');
  return 1;
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/labels-gold.ts')) {
  process.exitCode = main();
}
