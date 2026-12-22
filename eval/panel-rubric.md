# Judging rubric: decent bulk decks

Each packet holds one deck, or two labeled A and B for a pair: size, colors, the requested style (in a pair, only when both decks answer the same request), commander if any, and every card with its copies, cost, type line, power and toughness or loyalty, and oracle text (every face of a two-faced card), lands included. The deck's name is removed.

Judge whether a deck is decent: a deck a player would be glad to sit down with against other casual decks of its format, because its cards work together, it casts its spells on time, it answers threats, it wins games, and nearly every card earns its slot. Commons, uncommons, and old cards are fine. Cards that are weak for their cost, that need something the deck lacks, or that do nothing are not.

## The tests

Work through these in order and write down what you count. Each test names what fails it: a flaw that would lose a player many games, not a small blemish.

### 1. Mana

Count the lands and the sources of each color.

- Normal land counts: 35 to 40 at 100 (fewer with much ramp), 22 to 26 at 60, 16 to 18 at 40, 7 to 9 at 20.
- Each color needs sources in proportion to its cards. A light second color works with fewer sources if its cards are few and not needed early; early cards with two symbols of a light color are a problem.

Fails: a land count outside the normal range for the curve, or a color too short of sources to cast its cards on time.

### 2. Curve

Count the spells (not lands) at mana value 2 or less, 3, 4, and 5 or more.

Fails: fewer than about a quarter of the spells at 2 or less, or more than about one spell in four at 5 or more without ramp to support them.

### 3. Answers

List every real answer: a card that on its own destroys, exiles, bounces, or permanently neutralizes an opposing creature or permanent (damage enough to kill a typical creature, -X/-X, a fight or bite with a creature the deck runs, an Aura that stops a creature attacking and blocking), a counterspell, or a sweeper. Combat tricks, pump spells, and ordinary creatures are not answers; a creature whose own ability is one of the effects above is.

Fails: fewer real answers (counting copies) than 6 at 100, 4 at 60, 3 at 40, 1 at 20.

### 4. A way to win

List the threats that finish games: evasive or large creatures, a wide board with a pump, repeatable drain or burn to the face, a combo, mill, or commander damage.

Fails: no threat a typical opposing deck would struggle with, or only one or two that are easy to answer.

### 5. Cards to cut

List every card, by name, that a competent player building this deck would cut for an ordinary playable card of the same colors, with a short reason. A card belongs here when it is:

- **overcosted:** its body or effect is well below what its cost should buy. A rough fair rate for a creature with no ability: power plus toughness about twice its mana value at 1 to 3 mana, and at least its mana value plus 3 above that; an ability makes up for a smaller body only when it matters in most games;
- **situational:** it needs something the deck rarely has (a creature type, a card type, a resource), or matters only in rare board states;
- **off-plan:** it works against what the rest of the deck does;
- **uncastable:** the deck's lands cannot cast it on time;
- **does nothing:** it has no real effect on a game.

A creature at a fair rate that attacks and blocks well enough is filler, not a cut.

Fails: more cut copies than about one spell in four: 15 at 100, 9 at 60, 6 at 40, 3 at 20.

### 6. Plan

Write the plan in one sentence, from what the cards do: what the payoffs count or reward and what several cards produce.

- **A theme** (graveyard, tokens, counters, a creature type, and the like) builds a resource and spends it. It needs real setup that builds the resource in most games and payoffs that spend it, in numbers that make the plan show up by turn 4 or 5 (turn 6 or 7 at 100). Read the text honestly: a one-off rider such as "surveil 1" on a removal spell is not setup; repeatable effects count more than one-shots; a card that does both jobs counts once; a payoff that wants seven cards in the graveyard needs far more setup than one that wants a single creature card. A commander that is itself repeatable setup or payoff is always there, so its deck needs less of that job.
- **A shape**, with no resource to build: attack early (Aggro), trade and win with bigger threats (Midrange), or answer threats and win late (Control). A shape is a plan only when most spells serve it.

A pile of unrelated cards that happen to share colors has no plan, whatever its curve.

Fails: no plan, a theme in name only (its setup or payoff too thin to show up in most games), or a shape that most spells do not serve.

## Decent or not

A deck is decent when it fails none of the six tests.

Score from 1 to 5:

- **5.** Fails nothing, with at most a third of the cut limit: it does its thing almost every game.
- **4.** Fails nothing, with room to spare on most tests.
- **3.** Fails nothing, but nearly fails one or two tests.
- **2.** Fails one test.
- **1.** Fails two or more.

`decent` is true exactly when the score is 3 or more, which is exactly when `failures` is empty.

## The requested style

A packet may say what style was asked for, such as "Requested style: Graveyard." with a line on what that style does, or "Requested style: none (the builder picked)". It is what someone asked for, not a claim about the deck: infer the plan from the cards and run the tests exactly as you would without it.

Then answer one more question: is this a decent deck of the requested style? That means a decent deck whose plan is that style, with real setup and payoff for it, counted as in test 6. For Aggro, Midrange, or Control, it means a decent deck whose plan is that shape. A decent plain deck asked for as Graveyard is not a decent Graveyard deck, and neither is a deck with a few graveyard cards that plays as Midrange. A deck that is not decent is never a decent deck of its style. Give `decent_of_style`, a boolean, and for one deck a one-sentence `style_reason`. When the packet shows no requested style, or shows "none (the builder picked)", `decent_of_style` is null and `style_reason` is an empty string.

## Pairs

A pair packet holds two decks of one size: two builds for the same request (the same pool of bulk cards, colors, and commander), or two decks of the same size and perhaps other colors. When the decks share most of their cards, a Differences list shows the cards whose copies differ.

1. Run the six tests on each deck. Keep notes short, but name the cards each deck should cut.
2. Pick the better deck: the one that would win more games, against the other and against typical decks of its format. Where the decks share most cards, weigh the differing cards in context: which side's cards are stronger for their cost, cast more reliably, answer more, threaten more, and fit the plan. Card quality counts directly: a stronger card doing the same job is an edge. A requested style line does not change the pick.
3. Say by how much: `clear` when a player would notice the difference in most games, `slight` otherwise.

There is no tie. When the decks are very close, pick the side whose differing cards you would rather play, and say `slight`. Which deck is A means nothing; do not favor either letter.

<!-- themed:start -->

## Themed requests

This section applies only when the requested style is a theme or a creature type ("Requested style: Tokens.", "Requested style: Elf tribe."), never when it is none, Aggro, Midrange, or Control. The player picked that theme by name, so a deck that does not play it has failed them, however well it plays otherwise. Run tests 1 to 6 exactly as above, then this one on each deck.

### 7. Theme

Read the style's line in the packet, then count from the cards' text, copies included, as in test 6:

- **Setup:** cards that build what the style counts or rewards in most games: token makers for Tokens, creatures of the type (and makers of tokens of the type) for a tribe, instants and sorceries for Spellslinger. A one-off rider is not setup.
- **Payoffs:** cards that reward or spend what the setup builds. For each one, ask whether this deck gives it what it needs: setup of the kind it names, enough for it to work in most games. A payoff that waits on something the deck barely has counts as nothing.
- A card that does both jobs counts once. A commander that does either job is always there: count it as three copies.
- A style whose own cards are the plan and pay themselves off (Evasion's evasive attackers, Burn's burn spells, Mill's mill cards) counts those cards as payoffs too.

Fails: fewer cards serving the theme (setup plus the payoffs that count) than about one spell in three: 20 at 100, 12 at 60, 8 at 40, 4 at 20; fewer payoffs that count than 6 at 100, 4 at 60, 3 at 40, 2 at 20; or setup too thin for the payoffs it has, so that most of them sit idle in most games.

Test 7 stands apart from the six: it never enters `failures`, `decent`, or `score`. For a themed request it changes three things:

- `decent_of_style` is true exactly when the deck is decent and passes test 7.
- In a pair, pick the better deck of the requested style. A deck that passes test 7 beats one that fails it. When both pass or both fail, pick as under Pairs, weighing how fully each plays the theme (more payoffs whose needs are met, more setup feeding them) beside how many games it would win. This replaces "A requested style line does not change the pick."
- `reason` says which decks pass test 7, then what decided the pick.

<!-- themed:end -->

## Size notes

- **100 (Commander).** One copy of each card except basics. Games are multiplayer and slower, so judge by turn 6 or 7, and expect more answers, card draw, and ramp than at 60. The plan should work with the commander.
- **60.** Up to four copies, so consistency matters: four of a key card beat four different weak ones.
- **40.** Limited-style decks: creatures and removal dominate, and a good curve of creatures plus removal with few cuts is a decent plan.
- **20.** A half deck that shuffles together with another half of another color into a 40-card deck. Judge its own coherence and a low curve; its theme must work from its own cards.

## Method rules

- Read every card's oracle text in the packet. Never recall a card from memory or assume what it does from its name.
- If a card's text is missing from the packet, say so in `reason` and do not guess at it.
- Do not look up the deck or its cards anywhere, and do not guess where a deck came from: decks in a batch come from many sources, good and bad, and each is judged by the tests alone.
- Write plainly.
- Answer with one JSON object in exactly the shape below: valid JSON, no extra keys, nothing before or after it.

## The answer shapes

One deck:

```text
{
  "plan": string,
  "lands": number,
  "curve": { "two_or_less": number, "three": number, "four": number, "five_plus": number },
  "answers": [string],
  "threats": [string],
  "cut": [{ "card": string, "why": "overcosted" | "situational" | "off-plan" | "uncastable" | "does nothing", "note": string }],
  "failures": [failure],
  "decent": boolean,
  "score": 1 | 2 | 3 | 4 | 5,
  "reason": string,
  "decent_of_style": boolean | null,
  "style_reason": string
}
```

Name cards as spelled in the packet, each at most once in `answers`, `threats`, and `cut` (a card may be both an answer and a threat); the program reads copies from the deck list. `reason` is two sentences: what the deck does, and what most helps or hurts it.

A pair packet gets only this answer:

```text
{
  "A": { "cut": [string], "failures": [failure], "decent": boolean, "score": 1 | 2 | 3 | 4 | 5, "decent_of_style": boolean | null },
  "B": { "cut": [string], "failures": [failure], "decent": boolean, "score": 1 | 2 | 3 | 4 | 5, "decent_of_style": boolean | null },
  "better": "A" | "B",
  "margin": "clear" | "slight",
  "reason": string
}
```

Each side is judged by the same tests, score, and style question as one deck; `cut` names that deck's cards to cut. `reason` says in one or two sentences what decided the pick.

`failures` lists the tests a deck fails, as these values, and is empty when it fails none: `mana`, `curve`, `answers`, `win`, `cuts`, `plan`.
