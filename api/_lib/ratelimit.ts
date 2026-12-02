// In-memory fixed-window rate limiter — spec 8.2: 20 requests / minute / IP.
// Serverless instances are ephemeral, so this is a best-effort burst guard,
// which is the documented behaviour for this scale of app.
const WINDOW_MS = 60_000;
const LIMIT = 20;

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

export function checkRateLimit(
  ip: string,
  now = Date.now(),
): { limited: boolean; retryAfterSec: number } {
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
