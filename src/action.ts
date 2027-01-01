import { appendFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseConfig, type RawConfig } from "./config.ts";
import { dateRange, demoSeries, metrics, todayIn } from "./data.ts";
import { assetNames, refresh } from "./generate.ts";
import { fetchGitHub } from "./github.ts";
import { lostAllHistory } from "./history.ts";
import { replaceAssets, safeOutputDir } from "./output.ts";
import { commitAndPush, readPublished } from "./publish.ts";
import { readmeSnippet } from "./snippet.ts";

/** Entry point for action.yml. Inputs arrive as CC_* variables and are never put in a shell command. */
const INPUTS = [
  "username", "theme", "days", "timezone", "scale", "animation", "duration", "loop", "hold", "format", "output-dir",
  "show-counts", "show-stats", "exclude-repos", "include-private",
  "publish-branch", "replace-history",
] as const;

const env = process.env;
const flag = (name: string) => {
  const value = (env[name] ?? "").trim().toLowerCase();
  if (!["", "true", "false"].includes(value)) throw new Error(`${name.slice(3).toLowerCase()} must be true or false.`);
  return value === "true";
};
/** Escapes a workflow command so its text cannot start another command. */
const command = (kind: "error" | "warning", message: string) =>
  console.log(`::${kind} title=CommitCity::${message.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A")}`);

async function main() {
  const raw: RawConfig = {};
  for (const name of INPUTS) raw[name] = env["CC_" + name.toUpperCase().replaceAll("-", "_")];
  raw.username = raw.username?.trim() || env.GITHUB_REPOSITORY_OWNER;
  const config = parseConfig(raw);
  const demo = flag("CC_DEMO"), commit = flag("CC_COMMIT");
  const root = env.GITHUB_WORKSPACE ?? process.cwd();
  const dir = await safeOutputDir(root, config.outputDir);
  const token = env.CC_TOKEN ?? "";
  delete env.CC_TOKEN; // Git and any other child process have no use for it.
  if (config.publishBranch && !commit) throw new Error("publish-branch only applies when commit is true.");

  if (config.includePrivate) {
    command("warning", "include-private is on: daily counts from private repositories become public wherever this image is public.");
    if (token.startsWith("ghs_")) command("warning", "The built-in GITHUB_TOKEN cannot read your private repositories. Pass a personal token for include-private.");
  }

  const now = new Date();
  const dates = dateRange(todayIn(config.timezone, now), config.days);
  console.log(`Showing ${dates[0]} to ${dates.at(-1)} (today in ${config.timezone}).`);
  const series = demo
    ? demoSeries(dates, config.username)
    : await fetchGitHub(config.username, dates, token, {
      excludeRepos: config.excludeRepos, includePrivate: config.includePrivate, warn: (m) => command("warning", m),
    });

  const names = assetNames(config), files = names.map((name) => `${dir}/${name}`);
  const current = config.publishBranch
    ? await readPublished(root, config.publishBranch, files)
    : await Promise.all(files.map((file) => readFile(join(root, file)).catch(() => null)));
  const published = (name: string) => current[names.indexOf(name)] ?? null;

  if (config.svg && !demo) {
    const previous = published(names[0]!);
    if (previous && lostAllHistory(Buffer.from(previous).toString("utf8"), series)) {
      throw new Error("GitHub now reports zero commits for every day that had some in the current image. The token has probably lost access. "
        + "If this is right, delete the old images and run again.");
    }
  }

  const { assets, changed } = await refresh(series, config, published, now, console.log);
  await replaceAssets(join(root, dir), assets);
  const committed = commit
    ? await commitAndPush(root, files, { branch: config.publishBranch, replaceHistory: config.replaceHistory })
    : false;
  console.log(files.join("\n"));
  if (commit) console.log(committed ? "Committed updated assets." : "Assets are already up to date; nothing to commit.");

  if (env.GITHUB_OUTPUT) {
    await appendFile(env.GITHUB_OUTPUT, [
      `files=${JSON.stringify(files)}`, `output-dir=${dir}`, `committed=${committed}`, `total-commits=${metrics(series.days).total}`, "",
    ].join("\n"));
  }
  if (env.GITHUB_STEP_SUMMARY) {
    const base = config.publishBranch ? `https://raw.githubusercontent.com/${env.GITHUB_REPOSITORY}/${config.publishBranch}/${dir}` : dir;
    await appendFile(env.GITHUB_STEP_SUMMARY,
      `### CommitCity\n\nChecked ${now.toISOString().slice(0, 16).replace("T", " ")} UTC. Showing ${dates[0]} to ${dates.at(-1)}, today in ${config.timezone}. ${changed ? "The images were updated." : "Nothing changed, so the images were kept."}\n\nPaste this into your README:\n\n\`\`\`html\n${readmeSnippet(config, base)}\n\`\`\`\n`);
  }
}

main().catch((error) => {
  command("error", (error instanceof Error ? error.message : String(error)) + " Previously published images were left unchanged.");
  process.exitCode = 1;
});
