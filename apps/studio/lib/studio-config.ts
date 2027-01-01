import { LOGIN } from "../../../src/config.ts";
import type { Scale } from "../../../src/layout.ts";
import { themes, type ThemeName } from "../../../src/themes.ts";
import { isPreset, resolveRange, type Range } from "./range.ts";

export type StudioConfig = {
  /** Empty means demo data. */
  username: string;
  theme: ThemeName;
  range: Range;
  scale: Scale;
  animate: boolean;
  duration: number;
  counts: boolean;
  stats: boolean;
};

export const DEFAULTS: StudioConfig = {
  username: "", theme: "graphite", range: { kind: "days", days: 30 },
  scale: "sqrt", animate: true, duration: 3, counts: true, stats: true,
};

export const isUsername = (value: string) => LOGIN.test(value);

type Params = Record<string, string | string[] | undefined>;

/** Reads a shared link. Anything invalid falls back to its default and is reported, never guessed. */
export function parseQuery(params: Params, today: string): { config: StudioConfig; issues: string[] } {
  const config: StudioConfig = { ...DEFAULTS };
  const issues: string[] = [];
  const get = (name: string) => {
    const value = params[name];
    return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
  };

  const username = get("username")?.replace(/^@/, "");
  if (username) {
    if (isUsername(username)) config.username = username;
    else issues.push("The link has an invalid GitHub username, so demo data is shown.");
  }

  const theme = get("theme");
  if (theme) {
    if (Object.hasOwn(themes, theme)) config.theme = theme as ThemeName;
    else issues.push("The link names an unknown theme. Graphite is shown.");
  }

  const from = get("from"), to = get("to"), month = get("month"), days = get("days");
  let range: Range | undefined;
  if (from || to) range = { kind: "custom", from: from ?? "", to: to ?? "" };
  else if (month) range = { kind: "month", month };
  else if (days) {
    const n = Number(days);
    if (isPreset(n)) range = { kind: "days", days: n };
    else issues.push("The link has an unsupported number of days. The last 30 days are shown.");
  }
  if (range) {
    try {
      resolveRange(range, today);
      config.range = range;
    } catch (error) {
      issues.push(`${(error as Error).message} The last 30 days are shown.`);
    }
  }

  const scale = get("scale");
  if (scale === "linear" || scale === "sqrt") config.scale = scale;
  const duration = Number(get("duration") ?? NaN);
  if (duration >= 1 && duration <= 6) config.duration = Math.round(duration * 2) / 2;
  config.animate = get("animate") !== "0";
  config.counts = get("counts") !== "0";
  config.stats = get("stats") !== "0";
  return { config, issues };
}

/** The shortest query that reproduces a configuration: defaults are left out. */
export function toQuery(config: StudioConfig): string {
  const q = new URLSearchParams();
  if (config.username) q.set("username", config.username);
  if (config.theme !== DEFAULTS.theme) q.set("theme", config.theme);
  const { range } = config;
  if (range.kind === "custom") { q.set("from", range.from); q.set("to", range.to); }
  else if (range.kind === "month") q.set("month", range.month);
  else if (range.days !== 30) q.set("days", String(range.days));
  if (config.scale !== DEFAULTS.scale) q.set("scale", config.scale);
  if (config.duration !== DEFAULTS.duration) q.set("duration", String(config.duration));
  for (const key of ["animate", "counts", "stats"] as const) if (!config[key]) q.set(key, "0");
  return q.toString();
}
