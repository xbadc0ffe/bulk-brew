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

A card has an effect by the labeller's labels where `card-strength.json` gives it label clauses and the pack carries the reading, and by its Scryfall tags otherwise; a card the labeller did not read whole keeps its tag effects too. Every effect reads labels but anthem, repeatable creature tokens, several bodies, and repeatable +1/+1 counters, which stay on tags until the labels are right on them (`eval/strength-on-labels.md`, `config/README.md`, "Card strength"). On labels, removal follows the removal role (bounce, taps, one damage once, and color hosers are not removal; a lasting Aura that makes the creature a small one with set base power and toughness, as Frogify and Lignify do, is removal, and one that only lowers its power is not), card draw is two or more cards at once (cycling and a cantrip are not), a mana source is lasting mana (a ritual or a Treasure made once is not), a drawback is the labeller's drawback label (enters tapped, can't block, an upkeep cost, a harm to your own), and a counterspell is one with no condition that its controller cannot get out of for less than {4} (Counterspell, Essence Scatter, Convolute; not Mana Leak or Force Spike, which judges read as a tax, nor a counter of one color or type, nor one only for spells that target your own things). An ability that costs more than 20 life is no removal (Aetherflux Reservoir). The removal quality modifiers read the removal label's own kind, objects, and limits, so they go only with removal: exile removal is an exile (or "exile it instead" as what kills), not an exile rider on damage; any nonland permanent is the object of what earns removal (an exile, a lock Aura, or a lasting steal); attackers or blockers only is its limit. A clause that asks for no condition also turns down a label from an ability that gives the card itself a keyword under a condition: Idol of False Gods attacks with annihilator only once eight cards are in your graveyard, so its annihilator is no removal. A repeatable draw (a monarch card, a draw each turn) earns repeatable card advantage, not card draw on top (`docs/builder.md`, "Tried and dropped").

Why these rules:

- A card is a slot first. A plain body is rarely worth it; a body with an effect is close to two cards in one.
- Flexible beats narrow. Removal that answers anything outranks removal that needs the creature to be attacking. Instant speed and fewer colored pips make a card easier to use.
- Ramp is a job, not a strength. Real 60, 40, and 20-card decks hold about as many mana sources as random bulk does, and at +0.8 builds carried one to three more than the reference decks, so mana sources add only 0.4; a Commander deck asks for its ramp through the ramp role.
- Cheap matters. Most removal and most threats in casual play are cheap, so a cheap card that does its job beats a slightly better expensive one.
- Popularity is a signal, not the answer. It comes from Commander play, so it favors multiplayer value cards and knows little about limited-only cards. It breaks up the middle of bulk without overruling what the card does.
- Strength is context-free on purpose. A card that is weak alone can still make a themed deck: the theme passes and theme hits pull it in. The theme pass fills its minimums from theme cards scoring at least `themeMinStrength` (3) first, and the scan ranks themes by how many such cards they have, so a theme made of cards that are dead on their own ranks low. Weaker theme cards still count when nothing better is left; the bar is a preference, not a rule.

The builder uses strength as the main tiebreak after theme hits, and the objective adds 0.3 per strength point per copy, so the local search swaps weak picks for strong ones when the curve and roles allow.

## Card score on the reading

A second card score, `cardScore` in `packages/core/src/card-score.ts` with `config/card-score.json`, built from the labeller's labels instead of tags and popularity. Decks are built on card strength above; the builder reads the score only when its switch is on (below), and the switch ships off.

It answers one question: between two similar cards (two removal spells, two three-mana creatures), which is better? It does not compare across roles, and the builder must not need it to: the deck builder picks a plan and the jobs a deck needs, and the score only picks between cards that would fill the same slot. It is never a reason to play a card.

The score is a sum of named parts, so every score can be read back:

- Each label is worth a base value for its kind, scaled by its amount (damage by the share of bulk creatures it kills, cards by cards gained less cards spent, stats and tokens by the body rates), by whose side it lands on, by its scope, by how narrow its targets are, by a condition or an optional cost, by speed, by duration (until end of turn is a trick), by what it needs of yours (a fight needs a creature; what an Equipment gives needs a creature to carry it), and by repeat: an activated ability by its mana cost, a trigger by its event (every upkeep beats every attack, which beats a block the opponent decides). A cost that spends the card itself (sacrifice, exile, return, or discard it) is paid once. A triggered ability also takes the limits on what its trigger watches for (a Treefolk spell), and a condition the label lacks comes from the reading's wants ("activate only if"). Mana a trigger adds is a burst each time, not lasting ramp.
- Labels of one ability count once: a drain is not also lifegain, damage to any target is removal with a small extra for the face, a creature's own lifelink is its keyword, a token copy is not also a copy, a search is not also a tutor.
- Alternatives count at the best: the modes of a choice count the best ones whole and the rest a little, and so do fabricate and riot, "your choice of" keywords, and the faces of a split card (charged the mana of the face cast). A die's row counts at the share of the die it covers. A transforming card's back face adds only what its front lacks. A spell's additional cost (sacrifice a creature) takes its price off; an "instead" upgrade adds only what it gains.
- An X in the mana cost is cast at the X a deck usually pays (five mana in all), counted wherever the text uses X and charged in the mana part, plus a little for casting it small or big. An X that only sets a threshold costs at most three.
- A creature adds its body (power weighs about twice toughness) and its keywords (evasion scaled by power); every card pays for its mana value, a creature more than a spell; colored pips cost a little. Each ability the labeller did not read is allowed what a read ability is worth on average on cards of its kind (creature or not) and rarity, half that for one read in part.

The parts make two views. The **body view** adds them all and orders creatures in a creature slot. The **role view** orders the cards of a role, creatures against spells: the effect and the costs count whole, the body and its keywords become a bonus that tapers toward one point, and a creature pays a spell's rate a mana. Without it, a removal creature's body outranked removal spells far more often than the judges chose the creature.

It is deterministic and cheap: no popularity, no model, no network. `eval/score-compare.md` measures it against card strength on blind judges' picks between similar cards and on 17Lands win rates, on halves of the cards it was not designed on. On the second round's fresh held-out pairs it is not better than strength with judges (65.6% against 69.0%, p 0.47) and better with 17Lands (65.1% against 58.8%, p 0.024), better on creatures of mana value 3 and worse on card advantage and card flow.

**The builder switch** (`builder.withinSlot` in `config/card-score.json`, off). On, and only on a pack with the labeller's reading, the builder's choices among peers follow the score: a role's picks (grow.ts `fillRoles`, `replacementFor` by role; builder.ts `fillRoles`) read the role view; the slot's, a theme side's, and a need's suppliers (grow.ts `fillCurve` level 0, `themeCoreOnce`, `replacementFor` by theme and slot, `feedNeeds` incoming; builder.ts `fillTheme`, `fillSecondary`) read the body view. Each card takes the strength its rank holds among the cards it competes with for that pick in its slot and kind (`peerStrengths`), so a choice across slots weighs what it did. Strength still ranks the plans and archetypes, and the switch builds only the one chosen: the score chooses between similar cards for what the builder means to build, never what to build. The apps do not bundle the file, so the switch is off there; on, it enters the config version.

With the switch on, decks were worse. On a blind pair panel of the same commit on and off, both on the labelled pack (`zp1`, after a calibration that passed on `zc1`; `docs/evaluation.md`), judges picked the decks built with it off 39 times and on 21 (p 0.027; 9 to 3 at 100, 14 to 10 at 60, 16 to 8 at 40), with 22 clear margins against 7, and called 52 of 60 decks decent off against 43 on. On, a deck held 2.3 fewer removal cards on average (fewer in 43 of 60 pairs), fewer sweepers, cheap interaction, card advantage, and card flow, and 1.2 more ramp, and `npm run eval` showed more filler at every size. Three of four swapped copies came in as curve picks, where every spell of a mana value competes, so there the score chose across roles, which it was never measured on. And it reads each card alone, so cards whose worth hangs on the rest of the deck ranked high: a Zombie payoff with no Zombies, a creature that needs Swamps in mono blue, Null Rod beside the deck's own mana rocks. Judges named the missing answers in most losses. The switch stays off.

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
