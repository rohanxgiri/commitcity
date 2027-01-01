/**
 * Checks the GitHub App and compares its data with an independent source.
 *   node --env-file=.env.local scripts/verify-github.ts USERNAME [USERNAME...] [--from 2026-12-01 --to 2026-12-31]
 *
 * The comparison is GitHub's public commit search, called WITHOUT credentials: a different API that
 * shares neither the App's token nor its visibility. Never prints a credential.
 */
import { parseArgs } from "node:util";
import { dateRange, dateSpan, metrics, todayUtc, type Day } from "../../../src/data.ts";
import { fetchGitHub } from "../../../src/github.ts";
import { installationTokens, readCredentials, signJwt } from "../lib/github-app.ts";

const { values, positionals: usernames } = parseArgs({ allowPositionals: true, options: { from: { type: "string" }, to: { type: "string" } } });
const dates = values.from && values.to ? dateSpan(values.from, values.to) : dateRange(todayUtc(), 30);
const from = dates[0]!, to = dates.at(-1)!;

/** Ends the run through Node's normal exit, which lets open connections close first. */
class Stop extends Error {}

let failed = false;
const check = (ok: boolean, text: string) => { console.log(`${ok ? "PASS" : "FAIL"}  ${text}`); failed ||= !ok; };
const get = async (path: string, token?: string) => {
  const response = await fetch("https://api.github.com" + path, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "CommitCity", ...(token ? { Authorization: "Bearer " + token } : {}) },
    signal: AbortSignal.timeout(20_000),
  });
  return { status: response.status, headers: response.headers, body: await response.json().catch(() => ({})) as any };
};

/** Repositories GitHub credits this person with commits in, all public. Not available for over 100. */
async function creditedRepositories(username: string, token: string): Promise<string[] | null> {
  const query = `query($login:String!,$from:DateTime!,$to:DateTime!){user(login:$login){contributionsCollection(from:$from,to:$to){
    commitContributionsByRepository(maxRepositories:100){repository{nameWithOwner isPrivate}}}}}`;
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST", headers: { Authorization: "Bearer " + token, "User-Agent": "CommitCity" },
    body: JSON.stringify({ query, variables: { login: username, from: from + "T00:00:00Z", to: to + "T23:59:59Z" } }),
  });
  const groups = (await response.json() as any).data.user.contributionsCollection.commitContributionsByRepository as { repository: { nameWithOwner: string; isPrivate: boolean } }[];
  return groups.length >= 100 ? null : groups.filter((g) => !g.repository.isPrivate).map((g) => g.repository.nameWithOwner);
}

/** One uncredentialed search page. Waits when GitHub's limit of ten a minute is reached. */
async function searchPage(query: string, page: number): Promise<any> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const { status, headers, body } = await get(`/search/commits?per_page=100&page=${page}&q=${encodeURIComponent(query)}`);
    if (status === 200 && !body.incomplete_results) return body;
    if (status === 422) return { total_count: 0, items: [] }; // nothing searchable, such as an account without repositories
    const reset = Number(headers.get("x-ratelimit-reset")) * 1000 - Date.now();
    await new Promise((done) => setTimeout(done, status === 200 ? 2000 : Math.min(65_000, Math.max(2000, reset + 1000))));
  }
  throw new Error("commit search is unavailable");
}

/**
 * Commits by author date, by repository. The scope is essential: an unscoped search also finds
 * mirrors and strangers' repositories that carry the person's email, which GitHub never credits.
 */
async function search(username: string, scope: string): Promise<{ sha: string; date: string; repository: string }[]> {
  // One day wider each side: search filters in UTC, while a commit keeps its author's own date.
  const pad = (date: string, n: number) => new Date(Date.parse(date) + n * 86_400_000).toISOString().slice(0, 10);
  const found = [];
  for (let page = 1; page <= 10; page++) {
    const body = await searchPage(`author:${username} author-date:${pad(from, -1)}..${pad(to, 1)} ${scope}`, page);
    if (body.total_count > 1000) throw new Error("more than 1000 commits, use a shorter period");
    for (const item of body.items) {
      const date = String(item.commit.author.date).slice(0, 10);
      if (date >= from && date <= to) found.push({ sha: item.sha as string, date, repository: item.repository.full_name as string });
    }
    if (page * 100 >= body.total_count) break;
  }
  return found;
}

async function main() {
  const credentials = readCredentials(process.env);
  check(credentials !== null, "all three variables are present and well formed");
  if (!credentials) throw new Stop();

  // Signing fails on a damaged key; the message then says so without showing it.
  let jwt = "";
  try { jwt = signJwt(credentials, Date.now()); } catch { /* reported below */ }
  check(jwt !== "", "the private key can sign");
  if (!jwt) throw new Stop();
  const app = await get("/app", jwt);
  check(app.status === 200, `GitHub accepts the client ID and key (HTTP ${app.status})`);
  if (app.status !== 200) throw new Stop();
  const onlyMetadata = (permissions: Record<string, string> = {}) => JSON.stringify(permissions) === '{"metadata":"read"}';
  check(onlyMetadata(app.body.permissions), `App permissions are read-only metadata and nothing else (found: ${Object.keys(app.body.permissions ?? {}).join(", ") || "none"})`);
  check((app.body.events ?? []).length === 0, "the App subscribes to no webhook events");
  const installation = await get("/app/installations/" + credentials.installationId, jwt);
  check(installation.status === 200 && !installation.body.suspended_at, `the installation exists and is active (HTTP ${installation.status})`);
  if (installation.status !== 200) throw new Stop();
  check(onlyMetadata(installation.body.permissions), "the installation granted read-only metadata and nothing else");

  const token = await installationTokens(credentials).get();
  const repositories = await get("/installation/repositories?per_page=100", token);
  const list: { private: boolean }[] = repositories.body.repositories ?? [];
  check(repositories.status === 200 && list.length === repositories.body.total_count && list.every((r) => !r.private),
    `none of its ${repositories.body.total_count ?? "?"} repositories is private`);
  const rate = (await get("/rate_limit", token)).body.resources?.graphql;
  console.log(`      GraphQL allowance: ${rate?.remaining} of ${rate?.limit} points this hour`);

  console.log(`\n${from} to ${to}`);
  for (const username of usernames) {
    let days: Day[];
    try { days = (await fetchGitHub(username, dates, token)).days; } catch (error) {
      check(false, `${username}: ${(error as Error).message}`);
      continue;
    }
    const { total, active } = metrics(days);
    try {
      const credited = await creditedRepositories(username, token);
      if (!credited) { console.log(`      ${username}: Studio ${total} commits; over 100 repositories, use a shorter period to compare`); continue; }
      const inside = [];
      for (let i = 0; i < credited.length; i += 6) inside.push(...await search(username, credited.slice(i, i + 6).map((r) => "repo:" + r).join(" ")));
      const byDay = new Map<string, number>();
      for (const { date } of inside) byDay.set(date, (byDay.get(date) ?? 0) + 1);
      const different = days.filter((d) => d.commits !== (byDay.get(d.date) ?? 0));
      console.log(`      ${username}: Studio ${total} commits on ${active} days in ${credited.length} repositories; search finds ${inside.length} there; ${different.length} of ${days.length} days differ`);
      for (const d of different.slice(0, 8)) console.log(`        ${d.date}: Studio ${d.commits}, search ${byDay.get(d.date) ?? 0}`);
      // The list above came from the App. This one does not, so it reveals repositories the App cannot see.
      const names = new Set(credited.map((r) => r.toLowerCase()));
      const missed = new Map<string, number>();
      for (const { repository } of await search(username, "user:" + username)) {
        if (!names.has(repository.toLowerCase())) missed.set(repository, (missed.get(repository) ?? 0) + 1);
      }
      for (const [name, n] of missed) console.log(`        not credited: ${n} commits in ${name}`);
      // Search cannot find co-authored commits, which GitHub credits too, so only a shortfall is a fault.
      check(total >= inside.length * 0.9 - 1, `${username}: nothing that search finds is missing`);
    } catch (error) { console.log(`      ${username}: Studio ${total} commits on ${active} days; not compared (${(error as Error).message})`); }
  }
  console.log(`
Studio above search is normal: GitHub also credits co-authored commits, which author search leaves out,
and the search index lags. Count "Co-authored-by" lines in a clone to confirm. Repositories "not credited"
are usually forks. Studio far below search, or an active person's repositories missing, means lost access.`);
}

await main().catch((error) => {
  failed = true;
  if (!(error instanceof Stop)) console.error("FAIL  " + (error as Error).message);
});
process.exitCode = failed ? 1 : 0;
