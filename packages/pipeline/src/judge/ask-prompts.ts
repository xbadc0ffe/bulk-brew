// The judge's questions, in full. They hold no rule of the builder's (no land
// range, no curve target, no count of answers): only what the game is, what is
// asked, and the shape of the answer.

export type Size = 20 | 40 | 60 | 100;

/** The game a deck of each size is played in. */
export const GAME: Record<Size, string> = {
  20: 'Each player shuffles two 20-card half decks together into one 40-card deck and plays one opponent, starting at 20 life. You see one half; think of it joined with an average half of another color.',
  40: 'Two-player games with 40-card decks, starting at 20 life, as in a draft or sealed event.',
  60: 'Two-player games with 60-card decks, starting at 20 life, at a casual table without a list of allowed sets.',
  100: 'Commander: four players, each with a 100-card deck that has one copy of each card except basic lands, starting at 40 life, at a casual table.',
};

const READ =
  "Every card is shown with its printed text, and the counts above each list are exact. Judge a card by its text, not by its name or reputation. If names are hidden, do not try to work out which cards they are. A card's cost, how well it plays with the rest of the deck, and how often it does nothing all matter as much as how strong it looks when it works.";

const JSON_ONLY = 'Answer with one JSON object and nothing else, in this shape:';

export const PAIR_SHAPES = ['plain', 'cards', 'games', 'facts', 'form', 'looks'] as const;
export type PairShape = (typeof PAIR_SHAPES)[number];

const PAIR_ASK =
  'Which deck wins more games? Count games against the other deck and games against a normal field of decks of this size, played by equally good players. The letters mean nothing, and neither does the order. There is no tie: pick the likelier one, and give your confidence as the percent chance that you are right, from 50 (a coin flip) to 99.';

const PLAIN_ANSWER = `${JSON_ONLY}
{"reason": "one or two sentences: what decides it", "pick": "A" or "B", "confidence": 50 to 99}`;

/**
 * What Part B learned from the design sets (config/judge-results.json), in
 * words: only signs and rough order, no card, set, or number. Using it makes
 * parts B and D share a source, so their agreement would then say less.
 */
const FACTS =
  'What the results of more than a million draft games say, whatever the set: the costliest fault is lands that do not pay for the colors on time. Cards of one or two mana win more than their looks suggest, and cards of four mana and up win less. Creatures that do something when they enter, remove another creature, or replace themselves are worth more than their size; for size, power matters far more than toughness. Removal helps most when it is cheap or comes with a body, and little when it costs five or more. Auras, combat tricks, creatures that cannot attack, sacrifice outlets, and cards that answer only rare things win less than average. A third color costs little when the lands support it.';

/**
 * The first exam's confident mistakes as one general rule: the judge marked
 * down decks with few creatures or many colors, passed over cheap spells, and
 * was drawn to costly cards that read well.
 */
const LOOKS =
  'People who judge a deck by reading its list make the same mistakes: they are drawn to the few cards that read best and to expensive ones, they pass over cheap plain cards that let a deck use all its mana in the first four turns, and they mark a deck down for its looks, such as few creatures, an extra color, or an unusual mix, without checking whether it costs games. So weigh the whole list, not its best cards; ask how much of its mana each deck really spends by turn five; and hold few creatures or an extra color against a deck only when the counts show it will fail to block or to cast its spells.';

const PAIR_WORK: Record<PairShape, string> = {
  plain: PLAIN_ANSWER,
  facts: `${FACTS}\n\n${PLAIN_ANSWER}`,
  looks: `${LOOKS}\n\n${PLAIN_ANSWER}`,
  form: `Before you pick, compare the decks on four points, each on its own: early plays (what they do with their mana on turns one to four), removal, late game, and mana (do the lands cast the spells on time). Name the deck that is ahead on each point, or "even".

${JSON_ONLY}
{"early": "A", "B" or "even", "removal": "A", "B" or "even", "late": "A", "B" or "even", "mana": "A", "B" or "even", "reason": "one or two sentences: what decides it", "pick": "A" or "B", "confidence": 50 to 99}`,
  cards: `First rate every card that is not a land, in each deck, by how much drawing it helps this deck win compared with an average playable card: a whole number from -3 (a card that loses games) through 0 (average) to 3 (wins games alone). Rate it in this deck, with this deck's lands and other cards. Then weigh the copies, the lands and colors, and the curve, and pick.

${JSON_ONLY}
{"A": {"card name": rating, ...}, "B": {"card name": rating, ...}, "reason": "one or two sentences: what decides it", "pick": "A" or "B", "confidence": 50 to 99}`,
  games: `Before you answer, play it through in your head: what each deck does on its first five turns with an ordinary draw, what happens when it draws badly, which deck is ahead on turn six, and which one wins a long game.

${JSON_ONLY}
{"early": "one sentence: who is ahead by turn five and why", "late": "one sentence: who wins a long game and why", "bad_draws": "one sentence: which deck fails more often by itself and why", "reason": "one sentence: what decides it", "pick": "A" or "B", "confidence": 50 to 99}`,
};

const EXPERT = 'You are an expert Magic: The Gathering player who judges how often decks win.';

export function pairSystem(size: Size, shape: PairShape, critics = false): string {
  return [
    `${EXPERT} You compare two decks of ${size} cards. ${GAME[size]}`,
    READ,
    ...(critics
      ? [
          'After each deck come notes from three critics: one who was told the deck had lost, one who played out some of its opening hands, and one who planned how to beat it. Each critic saw only that one deck and was asked for weaknesses, so every deck has some. The notes can be wrong: check them against the cards.',
        ]
      : []),
    PAIR_ASK,
    PAIR_WORK[shape],
  ].join('\n\n');
}

export function pairUser(a: string, b: string, notes?: { a: string; b: string }): string {
  const deck = (l: string, text: string, n?: string) =>
    `# Deck ${l}\n\n${text}${n ? `\n\nCritics' notes on deck ${l}:\n${n}` : ''}`;
  return `${deck('A', a, notes?.a)}\n\n${deck('B', b, notes?.b)}\n\nWhich deck wins more games, A or B?`;
}

export const CRITICS = ['prosecutor', 'pilot', 'opponent'] as const;
export type Critic = (typeof CRITICS)[number];

const FINDINGS = `${JSON_ONLY}
{"findings": [{"finding": "one plain sentence", "cards": ["card names exactly as listed"], "cost": "high" or "medium" or "low"}]}
Give at most four findings, the worst first; "cost" is how many games it costs. Every finding must rest on cards or counts in the list. If there are fewer than four real weaknesses, give fewer.`;

const CRITIC_WORK: Record<Critic, string> = {
  prosecutor:
    'This deck lost more games than it won. Name the most likely reasons. Say what in the list caused them, not what bad luck could do to any deck.',
  pilot:
    'You will play this deck. For each opening hand below, with the cards drawn after it in order, work out what you do on each turn: keep or not, lands, spells, mana left unused. Then report what went wrong or stood idle in more than one game, or would in most games.',
  opponent:
    'You sit across from this deck and have read its list. Work out how you beat it: what it cannot stop, what it cannot come back from, which cards you can ignore, and when it is weakest. Then report the weaknesses you would play for.',
};

export function criticSystem(size: Size, critic: Critic): string {
  return [
    `${EXPERT} You see one deck of ${size} cards. ${GAME[size]}`,
    READ,
    CRITIC_WORK[critic],
    FINDINGS,
  ].join('\n\n');
}

export function criticUser(
  deck: string,
  hands?: readonly { hand: string[]; draws: string[] }[],
): string {
  const lines = ['# The deck', '', deck];
  hands?.forEach((h, i) =>
    lines.push(
      '',
      `# Game ${i + 1}, ${i % 2 ? 'on the draw' : 'on the play'}`,
      '',
      `Opening hand: ${h.hand.join('; ')}`,
      `Then draws, in order: ${h.draws.join('; ')}`,
    ),
  );
  return lines.join('\n');
}

/** Grades run from 0 to the number of shelf decks. */
export function gradeSystem(size: Size, shelf: readonly string[]): string {
  return [
    `${EXPERT} You place one deck of ${size} cards on a shelf of ${shelf.length} reference decks. ${GAME[size]}`,
    READ,
    `The shelf below never changes and runs from the weakest deck, 1, to the strongest, ${shelf.length}. For each shelf deck, say how many of 100 games the new deck would win against it, played by equally good players: more than 50 means the new deck is better. The numbers should fall from shelf deck 1 to shelf deck ${shelf.length}.`,
    `${JSON_ONLY}
{"reason": "one or two sentences: what places it there", "wins": [${shelf.map((_, i) => `wins against ${i + 1}`).join(', ')}]}`,
    ...shelf.map((s, i) => `# Shelf deck ${i + 1}\n\n${s}`),
  ].join('\n\n');
}

export function gradeUser(deck: string, neighbor?: string): string {
  // The neighbor test only: a deck that has no business changing the grade.
  const next = neighbor
    ? `# Another new deck\n\nThis one came in at the same time. Do not grade it.\n\n${neighbor}\n\n`
    : '';
  return `${next}# The new deck\n\n${deck}\n\nWhere does the new deck stand on the shelf?`;
}

export function commanderSystem(choices: number): string {
  return [
    `${EXPERT} ${GAME[100]}`,
    READ,
    `You see a Commander deck without its commander, then ${choices} commanders of the same colors. One of them leads this deck. Which one do these cards serve best? Judge by what the cards do, not by which commander is popular.`,
    `${JSON_ONLY}
{"reason": "one sentence: which cards point to it", "pick": 1 to ${choices}, "confidence": ${Math.round(100 / choices)} to 99}`,
  ].join('\n\n');
}

export function commanderUser(deck: string, commanders: readonly string[]): string {
  return [
    `# The deck, without its commander\n\n${deck}`,
    `# The commanders\n\n${commanders.map((c, i) => `${i + 1}. ${c}`).join('\n')}`,
    'Which commander leads this deck?',
  ].join('\n\n');
}

/** Today's judge: the panel rubric unchanged, asked through the slim runner. */
export function rubricSystem(rubric: string): string {
  return [
    rubric.trimEnd(),
    '---',
    '# Your task',
    'You are one judge on a blind panel. The text above is the rubric. Judge by it alone. The message holds one packet with decks A and B: answer with the pair shape, one JSON object and nothing else.',
  ].join('\n\n');
}
