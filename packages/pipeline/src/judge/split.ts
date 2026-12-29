// The judge's halves of the reference decks: checks are designed and tuned on
// the design half; the sealed half is read once, for the exam (docs/judge.md).

import { hash32 } from '../corpus.ts';

export const half = (id: string): 'design' | 'sealed' =>
  hash32('judge:' + id) % 2 === 0 ? 'design' : 'sealed';
