// Words the effects layer keeps as text (an amount, a condition, a name, a
// qualifier): the bound of one clause, shared by the effect and phrase readers.
// Pure: no DOM, Node, or network.

import type { Grammar } from './grammar.ts';

const JOINERS = new Set([',', 'and', 'or', 'then', 'and/or']);
/** Joiners that coordinate words under one subject or verb ("sacrifices a creature or discards a card"). */
const COORDINATORS = new Set(['and', 'or', 'and/or']);
const PRONOUNS = new Set(['you', 'they', 'it', 'he', 'she', '~']);
const DETERMINERS = new Set(
  'that this the each target a an another its their your enchanted equipped all any those these'.split(
    ' ',
  ),
);
/** Words that open a clause of their own after a joiner: ", whenever this creature blocks", ", except it's a Bird". */
const SUBORDINATORS = new Set([
  'when',
  'whenever',
  'if',
  'unless',
  'otherwise',
  'instead',
  'except',
]);
/** Verbs that make a clause an effect: "and you may draw", "and it can't block". */
const MODALS = new Set(['may', 'must', 'can', "can't", 'cannot', 'will', "won't"]);
/** A present-tense helper: the verb after it is an effect ("and it doesn't untap"). */
const DO = new Set(['do', 'does', "don't", "doesn't"]);
/** A state or past-tense helper: the clause states a fact ("and it's your turn", "and you didn't attack"). */
const STATE = new Set(
  "is are was were isn't aren't wasn't weren't has have had hasn't haven't hadn't did didn't would could it's that's there's they're you're you've they've".split(
    ' ',
  ),
);
const RELATIVE = new Set(['that', 'which', 'who', 'whose']);
/** Words that end a subject: what follows them is another clause ("an enchantment as you cast ~"). */
const SUBJECT_ENDS = new Set(
  'as while until before after when whenever if unless where because though'.split(' '),
);
/** Words that may stand between a pronoun and its verb ("you next cast"). */
const ADVERBS = new Set([
  'next',
  'also',
  'then',
  'each',
  'both',
  'first',
  'still',
  'again',
  'only',
]);
/** A word before a verb-shaped word that makes it a noun: "+1/+1 counters", "in exile", "a copy". */
const NOUN_BEFORE =
  /^(?:a|an|the|that|this|those|these|each|another|any|no|its|your|their|of|in|from|into|on|with|combat|noncombat|first|next|same|additional|extra|last|other|[+-]\S+|\d+|one|two|three|x)$/;
/** A word after a verb-shaped word that makes it a noun or adjective: "double strike", "untap step". */
const NOUN_AFTER = /^(?:strike|step|phase|of|on)$/;

/**
 * Words the grammar keeps as text (an amount, a condition, a name) hold one clause at
 * most. After a joiner (a comma, "and", "or", "then"), a new clause starts at a verb
 * some effect template begins with ("and draw a card", ", then shuffle"), at a
 * subject followed by such a verb or a modal ("and you gain 2 life", "and it can't
 * block"), or at "when", "if", "unless", "otherwise", "instead", "except". Text that is itself
 * a clause or a verb phrase ("they sacrifice a permanent or discard a card", "pay {1}
 * and return a land") may coordinate verbs with "and" or "or"; a subject with a state
 * verb ("and it's your turn") continues a condition; capitalized words are a name.
 * "; " and " — " always end the text. Text that would reach past any of these is not kept.
 */
export function freeText(t: string, g: Grammar): string | undefined {
  if (!t || t !== t.trim() || /^[,;]|[,;]$/.test(t)) return undefined;
  const plain = stripQuotes(t);
  // A duration is a rider's to read: "3/3 until end of turn" keeps only "3/3".
  if (/; | — |\buntil (?:end of turn|your next turn|the end of)\b/i.test(plain)) return undefined;
  // "Trample as long as you control a Beast, haste as long as ...": riders, not one text.
  if (/\bas long as\b/i.test(plain)) return undefined;
  const raw = plain.replace(/,/g, ' , ').split(/\s+/).filter(Boolean);
  const words = raw.map((w) => w.toLowerCase());
  const verb = (i: number) =>
    g.clauseVerbs.has(words[i] ?? '') &&
    !(i > 0 && /^[A-Z]/.test(raw[i]!)) &&
    !NOUN_BEFORE.test(words[i - 1] ?? '') &&
    !NOUN_AFTER.test(words[i + 1] ?? '');
  const finite = (k: number) =>
    MODALS.has(words[k]!) || (DO.has(words[k]!) && verb(k + 1)) || verb(k);
  // A subject at `i` with its verb within the next words: the index of that verb.
  const clauseAt = (i: number): number | undefined => {
    const w = words[i]!;
    // After a comma, a bare plural may be a subject too ("..., and creatures you control gain flying").
    const plural = words[i - 1] !== undefined && raw[i - 2] === ',' && /^[a-z]+s$/.test(raw[i]!);
    if (!PRONOUNS.has(w) && !DETERMINERS.has(w) && !(plural && !g.clauseVerbs.has(w)))
      return undefined;
    // "You next cast": the verb after an adverb.
    if (PRONOUNS.has(w) && ADVERBS.has(words[i + 1] ?? '') && g.clauseVerbs.has(words[i + 2] ?? ''))
      return i + 2;
    for (let k = i + 1; k < Math.min(words.length, i + 7); k++) {
      const x = words[k]!;
      if (JOINERS.has(x) || SUBJECT_ENDS.has(x)) return undefined;
      if (STATE.has(x)) return k;
      if (!(RELATIVE.has(words[k - 1]!) && k - 1 > i) && finite(k)) return k;
      // A pronoun is the whole subject: its verb comes next, perhaps after an adverb.
      if (PRONOUNS.has(w) && !(k === i + 1 && ADVERBS.has(x))) return undefined;
    }
    return undefined;
  };
  // Text that is a verb phrase or a clause itself may coordinate more verbs.
  const host = verb(0) || words[0] === 'to' || clauseAt(0) !== undefined;
  for (let i = 1; i < words.length; i++) {
    const j = words[i - 1]!;
    if (!JOINERS.has(j) || JOINERS.has(words[i]!)) continue;
    // "Or", "and" with no comma before them join words; after a comma they join clauses.
    const bare = COORDINATORS.has(j) && words[i - 2] !== ',';
    // "If you do or if you control a Dragon": one condition with two parts.
    if (SUBORDINATORS.has(words[i]!) && !bare && !/^[A-Z]/.test(raw[i]!)) return undefined;
    if (verb(i) && !(host && bare)) return undefined;
    // "If able and can't attack", "untap step and can't be beamed up": a modal starts its own
    // predicate, unless helpers are joined ("you don't or can't make an exchange").
    const helper = (w: string) => MODALS.has(w) || DO.has(w) || STATE.has(w);
    if (MODALS.has(words[i]!) && !(host && bare) && !(bare && helper(words[i - 2] ?? '')))
      return undefined;
    const k = clauseAt(i);
    if (k !== undefined && !STATE.has(words[k]!)) return undefined;
  }
  return t;
}

/** Text with quoted parts blanked, so a quote's own punctuation is not read as a boundary. */
function stripQuotes(t: string): string {
  return t.replace(/"[^"]*"/g, (q) => ' '.repeat(q.length));
}
