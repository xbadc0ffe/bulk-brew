// Calibration rung 1: the current builder's deck with a third of its spells
// swapped for random on-color pool cards (algos/ladder.ts).

import type { BuilderVersion } from '../version.ts';
import { headNotes } from './head.ts';
import { diluteDeck, factsLookup, headDeck, spellCandidates } from './ladder.ts';

const diluted: BuilderVersion = {
  id: 'diluted',
  label: 'Calibration: builder deck, a third of its spells random',
  notes:
    'The head deck with a third of its spell copies, drawn at random by the seed, swapped for random on-color pool cards it does not run. Lands and commander kept.',
  prepare(ctx) {
    return headNotes(ctx);
  },
  build(ctx) {
    const deck = headDeck(ctx);
    return diluteDeck(
      deck,
      spellCandidates(ctx, deck, ctx.request.size),
      factsLookup(ctx),
      ctx.request.seed,
    );
  },
};

export default diluted;
