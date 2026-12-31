import type { Config } from "./config.ts";

/**
 * README markup for the generated files.
 *
 * `base` is a repository-relative folder, which GitHub resolves, or an absolute URL.
 *
 * "(prefers-color-scheme:dark)" is written without a space on the reduced-motion source on
 * purpose. For visitors who fixed GitHub to one theme, GitHub's script finds sources containing
 * "prefers-color-scheme: dark" and makes them match unconditionally, discarding the rest of the
 * query. Spelled that way, the still image would replace the animation for all of them.
 */
export function readmeSnippet(config: Pick<Config, "themes" | "svg" | "gif">, base: string): string {
  const { themes, svg, gif } = config;
  const pair = themes.includes("graphite") && themes.includes("paper");
  const light = pair ? "paper" : themes[0]!;
  const file = (theme: string, type: "svg" | "gif") => `${base}/commitcity-${theme}.${type}`;
  const main = gif ? "gif" : "svg";
  const source = (media: string, src: string) => `  <source media="${media}" srcset="${src}">`;
  const lines = ["<picture>"];
  // Order matters: browsers use the first source that matches.
  if (gif && svg) {
    if (pair) lines.push(source("(prefers-reduced-motion: reduce) and (prefers-color-scheme:dark)", file("graphite", "svg")));
    lines.push(source("(prefers-reduced-motion: reduce)", file(light, "svg")));
  }
  if (pair) lines.push(source("(prefers-color-scheme: dark)", file("graphite", main)));
  lines.push(`  <img alt="CommitCity: my daily commits as a city skyline" src="${file(light, main)}" width="100%">`, "</picture>");
  return lines.join("\n");
}
