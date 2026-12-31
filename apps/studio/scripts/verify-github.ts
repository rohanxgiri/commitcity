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

/** Public commits by author date from commit search, or null when search cannot list them all. */
async function search(username: string): Promise<{ days: Map<string, number>; repositories: number } | null> {
  const seen = new Map<string, string>(), repos = new Set<string>();
  // One day wider each side: search filters in UTC, while a commit keeps its author's own date.
  const pad = (date: string, n: number) => new Date(Date.parse(date) + n * 86_400_000).toISOString().slice(0, 10);
  for (let page = 1; page <= 5; page++) {
    const q = `author:${username} author-date:${pad(from, -1)}..${pad(to, 1)}`;
    const { status, body } = await get(`/search/commits?per_page=100&page=${page}&q=${encodeURIComponent(q)}`);
    if (status !== 200 || body.incomplete_results || body.total_count > 500) return null;
    for (const item of body.items) {
      const date = String(item.commit.author.date).slice(0, 10);
      if (date < from || date > to || item.repository.fork) continue;
      seen.set(item.sha, date);
      repos.add(item.repository.full_name);
    }
    if (page * 100 >= body.total_count) break;
  }
  const days = new Map<string, number>();
  for (const date of seen.values()) days.set(date, (days.get(date) ?? 0) + 1);
  return { days, repositories: repos.size };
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
    const independent = await search(username);
    if (!independent) { console.log(`      ${username}: Studio ${total} commits on ${active} days; too many for commit search to list, not compared`); continue; }
    const other = [...independent.days.values()].reduce((a, b) => a + b, 0);
    const different = days.filter((d) => d.commits !== (independent.days.get(d.date) ?? 0));
    console.log(`      ${username}: Studio ${total} commits on ${active} days; search ${other} in ${independent.repositories} repositories; ${different.length} days differ`);
    for (const d of different.slice(0, 8)) console.log(`        ${d.date}: Studio ${d.commits}, search ${independent.days.get(d.date) ?? 0}`);
    check(!(total === 0 && other > 0), `${username}: the App can see this person's public commits`);
  }
  console.log(`
Small differences are normal: search includes commits GitHub does not credit as contributions, such as
unmerged or unlinked ones, and its index lags. Studio at zero, or far below search, means missing access.`);
}

await main().catch((error) => {
  failed = true;
  if (!(error instanceof Stop)) console.error("FAIL  " + (error as Error).message);
});
process.exitCode = failed ? 1 : 0;
