import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkRateLimit } from '../../api/_lib/ratelimit';

// The limiter has two backends (see api/_lib/ratelimit.ts): a shared
// Redis-REST store when KV_REST_API_* / UPSTASH_REDIS_REST_* are set, and
// a per-instance in-memory guard otherwise (or when the store fails).
// These tests stub the env and a fetch that speaks just enough of the
// Upstash pipeline protocol (INCR / EXPIRE) to act as the store.

const T0 = 1_700_000_040_000; // aligned-ish fixed instant for window math

interface StoreMock {
  fetchMock: ReturnType<typeof vi.fn>;
  seenKeys: string[];
  urls: string[];
}

function makeStoreFetch(): StoreMock {
  const counts = new Map<string, number>();
  const seenKeys: string[] = [];
  const urls: string[] = [];
  const fetchMock = vi.fn(async (url: unknown, init?: { body?: string }) => {
    urls.push(String(url));
    const commands = JSON.parse(init?.body ?? '[]') as string[][];
    const results = commands.map((cmd) => {
      if (cmd[0] === 'INCR') {
        const key = cmd[1] ?? '';
        seenKeys.push(key);
        const next = (counts.get(key) ?? 0) + 1;
        counts.set(key, next);
        return { result: next, error: null };
      }
      return { result: 1, error: null }; // EXPIRE
    });
    return { ok: true, status: 200, json: async () => results };
  });
  return { fetchMock, seenKeys, urls };
}

function stubKvEnv(): void {
  vi.stubEnv('KV_REST_API_URL', 'https://kv.example.test');
  vi.stubEnv('KV_REST_API_TOKEN', 'kv-token');
}

function stubNoStoreEnv(): void {
  vi.stubEnv('KV_REST_API_URL', '');
  vi.stubEnv('KV_REST_API_TOKEN', '');
  vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('checkRateLimit — shared store path', () => {
  it('counts in the store and limits the 21st request in a window', async () => {
    stubKvEnv();
    const store = makeStoreFetch();
    vi.stubGlobal('fetch', store.fetchMock);

    for (let i = 0; i < 20; i++) {
      const r = await checkRateLimit('203.0.113.1', T0 + i);
      expect(r.limited).toBe(false);
    }
    const r21 = await checkRateLimit('203.0.113.1', T0 + 20);
    expect(r21.limited).toBe(true);
    expect(r21.retryAfterSec).toBeGreaterThan(0);
    expect(r21.retryAfterSec).toBeLessThanOrEqual(60);
    expect(store.urls[0]).toBe('https://kv.example.test/pipeline');
  });

  it('uses a fresh counter key when the window rolls over', async () => {
    stubKvEnv();
    const store = makeStoreFetch();
    vi.stubGlobal('fetch', store.fetchMock);

    const ip = '203.0.113.2';
    for (let i = 0; i < 21; i++) await checkRateLimit(ip, T0);
    const limited = await checkRateLimit(ip, T0);
    expect(limited.limited).toBe(true);

    const nextWindow = await checkRateLimit(ip, T0 + 60_000);
    expect(nextWindow.limited).toBe(false);
    // The key embeds the window index, so the two windows must differ.
    expect(store.seenKeys[0]).not.toBe(store.seenKeys[store.seenKeys.length - 1]);
  });

  it('prefers Vercel KV env over Upstash env when both are set', async () => {
    stubKvEnv();
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://upstash.example.test');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'upstash-token');
    const store = makeStoreFetch();
    vi.stubGlobal('fetch', store.fetchMock);

    await checkRateLimit('203.0.113.3', T0);
    expect(store.urls[0]).toBe('https://kv.example.test/pipeline');
  });

  it('uses the Upstash env when KV env is absent', async () => {
    vi.stubEnv('KV_REST_API_URL', '');
    vi.stubEnv('KV_REST_API_TOKEN', '');
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://upstash.example.test');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'upstash-token');
    const store = makeStoreFetch();
    vi.stubGlobal('fetch', store.fetchMock);

    const r = await checkRateLimit('203.0.113.4', T0);
    expect(r.limited).toBe(false);
    expect(store.urls[0]).toBe('https://upstash.example.test/pipeline');
  });
});

describe('checkRateLimit — store failure degrades to the in-memory guard', () => {
  it('still limits in-process when fetch rejects', async () => {
    stubKvEnv();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down');
      }),
    );
    const ip = '198.51.100.7';
    for (let i = 0; i < 20; i++) {
      const r = await checkRateLimit(ip, T0 + i);
      expect(r.limited).toBe(false);
    }
    const r21 = await checkRateLimit(ip, T0 + 20);
    expect(r21.limited).toBe(true);
  });

  it('still limits in-process when the store returns an HTTP error', async () => {
    stubKvEnv();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })),
    );
    const ip = '198.51.100.8';
    for (let i = 0; i < 20; i++) {
      const r = await checkRateLimit(ip, T0 + i);
      expect(r.limited).toBe(false);
    }
    const r21 = await checkRateLimit(ip, T0 + 20);
    expect(r21.limited).toBe(true);
  });

  it('still limits in-process when the store replies with garbage', async () => {
    stubKvEnv();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ nope: true }) })),
    );
    const ip = '198.51.100.9';
    for (let i = 0; i < 20; i++) {
      const r = await checkRateLimit(ip, T0 + i);
      expect(r.limited).toBe(false);
    }
    const r21 = await checkRateLimit(ip, T0 + 20);
    expect(r21.limited).toBe(true);
  });
});

describe('checkRateLimit — no store configured (unchanged behaviour)', () => {
  it('limits the 21st request per minute per IP, per IP independently', async () => {
    stubNoStoreEnv();
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const ip = '192.0.2.99';
    for (let i = 0; i < 20; i++) {
      const r = await checkRateLimit(ip, T0 + i);
      expect(r.limited).toBe(false);
    }
    const r21 = await checkRateLimit(ip, T0 + 20);
    expect(r21.limited).toBe(true);
    expect(r21.retryAfterSec).toBeGreaterThan(0);
    expect(r21.retryAfterSec).toBeLessThanOrEqual(60);

    const other = await checkRateLimit('192.0.2.100', T0 + 21);
    expect(other.limited).toBe(false);
    // No store env -> the network is never touched.
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
