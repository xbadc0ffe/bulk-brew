# Labeller gold sets

Blind checks of the labeller. The first two sets check the effects layer (`cardEffects` in `packages/core/src/labeller/effects.ts`): 200 cards each, with a hand-written correct reading of each effect sentence. The final set checks the effects, the labels (`cardLabels`, `docs/guides/labels.md`) and the wants (`cardWants`, `docs/guides/wants.md`) of 150 cards. `npm run labels:gold` scores the reader against every set, each reported apart. The reader's author measured its own precision; these sets were written by someone who had not seen the reader's output on their cards.

## The three sets

| Set          | Files                                              | Seed   | Use                                                                                                  |
| ------------ | -------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------- |
| First set    | `gold-01.json` to `gold-08.json`                   | 771234 | Used to fix the reader: its misses are read card by card, so its score is no longer a blind measure. |
| Held-out set | `held-out/gold-01.json` to `held-out/gold-08.json` | 882345 | Held out: the project's blind precision measure for effect records.                                  |
| Final set    | `final/gold-01.json` to `final/gold-06.json`       | 440917 | The acceptance measure for records, labels and wants: never used for fixing.                         |

## What held out means

The held-out set measures the reader only as long as nobody changing the reader knows which of its cards miss. So:

- Fix the reader and its grammar (`config/labeller.json`) from the first set and from fresh samples, never from the held-out set.
- Look at the held-out results only as counts by kind: the held-out part of `results.md` gives counts, shares, precision, rarity bands, and wrong sentences by field, and names no card.
- Never read its miss list, `data/review/labels/gold-misses-held-out.md`, while editing the reader or the grammar.
- If the held-out set is ever used for fixing, it stops being held out: write a new held-out set (see Adding cards) and treat the old one as a fixing set.

## The final set

The final set is the acceptance measure taken before a consumer of labels or wants (the builder, the pairing of wants with makes) moves onto them. It is never used for fixing:

- Fix the reader, its grammar, the label rules (`config/labels.json`), the wants grammar and the guidelines from other sources, never from the final set.
- Its results are counts only: the final part of `results.md` gives counts, shares, recall and errors by kind, and names no card.
- Never read its miss list, `data/review/labels/gold-misses-final.md`, while editing the reader, its grammar, the label rules, the wants grammar or the guidelines.
- Once it is used for fixing, it stops being the final set: write a new one (see Adding cards) and treat the old one as a fixing set.

| Final set                  | Records precision | Labels found | False labels | Wants found | False wants |
| -------------------------- | ----------------- | ------------ | ------------ | ----------- | ----------- |
| As first committed         | 97.0%             | 179 of 196   | 2            | 101 of 126  | 1           |
| After the gold corrections | 97.4%             | 179 of 196   | 2            | 104 of 126  | 1           |

Its triage sorted every miss once, as for the held-out set. Records: 21 reader errors, 1 gold error. Labels: 18 reader errors, 1 case the guideline does not settle. Wants: 16 reader errors, 7 cases the guidelines do not settle, 3 gold errors. The four corrected entries (one record, three wants) followed conventions the first two sets already apply; the scorer had no fault.

## The cards

`npm run labels:gold -- --sample` prints the first set's cards and `npm run labels:gold -- --sample --set held-out` the held-out set's (`packages/pipeline/src/labels-gold.ts`, `GOLD_SETS`): cards not from Un-sets, with at least one effect sentence by the structure layer, 80 common, 70 uncommon and 50 rare or mythic (by the lowest printed rarity), shuffled with a generator seeded by the set. The held-out pick leaves out every card of the first set's pick. The final set (`--set final`) takes 60 common, 50 uncommon and 40 rare or mythic cards, leaves out every card of both earlier picks, and also takes a card with no effect sentence whose keyword line holds a keyword the keyword table reads as an ability (a `text` entry: cycling, prowess, undying); add `--structure` to print each ability's index, shape and sentences. The pick does not depend on the reader: the sample mode never runs it, and prints only name, oracle id, type line, mana cost and rules text. The gold files keep the sample's order, 25 cards each.

## How the readings were written

Blind: from each card's rules text, the structure layer's split of it, the verb definitions in `config/labeller.json` (`verbs` and `continuous`), the record field types (`EffectRecord`, `EffectObject`, `Amount`, `Duration`, `Select`, `Whose`), and the lists of values the record fields take (the player `who` values, object kinds, zones, and the distinct values the templates give `to`, `from`, `counter` and `duration`, listed without their patterns to learn the spellings). The templates' patterns were not read, and the reader was not run on a set's cards, before its expectations were committed. A reading says what is right, not what the reader does. The held-out set was written by several writers from one list of decisions (now the conventions below), and one reviewer then read all of its sentences against the card text, still before the reader was run on them. The final set was written the same way, with its labels and wants from the two guidelines, and committed before any reader, label or wants code was run on its cards.

Each card has `name`, `oracleId`, and `abilities` in card order (only those with effect sentences), each with its `shape` (the structure layer's names: `triggered`, `activated`, `spell`, `static`, `mode`, `chapter`, ...) and `sentences`. A sentence has `text` (as printed), `effects` (the expected records, in order), and may have a `note` explaining a choice, or `corrected` saying what a triage correction changed and why. `"effects": null` with a `why` means the verb list cannot express the sentence; `"effects": []` means it is no effect of its own in the game (a permission that belongs to the previous effect, a deck-building rule).

A record states only what the text makes certain: `verb` always; then `who`, `amount` (a number, `"X"`, or `"for-each"`), `duration` (its kind), `optional`, `stats`, `keywords`, `counter`, `to`, `from`, `tapped`, `attacking`, and for `object`, `other` and `source`: `kind`, `types`, `whose`, `select`, `count` and `upTo`. A field is left out when the vocabulary does not settle which value is meant.

Conventions used:

- Sentences are split as the structure layer splits them: after an activated ability's cost and a trigger's event, at a period outside quotes. A modal header ("Choose one") is not a sentence. Notes on an ability ("Activate only as a sorcery.", "Any player may activate this ability.", "X can't be 0.", "This ability triggers only once each turn.", "Spend this mana only ...") and sentences that only qualify the effect before them ("They can't be regenerated.", "Round up each time.", "It's still a land.") are left out.
- `who` is stated for verbs a player does or suffers (draw, discard, mill, scry, surveil, search, look, reveal, shuffle, gain and lose life, create-token, pay, choose, vote, random, ring-tempts, venture, monarch, learn, extra-turn, skip, win-game, lose-game, play-from-zone, gain-control, force-sacrifice), and is `you` for an imperative ("Draw a card."). It is left out where the verb fixes the player (sacrifice) and for verbs that are not a player's action (cast-free, add-mana, copy, amass).
- Damage to a player: the recipient is left out, because the types do not settle whether a damaged player is the object or `who`. A recipient that may be a player or a permanent ("target player or planeswalker", "that permanent or player") states only its `select`; "any target" is `kind: any, select: target`.
- The card itself ("~", "this creature") is `kind: self, select: self`; in a zone ("this card from your graveyard") it is `select: self` with the kind left out, since it is also a card in that zone. A pronoun that means the card itself ("sacrifice it", counters "on it" as it enters) leaves the object out; a pronoun for anything else is `select: referenced`, also when its antecedent is a target in the same sentence ("The owner of target spell ... puts it"). A written noun keeps its kind ("that creature" is `kind: creature, select: referenced`); a bare pronoun and a noun that is only a subtype ("target Goblin", "Elves you control") leave the kind out.
- `select`: `target` for "target", `each` for "each", "all" and bare plurals ("creatures you control"), `chosen` for a non-targeted "a" or "up to N" ("sacrifice a land", "untap up to two lands"), `attached` for "enchanted" and "equipped", `referenced` for "it", "that creature", "them".
- `whose`: `any` for an unrestricted target or an unrestricted each or all ("each creature", "creatures without flying"); `yours` for "you control", "your graveyard", "your hand", and what you sacrifice; `opponent` for "an opponent controls", "you don't control", "your opponents control", and wherever the controlling player is known to be an opponent ("target opponent controls", "defending player controls"). Left out for "target player controls", "you own", and references.
- `types` only where the phrase names several types or is headed by card, spell, or permanent; a conjunctive phrase names both ("enchantment creature card" is `[enchantment, creature]`). A phrase that names no card type ("nonland permanent", "a Goblin permanent card") has none. `count` only for numbers above one ("up to one" is `upTo` alone). Cards revealed or looked at ("the top four cards of your library") are the object, their number its `count`, not an `amount`; a single one states no count.
- `amount`: `"for-each"` when what is counted is objects, also on a stat change ("gets +1/+1 for each Forest you control"); left out when what is counted is not an object (colors, counters, mana symbols, names, votes, die results), for "equal to" and "that many", and for "X plus 1".
- `duration`: `end-of-turn` for "until end of turn" and "this turn"; `while` for continuous effects of static abilities, "as long as", and "until ~ leaves the battlefield"; `next-turn` for "until your next turn"; `next-untap` for "during your next untap step"; `next-end-step` for "until your next end step"; `combat` for "until end of combat". Verbs outside `continuous` (exile, freeze, play-from-zone, ...) take a duration only when the text writes one, never `while` just because the ability is static. Left out for an effect on the spell or ability itself ("This spell costs {1} less") and for an effect with no written end ("That token gains haste.").
- `to` only where the verb leaves the destination open (tuck, arrange, return-from-graveyard); a card shuffled into a library is `to: library`. `from` is left out where the object's kind carries the zone, and stated for play-from-zone and cast-free when the zone is written and no object carries it.
- A card leaving a graveyard for a hand or the battlefield is return-from-graveyard, whether the text says "return" or "put"; a card from a library, a hand or exile to the battlefield is put-onto-battlefield (land-to-battlefield for a land card), and from a library or exile to a hand put-into-hand.
- `optional` on the record "you may" governs (the first of a chain); with "you may X or Y" both records are optional; on a one-shot "you may cast it" too. Left out on permission verbs that are static or rules (alternative-cost, static play-from-zone, extra-land-drop).
- Hexproof, shroud, indestructible, protection and ward are `protect`, other keywords `grant-keyword`; a sentence granting both gives one record each. A keyword the vocabulary does not name leaves `keywords` out.
- Different recipients joined by "and" ("each creature and each player", "You and permanents you control") give one record each; nouns that share one qualifier ("Angel spells and Human spells you cast") and alternatives in one phrase ("artifact or enchantment") are one object.
- Counters an object is exiled, returned or put onto the battlefield with are a put-counters record of their own after the move ("Exile it with a brain counter on it" is exile, then put-counters).
- Investigate is `create-token`; "you get {E}{E}" is `put-counters` with counter `energy`. A keyword action no verb names is read as the effects its reminder text gives that verbs name: blight N is put-counters (-1/-1, N, on a creature you control), empower is put-counters (loyalty), earthbend is become-type and put-counters, airbend is exile. A permission or a delayed trigger it sets up is left out.
- For `create-token`, `amount`, `stats`, `keywords`, `tapped` and `attacking` are the token's count, power/toughness, keywords and flags, a token copy's "except" included; for `become-type`, `stats` is what the permanent becomes.
- `suspect`: a creature becomes suspected. `move-counters`: counters move from one permanent to another; it states `counter` and `amount`, and leaves `object` and `other` out, since which of the two is which is not settled. `attacking: true` marks a token created attacking or a permanent put onto the battlefield attacking.
- A sentence a verb covers only in part is null ("untap it and remove it from combat"), as is a move to or from the command zone and a Class's "Level N".

Labels and wants (final set). A card also has `labels`, each `{ label, ability }` with only the attributes the guideline settles (`repeatable`, `scope`, `side`, `kind`); `notLabels`, labels a careless reader might give that the guideline rules out, with a `why` and, where it is one ability, its `ability`; `wants`, each `{ ability, from, event or state, strength }` with only the fields the writer is sure of (`who`, `self`, `opponents`, and an `object` of `kind`, `types` and `subtypes`); `noWants: true` when the card wants nothing from the rest of the deck (every want it has is met by the card itself and none scales, and no unsettled piece might be a want); and `notes`, the cases the guidelines do not settle, left out of the expectations. `ability` is the index in `cardEffects(card).abilities`, which counts keyword lines, modal headers and additional-cost lines. `scope` is stated only for labels that act on permanents, spells or cards; it is left out for player, cost, mana, token-making and copy labels. A want's object follows the record conventions (a noun that is only a subtype or only a token leaves the kind out).

## The matching rule

`npm run labels:gold` runs `cardEffects` on each card and aligns sentences by text: case, whitespace, quotes and spaces before punctuation are normalized, and the card's names and the nouns it uses for itself ("this creature") read as `~` on both sides. A gold sentence aligns with the first unused reader sentence of the card, in order from the last one aligned, whose text equals it or ends with it after a written-out trigger or cost (", " or ": " before it, either way round), or else with a run of consecutive reader sentences that make it up (the reader split it where the structure did not; their records are joined, and the run is unread if any part is). Within a sentence, records are compared in order; a record matches when every field the gold states equals the reader's value (fields the gold leaves out are not checked; `keywords` and `types` compare as sets, case ignored). An extra or a missing reader record is a miss. For `create-token` and `become-type` the stated `amount`, `stats`, `keywords`, `tapped` and `attacking` are read from the record's `token` or `becomes` when the record has none of its own. `"for-each"` matches an amount that counts something (`amount.each`).

Each sentence is one of:

| Count           | Meaning                                                                |
| --------------- | ---------------------------------------------------------------------- |
| `match`         | Read, and every record matches.                                        |
| `unread`        | The reader left it unread; the gold has effects.                       |
| `wrong`         | Read, but a stated field or the record count differs.                  |
| `over-read`     | The gold says null, the reader produced records.                       |
| `agreed-unread` | The gold says null, the reader produced none.                          |
| `missing`       | No reader sentence aligns with the gold text (a structure difference). |

Precision is match / (match + wrong + over-read). The summary is `eval/labels/results.md` (committed): the first set with examples, the held-out and final sets in counts only. Every non-match, with expected and got, is in `data/review/labels/gold-misses.md` for the first set, `data/review/labels/gold-misses-held-out.md` for the held-out set and `data/review/labels/gold-misses-final.md` for the final set (none committed).

Labels and wants are matched per card. A gold label is found when the reader gives a label of the same name on the same ability with every attribute the gold states; a reader label of that name and ability with a stated attribute different is an attribute wrong; none is missing. A `notLabels` label the reader gives is a false label. Other reader labels are extra, counted but not errors. A gold want is found when a read reader want has the same ability, place, event or state, and strength, with every other stated field equal (`types` and `subtypes` as sets; subtypes from the object's `subtype:` limits); one with a stated field different is a field wrong; none is missing. On a `noWants` card, a read reader want that is not `self` is a false want. Each reader label or want is taken once, exact matches first. Recall is found / expected.

## Triage of the held-out set

Each held-out `wrong` and `over-read` was sorted once, by someone not changing the reader: a reader error (the gold stays), a gold error (fixed only for a reason defensible from the verb definitions, the field types or the conventions, marked `corrected`), or a scorer fault (the scorer is fixed). The triage reports kinds and counts, never cards.

| Held-out precision              | Value |
| ------------------------------- | ----- |
| As first committed (grammar 2)  | 91.8% |
| After triage corrections (none) | 91.8% |

All 25 sentences were reader errors; no gold entry was corrected and the scorer had no fault.

## Adding cards

Write new cards blind: from the rules text and the definitions above, before running the reader on them, following the conventions, and commit the expectations before running `npm run labels:gold`. A new sample (a fresh set to fix the reader from, a new held-out set, or a new final set) is an entry in `GOLD_SETS` (`packages/pipeline/src/labels-gold.ts`) with its own folder, a new seed, and `excludes` naming every earlier set, so it repeats none of their cards; `--sample --set <name>` prints its cards. More cards for the first set go in the next file of its folder (`gold-09.json`, ...), same layout. Change an existing entry only for a reason you can defend from the verb definitions or the field types, never to make it match, and mark it `corrected`.
