import { describe, expect, it } from 'vitest';
import {
  fingerspell,
  listSigns,
  lookupSign,
} from '../../mcp-server/src/tools';
import signsData from '../../src/data/signs.json';
import alphabetData from '../../src/data/alphabet.json';
import type { AlphabetEntry, SignEntry } from '../../mcp-server/src/tools';

const signs = signsData as SignEntry[];
const alphabet = alphabetData as AlphabetEntry[];

describe('MCP sign dictionary tools (spec 8.4)', () => {
  it('lookup_sign finds a known word', () => {
    const r = lookupSign(signs, 'doctor');
    expect(r.found).toBe(true);
    expect(r.id).toBe('doctor');
    expect(r.gloss).toBe('DOCTOR');
    expect(r.hasAnimation).toBe(true);
  });

  it('lookup_sign returns fingerspelling for an unknown word, not an error', () => {
    const r = lookupSign(signs, 'zebra');
    expect(r.found).toBe(false);
    expect(r.fingerspell).toEqual(['Z', 'E', 'B', 'R', 'A']);
  });

  it('lookup_sign matches gloss and multi-word entries', () => {
    expect(lookupSign(signs, 'THANK YOU').id).toBe('thank_you');
    expect(lookupSign(signs, 'thank you').id).toBe('thank_you');
    expect(lookupSign(signs, 'how much').id).toBe('how_much');
  });

  it('list_signs returns all 30, and filters by category', () => {
    expect(listSigns(signs).count).toBe(30);
    const medical = listSigns(signs, 'medical');
    expect(medical.count).toBe(3);
    expect(medical.signs.map((s) => s.id).sort()).toEqual(['doctor', 'medicine', 'pain']);
  });

  it('fingerspell returns letters with handshape steps', () => {
    const r = fingerspell(alphabet, 'HI');
    expect(r.letters).toEqual(['H', 'I']);
    expect(r.steps).toHaveLength(2);
    expect(r.steps[0]!.handshape.length).toBeGreaterThan(10);
  });
});
