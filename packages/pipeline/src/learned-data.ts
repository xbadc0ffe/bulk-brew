// Attach the committed card-level learned data (data/learned.json) to a card
// index, as the apps do, so the eval scripts measure the builder that ships.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseLearnedData, type CardIndex } from '@bulk-brew/core';
import { ROOT } from './corpus.ts';

export const LEARNED_DATA = path.join(ROOT, 'data', 'learned.json');

/** Read data/learned.json into the index when it is there and valid. */
export function attachLearned(index: CardIndex): string | undefined {
  if (!existsSync(LEARNED_DATA)) return undefined;
  const { data, problems } = parseLearnedData(readFileSync(LEARNED_DATA, 'utf8'));
  if (!data) {
    console.warn(`data/learned.json not used: ${problems.join('; ')}`);
    return undefined;
  }
  index.learned = data;
  return data.version;
}
