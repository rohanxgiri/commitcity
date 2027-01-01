import { hash } from "../../../src/architecture.ts";
import { parseConfig, type RawConfig } from "../../../src/config.ts";
import type { Scale } from "../../../src/layout.ts";
import { readmeSnippet } from "../../../src/snippet.ts";
import type { ThemeName } from "../../../src/themes.ts";
import type { Preset } from "./range.ts";

export const REPOSITORY = "https://github.com/rohanxgiri/commitcity";

/**
 * The published version people install. Pinned to the full commit because a moving `v1` tag does
 * not exist yet. Update both values together after each release; see docs/STUDIO.md.
 */
export const RELEASE = { version: "v1.0.0-rc.1", commit: "a754b6c797251adf2a19d3e154a20a12af8dbcb5" };

export type InstallOptions = {
  theme: "auto" | ThemeName;
  days: Preset;
  /** IANA name. Decides when the rolling window moves on. */
  timezone: string;
  animate: boolean;
  duration: number;
  scale: Scale;
  counts: boolean;
  stats: boolean;
};

/** Workflow inputs that differ from the workflow's own defaults, plus the ones people edit most. */
export function workflowInputs(o: InstallOptions): Record<string, string | number | boolean> {
  return {
    theme: o.theme,
    days: o.days,
    ...(o.timezone !== "UTC" ? { timezone: o.timezone } : {}),
    animation: o.animate,
    ...(o.animate && o.duration !== 3 ? { duration: o.duration } : {}),
    ...(o.scale !== "sqrt" ? { scale: o.scale } : {}),
    ...(!o.counts ? { "show-counts": false } : {}),
    ...(!o.stats ? { "show-stats": false } : {}),
  };
}

export function buildWorkflow(options: InstallOptions, username: string): string {
  // Spreads installations over the hour: GitHub delays jobs scheduled at popular minutes.
  const minute = 7 + hash(username.toLowerCase()) % 46;
  const inputs = Object.entries(workflowInputs(options)).map(([name, value]) => `      ${name}: ${value}`);
  return `name: CommitCity

on:
  schedule:
    - cron: '${minute} */6 * * *' # every six hours; GitHub may start it late
  workflow_dispatch:

permissions:
  contents: write

jobs:
  generate:
    uses: rohanxgiri/commitcity/.github/workflows/generate.yml@${RELEASE.commit} # ${RELEASE.version}
    with:
${inputs.join("\n")}
`;
}

/** The same snippet the Action prints in its run summary. */
export function buildSnippet(options: InstallOptions): string {
  const raw: RawConfig = {};
  for (const [name, value] of Object.entries(workflowInputs(options))) raw[name as keyof RawConfig] = String(value);
  return readmeSnippet(parseConfig(raw), "assets");
}

/** Only offered once the site has a public address. */
export function buildExplorerLink(siteUrl: string, username: string): string {
  return `[Explore my commit history](${siteUrl}/studio?username=${encodeURIComponent(username)})`;
}

/** The configured public origin, or null when it is missing or not a public https address. */
export function publicSiteUrl(value: string | undefined): string | null {
  try {
    const url = new URL(value ?? "");
    return url.protocol === "https:" ? url.origin : null;
  } catch { return null; }
}
