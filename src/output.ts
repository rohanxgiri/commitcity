import { lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

export type Asset = { name: string; data: string | Uint8Array };

/**
 * Validates an output directory that comes from workflow configuration.
 * It must be a plain relative path below the repository root, outside Git and workflow metadata.
 */
export async function safeOutputDir(root: string, dir: string): Promise<string> {
  const clean = dir.replace(/^\.\//, "").replace(/\/+$/, "");
  const parts = clean.split("/");
  const reserved = [".git", ".github", ".commitcity-action"];
  if (!/^[A-Za-z0-9._/-]+$/.test(clean) || parts.some((p) => p === "" || p === "." || p === ".." || p.startsWith("-") || reserved.includes(p.toLowerCase()))) {
    throw new Error(`Unsafe output directory: "${dir}". Use a relative folder inside the repository, such as "assets".`);
  }
  let path = root;
  for (const part of parts) {
    path = join(path, part);
    const info = await lstat(path).catch((error) => { if (error.code === "ENOENT") return null; throw error; });
    if (!info) break;
    // A link could redirect generated files outside the repository.
    if (!info.isDirectory()) throw new Error(`Unsafe output directory: "${dir}" is or passes through a file or link.`);
  }
  return parts.join("/");
}

/**
 * Replaces assets as a set. Everything is written to a staging folder first; if any
 * replacement then fails, the files already replaced are restored.
 * Returns the names whose contents changed.
 */
export async function replaceAssets(dir: string, assets: Asset[]): Promise<string[]> {
  for (const { name, data } of assets) if (!data.length) throw new Error(`Refusing to publish an empty ${name}.`);
  await mkdir(dir, { recursive: true });
  const staging = await mkdtemp(join(dir, ".commitcity-"));
  const done: { name: string; previous: Uint8Array | null }[] = [];
  try {
    for (const { name, data } of assets) {
      const previous = await readFile(join(dir, name)).catch((error) => { if (error.code === "ENOENT") return null; throw error; });
      if (previous && Buffer.from(data).equals(previous)) continue;
      await writeFile(join(staging, name), data);
      done.push({ name, previous });
    }
    let replaced = 0;
    try {
      for (; replaced < done.length; replaced++) await rename(join(staging, done[replaced]!.name), join(dir, done[replaced]!.name));
    } catch (error) {
      for (const { name, previous } of done.slice(0, replaced)) {
        if (previous) await writeFile(join(dir, name), previous); else await rm(join(dir, name), { force: true });
      }
      throw error;
    }
    return done.map(({ name }) => name);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
