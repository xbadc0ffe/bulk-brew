# Labeller gold set

A blind check of the labeller's effects layer (`cardEffects` in `packages/core/src/labeller/effects.ts`). It holds 200 cards with a hand-written correct reading of each effect sentence, and `npm run labels:gold` scores the reader against them. The reader's author measured its own precision; this set was written by someone who had not seen the reader's output.

## The cards

`npm run labels:gold -- --sample` picks them (`packages/pipeline/src/labels-gold.ts`): cards not from Un-sets, with at least one effect sentence by the structure layer, 80 common, 70 uncommon and 50 rare or mythic (by the lowest printed rarity), shuffled with a seeded generator (seed 771234). The pick does not depend on the reader: the sample mode never runs it, and prints only name, oracle id, type line, mana cost and rules text. The gold files keep the sample's order, 25 cards each: `gold-01.json` to `gold-08.json`.

## How the readings were written

Blind: from each card's rules text, the verb definitions in `config/labeller.json` (`verbs` and `continuous`), the record field types (`EffectRecord`, `EffectObject`, `Amount`, `Duration`, `Select`, `Whose`), and the lists of values the record fields take (the player `who` values, object kinds, zones, and the distinct values the templates give `to`, `from`, `counter` and `duration`, listed without their patterns to learn the spellings). The templates' patterns were not read, and the reader was not run on these cards, before the expectations were committed. A reading says what is right, not what the reader does.

Each card has `name`, `oracleId`, and `abilities` in card order (only those with effect sentences), each with its `shape` (the structure layer's names: `triggered`, `activated`, `spell`, `static`, `mode`, `chapter`, ...) and `sentences`. A sentence has `text` (as printed), `effects` (the expected records, in order), and may have a `note` explaining a choice, or `corrected` saying what a triage correction changed and why. `"effects": null` with a `why` means the verb list cannot express the sentence; `"effects": []` means it is no effect of its own in the game (a permission that belongs to the previous effect, a deck-building rule).

A record states only what the text makes certain: `verb` always; then `who`, `amount` (a number, `"X"`, or `"for-each"`), `duration` (its kind), `optional`, `stats`, `keywords`, `counter`, `to`, `from`, `tapped`, and for `object`, `other` and `source`: `kind`, `types`, `whose`, `select`, `count` and `upTo`. A field is left out when the vocabulary does not settle which value is meant.

Conventions used:

- Sentences are split as the structure layer splits them: after an activated ability's cost and a trigger's event, at a period outside quotes. A modal header ("Choose one") is not a sentence. Notes on an ability ("Activate only as a sorcery.", "X can't be 0.", "This ability triggers only once each turn.") and sentences that only qualify the effect before them ("They can't be regenerated.", "Round up each time.") are left out.
- `who` is stated for verbs a player does or suffers (draw, discard, mill, scry, search, look, reveal, shuffle, gain and lose life, create-token, pay, choose, random, ring-tempts, play-from-zone, gain-control, force-sacrifice), and is `you` for an imperative ("Draw a card."). It is left out where the verb fixes the player (sacrifice).
- Damage to a player: the recipient is left out, because the types do not settle whether a damaged player is the object or `who`.
- The card itself ("~", "this creature") is `kind: self, select: self`; in a zone ("this card from your graveyard") it is `select: self` with the kind left out, since it is also a card in that zone. A pronoun that means the card itself ("sacrifice it") leaves the object out; a pronoun for anything else is `select: referenced`, also when its antecedent is a target in the same sentence ("The owner of target spell ... puts it").
- `select`: `target` for "target", `each` for "each", "all" and bare plurals ("creatures you control"), `chosen` for a non-targeted "a" ("sacrifice a land"), `attached` for "enchanted" and "equipped", `referenced` for "it", "that creature", "them".
- `whose`: `any` for an unrestricted target, `yours` for "you control" and "your graveyard", `opponent` for "an opponent controls" and "you don't control".
- `types` only where the phrase names several types or is headed by card, spell, or permanent. `count` only for numbers above one ("up to one" is `upTo` alone). Cards revealed or looked at ("the top four cards of your library") are the object, their number its `count`, not an `amount`.
- `duration`: `end-of-turn` for "until end of turn" and "this turn"; `while` for continuous effects of static abilities and "as long as"; left out for an effect on the spell itself ("This spell costs {1} less").
- `to` only where the verb leaves the destination open (tuck, arrange, return-from-graveyard); `from` is left out where the object's kind carries the zone.
- `optional` on the record "you may" governs (the first of a chain); left out on permission verbs (alternative-cost, static play-from-zone).
- Hexproof, shroud, indestructible and protection are `protect`, other keywords `grant-keyword`; a sentence granting both gives one record each.
- Different recipients joined by "and" ("each creature and each player", "You and permanents you control") give one record each; nouns that share one qualifier ("Angel spells and Human spells you cast") and alternatives in one phrase ("artifact or enchantment") are one object.
- Investigate is `create-token`; "you get {E}{E}" is `put-counters` with counter `energy`.
- For `create-token`, `amount`, `stats`, `keywords` and `tapped` are the token's count, power/toughness, keywords and tapped flag; for `become-type`, `stats` is what the permanent becomes.

## The matching rule

`npm run labels:gold` runs `cardEffects` on each card and aligns sentences by text: case, whitespace, quotes and spaces before punctuation are normalized, and the card's names and the nouns it uses for itself ("this creature") read as `~` on both sides. A gold sentence aligns with the first unused reader sentence of the card, in order from the last one aligned, whose text equals it or ends with it after a written-out trigger or cost (", " or ": " before it, either way round), or else with a run of consecutive reader sentences that make it up (the reader split it where the structure did not; their records are joined, and the run is unread if any part is). Within a sentence, records are compared in order; a record matches when every field the gold states equals the reader's value (fields the gold leaves out are not checked; `keywords` and `types` compare as sets, case ignored). An extra or a missing reader record is a miss. For `create-token` and `become-type` the stated `amount`, `stats`, `keywords` and `tapped` are read from the record's `token` or `becomes` when the record has none of its own. `"for-each"` matches an amount that counts something (`amount.each`).

Each sentence is one of:

| Count           | Meaning                                                                |
| --------------- | ---------------------------------------------------------------------- |
| `match`         | Read, and every record matches.                                        |
| `unread`        | The reader left it unread; the gold has effects.                       |
| `wrong`         | Read, but a stated field or the record count differs.                  |
| `over-read`     | The gold says null, the reader produced records.                       |
| `agreed-unread` | The gold says null, the reader produced none.                          |
| `missing`       | No reader sentence aligns with the gold text (a structure difference). |

Precision is match / (match + wrong + over-read). The summary is `eval/labels/results.md` (committed); every non-match, with expected and got, is in `data/review/labels/gold-misses.md` (not committed).

## Adding cards

Write new cards blind: from the rules text and the definitions above, before running the reader on them. Put them in a new file (`gold-09.json`, ...) with the same layout, following the conventions, and commit the expectations before running `npm run labels:gold`. Change an existing entry only for a reason you can defend from the verb definitions or the field types, never to make it match.
