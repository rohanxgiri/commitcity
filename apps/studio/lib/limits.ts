/** Least-recently-used cache with per-entry expiry. */
export class TtlCache<T> {
  private readonly entries = new Map<string, { value: T; expires: number }>();
  private readonly max: number;
  private readonly now: () => number;
  constructor(max: number, now: () => number = Date.now) { this.max = max; this.now = now; }

  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key);
    if (entry.expires <= this.now()) return undefined;
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T, ttlMs: number): void {
    this.entries.delete(key);
    this.entries.set(key, { value, expires: this.now() + ttlMs });
    if (this.entries.size > this.max) this.entries.delete(this.entries.keys().next().value!);
  }
}

/** Fixed-window counter. Bounded, so a flood of addresses cannot grow memory without limit. */
export class RateLimiter {
  private counts = new Map<string, number>();
  private windowStart = 0;
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly now: () => number;
  constructor(limit: number, windowMs: number, now: () => number = Date.now) {
    this.limit = limit; this.windowMs = windowMs; this.now = now;
  }

  /** Seconds to wait, or 0 when the request may go ahead. */
  take(key: string): number {
    const now = this.now();
    if (now - this.windowStart >= this.windowMs || this.counts.size > 20_000) {
      this.counts = new Map();
      this.windowStart = now;
    }
    const used = this.counts.get(key) ?? 0;
    if (used >= this.limit) return Math.max(1, Math.ceil((this.windowStart + this.windowMs - now) / 1000));
    this.counts.set(key, used + 1);
    return 0;
  }
}

/** One key per visitor. An IPv6 customer usually holds a whole /64, so the rest is dropped. */
export function clientKey(headers: Headers): string {
  // Vercel sets both headers itself and overwrites anything a client sends.
  const ip = (headers.get("x-vercel-forwarded-for") ?? headers.get("x-real-ip") ?? "").split(",")[0]!.trim();
  if (!ip) return "unknown";
  if (!ip.includes(":")) return ip;
  const [head = "", tail] = ip.split("::");
  const left = head.split(":").filter(Boolean);
  const right = tail?.split(":").filter(Boolean) ?? [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return groups.slice(0, 4).join(":") + "::/64";
}
