import { describe, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { commitAndPush } from "../src/publish.ts";

const run = promisify(execFile);
const path = (file: string) => fileURLToPath(new URL("../" + file, import.meta.url));
const git = async (cwd: string, ...args: string[]) =>
  (await run("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.autocrlf=false", ...args], { cwd })).stdout.trim();

/** A bare remote with one README commit, and a clone of it. */
async function repository(t: TestContext) {
  const base = await mkdtemp(join(tmpdir(), "commitcity-git-"));
  t.after(() => rm(base, { recursive: true, force: true, maxRetries: 5 }));
  const remote = join(base, "remote.git"), work = join(base, "work");
  await run("git", ["init", "--quiet", "--bare", "--initial-branch=main", remote]);
  await run("git", ["clone", "--quiet", remote, work]);
  await git(work, "checkout", "-q", "-B", "main");
  await writeFile(join(work, "README.md"), "# Hello\n");
  await git(work, "add", ".");
  await git(work, "commit", "-qm", "first");
  await git(work, "push", "-q", "origin", "main");
  return { base, remote, work };
}

async function action(cwd: string, env: Record<string, string>) {
  // A clean environment: no developer token or CI file can influence the test.
  const { PATH, Path, SystemRoot, TEMP, TMP, HOME, USERPROFILE } = process.env;
  const clean = Object.fromEntries(Object.entries({ PATH: PATH ?? Path, SystemRoot, TEMP, TMP, HOME, USERPROFILE }).filter(([, v]) => v)) as Record<string, string>;
  try {
    const { stdout } = await run(process.execPath, [path("src/action.ts")], { cwd, env: { ...clean, GITHUB_WORKSPACE: cwd, GITHUB_REPOSITORY_OWNER: "octocat", ...env } });
    return { code: 0, stdout };
  } catch (error: any) {
    return { code: error.code as number, stdout: error.stdout as string };
  }
}

// These mostly wait on child processes, so they overlap well.
describe("action, publishing and CLI", { concurrency: 4 }, () => {
test("action generates, commits only its files, and skips an unchanged run", async (t) => {
  const { base, remote, work } = await repository(t);
  await writeFile(join(work, "notes.txt"), "mine");
  await git(work, "add", "notes.txt"); // staged by someone else: must not be swept in
  const env = { CC_DEMO: "true", CC_COMMIT: "true", CC_DAYS: "14", CC_DURATION: "1", CC_ANIMATION: "true", GITHUB_OUTPUT: join(base, "out"), GITHUB_STEP_SUMMARY: join(base, "summary") };
  const first = await action(work, env);
  assert.equal(first.code, 0, first.stdout);
  assert.deepEqual((await git(remote, "show", "--name-only", "--format=%an", "main")).split("\n").filter(Boolean), [
    "github-actions[bot]", "assets/commitcity-graphite.gif", "assets/commitcity-graphite.svg", "assets/commitcity-paper.gif", "assets/commitcity-paper.svg",
  ]);
  assert.equal(await git(remote, "show", "main:README.md"), "# Hello");
  assert.match(await readFile(env.GITHUB_OUTPUT, "utf8"), /^committed=true$/m);
  assert.match(await readFile(env.GITHUB_STEP_SUMMARY, "utf8"), /<picture>/);

  const tip = await git(remote, "rev-parse", "main");
  const second = await action(work, env);
  assert.equal(second.code, 0, second.stdout);
  assert.match(second.stdout, /nothing to commit/);
  assert.equal(await git(remote, "rev-parse", "main"), tip);
});

test("a failed update leaves the published images untouched", async (t) => {
  const { work } = await repository(t);
  assert.equal((await action(work, { CC_DEMO: "true", CC_THEME: "paper" })).code, 0);
  const file = join(work, "assets", "commitcity-paper.svg"), before = await readFile(file, "utf8");
  const failed = await action(work, { CC_THEME: "paper", CC_TOKEN: "" });
  assert.equal(failed.code, 1);
  assert.match(failed.stdout, /::error title=CommitCity::.*left unchanged/);
  assert.equal(await readFile(file, "utf8"), before);
  assert.deepEqual(await readdir(join(work, "assets")), ["commitcity-paper.svg"]);
});

test("unsafe or malformed inputs stop the action before it writes", async (t) => {
  const { work } = await repository(t);
  const results = await Promise.all([{ CC_OUTPUT_DIR: "../out" }, { CC_OUTPUT_DIR: ".github/workflows" }, { CC_THEME: "x\n::set-output name=a::b" }, { CC_COMMIT: "yes" }, { CC_PUBLISH_BRANCH: "x" }, { CC_REPLACE_HISTORY: "true" }, { CC_OUTPUT_DIR: ".commitcity-action" }, { CC_USERNAME: "a b" }]
    .map((env) => action(work, { CC_DEMO: "true", ...env } as unknown as Record<string, string>)));
  for (const { code, stdout } of results) {
    assert.equal(code, 1);
    assert.equal(stdout.trim().split("\n").length, 1, "input cannot inject a workflow command");
  }
  assert.deepEqual((await readdir(work)).sort(), [".git", "README.md"]);
});

test("publishing on top of a newer remote keeps both changes", async (t) => {
  const { base, remote, work } = await repository(t);
  const other = join(base, "other");
  await run("git", ["clone", "--quiet", remote, other]);
  await writeFile(join(other, "README.md"), "# Edited meanwhile\n");
  await git(other, "commit", "-qam", "edit");
  await git(other, "push", "-q", "origin", "HEAD:main");
  await writeFile(join(work, "city.svg"), "<svg/>");
  assert.equal(await commitAndPush(work, ["city.svg"]), true);
  assert.equal(await git(remote, "show", "main:README.md"), "# Edited meanwhile");
  assert.equal(await git(remote, "show", "main:city.svg"), "<svg/>");
  assert.equal(await git(remote, "rev-list", "--count", "main"), "3");
});

test("a dedicated branch is created and keeps the default branch untouched", async (t) => {
  const { remote, work } = await repository(t);
  const main = await git(remote, "rev-parse", "main");
  const publish = async (body: string, replaceHistory: boolean) => {
    await writeFile(join(work, "commitcity-paper.svg"), body);
    return commitAndPush(work, ["commitcity-paper.svg"], { branch: "commitcity", replaceHistory });
  };
  assert.equal(await publish("1", false), true);
  assert.equal(await publish("1", false), false);
  assert.equal(await publish("2", false), true);
  assert.equal(await git(remote, "rev-list", "--count", "commitcity"), "2", "history is kept by default");
  assert.equal(await publish("3", true), true);
  assert.equal(await git(remote, "rev-list", "--count", "commitcity"), "1", "history is replaced on request");
  assert.equal(await publish("3", true), false);
  assert.equal(await git(remote, "ls-tree", "-r", "--name-only", "commitcity"), "commitcity-paper.svg");
  assert.equal(await git(remote, "rev-parse", "main"), main);
});

test("history is never replaced on a branch that holds anything else", async (t) => {
  const { remote, work } = await repository(t);
  await git(work, "push", "-q", "origin", "main:docs");
  await writeFile(join(work, "commitcity-paper.svg"), "1");
  const replace = (branch?: string) => commitAndPush(work, ["commitcity-paper.svg"], { branch, replaceHistory: true });
  const before = await git(remote, "for-each-ref");
  await assert.rejects(replace(), /dedicated/);
  await assert.rejects(replace("main"), /dedicated/);
  await assert.rejects(replace("docs"), /did not create/);
  await git(work, "checkout", "-q", "-b", "feature");
  await assert.rejects(replace("main"), /default/, "the default branch is protected even when it is not checked out");
  assert.equal(await git(remote, "for-each-ref"), before);
});

test("later steps in the job can still commit and push", async (t) => {
  const { remote, work } = await repository(t);
  await writeFile(join(work, "city.svg"), "<svg/>");
  await commitAndPush(work, ["city.svg"]);
  assert.equal(await git(work, "status", "--porcelain"), "");
  await writeFile(join(work, "README.md"), "# Next\n");
  await git(work, "commit", "-qam", "next");
  await git(work, "push", "-q", "origin", "main");
  assert.equal(await git(remote, "rev-list", "--count", "main"), "3");
});

test("publishing refuses a detached checkout", async (t) => {
  const { work } = await repository(t);
  await git(work, "checkout", "-q", "--detach");
  await writeFile(join(work, "city.svg"), "<svg/>");
  await assert.rejects(commitAndPush(work, ["city.svg"]), /detached/);
});

test("action.yml, the reusable workflow and the entry point agree on inputs", async () => {
  const [metadata, workflow, entry] = await Promise.all(["action.yml", ".github/workflows/generate.yml", "src/action.ts"].map((f) => readFile(path(f), "utf8")));
  const inputs = [...metadata!.split("\noutputs:")[0]!.split("\ninputs:")[1]!.matchAll(/^ {2}([a-z-]+):$/gm)].map((m) => m[1]!);
  assert.equal(inputs.length, 17);
  for (const name of inputs) {
    assert.ok(metadata!.includes(`CC_${name.toUpperCase().replaceAll("-", "_")}: \${{ inputs.${name} }}`), name + " is passed on");
    assert.ok(new RegExp(`"${name}"|CC_${name.toUpperCase()}\\b`).test(entry!), name + " is read");
    if (name !== "commit" && name !== "token") {
      assert.ok(workflow!.includes(`      ${name}: { type: `), name + " is a workflow input");
      assert.ok(workflow!.includes(`${name}: \${{ inputs.${name} }}`), name + " is forwarded");
    }
  }
  for (const text of [metadata!, workflow!]) for (const block of text.matchAll(/run: (.*)/g)) assert.doesNotMatch(block[1]!, /\$\{\{/, "no expression inside a script");
});

test("CLI writes files, renders local data and explains swallowed npm arguments", async (t) => {
  const { base } = await repository(t);
  const cli = (args: string[], env = {}) => run(process.execPath, [path("src/cli.ts"), ...args], { env: { ...process.env, GITHUB_TOKEN: "", ...env } });
  const out = join(base, "out");
  await cli(["--input", path("examples/sample-counts.json"), "--end", "2026-12-31", "--days=3", "--theme", "all", "--out", out]);
  assert.equal((await readdir(out)).length, 3);
  assert.match(await readFile(join(out, "commitcity-paper.svg"), "utf8"), /2026-12-29: 50; 2026-12-30: 2; 2026-12-31: 15/);
  await assert.rejects(cli(["all", "30"], { npm_lifecycle_event: "start" }), /PowerShell/);
  await assert.rejects(cli(["--demo", "--days", "3", "--days", "4"]), /Duplicate/);
  await assert.rejects(cli(["--demo", "--input", "x"]), /either/);
  await assert.rejects(cli(["--username", "octocat", "--out", out]), /GITHUB_TOKEN/);
});
});
