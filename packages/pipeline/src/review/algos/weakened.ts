// Calibration rung 2: the current builder's deck with three or four of its best
// spells swapped for its worst unused on-color cards (algos/ladder.ts).

import type { BuilderVersion } from '../version.ts';
import { headNotes } from './head.ts';
import { factsLookup, headDeck, spellCandidates, WEAKEN_COPIES, weakenDeck } from './ladder.ts';

const weakened: BuilderVersion = {
  id: 'weakened',
  label: 'Calibration: builder deck, best spells swapped for the worst',
  notes:
    "The head deck with its strongest spells by the builder's own strength swapped copy for copy for the weakest on-color pool cards it does not run: 4 copies at 100 and 60, 3 at 40 and 20. Lands and commander kept. Ignores the seed.",
  prepare(ctx) {
    return headNotes(ctx);
  },
  build(ctx) {
    const deck = headDeck(ctx);
    const size = ctx.request.size;
    return weakenDeck(
      deck,
      spellCandidates(ctx, deck, size),
      factsLookup(ctx),
      WEAKEN_COPIES[size],
    );
  },
};

export default weakened;
