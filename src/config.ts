import { checkTimeZone, MAX_DAYS } from "./data.ts";
import type { Scale } from "./layout.ts";
import { themes, type ThemeName } from "./themes.ts";

/** Untrusted option values, as strings, from the command line or from action inputs. */
export type RawConfig = Partial<Record<
  | "username" | "theme" | "days" | "timezone" | "scale" | "animation" | "duration" | "loop" | "hold" | "format"
  | "output-dir" | "show-counts" | "show-stats" | "exclude-repos" | "include-private"
  | "publish-branch" | "replace-history",
  string
>>;

export type Config = {
  username: string;
  themes: ThemeName[];
  days: number;
  /** Decides which date counts as today. */
  timezone: string;
  scale: Scale;
  svg: boolean;
  gif: boolean;
  duration: number;
  loop: boolean;
  /** Seconds the finished city stays before the animation starts again. */
  hold: number;
  outputDir: string;
  showCounts: boolean;
  showStats: boolean;
  excludeRepos: string[];
  includePrivate: boolean;
  publishBranch: string;
  replaceHistory: boolean;
};

export const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9_-]{0,38})$/;

/** `auto` is the dark/light pair used by the README <picture> snippet. */
export const AUTO_THEMES: ThemeName[] = ["graphite", "paper"];

function choice<T extends string>(name: string, value: string, allowed: readonly T[]): T {
  if (!(allowed as readonly string[]).includes(value)) {
    throw new Error(`Invalid ${name}: "${value}". Use one of: ${allowed.join(", ")}.`);
  }
  return value as T;
}

function bool(name: string, value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return choice(name, value.toLowerCase(), ["true", "false"]) === "true";
}

function number(name: string, value: string | undefined, fallback: number, min: number, max: number, integer: boolean) {
  if (value === undefined) return fallback;
  const n = /^\d+(\.\d+)?$/.test(value) ? Number(value) : NaN;
  if (!(n >= min && n <= max) || (integer && !Number.isInteger(n))) {
    throw new Error(`Invalid ${name}: "${value}". Use ${integer ? "an integer" : "a number"} from ${min} to ${max}.`);
  }
  return n;
}

export function parseConfig(input: RawConfig): Config {
  // An empty or whitespace-only value means "not set": Actions passes unset inputs as "".
  const raw: RawConfig = {};
  for (const [key, value] of Object.entries(input)) {
    if (value?.trim()) raw[key as keyof RawConfig] = value.trim();
  }

  const username = raw.username ?? "";
  if (username && !LOGIN.test(username)) throw new Error("Invalid GitHub username.");

  const themeNames = Object.keys(themes) as ThemeName[];
  const theme = choice("theme", raw.theme ?? "auto", ["auto", ...themeNames, "all"] as const);

  const format = choice("format", raw.format ?? "auto", ["auto", "svg", "gif", "both"] as const);
  const animation = bool("animation", raw.animation, false);
  if (raw.animation && !animation && (format === "gif" || format === "both")) {
    throw new Error(`Format "${format}" needs animation, but animation is false.`);
  }

  const excludeRepos = (raw["exclude-repos"] ?? "").split(/[\s,]+/).filter(Boolean);
  for (const repo of excludeRepos) {
    if (!/^[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/.test(repo)) {
      throw new Error("Repository exclusions must look like owner/repository.");
    }
  }

  const publishBranch = raw["publish-branch"] ?? "";
  if (publishBranch && !/^[A-Za-z0-9_][A-Za-z0-9._/-]*$/.test(publishBranch)) throw new Error("Invalid publish branch name.");
  const replaceHistory = bool("replace-history", raw["replace-history"], false);
  if (replaceHistory && !publishBranch) throw new Error("replace-history needs a dedicated publish-branch.");

  return {
    username,
    themes: theme === "all" ? themeNames : theme === "auto" ? AUTO_THEMES : [theme],
    days: number("days", raw.days, 30, 1, MAX_DAYS, true),
    timezone: checkTimeZone(raw.timezone ?? "UTC"),
    scale: choice("scale", raw.scale ?? "sqrt", ["sqrt", "linear"] as const),
    svg: format !== "gif",
    gif: format === "gif" || format === "both" || (format === "auto" && animation),
    duration: number("duration", raw.duration, 3, 1, 6, false),
    loop: bool("loop", raw.loop, true),
    hold: number("hold", raw.hold, 12, 1, 60, false),
    outputDir: raw["output-dir"] ?? "assets",
    showCounts: bool("show-counts", raw["show-counts"], true),
    showStats: bool("show-stats", raw["show-stats"], true),
    excludeRepos,
    includePrivate: bool("include-private", raw["include-private"], false),
    publishBranch,
    replaceHistory,
  };
}
