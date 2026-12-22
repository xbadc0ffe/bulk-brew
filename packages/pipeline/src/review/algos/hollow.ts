// Themed calibration rung: the builder's themed deck with its payoffs swapped
// for off-theme cards of the same mana value (algos/themed-ladder.ts).

import type { BuilderVersion } from '../version.ts';
import { headNotes } from './head.ts';
import { themedRung } from './themed-ladder.ts';

const hollow: BuilderVersion = {
  id: 'hollow',
  label: 'Themed calibration: builder deck, theme payoffs swapped out',
  notes:
    "The head deck for a theme or tribe request with every spell the theme rules count as the style's payoff swapped copy for copy for unused on-color cards of the same mana value the rules give nothing for the style, by kind, answer role, and nearest strength. Lands and commander kept. Declines best fit and a head deck of another style. Ignores the seed.",
  prepare(ctx) {
    return headNotes(ctx);
  },
  build(ctx) {
    return themedRung(ctx, 'payoff');
  },
};

export default hollow;
