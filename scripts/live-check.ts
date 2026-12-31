/**
 * Live check: does this token see a user's public commits across repositories?
 *
 * GitHub's GraphQL total leaves out whatever the token cannot see, so it cannot prove that nothing
 * is missing. This compares it with two independent sources: GitHub's commit search, and
 * repositories the maintainer names in advance. Only public repositories are ever printed.
 *
 *   GITHUB_TOKEN=... node scripts/live-check.ts --username USER [--days 30] [--expect owner/repo,owner/repo]
 */
import { appendFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { parseConfig } from "../src/config.ts";
import { dateRange, metrics, todayUtc } from "../src/data.ts";
import { fetchGitHub } from "../src/github.ts";

export type Result = { name: string; status: "PASS" | "FAIL" | "REVIEW"; detail: string };
type Options = { username: string; days: number; expect: string[]; ownRepository: string; token: string; end?: string; request?: typeof fetch };

export async function liveCheck({ username, days, expect, ownRepository, token, end = todayUtc(), request = fetch }: Options): Promise<Result[]> {
  const results: Result[] = [];
  const add = (name: string, status: Result["status"], detail: string) => results.push({ name, status, detail });
  const dates = dateRange(end, days);
  const list = (names: Iterable<string>) => [...names].sort().map((n) => "`" + n + "`").join(", ") || "none";

  add("Built-in token", token.startsWith("ghs_") ? "PASS" : "FAIL",
    token.startsWith("ghs_") ? "This is a GitHub Actions installation token." : "This is not the built-in token, so the run proves nothing about it.");

  // Record repositories from the exact responses the product consumes.
  const graph = new Map<string, number>();
  let privateSeen = false;
  const recording = (async (url: any, init: any) => {
    const response = await request(url, init);
    const body: any = await response.clone().json().catch(() => null);
    const groups = body?.data?.user?.contributionsCollection?.commitContributionsByRepository ?? [];
    // Only complete windows count; an incomplete one is fetched again in halves.
    const itemised = groups.reduce((n: number, g: any) => n + g.contributions.nodes.reduce((m: number, c: any) => m + c.commitCount, 0), 0);
    if (itemised === body?.data?.user?.contributionsCollection?.totalCommitContributions) {
      for (const g of groups) {
        if (g.repository.isPrivate) { privateSeen = true; continue; }
        const name = g.repository.nameWithOwner;
        graph.set(name, (graph.get(name) ?? 0) + g.contributions.nodes.reduce((m: number, c: any) => m + c.commitCount, 0));
      }
    }
    return response;
  }) as typeof fetch;

  const series = await fetchGitHub(username, dates, token, { request: recording });
  const total = metrics(series.days).total;
  add("Contribution query", total > 0 ? "PASS" : "FAIL", `${total} public commits in ${graph.size} repositories: ${list(graph.keys())}.`);
  const sum = [...graph.values()].reduce((a, b) => a + b, 0);
  add("Daily totals", sum === total ? "PASS" : "FAIL", `Repositories add up to ${sum}; the image would show ${total}.`);
  add("Private data", privateSeen ? "REVIEW" : "PASS", privateSeen ? "The token can see private repositories. They were left out." : "No private repository was returned.");

  const others = [...graph.keys()].filter((n) => n.toLowerCase() !== ownRepository.toLowerCase());
  add("Several repositories", others.length >= 2 ? "PASS" : "FAIL",
    `${others.length} repositories other than the one running this check. At least 2 are needed to prove access beyond it.`);

  const seen = new Set([...graph.keys()].map((n) => n.toLowerCase()));
  const absent = expect.filter((n) => !seen.has(n.toLowerCase()));
  add("Expected repositories", expect.length === 0 ? "REVIEW" : absent.length ? "FAIL" : "PASS",
    expect.length === 0 ? "None were named. Name repositories you know you committed to." : `Expected ${list(expect)}. Missing: ${list(absent)}.`);

  // Independent discovery. Search covers public default branches only.
  const found = new Map<string, number>();
  let complete = true, status = 200;
  for (let page = 1; page <= 10; page++) {
    const q = encodeURIComponent(`author:${username} author-date:${dates[0]}..${dates.at(-1)}`);
    const response = await request(`https://api.github.com/search/commits?q=${q}&per_page=100&page=${page}`, {
      headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "User-Agent": "CommitCity" }, signal: AbortSignal.timeout(30_000),
    });
    status = response.status;
    if (!response.ok) { complete = false; break; }
    const body: any = await response.json();
    for (const item of body.items) {
      if (item.repository.private || item.repository.fork) continue;
      found.set(item.repository.full_name, (found.get(item.repository.full_name) ?? 0) + 1);
    }
    if (body.incomplete_results || body.total_count > 1000) complete = false;
    if (body.items.length < 100) break;
  }
  const unseen = [...found.keys()].filter((n) => !seen.has(n.toLowerCase()));
  add("Independent search", !complete ? "REVIEW" : unseen.length ? "REVIEW" : found.size ? "PASS" : "REVIEW",
    (status === 200 ? `Search found ${found.size} repositories. Not in the contribution data: ${list(unseen)}.` : `Search was unavailable (HTTP ${status}).`)
    + (unseen.length ? " Each needs an explanation: GitHub skips repositories where the user is not a collaborator, member, forker, or issue or pull request author." : "")
    + (complete ? "" : " Results may be incomplete."));
  const differ = [...found].filter(([n, count]) => [...graph].some(([g, c]) => g.toLowerCase() === n.toLowerCase() && c !== count));
  add("Counts per repository", differ.length || !found.size ? "REVIEW" : "PASS",
    differ.length ? `Differ from search: ${differ.map(([n, c]) => `\`${n}\` (search ${c})`).join(", ")}. Time zones at the edges of the range, co-authored commits and the search index can explain small differences.` : `${found.size} compared.`);
  return results;
}

export const report = (results: Result[]) =>
  ["| Check | Result | Detail |", "| --- | --- | --- |", ...results.map((r) => `| ${r.name} | ${r.status} | ${r.detail} |`)].join("\n");

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values } = parseArgs({ options: { username: { type: "string" }, days: { type: "string" }, expect: { type: "string" } } });
    const config = parseConfig({ username: values.username, days: values.days, "exclude-repos": values.expect });
    if (!config.username) throw new Error("Provide --username.");
    const results = await liveCheck({
      username: config.username, days: config.days, expect: config.excludeRepos,
      ownRepository: process.env.GITHUB_REPOSITORY ?? "", token: process.env.GITHUB_TOKEN ?? "",
    });
    console.log(report(results));
    if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, "### Live check\n\n" + report(results) + "\n");
    if (results.some((r) => r.status === "FAIL")) process.exitCode = 1;
  } catch (error) {
    console.error("Live check: " + (error instanceof Error ? error.message : String(error)));
    process.exitCode = 1;
  }
}
