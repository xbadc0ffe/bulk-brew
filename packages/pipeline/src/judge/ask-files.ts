// Files the asker reads. The answer keys are not among them: this module
// refuses any path in the keys folder, and only ask-score.ts reads there.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { CardIndex, parsePack } from '@bulk-brew/core';
import { PACK_FILE } from '../build.ts';
import { hash32, ROOT } from '../corpus.ts';
import { rareFlavorWords, type JudgeDeck } from './ask-deck.ts';
import type { ExamPair, JobContext } from './ask-jobs.ts';
import { EFFORTS, JUDGE_DIR, type Effort } from './ask-model.ts';
import type { Size } from './ask-prompts.ts';

export const EXAMS_DIR = path.join(JUDGE_DIR, 'exams');
export const SHELF_FILE = path.join(ROOT, 'eval', 'judge-shelf.json');

/**
 * An exam file the asker may open. The choosing exams and the sealed ones each
 * need a word on the command line, so neither is opened by a slip.
 */
export function examPath(name: string, sealedOk = false, chooseOk = sealedOk): string {
  const file = path.resolve(EXAMS_DIR, name.endsWith('.json') ? name : `${name}.json`);
  if (path.dirname(file) !== EXAMS_DIR) throw new Error(`${name} is not in the exams folder`);
  const base = path.basename(file);
  if (base.startsWith('choose-') ? !chooseOk : !base.startsWith('design-') && !sealedOk)
    throw new Error(
      `${name} is not a design exam; --choosing opens a choose exam, --sealed-exam a final one, once`,
    );
  return file;
}

/** The pairs in an order that follows a hash of their ids, so the first 30 are a fair sample. */
export function readExam(name: string, sealedOk = false, chooseOk = sealedOk): ExamPair[] {
  const file = examPath(name, sealedOk, chooseOk);
  const exam = JSON.parse(readFileSync(file, 'utf8')) as { pairs: ExamPair[] };
  return [...exam.pairs].sort((x, y) => hash32(`order:${x.id}`) - hash32(`order:${y.id}`));
}

export function loadCards(): CardIndex {
  const file = path.join(ROOT, 'data', 'packs', PACK_FILE);
  if (!existsSync(file)) throw new Error(`no data pack at ${file}; run npm run data:pull`);
  return new CardIndex(parsePack(readFileSync(file, 'utf8')));
}

export function jobContext(index: CardIndex, effort: string): JobContext {
  if (!(EFFORTS as readonly string[]).includes(effort))
    throw new Error(`--effort must be one of ${EFFORTS.join(', ')}`);
  return { source: index, flavor: rareFlavorWords(index.pack.cards), effort: effort as Effort };
}

/** The fixed shelf, weakest deck first. */
export function readShelf(size: Size): JudgeDeck[] {
  const all = JSON.parse(readFileSync(SHELF_FILE, 'utf8')) as Record<string, JudgeDeck[]>;
  const shelf = all[String(size)];
  if (!shelf?.length) throw new Error(`no shelf for ${size} cards in ${SHELF_FILE}`);
  return shelf;
}
