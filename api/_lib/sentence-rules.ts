// Rule-based sentence builder — spec 7.5. Always available, works offline,
// and is the fallback whenever the LLM is off, slow, or fails the fidelity
// check. INVARIANT (property-tested): no content token is ever dropped —
// every token's lemma appears in the output sentence.
//
// TOKEN CONTRACT: gloss tokens (from the sign classifiers) are ALL-CAPS
// ('ME', 'THANK YOU'). Fingerspelled words are a different kind of token
// and travel in written case ('Me', 'Daim'): they are literal words, never
// gloss-mapped. Before this distinction existed, a spelled word identical
// to a gloss was silently rewritten by the gloss — spelling "ME" after
// ME NAME produced "my name is I", the spelled word gone.
//
// API-SIDE COPY of src/lib/language/sentence-rules.ts (the canonical
// version the frontend uses). This copy exists so the serverless
// functions are self-contained under api/: the deployed functions died
// at module load (500 FUNCTION_INVOCATION_FAILED on every request)
// because the import chain out of api/ used extensionless specifiers
// and a bare JSON import, both of which native Node ESM refuses.
// Keep the logic in sync with the src version; the only intended
// differences are this header and the data import below (the data lives
// in ./signs-data.ts, an embedded .ts module, for the same reason).
import { SIGNS } from './signs-data.js';

/**
 * True for fingerspelled/literal tokens: anything not fully uppercase.
 * (A token with no cased letters, e.g. '1122', is "fully uppercase" here
 * and simply falls through to the literal path of the gloss branch.)
 */
export function isSpelledToken(token: string): boolean {
  const t = token.trim();
  return t.length > 0 && t !== t.toUpperCase();
}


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
  // A fingerspelled word's lemma is the word itself — it must survive
  // verbatim, never as a gloss's lemma ('ME' -> 'I' would erase it).
  if (isSpelledToken(token)) return token.trim().toLowerCase();
  const t = token.toUpperCase();
  return LEMMA.get(t) ?? t.toLowerCase();
}

export function surfaceForm(token: string): string {
  // Fingerspelled words pass through exactly as written.
  if (isSpelledToken(token)) return token.trim();
  const t = token.toUpperCase();
  const known = SURFACE.get(t);
  if (known) return known;
  // Unknown gloss-form words pass through, capitalised as written words.
  return t.length > 1 ? t.charAt(0) + t.slice(1).toLowerCase() : t;
}

/** True when every content token's lemma appears in the sentence. */
export function sentencePreservesTokens(sentence: string, tokens: string[]): boolean {
  // Normalise the typographic punctuation LLMs habitually emit (curly
  // apostrophes/quotes) to straight ASCII first: "I’m" must count as
  // preserving ME exactly like "I'm" does. Without this, natural LLM
  // output was falsely rejected and silently demoted to the rule builder.
  const normalized = sentence
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"');
  // Sentence words: runs of letters/digits with an optional contraction
  // tail ("i'm", "you're"). All other punctuation (.,:!?") is a word
  // boundary, so "name:" contains the word "name".
  const words = normalized.match(/[a-z0-9]+(?:'[a-z]+)?/g) ?? [];
  // A lemma is present when a sentence word IS the lemma, or is a
  // contraction built on it ("i'm" preserves 'I', "don't" preserves
  // 'don'/'do' style lemmas). A merely prefixed word does NOT count:
  // "your" does not preserve YOU.
  const contains = (lemma: string) =>
    words.some((w) => w === lemma || w.startsWith(`${lemma}'`));
  return tokens.every((token) => {
    // Gloss alternates ('ME' -> I/my) apply to gloss tokens only; a
    // spelled token is preserved only by its own word appearing.
    if (!isSpelledToken(token)) {
      const alternates = LEMMA_ALTERNATES.get(token.toUpperCase());
      if (alternates) return alternates.some((a) => contains(a.toLowerCase()));
    }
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
  if (!isSpelledToken(last) && NOUNS.has(last.toUpperCase())) {
    const parts = [capitalize(wh), 'is', 'the', ...middle, surfaceForm(last)];
    return `${parts.join(' ')}?`;
  }
  const parts = [capitalize(wh), ...rest.map(surfaceForm)];
  return `${parts.join(' ')}?`;
}

/**
 * Render the token after ME NAME: it is a spelled name (a proper noun),
 * so it is rendered literally — never through the gloss surface map,
 * which would turn a name that collides with a gloss ('ME', 'DOCTOR')
 * into that gloss's English word.
 */
function asName(token: string): string {
  const t = token.trim();
  if (isSpelledToken(t)) return capitalize(t);
  return capitalize(t.toLowerCase());
}

function capitalize(s: string): string {
  return s.length === 0 ? s : s.charAt(0).toUpperCase() + s.slice(1);
}

export function buildSentence(
  tokens: string[],
  opts: { question: boolean },
): string {
  // Tokens keep their written form: ALL-CAPS = gloss, written case =
  // fingerspelled word (see the token contract at the top of this file).
  // Gloss comparisons go through upper().
  const toks = tokens.map((t) => t.trim()).filter(Boolean);
  if (toks.length === 0) return '';
  const upper = (t: string) => t.toUpperCase();
  const isGloss = (t: string | undefined, gloss: string) =>
    t !== undefined && !isSpelledToken(t) && upper(t) === gloss;

  const isQuestion =
    opts.question ||
    QUESTION_STARTERS.has(upper(toks[0]!)) ||
    toks.some((t) => !isSpelledToken(t) && QUESTION_STARTERS.has(upper(t)));
  if (isQuestion && QUESTION_STARTERS.has(upper(toks[0]!))) {
    return buildQuestion(toks);
  }

  const clauses: string[] = [];
  let rest = [...toks];

  // Greeting prefix: HELLO / GOODBYE at the start becomes its own clause.
  if (isGloss(rest[0], 'HELLO') || isGloss(rest[0], 'GOODBYE')) {
    clauses.push(capitalize(surfaceForm(rest[0]!)));
    rest = rest.slice(1);
  }

  // "ME NAME <word>" -> "my name is <Word>". The word is a spelled name
  // and is rendered literally (asName), even when it collides with a
  // gloss: "ME NAME ME" (a person named Me) -> "my name is Me".
  const nameIdx = rest.findIndex(
    (t, i) => isGloss(t, 'ME') && isGloss(rest[i + 1], 'NAME') && rest[i + 2] !== undefined,
  );
  if (nameIdx >= 0) {
    const nameToken = rest[nameIdx + 2]!;
    clauses.push(`my name is ${asName(nameToken)}`);
    rest = rest.filter((_, i) => i !== nameIdx && i !== nameIdx + 1 && i !== nameIdx + 2);
  }

  if (rest.length > 0) {
    const words = rest.map((t) => surfaceForm(t));
    // If the name clause consumed "ME", a following verb still needs its
    // subject: "ME NAME DAIM NEED HELP" -> "... and I need help".
    if (nameIdx >= 0 && (isGloss(rest[0], 'NEED') || isGloss(rest[0], 'WANT'))) {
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
