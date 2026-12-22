// Calibration rung 1: the weakened rung's deck with a third of the builder's
// spells left in it swapped for the next weakest on-color cards that answer
// nothing (algos/ladder.ts).

import type { BuilderVersion } from '../version.ts';
import { headNotes } from './head.ts';
import { diluteDeck, factsLookup, headDeck, spellCandidates, WEAKEN_COPIES } from './ladder.ts';

const diluted: BuilderVersion = {
  id: 'diluted',
  label: 'Calibration: the weakened deck with a third more of its spells the weakest',
  notes:
    "The weakened rung's deck (the head deck's strongest spells swapped for the weakest unused on-color cards: 4 copies at 100 and 60, 3 at 40 and 20), then a third of the head deck's spell copies left in it, drawn at random by the seed, swapped copy for copy for the next weakest unused on-color cards with no removal, sweeper, or cheap interaction role. Lands and commander kept.",
  prepare(ctx) {
    return headNotes(ctx);
  },
  build(ctx) {
    const deck = headDeck(ctx);
    const size = ctx.request.size;
    return diluteDeck(
      deck,
      spellCandidates(ctx, deck, size),
      factsLookup(ctx),
      WEAKEN_COPIES[size],
      ctx.request.seed,
    );
  },
};

export default diluted;
