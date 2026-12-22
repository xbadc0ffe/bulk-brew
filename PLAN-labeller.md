# Plan: the card labeller

Temporary. Holds the design until it is built; each part moves to `SPEC.md`, `docs/`, and `config/README.md` as it lands, and this file is then deleted. The phases are in `docs/todo.md`.

## What it is

One tool that reads a card and says what it does. It replaces Scryfall's Tagger tags as the source of every card label the app uses. It is a parser and labeller, not a deck builder: it knows nothing about decks, pools, or styles. No model runs in it; it is code and config, so a whole pack is labelled in seconds and a new set needs no one in the loop.

Scryfall's tags stay as a check on its output, never as its input.

## Why now

- Roles and the strength effects are still pure tag matchers (`config/roles.json`, `config/card-strength.json`), and the known misreads in `docs/todo.md` are all tag errors or things a tag cannot say: a target limit (Hydroblast), a cost (Aetherflux Reservoir's 50 life, Idol of False Gods' {C}), who an effect hits (Rites of Flourishing), how much it does (draw one against draw three).
- Card text is read today by three separate sets of patterns: the card needs templates, the credit clauses in `card-needs.json`, and the 202 text patterns in `theme-rules.json`. The removal credit alone is one expression of about 2,000 characters. One fact has three homes.
- The card needs reader already splits a card into abilities, costs, triggers, conditions, and sentences, and reads 97% of the pack's abilities cleanly. It reads what an ability depends on, not what it does. The labeller is that reader finished, not a new start.

## The reading: three layers

The labeller turns a card record into one `CardReading`.

**1. Structure.** The whole card: faces, then abilities, each with its shape (keyword, static, triggered, activated, spell, Saga chapter, level, mode), and its parts: cost, trigger event, conditions, and effect sentences. Reminder text is removed and the card's own name reads as `~`. Built: `packages/core/src/labeller/structure.ts` (`cardStructure`), which the card needs reader reads on top of. Its known misreads are in `docs/todo.md`.

**2. Effects.** Built: `packages/core/src/labeller/effects.ts` (`cardEffects`), grammar in `config/labeller.json`, coverage in `eval/labels-coverage.md`; what is left is in `docs/todo.md`. Every effect sentence becomes one or more effect records, from a closed list of verbs:

| Field      | Holds                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `verb`     | What happens: destroy, exile, damage, bounce, counter, draw, discard, mill, search, make a token, pump, shrink, grant a keyword, gain or lose life, add mana, put a land onto the battlefield, put counters, return from a graveyard, tap, untap, goad, force a sacrifice, take control, copy, fight, scry, surveil, stop attacking or blocking, change a cost, extra turn or combat, win the game, and so on |
| `object`   | What it acts on: the kind (creature, artifact, any permanent, player, spell, card in a graveyard), whose (yours, an opponent's, any), and its limits (color, power, attacking, tapped, token, mana value)                                                                                                                                                                                                     |
| `select`   | How the object is chosen: target, each, all, a chosen one, the card itself, the enchanted or equipped one                                                                                                                                                                                                                                                                                                     |
| `amount`   | A number, X, or a count of something ("for each artifact you control")                                                                                                                                                                                                                                                                                                                                        |
| `duration` | Until end of turn, while the card stays, or lasting                                                                                                                                                                                                                                                                                                                                                           |
| `who`      | Who gets it or pays it: you, an opponent, each player, a target player                                                                                                                                                                                                                                                                                                                                        |
| `optional` | "may", "up to"                                                                                                                                                                                                                                                                                                                                                                                                |

The ability's cost, trigger, and conditions hang on the ability, so an effect knows whether it is one-shot or repeatable, at what speed, at what price, and what it depends on.

A sentence no template reads is marked `unread` with its normalized shape. It is never guessed and never dropped: the unread share is a number in a committed report, driven toward zero, and an unread sentence gives its card no label.

This is not a rules engine. It does not model the stack, layers, timing, or how a game plays out; it only records what the text says the card does.

**3. Labels.** Built for what an ability does: `packages/core/src/labeller/labels.ts` (`cardLabels(effects, rules, card)`), rules in `config/labels.json`, guideline in `docs/guides/labels.md`, agreement with tags in `eval/labels-compare.md`. A label is a rule over effect records, not a pattern over text. Label definitions are config; our guidelines for each are in `docs/guides/`. A label carries the ability it came from and its attributes:

| Attribute    | Meaning                                                                      |
| ------------ | ---------------------------------------------------------------------------- |
| `repeatable` | On a permanent and usable more than once (an engine), or one shot            |
| `speed`      | Instant, sorcery, or on a permanent                                          |
| `cost`       | The mana and other costs to use it, beyond casting the card                  |
| `scope`      | One object, several, or all                                                  |
| `limits`     | The object limits that narrow it (only red, only attackers, power 2 or less) |
| `side`       | Helps you, hurts opponents, or hits everyone alike                           |
| `needs`      | The resources the ability depends on, as the card needs reader finds them    |
| `amount`     | How much                                                                     |

### Two sides of every resource

Built: `packages/core/src/labeller/wants.ts` (`cardWants`), guideline in `docs/guides/wants.md`. Pairing wants with makers stays with the builder.

Cards interact through resources: cards drawn, tokens, life gained, creatures dying, +1/+1 counters, artifacts, the graveyard, a creature type. The reading records both sides for each ability, from one shared list of resources:

- **Makes**: what the ability produces or does (draws cards, makes tokens, gains life, sacrifices a creature).
- **Wants**: what it reacts to, counts, or spends (triggers when you draw, gets bigger for each token, costs a sacrifice), with how it wants it: it does nothing without it, it is only better with it, or it is a drawback without it.

So "draw" and "draw payoff" are two labels on the same resource, and two cards interact when one makes what the other wants. A card can be on both sides, and can feed itself. The labeller only states the two sides per card; it never pairs cards. Finding the pairs in a pool, and deciding whether a deck holds enough makers for a card that wants them, stays with the builder.

The card needs reader holds this today as supplies and needs, for the resources its templates know. The labeller makes it complete: every effect verb is a resource a card can make, and every trigger, count, condition, and cost names the resource it wants.

### Label calls made here

These follow the guides and the defects on record; each is one line of config and can change.

- **Removal** takes a creature or planeswalker off the table for good: destroy, exile, damage or -X/-X that kills, a forced sacrifice, a lock Aura, taking control. Its limits ride along, so a color hoser (Hydroblast) is removal with a color limit and earns no role.
- **Bounce, tapping, and freezing are tempo**, a label of their own, not removal.
- **Fight and bite** are removal that needs a creature of your own.
- **Card advantage** is cards gained: draw two or more, or a repeatable draw. A cantrip (replaces itself) and looting (no gain) are **card flow**, separate.
- **Sweeper** is removal with scope all; its `side` says whether it spares yours.
- **Ramp** is mana ahead of land drops that lasts; a ritual or a mana egg is its own label. Restricted mana keeps its restriction as a limit.
- An effect that hits everyone alike, or its owner, is labelled as what it is with `side` set; consumers decide what that is worth.
- An ability the card cannot realistically pay for (a cost in life near the starting total, mana basics cannot make) keeps its label with the cost attached; consumers gate on the cost.

## Where it lives and how it ships

- **Code**: `packages/core/src/labeller/`, pure and deterministic like the rest of the core. Grammar (verbs, templates, vocabulary) and label definitions are config files.
- **Run**: the pipeline labels every card when it builds the pack and writes the result into each card record as a new optional field.
- **No schema bump.** The field is additive, as `flavorNames` was, so app builds already shipped ignore it and keep taking weekly packs. A schema bump would cut the build now on TestFlight off from card updates the day it lands. Tags stay in the pack while any shipped build reads them (they are 27% of its size, so dropping them later more than pays for the labels).
- **Fallback**: a pack without the field (an old cached one) has no labels, and each consumer falls back to the tags it reads today. The apps do not run the labeller: its grammar is about 270 kB, and its regular expressions use an inline flag change not proven on WebKit.
- **Versions**: the pack records the grammar and label definition versions; they join the data version a deck records, so the builder stays deterministic.
- **What this buys**: label fixes and a new set's mechanics reach the iOS app with the weekly pack instead of an App Store release, and Scryfall renaming a tag can no longer drop cards.
- **What stays in the core at build time**: everything that depends on the deck. Whether a need is met, and so whether a label is earned in a deck, is decided against the deck's supply as today.

## How we know it is right

Four checks, all scripts, none needing the owner to read output.

1. **Coverage** (`npm run labels:report`): the share of sentences read, per rarity, and the unread work list by shape. Target before any consumer moves: 98% of sentences on commons and uncommons, 95% over the pack.
2. **Gold set** (committed under `eval/labels/`): expectations written by agents from card text alone, never seeing the labeller's output, as the 317-card card needs check was done. Layered: every label gets its own sample, plus a random sample by rarity and by decade. Scored as precision and recall per label. Agents write expectations for tests; they never label cards for the app.
3. **Scryfall cross-check** (`npm run labels:compare`): a mapping file pairs each label with the tags that should mean the same. It prints, per label, how many cards both mark, only we mark, and only they mark, with a seeded sample of each side. Agents judge a sample of the disagreements against the text; each verdict joins the gold set, and each labeller error becomes a template fix. An exact match is never the goal; an unexplained jump in disagreement is the alarm.
4. **Change diff** (`npm run labels:diff`): for any grammar or definition edit, the cards whose labels changed, so an edit that fixes ten cards and breaks forty is seen before it ships.

The weekly data workflow runs 1 and 3 on the new pack and reports unread shapes and disagreement by set, so a new set's surprises show up the week it is released.

Label accuracy is not deck quality. A consumer that moves from tags to labels still ships on `npm run eval` and the blind panel.

## Moving the consumers

One family at a time, each its own measured change. The classic builder (`archetypes.json`, `synergy-rules.json`) stays on tags until it is removed.

1. Roles (`roles.json`: 20 tags).
2. Strength effects (`card-strength.json`: 35 tags), now with amount and limits.
3. Card needs: needs and supplies come from the reading; the credit clauses in `card-needs.json` go.
4. Theme rules: jobs match labels instead of text patterns and tags, style by style.
5. Display tags and the land rules' tags.

## After the labeller: card score

A separate stage, designed once the labels are trusted. The score rates a card's raw ability from its reading: its body for its cost, and each ability's effect, amount, speed, cost, and limits. Its one job is to let the builder choose between similar cards for a slot it has already decided to fill; the builder never uses it to pick what kind of card a deck wants. It is checked by rank within a job and mana value against 17Lands win rates for the cards that data covers, and by the panel.

## On the Mac

`data/raw/` and `data/corpus/` are not on this machine: `npm run data:fetch` and `npm run corpus:fetch` come first.
