// The judge's questions, in full. They hold no rule of the builder's (no land
// range, no curve target, no count of answers): only what the game is, what is
// asked, and the shape of the answer.

export type Size = 20 | 40 | 60 | 100;

/** The game a deck of each size is played in. */
const GAME: Record<Size, string> = {
  20: 'Each player shuffles two 20-card half decks together into one 40-card deck and plays one opponent, starting at 20 life. You see one half; think of it joined with an average half of another color.',
  40: 'Two-player games with 40-card decks, starting at 20 life, as in a draft or sealed event.',
  60: 'Two-player games with 60-card decks, starting at 20 life, at a casual table without a list of allowed sets.',
  100: 'Commander: four players, each with a 100-card deck that has one copy of each card except basic lands, starting at 40 life, at a casual table.',
};

const READ =
  "Every card is shown with its printed text, and the counts above each list are exact. Judge a card by its text, not by its name or reputation. If names are hidden, do not try to work out which cards they are. A card's cost, how well it plays with the rest of the deck, and how often it does nothing all matter as much as how strong it looks when it works.";

const PAIR_ASK =
  'Which deck wins more games? Count games against the other deck and games against a normal field of decks of this size, played by equally good players. The letters mean nothing, and neither does the order. There is no tie: pick the likelier one, and give your confidence as the percent chance that you are right, from 50 (a coin flip) to 99.';

/**
 * Frozen on 2026-12-29. Five longer prompts were tried against it, two that
 * tell the model what to watch for and three that make it work in steps; none
 * changed more than a few picks in a hundred.
 */
const PAIR_ANSWER = `Answer with one JSON object and nothing else, in this shape:
{"reason": "one or two sentences: what decides it", "pick": "A" or "B", "confidence": 50 to 99}`;

export function pairSystem(size: Size): string {
  return [
    `You are an expert Magic: The Gathering player who judges how often decks win. You compare two decks of ${size} cards. ${GAME[size]}`,
    READ,
    PAIR_ASK,
    PAIR_ANSWER,
  ].join('\n\n');
}

export function pairUser(a: string, b: string): string {
  return `# Deck A\n\n${a}\n\n# Deck B\n\n${b}\n\nWhich deck wins more games, A or B?`;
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
