import { LOGIN } from "./config.ts";
import { normalizeDaily, type Day, type Series } from "./data.ts";

/** GitHub's documented ceiling for commitContributionsByRepository(maxRepositories:). */
const MAX_REPOSITORIES = 100;
const ATTEMPTS = 4;
const MAX_WAIT_MS = 60_000;

const QUERY = `query CommitCity($login:String!, $from:DateTime!, $to:DateTime!) {
  user(login:$login) {
    login
    contributionsCollection(from:$from, to:$to) {
      hasAnyRestrictedContributions
      totalCommitContributions
      commitContributionsByRepository(maxRepositories:${MAX_REPOSITORIES}) {
        repository { nameWithOwner isPrivate }
        contributions(first:100) {
          pageInfo { hasNextPage }
          nodes { occurredAt commitCount }
        }
      }
    }
  }
}`;

export type FetchOptions = {
  excludeRepos?: string[];
  includePrivate?: boolean;
  request?: typeof fetch;
  sleep?: (ms: number) => Promise<unknown>;
  warn?: (message: string) => void;
};

/** The response is well formed but does not itemise every commit GitHub says exists. */
export class IncompleteError extends Error {}

const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

/**
 * Turns one contributionsCollection into daily counts.
 *
 * Every commit GitHub reports must be itemised before anything is filtered out. This detects
 * truncated responses only. GitHub leaves commits the token cannot see out of both figures, so a
 * match is not proof of complete visibility; see history.ts and scripts/live-check.ts.
 *
 * Messages deliberately omit counts and repository names: logs of a public profile repository are public,
 * and with a personal token these figures can include private work.
 */
export function aggregateCollection(
  collection: any,
  dates: string[],
  { excludeRepos = [], includePrivate = false }: Pick<FetchOptions, "excludeRepos" | "includePrivate"> = {},
): Day[] {
  const groups = collection?.commitContributionsByRepository;
  if (!isCount(collection?.totalCommitContributions) || !Array.isArray(groups)) {
    throw new Error("GitHub did not return a valid commit contribution collection.");
  }
  const excluded = new Set(excludeRepos.map((name) => name.toLowerCase()));
  const window = new Set(dates);
  const rows: Day[] = [];
  let received = 0;
  for (const group of groups) {
    const name = group?.repository?.nameWithOwner;
    const isPrivate = group?.repository?.isPrivate;
    const nodes = group?.contributions?.nodes;
    const more = group?.contributions?.pageInfo?.hasNextPage;
    // A missing visibility flag must never be read as "public".
    if (typeof name !== "string" || typeof isPrivate !== "boolean" || typeof more !== "boolean" || !Array.isArray(nodes)) {
      throw new Error("GitHub returned a malformed repository entry.");
    }
    if (more) throw new IncompleteError("GitHub returned incomplete repository commit days.");
    const keep = (includePrivate || !isPrivate) && !excluded.has(name.toLowerCase());
    for (const node of nodes) {
      if (typeof node?.occurredAt !== "string" || !isCount(node.commitCount)) {
        throw new Error("GitHub returned an invalid commit entry.");
      }
      const date = node.occurredAt.slice(0, 10);
      if (!window.has(date)) throw new Error("GitHub returned a commit outside the requested period.");
      received += node.commitCount;
      if (keep) rows.push({ date, commits: node.commitCount });
    }
  }
  if (received !== collection.totalCommitContributions) {
    throw new IncompleteError(
      "Commit coverage mismatch: GitHub reports a different number of commits than it itemised. "
      + "The token may not be able to see every repository. No graph was generated.");
  }
  return normalizeDaily(dates, rows, true);
}

/** Seconds GitHub asks us to wait, or null when it gives no hint. */
function retryDelay(response: Response): number | null {
  const after = Number(response.headers.get("retry-after") ?? NaN);
  if (Number.isFinite(after)) return after * 1000;
  if (response.headers.get("x-ratelimit-remaining") === "0") {
    const reset = Number(response.headers.get("x-ratelimit-reset") ?? NaN);
    if (Number.isFinite(reset)) return Math.max(0, reset * 1000 - Date.now());
  }
  return null;
}

async function query(token: string, variables: object, options: FetchOptions): Promise<any> {
  const request = options.request ?? fetch;
  const sleep = options.sleep ?? ((ms: number) => new Promise((done) => setTimeout(done, ms)));
  let failure = "";
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    let wait = 1000 * 2 ** attempt;
    try {
      const response = await request("https://api.github.com/graphql", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": "CommitCity",
        },
        signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({ query: QUERY, variables }),
      });
      const hint = retryDelay(response);
      const text = await response.text();
      let body: any;
      try { body = JSON.parse(text); } catch { body = undefined; }
      const types: string[] = Array.isArray(body?.errors) ? body.errors.map((e: any) => String(e?.type ?? "UNKNOWN")) : [];

      if (response.status === 401) {
        throw new FatalError("GitHub rejected the token (HTTP 401). It may be expired, revoked or mistyped.");
      }
      const limited = response.status === 429 || types.includes("RATE_LIMITED") || (response.status === 403 && hint !== null);
      if (limited) {
        failure = "GitHub rate limit reached. Try again later.";
        if (hint !== null) wait = hint;
        if (wait > MAX_WAIT_MS) throw new FatalError(failure);
      } else if (response.status >= 500) {
        failure = `GitHub API is unavailable (HTTP ${response.status}).`;
      } else if (response.status === 403) {
        throw new FatalError("GitHub denied access (HTTP 403). Check the token's permissions and any organization SSO requirement.");
      } else if (!response.ok) {
        throw new FatalError(`GitHub API request failed (HTTP ${response.status}).`);
      } else if (types.includes("NOT_FOUND")) {
        throw new FatalError("GitHub user not found. Organizations have no commit history of their own; set a personal username.");
      } else if (types.length) {
        // Partial data next to an error is never usable. Only the type is safe to print.
        const safe = types.map((t) => t.replace(/[^A-Za-z_]/g, "")).join(", ");
        throw new FatalError(`GitHub GraphQL returned an error (${safe}). Check the token and contribution access.`);
      } else if (body === undefined) {
        failure = "GitHub returned a response that is not JSON.";
      } else {
        return body;
      }
    } catch (error) {
      if (error instanceof FatalError) throw new Error(error.message);
      failure = error instanceof Error && error.name === "TimeoutError"
        ? "GitHub API request timed out."
        : "Could not reach the GitHub API.";
    }
    if (attempt < ATTEMPTS - 1) await sleep(wait);
  }
  throw new Error(`${failure} Gave up after ${ATTEMPTS} attempts.`);
}

class FatalError extends Error {}

export async function fetchGitHub(
  username: string, dates: string[], token: string, options: FetchOptions = {},
): Promise<Series> {
  if (!token.trim()) throw new Error("Set GITHUB_TOKEN to an authorized GitHub token.");
  if (!LOGIN.test(username)) throw new Error("Invalid GitHub login.");
  let login = username;
  let restricted = false;

  // The API has no cursor over repositories, only a cap of 100. Shorter windows hold fewer
  // repositories, so an incomplete window is split until every commit is itemised.
  async function collect(window: string[]): Promise<Day[]> {
    const body = await query(token.trim(), {
      login: username, from: window[0] + "T00:00:00Z", to: window.at(-1) + "T23:59:59Z",
    }, options);
    const user = body?.data?.user;
    if (!user || typeof user.login !== "string") throw new Error("GitHub user was not returned.");
    login = user.login;
    restricted ||= user.contributionsCollection?.hasAnyRestrictedContributions === true;
    try {
      return aggregateCollection(user.contributionsCollection, window, options);
    } catch (error) {
      if (!(error instanceof IncompleteError) || window.length === 1) throw error;
      const middle = Math.ceil(window.length / 2);
      return [...await collect(window.slice(0, middle)), ...await collect(window.slice(middle))];
    }
  }

  const days = await collect(dates);
  if (options.includePrivate && restricted) {
    options.warn?.("Some private contributions are not visible to this token, so they are missing from the graph.");
  }
  const notes = [
    options.includePrivate ? "public + private" : "public repositories",
    ...(options.excludeRepos?.length ? ["some excluded"] : []),
  ];
  return { username: login, source: "github", days, note: notes.join(", ") };
}
