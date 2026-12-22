# Wants

What each ability of a card wants from the rest of the deck. The labels (`labels.md`) say what an ability makes: Divination draws. A want says what an ability needs or gets better with: Nadir Kraken wants you to draw. A deck then pairs one card's wants with another card's makes; the wants reader never pairs cards itself. It reads the rules text alone and never the pack's Scryfall tags. Feeds the `wants` key of `config/labeller.json`, read by `cardWants` in `packages/core/src/labeller/wants.ts`. How much of the pack it reads, and what makes each common want: `eval/wants-coverage.md` (`npm run wants:report`).

Every example below is a test in `packages/core/test/wants.test.ts`, checked against the pinned data pack.

## Where wants come from

The reader looks at four places in each ability, in the pieces the structure and effects layers already found:

1. **The trigger event.** "Whenever you cast an instant or sorcery spell" (Guttersnipe) wants instant and sorcery spells cast.
2. **Conditions.** An intervening "if" after the trigger, an "if", "as long as", "unless", or "during" on an effect, an ability word line ("Threshold - As long as seven or more cards are in your graveyard": Werebear), and "Activate only if ..." on an activated ability.
3. **Costs.** Activated costs, additional costs ("As an additional cost to cast this spell, sacrifice a creature": Bone Splinters), keyword costs (kicker, flashback), and cost keywords such as convoke, delve, and affinity.
4. **What an effect counts or acts on of your own.** "For each", "the number of", and "where X is" counts (Gray Merchant of Asphodel counts your devotion to black; Pack Rat counts your Rats), lords and anthems over your creatures (Goblin King) or over cards in your graveyard ("Each Sliver creature card in your graveyard has unearth"), a pump only for one creature type ("Target Goblin gets +2/+2"), spells of a kind that cost you less, a card returned from your graveyard (Gravedigger), a library search for a subtype or a card type other than land (Goblin Matron), a target permanent of your own that the effect pumps, fights with, blinks, or returns (Savage Punch), the creature an Equipment needs (Bonesplitter), what an effect makes you sacrifice (Lord of the Pit) or exile from your graveyard as fuel (Egon, God of Death), proliferate (counters on your things), and energy an effect pays. A count of another player's cards ("the number of cards in target player's hand") is not your own.

A piece is read whole or not at all: one template of `wants.triggers`, `wants.conditions`, or `wants.costs` must account for every word, or the piece is unread and keeps its shape for the work list ("you clash": Rebellion of the Flamekin). Nothing is guessed from part of a piece. A piece may also be read as wanting nothing: a phase ("At the beginning of your upkeep"), mana, a tap symbol, loyalty, "if you do", a coin flip.

## The want record

| Field        | Meaning                                                                                                                                                                                               |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ability`    | The ability's index in `cardEffects(card).abilities`.                                                                                                                                                 |
| `from`       | `trigger`, `condition`, `cost`, or `effect`.                                                                                                                                                          |
| `event`      | A happening, from `wants.events`: enters, dies, cast, draw, gain-life, sacrifice, attack. An event a card makes uses the effect verb's name (draw, gain-life, create-token).                          |
| `state`      | A standing state, from `wants.states`: control (permanents you control), graveyard, hand, library, life, counters, devotion, power. A want has an event or a state, never both.                       |
| `object`     | What the event happens to or the state counts, read by the same object reader the effects layer uses: "an instant or sorcery spell", "a creature card in your graveyard", "a Goblin you control".     |
| `who`        | Who does it or holds the state: `you`, `opponent`, or `any`.                                                                                                                                          |
| `threshold`  | How many the text asks for ("seven or more cards", "30 or more life"), or `each` when the ability scales with every one.                                                                              |
| `atMost`     | Met at or below the threshold ("10 or less life", "two or fewer other lands").                                                                                                                        |
| `counter`    | The kind of counter (quest, +1/+1, energy). `color`: the color a devotion want names.                                                                                                                 |
| `qualifiers` | Words that narrow it, from `wants.qualifiers`: this-turn, first-each-turn, your-turn, card-types (four or more card types among cards in your graveyard), different-powers, basic-types.              |
| `spends`     | A cost or effect pays with the object: sacrifice, discard, exile, or tuck. The want is then the thing spent: Viscera Seer's "Sacrifice a creature" wants creatures you control, not other sacrifices. |
| `strength`   | `needs`, `scales`, `bonus`, or `drawback` (below).                                                                                                                                                    |
| `self`       | The card meets the want by itself (below). `madeBy` lists its other abilities that make it.                                                                                                           |
| `opponents`  | It wants something of the opponents (Megrim wants them to discard; Guul Draz Vampire wants an opponent at 10 or less life). Your deck can help only by making the opponents do it.                    |
| `unread`     | No template read the piece; the value is its shape with numbers and types blanked. An unread want carries nothing else.                                                                               |
| `text`       | The printed words of the piece, with `start` and `end` in the card's text.                                                                                                                            |

`readWants` also returns every piece, read or not, for coverage counts.

## Strength

- **needs**: the ability does nothing without it. A trigger event always needs its event (Soul Warden needs creatures entering). A condition over the whole ability needs it (Werebear's threshold). A cost needs what it spends. In an effect, the first thing the ability does (not counting what it does to the card itself: Moldgraf Monstrosity exiles itself, then returns creature cards, so it needs them), a thing later sentences depend on, what "If you do" leads to (Tainted Observer pays {2} to proliferate), a target the ability must choose (Dina, Essence Brewer's "target creature you control"), and an "up to" target the rest of the ability works through (Tandem Takedown's creatures deal the damage) are needed.
- **scales**: the ability works more with each one: counts ("for each artifact you control"), anthems and lords, convoke, delve, affinity, and the other side of "~ or another enchantment you control enters" (Eidolon of Blossoms fires on its own and on each enchantment after).
- **bonus**: the ability works without it and does more with it. An "up to one" target where the rest of the ability works without it (Winterthorn Blessing also taps), a later part of the effect that nothing depends on, a condition over only part of the ability ("If you control a creature with power 4 or greater, it gets +2/+2": Savage Punch), an "instead" (Fiery Impulse deals 3 instead of 2 with two instants or sorceries in your graveyard), an ability word line of a spell, an optional additional cost ("you may sacrifice"), kicker and flashback costs, and a choice between costs.
- **drawback**: the ability hurts you, and the want turns the harm off. A harm with "unless" wants what the unless names: Blooming Marsh enters tapped unless you control two or fewer other lands, so it wants two or fewer. A harm that comes "if" or "as long as" something holds wants the opposite: "As long as your devotion to black is less than five, Erebos isn't a creature" wants five or more, and "When you control no Islands, sacrifice Sea Serpent" wants Islands.

## Who and the opponents

`you` for "you", "your", and what you control; `opponent` for "an opponent", "each opponent", and their things; `any` for "a player", "a creature" with no owner (Blood Artist fires when any creature dies). An opponent want is marked `opponents` and is never met by the card itself.

## Met by the card itself

A want is `self` when the card can meet it alone:

- The object is the card, for an event the card goes through by itself (`wants.ownEvents`: entering, leaving, dying, attacking, blocking, being cast, dealing damage, tapping, transforming, cycling, exerting) or for a cost it pays with itself ("Sacrifice ~", "Exile ~ from your graveyard"). These are the card's own; the coverage report leaves them out of the most common wants. Other events on the card come from other cards and are not met by it: becoming a target, being dealt damage, a counter put on it, a discard of it (madness wants another card to make you discard it).
- The card is what it wants to control, outside a cost: an artifact that asks "as long as you control an artifact" counts itself, and so does a creature whose anthem or count takes in every creature you control (Archangel of Thune, Pack Rat). An "another", a count of two or more, an at-most, and a want to spend never count the card.
- Another ability of the same card makes it, listed in `madeBy`: Beastmaster Ascension's quest counters come from its own trigger; Felidar Sovereign's lifelink makes the life it counts (keyword makers in `wants.makers` with `cardKeywords`, also when the keyword is printed as a sentence: Vizier of the True exerts itself). A spell's own effects come after its costs, so they never pay them: Tormenting Voice's draw does not make the card it discards. Two modes of one "choose one", and the two faces of a modal double-faced card (Egon, God of Death), are never on hand together, so neither makes the other's wants.
- Counters on the card are met only where the card puts them there.

`self` does not drop a want: Beastmaster Ascension still wants creatures attacking to get its counters.

## Events in conditions

"If you would draw a card" and other replacements read the event, but only where the replacement improves something you get: drawing, gaining life, making tokens, putting counters, milling, scrying, a permanent entering, damage your own sources deal. Hardened Scales wants +1/+1 counters put on your creatures. A replacement on the card itself or on an opponent, and a shield against damage (Protection of the Hekma), want nothing.

An ability that only harms you wants no trigger event: "When you control no Islands, sacrifice Sea Serpent" reads the state as a drawback instead. Returning the card itself to your hand is a replay, not a harm: Trial of Strength wants Cartouches entering.

"If able" is a rules phrase, not a condition. "Attacks each combat if able unless you control another Ally" wants another Ally, as a drawback.

## Keywords

Some keywords are wants by themselves, in `wants.keywords`: prowess (casting noncreature spells), exalted (attacking), evolve (creatures entering), storm (spells any player casts this turn), affinity, improvise, convoke, delve (what pays the cost, scaling), emerge, casualty, bargain, exploit (creatures to sacrifice, as a bonus), devour (scaling), madness (discarding the card), champion (what it champions), crew, saddle, and harmonize (creatures you control), mutate (a non-Human creature), surge (another spell cast), spectacle (an opponent losing life), retrace and jump-start (a card to discard), ascend. A keyword with a cost (kicker, flashback, escape, buyback, entwine, cycling) has its cost read like any other cost; a mana-only keyword cost wants nothing.

## Makers

`wants.makers` says, for the pairing check only, which effect records, labels, card keywords, or kinds of card make each want: draw records make `draw`, lifelink makes `gain-life`, a land card makes "a land you control enters", token makers make "you control a creature". `npm run wants:report` counts, for the 25 most common wants, how many pack cards make each one, and flags a want no card makes: either a gap in the makes side or a rule missing here.

## What is not read

- Abilities a card grants in quotes: their triggers and costs belong to the permanent that gets them.
- Conditions inside a sentence the effects layer left unread are read when they open or close the sentence ("If there are two or more instant and/or sorcery cards in your graveyard, ..."); conditions in the middle of such a sentence are not seen.
- Pieces no template covers stay unread, listed by shape in `data/review/labels/wants-unread.md`. The remaining shapes each cover fewer than five cards.
