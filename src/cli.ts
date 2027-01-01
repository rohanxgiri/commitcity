import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { parseConfig, type RawConfig } from "./config.ts";
import { dateRange, demoSeries, normalizeDaily, todayIn, type Series } from "./data.ts";
import { generate } from "./generate.ts";
import { fetchGitHub } from "./github.ts";
import { replaceAssets } from "./output.ts";

const HELP = `CommitCity — daily commits as a city skyline

Usage
  node src/cli.ts --demo [options]
  node src/cli.ts --username USER [options]      needs GITHUB_TOKEN in the environment
  node src/cli.ts --input counts.json [options]

Options
  --days 30             Calendar days, 1-90
  --end YYYY-MM-DD      Last day, inclusive (default: today)
  --timezone UTC        Decides which date is today, e.g. Asia/Kolkata
  --theme graphite      graphite | terminal | paper | auto (graphite + paper) | all
  --scale sqrt          sqrt | linear
  --format svg          svg | gif | both
  --duration 3          Construction time in seconds, 1-6
  --loop true           Repeat the GIF; false plays it once
  --hold 12             Seconds the finished city stays before repeating, 1-60
  --out dist            Output directory
  --show-counts true    Commit count under every building
  --show-stats true     Totals below the chart
  --exclude-repo a/b    GitHub only; repeatable
  --include-private     GitHub only; adds private repositories the token can read
  --demo                Synthetic data, labelled as such in the image
  --input PATH          JSON array of {"date","commits"}; missing dates are zero
  --username USER       Required for GitHub, a label otherwise
  --help

In Windows PowerShell run "node src/cli.ts ..." directly: npm there drops the "--" separator.
`;

const value = { type: "string" } as const, flag = { type: "boolean" } as const;

async function main() {
  const { values: o, positionals, tokens } = parseArgs({
    allowPositionals: true, tokens: true,
    options: {
      days: value, end: value, timezone: value, loop: value, hold: value, theme: value, scale: value, format: value, duration: value, out: value,
      "show-counts": value, "show-stats": value, input: value, username: value,
      "exclude-repo": { type: "string", multiple: true }, "include-private": flag, demo: flag, help: flag,
    },
  });
  if (o.help) { console.log(HELP); return; }
  if (positionals.length) {
    const hint = process.env.npm_lifecycle_event
      ? '\nnpm removed the option names. PowerShell drops a bare "--". Run "node src/cli.ts ..." directly, or quote it: npm start \'--\' --demo'
      : "";
    throw new Error("Unexpected argument: " + positionals[0] + hint);
  }
  const seen = new Set<string>();
  for (const token of tokens) {
    if (token.kind !== "option" || token.name === "exclude-repo") continue;
    if (seen.has(token.name)) throw new Error("Duplicate option: --" + token.name);
    seen.add(token.name);
  }

  if (o.demo && o.input) throw new Error("Choose either --demo or --input.");
  if (!o.demo && !o.input && !o.username) throw new Error("Provide --username for GitHub data, or use --demo. See --help.");
  const offline = Boolean(o.demo || o.input);
  if (offline && (o["exclude-repo"] || o["include-private"])) {
    throw new Error("--exclude-repo and --include-private are available only with GitHub data.");
  }

  const raw: RawConfig = {
    username: offline ? undefined : o.username, theme: o.theme ?? "graphite", days: o.days, timezone: o.timezone, scale: o.scale,
    format: o.format ?? "svg", duration: o.duration, loop: o.loop, hold: o.hold, "output-dir": o.out ?? "dist",
    "show-counts": o["show-counts"], "show-stats": o["show-stats"],
    "exclude-repos": o["exclude-repo"]?.join(","), "include-private": o["include-private"] ? "true" : undefined,
  };
  const config = parseConfig(raw);
  const dates = dateRange(o.end ?? todayIn(config.timezone), config.days);

  let series: Series;
  if (o.demo) series = demoSeries(dates, o.username);
  else if (o.input) {
    const rows = JSON.parse(await readFile(o.input, "utf8"));
    if (!Array.isArray(rows)) throw new Error("Expected a JSON array of date/commit objects.");
    series = { username: o.username ?? "local", source: "file", days: normalizeDaily(dates, rows, true) };
  } else {
    series = await fetchGitHub(config.username, dates, process.env.GITHUB_TOKEN ?? "", {
      excludeRepos: config.excludeRepos, includePrivate: config.includePrivate, warn: (m) => console.warn("Warning: " + m),
    });
  }

  const assets = await generate(series, config, console.log);
  const output = resolve(config.outputDir);
  await replaceAssets(output, assets);
  for (const { name } of assets) console.log(join(output, name));
}

main().catch((error) => {
  console.error("CommitCity: " + (error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
});
