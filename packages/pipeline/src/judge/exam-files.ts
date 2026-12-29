// The exam and answer files in data/review/judge, which is never committed.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { CardIndex, isLand, parsePack } from '@bulk-brew/core';
import { PACK_FILE } from '../build.ts';
import { ROOT } from '../corpus.ts';

export const JUDGE_DIR = path.join(ROOT, 'data', 'review', 'judge');

export interface Deck {
  /** Oracle ids; also what the cards of `cards` carry. */
  commander?: string[];
  /** The main deck with basics, sorted by name. */
  cards: { name: string; id: string; count: number }[];
}
export type Side = 'a' | 'b';
export interface Pair {
  id: string;
  kind: 'wide' | 'plain' | 'damaged' | 'rebuilt' | 'precon';
  size: number;
  a: Deck;
  b: Deck;
}
export interface Exam {
  name: string;
  pairs: Pair[];
}
export interface Answer {
  better: Side;
  set?: string;
  /** Where the better and the worse deck came from. */
  source: { better: string; worse: string };
}
export type Answers = Record<string, Answer>;

export interface PreconExam {
  name: string;
  decks: { id: string; size: number; deck: Deck }[];
}
export type PreconAnswers = Record<
  string,
  { name: string; winRate: number; games: number; source: string }
>;

const file = (kind: 'exams' | 'keys', name: string) => path.join(JUDGE_DIR, kind, `${name}.json`);

export function readJudgeFile<T>(kind: 'exams' | 'keys', name: string): T {
  return JSON.parse(readFileSync(file(kind, name), 'utf8')) as T;
}

export function writeJudgeFile(kind: 'exams' | 'keys', name: string, value: unknown): void {
  mkdirSync(path.join(JUDGE_DIR, kind), { recursive: true });
  writeFileSync(file(kind, name), JSON.stringify(value) + '\n');
}

export function loadIndex(): CardIndex {
  const pack = path.join(ROOT, 'data', 'packs', PACK_FILE);
  return new CardIndex(parsePack(readFileSync(pack, 'utf8')));
}

export function deckOf(
  index: CardIndex,
  cards: readonly (readonly [string, number])[],
  commander?: readonly string[],
): Deck {
  const list = cards.map(([id, count]) => {
    const card = index.get(id);
    if (!card) throw new Error(`card ${id} is not in the pack`);
    return { name: card.name, id, count };
  });
  list.sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : x.id < y.id ? -1 : 1));
  return { ...(commander?.length ? { commander: [...commander] } : {}), cards: list };
}

export function landCount(index: CardIndex, deck: Deck): number {
  return deck.cards.reduce((n, c) => n + (isLand(index.get(c.id)!) ? c.count : 0), 0);
}
