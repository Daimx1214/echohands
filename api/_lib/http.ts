// Minimal request/response shapes for Vercel Node serverless functions,
// declared locally so the repo needs no extra platform types.
export interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  socket?: { remoteAddress?: string };
}

export interface ApiResponse {
  status(code: number): ApiResponse;
  json(body: unknown): void;
  setHeader(name: string, value: string): void;
}

export function clientIp(req: ApiRequest): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) return fwd.split(',')[0]!.trim();
  return req.socket?.remoteAddress ?? 'unknown';
}

/** Raw body size in bytes, for the 4 KB limit (spec 8.2). */
export function bodySize(req: ApiRequest): number {
  const len = req.headers['content-length'];
  if (typeof len === 'string') {
    const n = Number.parseInt(len, 10);
    if (Number.isFinite(n)) return n;
  }
  try {
    return JSON.stringify(req.body ?? '').length;
  } catch {
    return 0;
  }
}

/** Body may arrive parsed (Vercel JSON parsing) or as a raw string. */
export function parseBody(req: ApiRequest): unknown {
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as unknown;
    } catch {
      return null;
    }
  }
  return req.body ?? null;
}
