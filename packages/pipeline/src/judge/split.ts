// Which half a real deck belongs to (docs/judge.md): one to design the judge
// with, one kept sealed for the final exam.

import { hash32 } from '../corpus.ts';

export const half = (id: string): 'design' | 'sealed' =>
  hash32('judge:' + id) % 2 === 0 ? 'design' : 'sealed';
