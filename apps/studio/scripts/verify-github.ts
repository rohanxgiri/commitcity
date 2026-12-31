/**
 * Checks the GitHub App against real public data before live mode is trusted.
 *   node --env-file=.env.local scripts/verify-github.ts USERNAME [ANOTHER_USERNAME...]
 * Prints totals only. Never prints the token.
 */
import { dateRange, metrics, todayUtc } from "../../../src/data.ts";
import { fetchGitHub } from "../../../src/github.ts";
import { installationTokens, readCredentials } from "../lib/github-app.ts";

const usernames = process.argv.slice(2);
if (!usernames.length) throw new Error("Pass at least two usernames: the App owner and somebody unrelated.");
const credentials = readCredentials(process.env);
if (!credentials) throw new Error("GITHUB_APP_ID, GITHUB_APP_INSTALLATION_ID and GITHUB_APP_PRIVATE_KEY are missing or malformed.");

const token = await installationTokens(credentials).get();
const limits = await fetch("https://api.github.com/rate_limit", { headers: { Authorization: "Bearer " + token, "User-Agent": "CommitCity" } });
const graphql = (await limits.json() as { resources?: { graphql?: { limit: number; remaining: number } } }).resources?.graphql;
console.log(`Installation token works. GraphQL allowance: ${graphql?.remaining} of ${graphql?.limit} points this hour.`);

const dates = dateRange(todayUtc(), 30);
for (const username of usernames) {
  try {
    const { total, active } = metrics((await fetchGitHub(username, dates, token)).days);
    console.log(`${username}: ${total} public commits on ${active} of the last 30 days.`);
  } catch (error) {
    console.error(`${username}: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
console.log("Compare these totals with each person's profile. Zero for somebody active means the App cannot see their history.");
