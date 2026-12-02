// Rate limiter — spec 8.2: 20 requests / minute / IP.
//
// Two backends, chosen per request from the environment:
//
// 1. Shared store (exact). If a Redis-compatible REST store is configured
//    — Vercel KV (KV_REST_API_URL + KV_REST_API_TOKEN) or Upstash
//    (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN) — the counter
//    lives in the store under a fixed-window key, so the limit is exact
//    across every serverless instance. One pipelined round trip
//    (INCR + EXPIRE NX) with a short timeout.
//
// 2. In-memory fallback (best-effort burst guard). With no store
//    configured — and for any single request whose store call errors or
//    times out — a per-instance Map is used. Serverless instances are
//    ephemeral and one IP's requests spread across instances, so this
//    path is NOT an exact limit; it only blunts bursts within one
//    instance. It never throws: a store outage degrades to this fallback
//    instead of blocking legitimate traffic.
declare const process: { env: Record<string, string | undefined> };

const WINDOW_MS = 60_000;
const LIMIT = 20;
const STORE_TIMEOUT_MS = 800;

export interface RateLimitResult {
  limited: boolean;
  retryAfterSec: number;
}

// ---------------------------------------------------------------------------
// In-memory fallback
// ---------------------------------------------------------------------------

interface Bucket {
  count: number;
  windowStart: number;
}

const buckets = new Map<string, Bucket>();

// Eviction: expired buckets are useless (a stale bucket is reset on its
// next request anyway), so once the map grows past this many entries we
// sweep out every expired one. Without this the map grows by one entry
// per distinct IP forever within a long-lived instance.
const SWEEP_THRESHOLD = 1024;

function evictStale(now: number): void {
  for (const [ip, bucket] of buckets) {
    if (now - bucket.windowStart >= WINDOW_MS) buckets.delete(ip);
  }
}

function checkMemoryLimit(ip: string, now: number): RateLimitResult {
  if (buckets.size >= SWEEP_THRESHOLD) evictStale(now);
  const bucket = buckets.get(ip);
  if (!bucket || now - bucket.windowStart >= WINDOW_MS) {
    buckets.set(ip, { count: 1, windowStart: now });
    return { limited: false, retryAfterSec: 0 };
  }
  bucket.count++;
  if (bucket.count > LIMIT) {
    const retryAfterSec = Math.ceil((WINDOW_MS - (now - bucket.windowStart)) / 1000);
    return { limited: true, retryAfterSec: Math.max(1, retryAfterSec) };
  }
  return { limited: false, retryAfterSec: 0 };
}

// ---------------------------------------------------------------------------
// Shared store (Vercel KV / Upstash REST)
// ---------------------------------------------------------------------------

interface StoreConfig {
  baseUrl: string;
  token: string;
}

function storeConfig(): StoreConfig | null {
  const env = process.env;
  const kvUrl = env['KV_REST_API_URL'];
  const kvToken = env['KV_REST_API_TOKEN'];
  if (kvUrl && kvToken) {
    return { baseUrl: kvUrl.replace(/\/+$/, ''), token: kvToken };
  }
  const upstashUrl = env['UPSTASH_REDIS_REST_URL'];
  const upstashToken = env['UPSTASH_REDIS_REST_TOKEN'];
  if (upstashUrl && upstashToken) {
    return { baseUrl: upstashUrl.replace(/\/+$/, ''), token: upstashToken };
  }
  return null;
}

/**
 * One pipelined round trip: INCR the fixed-window counter and set its
 * expiry (NX = only when it has none, i.e. on the first hit of the
 * window). Returns null on ANY failure — network error, timeout, HTTP
 * error, malformed reply — so the caller can degrade to the fallback.
 */
async function checkStoreLimit(
  store: StoreConfig,
  ip: string,
  now: number,
): Promise<RateLimitResult | null> {
  const windowIndex = Math.floor(now / WINDOW_MS);
  const key = `ratelimit:${ip}:${windowIndex}`;
  const windowSec = Math.ceil(WINDOW_MS / 1000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STORE_TIMEOUT_MS);
  try {
    const res = await fetch(`${store.baseUrl}/pipeline`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${store.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', key],
        ['EXPIRE', key, String(windowSec), 'NX'],
      ]),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    if (!Array.isArray(data)) return null;
    const first = data[0] as { result?: unknown; error?: unknown } | undefined;
    if (!first || first.error || typeof first.result !== 'number') return null;
    const count = first.result;
    if (count > LIMIT) {
      const retryAfterSec = Math.ceil(((windowIndex + 1) * WINDOW_MS - now) / 1000);
      return { limited: true, retryAfterSec: Math.max(1, retryAfterSec) };
    }
    return { limited: false, retryAfterSec: 0 };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------

export async function checkRateLimit(
  ip: string,
  now = Date.now(),
): Promise<RateLimitResult> {
  const store = storeConfig();
  if (store) {
    const result = await checkStoreLimit(store, ip, now);
    if (result !== null) return result;
    // Store unreachable, slow or misbehaving: degrade to the in-memory
    // guard for this request rather than failing the request itself.
  }
  return checkMemoryLimit(ip, now);
}
