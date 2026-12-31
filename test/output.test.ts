import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { replaceAssets, safeOutputDir } from "../src/output.ts";

async function temp(t: { after: (f: () => unknown) => void }) {
  const dir = await mkdtemp(join(tmpdir(), "commitcity-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("output directories stay inside the repository", async (t) => {
  const root = await temp(t);
  assert.equal(await safeOutputDir(root, "./assets/city/"), "assets/city");
  const bad = ["", ".", "..", "../x", "a/../../b", "/etc", "C:\\x", "C:/x", "a\\b", ".git", ".git/hooks", ".GIT", "x/.git", ".github/workflows", "a//b", "-f", "a b", "a\nb", ":(top)x"];
  for (const dir of bad) await assert.rejects(safeOutputDir(root, dir), /Unsafe/, JSON.stringify(dir));
});

test("output directories cannot pass through a file or link", async (t) => {
  const root = await temp(t), outside = await temp(t);
  await writeFile(join(root, "README.md"), "hello");
  await assert.rejects(safeOutputDir(root, "README.md"), /file or link/);
  await symlink(outside, join(root, "link"), "junction");
  await assert.rejects(safeOutputDir(root, "link/city"), /file or link/);
});

test("assets are replaced as a set and unchanged files are reported as such", async (t) => {
  const dir = join(await temp(t), "new", "assets");
  assert.deepEqual(await replaceAssets(dir, [{ name: "a.svg", data: "1" }, { name: "b.gif", data: Uint8Array.of(1) }]), ["a.svg", "b.gif"]);
  assert.deepEqual(await replaceAssets(dir, [{ name: "a.svg", data: "2" }, { name: "b.gif", data: Uint8Array.of(1) }]), ["a.svg"]);
  assert.deepEqual((await readdir(dir)).sort(), ["a.svg", "b.gif"], "no staging leftovers");
});

test("a failure part way restores every previous asset", async (t) => {
  const dir = await temp(t);
  await writeFile(join(dir, "a.svg"), "old");
  await mkdir(join(dir, "z.svg")); // a folder in the way makes the last replacement fail
  await assert.rejects(replaceAssets(dir, [{ name: "a.svg", data: "new" }, { name: "b.svg", data: "new" }, { name: "z.svg", data: "new" }]));
  await assert.rejects(replaceAssets(dir, [{ name: "a.svg", data: "" }]), /empty/);
  assert.equal(await readFile(join(dir, "a.svg"), "utf8"), "old");
  assert.deepEqual((await readdir(dir)).sort(), ["a.svg", "z.svg"]);
});
