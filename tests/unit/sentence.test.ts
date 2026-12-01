import { describe, expect, it } from 'vitest';
import {
  buildSentence,
  sentencePreservesTokens,
} from '../../src/lib/language/sentence-rules';
import { ruleSuggestions } from '../../src/lib/language/suggestions';

// Golden set for the rule-based builder (spec gate G6). These are the exact
// acceptable outputs; the property tests cover token preservation broadly.
const GOLDEN: Array<{ tokens: string[]; question?: boolean; expected: string }> = [
  {
    tokens: ['HELLO', 'ME', 'NAME', 'DAIM', 'NEED', 'HELP'],
    expected: 'Hello, my name is Daim and I need help.',
  },
  { tokens: ['ME', 'NEED', 'WATER'], expected: 'I need water.' },
  { tokens: ['ME', 'NEED', 'DOCTOR'], expected: 'I need doctor.' },
  { tokens: ['THANK YOU'], expected: 'Thank you.' },
  { tokens: ['PLEASE', 'HELP'], expected: 'Please help.' },
  { tokens: ['WHERE', 'TOILET'], expected: 'Where is the toilet?' },
  { tokens: ['HOW MUCH'], expected: 'How much is it?' },
  { tokens: ['ME', 'WANT', 'FOOD'], expected: 'I want food.' },
  { tokens: ['HELLO'], expected: 'Hello.' },
  { tokens: ['GOODBYE'], expected: 'Goodbye.' },
  { tokens: ['EMERGENCY', 'HELP'], expected: 'Emergency help.' },
  { tokens: ['ME', 'NEED', 'HELP'], question: true, expected: 'I need help?' },
  { tokens: ['CALL', 'FAMILY'], expected: 'Call family.' },
  { tokens: ['MOTHER'], expected: 'Mother.' },
];

describe('buildSentence golden set (spec 7.5, gate G6)', () => {
  for (const g of GOLDEN) {
    it(`[${g.tokens.join(' ')}] -> "${g.expected}"`, () => {
      expect(buildSentence(g.tokens, { question: g.question ?? false })).toBe(g.expected);
    });
  }

  it('preserves every token in the spec example', () => {
    const tokens = ['HELLO', 'ME', 'NAME', 'DAIM', 'NEED', 'HELP'];
    expect(sentencePreservesTokens(buildSentence(tokens, { question: false }), tokens)).toBe(true);
  });

  it('empty tokens produce an empty sentence', () => {
    expect(buildSentence([], { question: false })).toBe('');
  });
});

describe('ruleSuggestions (phrasebook fallback, spec 8.3)', () => {
  it('suggests completions after ME NEED', () => {
    const s = ruleSuggestions(['ME', 'NEED'], 'general');
    expect(s.length).toBeGreaterThan(0);
    expect(s.length).toBeLessThanOrEqual(4);
  });
  it('filters by role', () => {
    const s = ruleSuggestions([], 'pharmacy');
    expect(s.some((x) => x.toLowerCase().includes('prescription'))).toBe(true);
  });
  it('returns starters for an empty partial', () => {
    expect(ruleSuggestions([], 'general').length).toBeGreaterThan(0);
  });
});
