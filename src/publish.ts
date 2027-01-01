import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const ATTEMPTS = 4;
const BOT = {
  GIT_AUTHOR_NAME: "github-actions[bot]", GIT_AUTHOR_EMAIL: "41898282+github-actions[bot]@users.noreply.github.com",
  GIT_COMMITTER_NAME: "github-actions[bot]", GIT_COMMITTER_EMAIL: "41898282+github-actions[bot]@users.noreply.github.com",
};
const OWN_FILE = /(^|\/)commitcity-[a-z]+\.(svg|gif)$/;

export type PublishOptions = {
  /** Target branch. Empty means the branch that is checked out. */
  branch?: string;
  /** Keep only the latest images on a dedicated branch. This force-pushes that branch. */
  replaceHistory?: boolean;
  message?: string;
};

const git = async (root: string, args: string[], env: Record<string, string> = {}) =>
  (await run("git", args, { cwd: root, timeout: 120_000, env: { ...process.env, ...env } })).stdout.trim();

/** Fetches the tip of a remote branch, or returns null when the branch does not exist. */
async function remoteTip(root: string, branch: string): Promise<string | null> {
  const ref = "refs/heads/" + branch;
  if (!await git(root, ["ls-remote", "origin", ref])) return null;
  await git(root, ["fetch", "--quiet", "--no-tags", "--depth=1", "origin", ref]);
  return git(root, ["rev-parse", "FETCH_HEAD"]);
}

/** Reads files as currently published on a branch. A file that is not there is null. */
export async function readPublished(root: string, branch: string, files: string[]): Promise<(Uint8Array | null)[]> {
  const tip = await remoteTip(root, branch);
  return Promise.all(files.map(async (file) => tip
    ? run("git", ["show", `${tip}:${file}`], { cwd: root, timeout: 120_000, encoding: "buffer", maxBuffer: 64 * 1024 * 1024 })
      .then(({ stdout }) => stdout, () => null)
    : null));
}

/**
 * Commits exactly `files` on top of the remote branch and pushes. Returns false, without a
 * commit, when the branch already has the same contents.
 *
 * The commit is assembled in a temporary index, so nothing else in the checkout can be included
 * and the remote's other files are preserved. History is only ever rewritten with replaceHistory.
 */
export async function commitAndPush(root: string, files: string[], options: PublishOptions = {}): Promise<boolean> {
  const { replaceHistory = false, message = "Update CommitCity skyline" } = options;
  const current = await git(root, ["symbolic-ref", "--quiet", "--short", "HEAD"]).catch(() => "");
  const branch = options.branch || current;
  if (!branch) throw new Error("Cannot publish from a detached checkout. Run the workflow on a branch, not a tag or pull request.");
  await git(root, ["check-ref-format", "refs/heads/" + branch]).catch(() => { throw new Error("Invalid publish branch name."); });

  if (replaceHistory) {
    const head = await git(root, ["ls-remote", "--symref", "origin", "HEAD"]);
    if (!options.branch || branch === current || head.includes(`ref: refs/heads/${branch}\t`)) {
      throw new Error("replace-history needs a dedicated publish-branch. It never rewrites the default or checked-out branch.");
    }
  }

  const temporary = await mkdtemp(join(tmpdir(), "commitcity-index-"));
  try {
    for (let attempt = 1; ; attempt++) {
      const tip = await remoteTip(root, branch);
      if (replaceHistory && tip) {
        const existing = (await git(root, ["ls-tree", "-r", "--name-only", tip])).split("\n").filter(Boolean);
        if (!existing.every((file) => OWN_FILE.test(file))) {
          throw new Error("The publish branch contains files CommitCity did not create, so its history was not replaced. Choose an unused branch name.");
        }
      }

      const index = { GIT_INDEX_FILE: join(temporary, "index-" + attempt) };
      const entries: string[] = [];
      await git(root, tip && !replaceHistory ? ["read-tree", tip] : ["read-tree", "--empty"], index);
      for (const file of files) {
        const blob = await git(root, ["hash-object", "-w", "--no-filters", "--", file]);
        entries.push("--cacheinfo", `100644,${blob},${file}`);
      }
      await git(root, ["update-index", "--add", ...entries], index);
      const tree = await git(root, ["write-tree"], index);
      if (tip && tree === await git(root, ["rev-parse", tip + "^{tree}"])) return false;

      const parent = tip && !replaceHistory ? ["-p", tip] : [];
      const commit = await git(root, ["commit-tree", tree, ...parent, "-m", message], BOT);
      const force = replaceHistory ? [`--force-with-lease=refs/heads/${branch}:${tip ?? ""}`] : [];
      try {
        await git(root, ["push", "--quiet", ...force, "origin", `${commit}:refs/heads/${branch}`]);
      } catch {
        if (attempt === ATTEMPTS) {
          throw new Error("Could not push the generated files. Check that the workflow has contents: write and that branch rules allow it.");
        }
        continue; // Someone else pushed first: rebuild on top of their work.
      }
      // Let later steps in the same job commit and push normally.
      if (branch === current && tip === await git(root, ["rev-parse", "HEAD"])) {
        await git(root, ["reset", "--quiet", "--soft", commit]);
        await git(root, ["update-index", "--add", ...entries]);
      }
      return true;
    }
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
