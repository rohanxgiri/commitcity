import type { Day } from "../../../src/data.ts";
import { fetchGitHub, GitHubError } from "../../../src/github.ts";
import { STATUS, type ApiErrorCode } from "./errors.ts";
import type { TokenSource } from "./github-app.ts";
import { clientKey, RateLimiter, TtlCache } from "./limits.ts";
import { latestAnywhere, resolveRange } from "./range.ts";
import { isUsername } from "./studio-config.ts";

export type CommitsResponse = { username: string; note: string; days: Day[] };
type Outcome = { data: CommitsResponse } | { error: ApiErrorCode };

export type HandlerOptions = {
  /** Null when no GitHub App is configured. */
  tokens: TokenSource | null;
  request?: typeof fetch;
  sleep?: (ms: number) => Promise<unknown>;
  now?: () => number;
  log?: (message: string) => void;
  /** Uncached lookups per visitor per minute. */
  perClient?: number;
  /** Uncached lookups per server instance per minute, whoever asks. */
  perInstance?: number;
};

const MINUTE = 60_000;
/** A lookup that has not finished by now is abandoned, whatever stage it reached. */
const DEADLINE_MS = 25_000;
/** Seconds the CDN may keep serving the last good answer while GitHub is failing. */
const STALE_IF_ERROR = 21_600;

function reply(outcome: Outcome, cacheSeconds: number, extra: Record<string, string> = {}): Response {
  const headers = {
    "Cache-Control": cacheSeconds
      ? `public, max-age=60, s-maxage=${cacheSeconds}, stale-while-revalidate=${cacheSeconds}, stale-if-error=${STALE_IF_ERROR}`
      : "no-store",
    ...extra,
  };
  return "data" in outcome
    ? Response.json(outcome.data, { headers })
    : Response.json({ error: outcome.error }, { status: STATUS[outcome.error], headers });
}

export function createCommitsHandler(options: HandlerOptions) {
  const { tokens, request = fetch, now = Date.now, log = console.error } = options;
  const cache = new TtlCache<Outcome>(500, now);
  const inFlight = new Map<string, Promise<Outcome>>();
  const clients = new RateLimiter(options.perClient ?? 20, MINUTE, now);
  const instance = new RateLimiter(options.perInstance ?? 60, MINUTE, now);

  /** After GitHub says the allowance is spent, asking again for every visitor only makes it worse. */
  let pausedUntil = 0;

  async function lookUp(username: string, dates: string[], deadline = AbortSignal.timeout(DEADLINE_MS), retried = false): Promise<Outcome> {
    try {
      const series = await fetchGitHub(username, dates, await tokens!.get(), {
        // Private repositories stay excluded: includePrivate is never set here.
        request: (url, init) => request(url, { ...init, signal: AbortSignal.any([init!.signal!, deadline]) }),
        ...(options.sleep ? { sleep: options.sleep } : {}),
        attempts: 2, timeoutMs: 8000, maxWaitMs: 2000, maxRequests: 12,
      });
      return { data: { username: series.username, note: series.note!, days: series.days } };
    } catch (error) {
      if (!(error instanceof GitHubError)) {
        // Token minting and malformed responses. The messages carry no secrets, names or counts.
        log("CommitCity Studio: " + (error instanceof Error ? error.message : "unknown failure"));
        return { error: "unavailable" };
      }
      if (error.code === "unauthorized") {
        tokens!.reset();
        // A revoked token is replaced once, unnoticed by the visitor.
        if (!retried) return lookUp(username, dates, deadline, true);
      }
      if (error.code === "rate_limited") pausedUntil = now() + MINUTE;
      if (error.code === "not_found" || error.code === "rate_limited" || error.code === "incomplete" || error.code === "timeout") {
        return { error: error.code };
      }
      log(`CommitCity Studio: GitHub lookup failed (${error.code}).`);
      return { error: "unavailable" };
    }
  }

  return async function GET(req: Request): Promise<Response> {
    const invalid = () => reply({ error: "invalid_request" }, 0);
    // Other sites cannot read this API without CORS; this also stops them from spending its allowance.
    if (req.headers.get("sec-fetch-site") === "cross-site") return reply({ error: "invalid_request" }, 0);

    const params = new URL(req.url).searchParams;
    const names = [...params.keys()];
    // Exactly these, once each: extra parameters would bypass the CDN cache.
    if (names.length !== 3 || !["username", "from", "to"].every((name) => params.has(name))) return invalid();
    const username = params.get("username")!.toLowerCase();
    const from = params.get("from")!, to = params.get("to")!;
    if (!isUsername(username)) return invalid();
    const today = new Date(now()).toISOString().slice(0, 10);
    let dates: string[];
    try { dates = resolveRange({ kind: "custom", from, to }, latestAnywhere(now())); } catch { return invalid(); }

    if (!tokens) return reply({ error: "not_configured" }, 0);

    // Recent days still change; older ones only when somebody pushes old work.
    const age = (Date.parse(today) - Date.parse(to)) / 86_400_000;
    const ttl = (outcome: Outcome) => "data" in outcome ? (age <= 2 ? 600 : 21_600) : outcome.error === "not_found" ? 300 : 0;

    const key = `${username}|${from}|${to}`;
    const cached = cache.get(key);
    if (cached) return reply(cached, ttl(cached));

    let lookup = inFlight.get(key);
    if (!lookup) {
      if (now() < pausedUntil) {
        return reply({ error: "rate_limited" }, 0, { "Retry-After": String(Math.ceil((pausedUntil - now()) / 1000)) });
      }
      const wait = clients.take(clientKey(req.headers)) || instance.take("all");
      if (wait) return reply({ error: "too_many_requests" }, 0, { "Retry-After": String(wait) });
      lookup = lookUp(username, dates).finally(() => inFlight.delete(key));
      inFlight.set(key, lookup);
    }
    const outcome = await lookup;
    if (ttl(outcome)) cache.set(key, outcome, ttl(outcome) * 1000);
    return reply(outcome, ttl(outcome));
  };
}
