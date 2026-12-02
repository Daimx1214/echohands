import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sentenceHandler from '../../api/sentence';
import suggestHandler from '../../api/suggest';
import type { ApiRequest, ApiResponse } from '../../api/_lib/http';

// No LLM_API_KEY is set in the test environment, so the handlers must use
// the rules path (spec 8.2: no key = rules only). Error shapes are checked
// exactly as the spec defines them. The "LLM configured" blocks at the end
// set a key temporarily and mock fetch: an upstream LLM failure must still
// degrade to rules with 200 — never a 502 (regression: a slow free-tier
// model made every live call 502 once a key was configured).

interface MockRes {
  code: number;
  payload: unknown;
}

function mockRes(): { res: ApiResponse; out: MockRes } {
  const out: MockRes = { code: 0, payload: null };
  const res: ApiResponse = {
    status(code: number) {
      out.code = code;
      return res;
    },
    json(body: unknown) {
      out.payload = body;
    },
    setHeader() {
      // no-op
    },
  };
  return { res, out };
}

let ipCounter = 0;
function req(body: unknown, method = 'POST'): ApiRequest {
  ipCounter++;
  return {
    method,
    headers: { 'x-forwarded-for': `10.0.0.${ipCounter}` },
    body,
    socket: { remoteAddress: `10.0.0.${ipCounter}` },
  };
}

const VALID = {
  tokens: ['HELLO', 'ME', 'NAME', 'DAIM', 'NEED', 'HELP'],
  isQuestion: false,
  context: { role: 'general', history: [] },
  locale: 'en',
};

describe('POST /api/sentence (spec 8.2)', () => {
  it('returns the rules sentence when no LLM key is configured', async () => {
    const { res, out } = mockRes();
    await sentenceHandler(req(VALID), res);
    expect(out.code).toBe(200);
    expect(out.payload).toMatchObject({
      sentence: 'Hello, my name is Daim and I need help.',
      source: 'rules',
    });
  });

  it('rejects a GET with 405', async () => {
    const { res, out } = mockRes();
    await sentenceHandler(req(VALID, 'GET'), res);
    expect(out.code).toBe(405);
  });

  it('rejects empty tokens with 400 INVALID_INPUT', async () => {
    const { res, out } = mockRes();
    await sentenceHandler(req({ ...VALID, tokens: [] }), res);
    expect(out.code).toBe(400);
    expect(out.payload).toMatchObject({ error: { code: 'INVALID_INPUT' } });
  });

  it('rejects a malformed token with 400', async () => {
    const { res, out } = mockRes();
    await sentenceHandler(req({ ...VALID, tokens: ['hello world!'] }), res);
    expect(out.code).toBe(400);
  });

  it('rejects an oversized body with 413', async () => {
    const { res, out } = mockRes();
    const big = {
      ...VALID,
      context: {
        role: 'general',
        history: Array.from({ length: 6 }, () => ({ from: 'sign', text: 'x'.repeat(200) })),
      },
    };
    const r = req(big);
    r.headers['content-length'] = '5000';
    await sentenceHandler(r, res);
    expect(out.code).toBe(413);
  });

  it('rate-limits after 20 requests per minute per IP', async () => {
    const fixed: ApiRequest = {
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.55' },
      body: VALID,
      socket: { remoteAddress: '192.0.2.55' },
    };
    let last = 0;
    for (let i = 0; i < 21; i++) {
      const { res, out } = mockRes();
      await sentenceHandler(fixed, res);
      last = out.code;
      if (i === 20) {
        expect(out.payload).toMatchObject({ error: { code: 'RATE_LIMITED' } });
      }
    }
    expect(last).toBe(429);
  });
});

describe('POST /api/suggest (spec 8.3)', () => {
  it('returns phrasebook suggestions with no LLM key', async () => {
    const { res, out } = mockRes();
    await suggestHandler(
      req({ partial: ['ME', 'NEED'], context: { role: 'general', history: [] } }),
      res,
    );
    expect(out.code).toBe(200);
    const payload = out.payload as { suggestions: string[]; source: string };
    expect(payload.source).toBe('rules');
    expect(payload.suggestions.length).toBeGreaterThan(0);
    expect(payload.suggestions.length).toBeLessThanOrEqual(4);
  });

  it('rejects bad input with 400', async () => {
    const { res, out } = mockRes();
    await suggestHandler(req({ partial: 'nope', context: {} }), res);
    expect(out.code).toBe(400);
  });
});

// --- LLM configured: upstream failure must degrade to rules, never 502 ---

function llmFetch(content: string) {
  return vi.fn(async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content } }] }),
  }));
}

describe('LLM configured (key set, fetch mocked)', () => {
  beforeEach(() => {
    process.env['LLM_API_KEY'] = 'test-key-not-real';
  });
  afterEach(() => {
    delete process.env['LLM_API_KEY'];
    vi.unstubAllGlobals();
  });

  it('sentence: fetch rejects (network failure) -> 200 rules', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('network down');
    }));
    const { res, out } = mockRes();
    await sentenceHandler(req(VALID), res);
    expect(out.code).toBe(200);
    expect(out.payload).toMatchObject({
      sentence: 'Hello, my name is Daim and I need help.',
      source: 'rules',
    });
  });

  it('sentence: fetch times out (AbortSignal) -> 200 rules', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    }));
    const { res, out } = mockRes();
    await sentenceHandler(req(VALID), res);
    expect(out.code).toBe(200);
    expect(out.payload).toMatchObject({ source: 'rules' });
  });

  it('sentence: upstream HTTP 503 -> 200 rules', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) })));
    const { res, out } = mockRes();
    await sentenceHandler(req(VALID), res);
    expect(out.code).toBe(200);
    expect(out.payload).toMatchObject({ source: 'rules' });
  });

  it('sentence: unparseable LLM reply -> 200 rules', async () => {
    vi.stubGlobal('fetch', llmFetch('not json at all'));
    const { res, out } = mockRes();
    await sentenceHandler(req(VALID), res);
    expect(out.code).toBe(200);
    expect(out.payload).toMatchObject({ source: 'rules' });
  });

  it('sentence: healthy LLM reply -> 200 source llm (positive control)', async () => {
    vi.stubGlobal(
      'fetch',
      llmFetch(JSON.stringify({ sentence: 'Hello, my name is Daim and I need help.' })),
    );
    const { res, out } = mockRes();
    await sentenceHandler(req(VALID), res);
    expect(out.code).toBe(200);
    expect(out.payload).toMatchObject({ source: 'llm' });
  });

  it('suggest: fetch rejects (network failure) -> 200 rules', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('network down');
    }));
    const { res, out } = mockRes();
    await suggestHandler(
      req({ partial: ['ME', 'NEED'], context: { role: 'general', history: [] } }),
      res,
    );
    expect(out.code).toBe(200);
    const payload = out.payload as { suggestions: string[]; source: string };
    expect(payload.source).toBe('rules');
    expect(payload.suggestions.length).toBeGreaterThan(0);
  });

  it('suggest: fetch times out (AbortSignal) -> 200 rules', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    }));
    const { res, out } = mockRes();
    await suggestHandler(
      req({ partial: ['ME', 'NEED'], context: { role: 'general', history: [] } }),
      res,
    );
    expect(out.code).toBe(200);
    expect(out.payload).toMatchObject({ source: 'rules' });
  });

  it('suggest: healthy LLM reply -> 200 source llm (positive control)', async () => {
    vi.stubGlobal('fetch', llmFetch(JSON.stringify({ suggestions: ['I need water please'] })));
    const { res, out } = mockRes();
    await suggestHandler(
      req({ partial: ['ME', 'NEED'], context: { role: 'general', history: [] } }),
      res,
    );
    expect(out.code).toBe(200);
    expect(out.payload).toMatchObject({ suggestions: ['I need water please'], source: 'llm' });
  });
});
