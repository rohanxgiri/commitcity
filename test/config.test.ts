import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseConfig } from "../src/config.ts";
import { readmeSnippet } from "../src/snippet.ts";

test("defaults are safe and complete", () => {
  const c = parseConfig({ username: "octocat", theme: "", days: " " });
  assert.deepEqual(c.themes, ["graphite", "paper"]);
  assert.equal(c.days, 30);
  assert.equal(c.scale, "sqrt");
  assert.equal(c.outputDir, "assets");
  assert.equal(c.includePrivate, false);
  assert.ok(c.showCounts && c.showStats);
  assert.deepEqual([c.timezone, c.loop, c.duration, c.hold], ["UTC", true, 3, 12]);
  assert.equal(parseConfig({ timezone: "Asia/Kolkata" }).timezone, "Asia/Kolkata");
});

test("animation and format combine predictably", () => {
  const kinds = (raw: object) => { const c = parseConfig(raw); return [c.svg, c.gif]; };
  assert.deepEqual(kinds({ animation: "true" }), [true, true]);
  assert.deepEqual(kinds({ animation: "false" }), [true, false]);
  assert.deepEqual(kinds({ animation: "true", format: "svg" }), [true, false]);
  assert.deepEqual(kinds({ format: "gif" }), [false, true]);
  assert.throws(() => parseConfig({ animation: "false", format: "gif" }), /animation/);
});

test("every documented view and theme is accepted", () => {
  for (const days of [14, 30, 60, 90]) assert.equal(parseConfig({ days: String(days) }).days, days);
  for (const theme of ["graphite", "terminal", "paper"]) assert.deepEqual(parseConfig({ theme }).themes, [theme]);
  assert.equal(parseConfig({ theme: "all" }).themes.length, 3);
  assert.deepEqual(parseConfig({ "exclude-repos": "a/b, c/d.e\nf/g" }).excludeRepos, ["a/b", "c/d.e", "f/g"]);
});

test("invalid values are rejected", () => {
  const bad = [
    { username: "bad user" }, { username: "-x" }, { username: "a".repeat(40) }, { username: "$(id)" },
    { theme: "neon" }, { theme: "constructor" }, { days: "0" }, { days: "91" }, { days: "365" }, { days: "30.5" }, { days: "1e1" }, { days: "abc" },
    { timezone: "IST+5" }, { timezone: "$(id)" }, { loop: "twice" }, { hold: "0" }, { hold: "61" }, { scale: "log" }, { duration: "0" }, { duration: "7" }, { format: "png" }, { animation: "yes" },
    { "show-counts": "1" }, { "include-private": "maybe" }, { "exclude-repos": "just-a-name" }, { "exclude-repos": "a/b/c" },
    { "publish-branch": "-f" }, { "publish-branch": "a b" }, { "publish-branch": "x;y" }, { "replace-history": "true" },
  ];
  for (const raw of bad) assert.throws(() => parseConfig(raw), Error, JSON.stringify(raw));
});

test("README snippet picks the right image for every visitor, including GitHub's fixed themes", () => {
  const sources = (html: string) => [...html.matchAll(/<source media="([^"]+)" srcset="([^"]+)">/g)].map((m) => ({ media: m[1]!, src: m[2]! }));
  const matches = (media: string, os: { dark: boolean; reduced: boolean }) => media.split(",").some((query) => query.split(" and ").every((part) => {
    const [name, value] = part.replace(/[() ]/g, "").split(":");
    return name === "prefers-color-scheme" ? (value === "dark") === os.dark : name === "prefers-reduced-motion" ? os.reduced : false;
  }));
  // What github.com's <themed-picture> element does when a visitor fixes the theme (read 2026-12-31).
  const themed = (list: { media: string; src: string }[], mode: string) => mode === "auto" ? list : list.map(({ media, src }) => {
    const scheme = media.match("(prefers-color-scheme: light)") ? "light" : media.match("(prefers-color-scheme: dark)") ? "dark" : null;
    return { src, media: scheme === null ? media : scheme === mode ? "(prefers-color-scheme: light),(prefers-color-scheme: dark)" : "not all" };
  });
  const html = readmeSnippet(parseConfig({ animation: "true" }), "assets");
  const pick = (mode: string, os: { dark: boolean; reduced: boolean }) =>
    /commitcity-(.+)/.exec(themed(sources(html), mode).find((s) => matches(s.media, os))?.src ?? /<img[^>]*src="([^"]+)"/.exec(html)![1]!)![1];
  for (const mode of ["auto", "light", "dark"]) for (const dark of [true, false]) {
    const wanted = (mode === "auto" ? dark : mode === "dark") ? "graphite" : "paper";
    assert.equal(pick(mode, { dark, reduced: false }), wanted + ".gif", `${mode}, system dark: ${dark}`);
    // Reduced motion always gets a still image; it follows the system's theme.
    assert.equal(pick(mode, { dark, reduced: true }), (dark ? "graphite" : "paper") + ".svg");
  }
  const single = readmeSnippet(parseConfig({ theme: "terminal" }), "x");
  assert.doesNotMatch(single, /<source/);
  assert.match(single, /src="x\/commitcity-terminal\.svg"/);
});

test("documented snippets are the generated one", async () => {
  const html = readmeSnippet(parseConfig({ animation: "true" }), "assets");
  for (const file of ["README.md", "test/caller/README.md"]) {
    assert.ok((await readFile(new URL("../" + file, import.meta.url), "utf8")).replaceAll("\r", "").includes(html), file);
  }
});
