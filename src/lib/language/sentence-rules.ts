// Rule-based sentence builder — spec 7.5. Always available, works offline,
// and is the fallback whenever the LLM is off, slow, or fails the fidelity
// check. INVARIANT (property-tested): no content token is ever dropped —
// every token's lemma appears in the output sentence.
import signsData from '../../data/signs.json';

interface SignEntry {
  id: string;
  gloss: string;
  english: string;
}

const SIGNS = signsData as SignEntry[];

/** Surface form of a gloss token inside a clause. */
const SURFACE = new Map<string, string>();
for (const s of SIGNS) SURFACE.set(s.gloss, s.english);
SURFACE.set('ME', 'I');

/** The lemma that must appear in a sentence for a token to count as kept. */
const LEMMA = new Map<string, string>();
for (const s of SIGNS) {
  const words = s.english.split(' ');
  // For multi-word glosses ("thank you", "how much") the distinctive word
  // is the last one ("you" is too weak for THANK YOU, so use the first).
  LEMMA.set(s.gloss, s.id === 'thank_you' ? 'thank' : (words[words.length - 1] ?? s.english));
}
LEMMA.set('ME', 'I');
LEMMA.set('HOW MUCH', 'much');

/**
 * Accepted surface lemmas per token. ME surfaces as "I" in a clause but as
 * "my" inside the name construction ("my name is ...") — both carry the
 * token's meaning, so the fidelity check accepts either.
 */
const LEMMA_ALTERNATES = new Map<string, string[]>([['ME', ['I', 'my']]]);

export function tokenLemma(token: string): string {
  const t = token.toUpperCase();
  return LEMMA.get(t) ?? t.toLowerCase();
}

export function surfaceForm(token: string): string {
  const t = token.toUpperCase();
  const known = SURFACE.get(t);
  if (known) return known;
  // Fingerspelled / unknown words pass through, capitalised as written words.
  return t.length > 1 ? t.charAt(0) + t.slice(1).toLowerCase() : t;
}

/** True when every content token's lemma appears in the sentence. */
export function sentencePreservesTokens(sentence: string, tokens: string[]): boolean {
  const lower = ` ${sentence.toLowerCase()} `;
  const contains = (lemma: string) =>
    lower.includes(` ${lemma} `) || lower.includes(` ${lemma},`) ||
    lower.includes(` ${lemma}.`) || lower.includes(` ${lemma}?`) ||
    lower.includes(` ${lemma}!`);
  return tokens.every((token) => {
    const t = token.toUpperCase();
    const alternates = LEMMA_ALTERNATES.get(t);
    if (alternates) return alternates.some((a) => contains(a.toLowerCase()));
    return contains(tokenLemma(token).toLowerCase());
  });
}

const QUESTION_STARTERS = new Set(['WHERE', 'WHEN', 'HOW MUCH']);
const NOUNS = new Set([
  'TOILET', 'DOCTOR', 'HOME', 'SCHOOL', 'WATER', 'FOOD', 'MEDICINE', 'FAMILY',
  'MOTHER', 'FATHER', 'FRIEND', 'HELP', 'PAIN', 'NAME',
]);

function buildQuestion(tokens: string[]): string {
  const [first, ...rest] = tokens;
  const wh = surfaceForm(first!);
  if (rest.length === 0) {
    return `${capitalize(wh)} is it?`;
  }
  const last = rest[rest.length - 1]!;
  const middle = rest.slice(0, -1).map(surfaceForm);
  if (NOUNS.has(last.toUpperCase())) {
    const parts = [capitalize(wh), 'is', 'the', ...middle, surfaceForm(last)];
    return `${parts.join(' ')}?`;
  }
  const parts = [capitalize(wh), ...rest.map(surfaceForm)];
  return `${parts.join(' ')}?`;
}

function capitalize(s: string): string {
  return s.length === 0 ? s : s.charAt(0).toUpperCase() + s.slice(1);
}

export function buildSentence(
  tokens: string[],
  opts: { question: boolean },
): string {
  const toks = tokens.map((t) => t.trim().toUpperCase()).filter(Boolean);
  if (toks.length === 0) return '';

  const isQuestion =
    opts.question || QUESTION_STARTERS.has(toks[0]!) || toks.some((t) => QUESTION_STARTERS.has(t));
  if (isQuestion && QUESTION_STARTERS.has(toks[0]!)) {
    return buildQuestion(toks);
  }

  const clauses: string[] = [];
  let rest = [...toks];

  // Greeting prefix: HELLO / GOODBYE at the start becomes its own clause.
  if (rest[0] === 'HELLO' || rest[0] === 'GOODBYE') {
    clauses.push(capitalize(surfaceForm(rest[0])));
    rest = rest.slice(1);
  }

  // "ME NAME <word>" -> "my name is <Word>".
  const nameIdx = rest.findIndex(
    (t, i) => t === 'ME' && rest[i + 1] === 'NAME' && rest[i + 2] !== undefined,
  );
  if (nameIdx >= 0) {
    const nameToken = rest[nameIdx + 2]!;
    clauses.push(`my name is ${capitalize(surfaceForm(nameToken))}`);
    rest = rest.filter((_, i) => i !== nameIdx && i !== nameIdx + 1 && i !== nameIdx + 2);
  }

  if (rest.length > 0) {
    const words = rest.map((t) => surfaceForm(t));
    // If the name clause consumed "ME", a following verb still needs its
    // subject: "ME NAME DAIM NEED HELP" -> "... and I need help".
    if (nameIdx >= 0 && (rest[0] === 'NEED' || rest[0] === 'WANT')) {
      words.unshift('I');
    }
    clauses.push(words.join(' '));
  }

  if (clauses.length === 0) return '';
  let sentence: string;
  if (clauses.length === 1) {
    sentence = capitalize(clauses[0]!);
  } else if (clauses.length === 2) {
    sentence = `${clauses[0]}, ${clauses[1]}`;
  } else {
    const head = clauses.slice(0, -1).join(', ');
    sentence = `${head} and ${clauses[clauses.length - 1]}`;
  }
  return sentence + (isQuestion ? '?' : '.');
}
