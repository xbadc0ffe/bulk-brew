# Card strength and deck score

How the builder tells a good card from a weak one, and a good deck from a weaker one. Feeds `config/card-strength.json` and the `deckScore` and `bestFit` blocks of `config/builder-weights.json`.

Card strength feeds every builder. The theme pass, the objective, the deck score, and best fit below are the classic builder's (secondary styles); the grow builder ranks every other deck, best fit included, by the plan picker's score (`picker` in `config/builder-weights.json`, explained in `config/README.md`).

## Card strength

A score from 0 to 10, computed from card data alone. It starts at a base of 3 and adds or subtracts:

| Part               | Rule                                                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Popularity         | Up to +2 from Scryfall's popularity rank (1 minus rank over 33,000). Unranked cards get a small share.                               |
| Stats for its cost | Creatures only: power plus toughness against twice the mana value (at least 2), 0.35 per point, between -2 and +2. Star stats skip.  |
| Keywords           | Creatures only, capped at +2: flying 1, double strike 1.2, indestructible 0.9, deathtouch 0.8, hexproof 0.7, defender -1, and so on. |
| Effects            | Capped at +3.5: removal +2, sweepers +2, card draw +1 to +1.5, token makers, mana sources +0.4, anthems, counterspells.              |
| Removal quality    | Exile +0.4; hits any nonland permanent +0.5; only hits attackers or blockers -0.8.                                                   |
| Weak alone         | Auras and equipment that only add stats or keywords -0.8; a drawback -0.4.                                                           |
| Speed and cost     | Instants +0.3; noncreature spells gain up to 0.6 for being cheap and lose up to 1 for costing more than three.                       |
| Colored pips       | -0.2 per colored pip beyond the first.                                                                                               |
| Planeswalker       | +1.5.                                                                                                                                |

A card has an effect by the labeller's labels where `card-strength.json` gives it label clauses and the pack carries the reading, and by its Scryfall tags otherwise; a card the labeller did not read whole keeps its tag effects too. Every effect reads labels but counterspell, anthem, repeatable card advantage, repeatable creature tokens, several bodies, and repeatable +1/+1 counters, which stay on tags until the labels are right on them (`eval/strength-on-labels.md`, `config/README.md`, "Card strength"). On labels, removal follows the removal role (bounce, taps, one damage once, and color hosers are not removal; a lasting Aura that makes the creature a small one with set base power and toughness, as Frogify and Lignify do, is removal, and one that only lowers its power is not), card draw is two or more cards at once (cycling and a cantrip are not), a mana source is lasting mana (a ritual or a Treasure made once is not), and a drawback is the labeller's drawback label (enters tapped, can't block, an upkeep cost, a harm to your own). The removal quality modifiers read the removal label's own kind, objects, and limits, so they go only with removal: exile removal is an exile (or "exile it instead" as what kills), not an exile rider on damage; any nonland permanent is the removal's object; attackers or blockers only is its limit. A clause that asks for no condition also turns down a label from an ability that gives the card itself a keyword under a condition: Idol of False Gods attacks with annihilator only once eight cards are in your graveyard, so its annihilator is no removal. A repeatable draw (a monarch card, a draw each turn) earns repeatable card advantage from its tags, not card draw on top (`docs/builder.md`, "Tried and dropped").

Why these rules:

- A card is a slot first. A plain body is rarely worth it; a body with an effect is close to two cards in one.
- Flexible beats narrow. Removal that answers anything outranks removal that needs the creature to be attacking. Instant speed and fewer colored pips make a card easier to use.
- Ramp is a job, not a strength. Real 60, 40, and 20-card decks hold about as many mana sources as random bulk does, and at +0.8 builds carried one to three more than the reference decks, so mana sources add only 0.4; a Commander deck asks for its ramp through the ramp role.
- Cheap matters. Most removal and most threats in casual play are cheap, so a cheap card that does its job beats a slightly better expensive one.
- Popularity is a signal, not the answer. It comes from Commander play, so it favors multiplayer value cards and knows little about limited-only cards. It breaks up the middle of bulk without overruling what the card does.
- Strength is context-free on purpose. A card that is weak alone can still make a themed deck: the theme passes and theme hits pull it in. The theme pass fills its minimums from theme cards scoring at least `themeMinStrength` (3) first, and the scan ranks themes by how many such cards they have, so a theme made of cards that are dead on their own ranks low. Weaker theme cards still count when nothing better is left; the bar is a preference, not a rule.

The builder uses strength as the main tiebreak after theme hits, and the objective adds 0.3 per strength point per copy, so the local search swaps weak picks for strong ones when the curve and roles allow.

## Card score on the reading

A second card score, `cardScore` in `packages/core/src/card-score.ts` with `config/card-score.json`, built from the labeller's labels instead of tags and popularity. No builder reads it yet: decks are still built on card strength above.

It answers one question: between two similar cards (two removal spells, two three-mana creatures), which is better? It does not compare across roles, and the builder must not need it to: the deck builder picks a theme and the jobs a deck needs, and the score only picks between cards that would fill the same slot. It is never a reason to play a card.

The score is a sum of named parts, so every score can be read back:

- Each label is worth a base value for its kind, scaled by its amount (damage by the share of bulk creatures it kills, cards by cards gained less cards spent, stats and tokens by the body rates), by whose side it lands on, by its scope, by how narrow its targets are, by a condition or an optional cost, by speed, by duration (until end of turn is a trick), by what it needs of yours (a fight needs a creature), and by repeat: an activated ability by its mana cost, a trigger by its event (every upkeep beats every attack, which beats a block the opponent decides).
- Labels of one ability count once: a drain is not also lifegain, damage to any target is removal with a small extra for the face, a creature's own lifelink is its keyword.
- The modes of a choice count the best ones whole and the rest a little; a spell's additional cost (sacrifice a creature) takes its price off; an "instead" upgrade adds only what it gains.
- A creature adds its body (power weighs about twice toughness) and its keywords (evasion scaled by power); every card pays for its mana value, a creature more than a spell; colored pips cost a little; a card the labeller did not read whole gets a flat part for its unread text.

It is deterministic and cheap: no popularity, no model, no network. On blind judges' picks between similar cards and on 17Lands win rates, `eval/score-compare.md` measures it against card strength on a half of the cards it was not fitted on.

## Deck score

A score from 0 to 100 for a finished deck, used to rank styles against each other. Synergy leads; the rest is a minor tiebreak, because card strength and the shape checks cannot see how well a deck's cards work together.

| Part     | Weight | Scale                                                                        |
| -------- | ------ | ---------------------------------------------------------------------------- |
| Synergy  | 0.60   | Weighted enabler and payoff pairs per spell; 2 pairs per spell scores 1.     |
| Strength | 0.15   | Average card strength, 3 maps to 0 and 7 to 1.                               |
| Roles    | 0.10   | Share of each role target met, averaged over roles.                          |
| Curve    | 0.10   | Curve misses beyond tolerance; misses equal to half the spell slots score 0. |
| Type mix | 0.05   | Cards outside the type bounds, scaled the same way.                          |

Role coverage and type mix are full in almost every bulk pool, so in practice synergy decides and strength breaks near ties.

## Best fit

The archetype scan measures how deep a theme runs in the pool, not how good its deck will be: a color full of flyers always looks deep in flyers. So best fit builds the best deck it can for every viable style, scores each, and keeps the highest. The deck notes list the scores it compared. On the Build page the same builds become the ranked list of options.
