import { renderGif } from "./animation.ts";
import type { Config } from "./config.ts";
import { refreshedAt, type Refreshed, type Series } from "./data.ts";
import type { Asset } from "./output.ts";
import { renderSvg } from "./render.ts";

/** Renders every requested asset in memory. Nothing is written, so a failure publishes nothing. */
export async function generate(series: Series, config: Config, log: (message: string) => void = () => {}, refreshed?: Refreshed): Promise<Asset[]> {
  const assets: Asset[] = [];
  const options = { showCounts: config.showCounts, showStats: config.showStats, ...(refreshed ? { refreshed } : {}) };
  for (const theme of config.themes) {
    if (config.svg) assets.push({ name: `commitcity-${theme}.svg`, data: renderSvg(series, theme, config.scale, 1, options) });
    if (config.gif) {
      log(`Rendering ${theme} animation...`);
      assets.push({ name: `commitcity-${theme}.gif`, data: await renderGif(series, theme, config.scale, { seconds: config.duration, loop: config.loop, hold: config.hold }, options) });
    }
  }
  return assets;
}

export const assetNames = (config: Config): string[] => config.themes.flatMap((theme) =>
  [...(config.svg ? [`commitcity-${theme}.svg`] : []), ...(config.gif ? [`commitcity-${theme}.gif`] : [])]);

/**
 * Generates assets stamped with the current time, unless the published ones already show the same
 * days, counts and settings. Output is reproducible, so drawing again with the published time and
 * comparing bytes answers that exactly, without separate bookkeeping.
 */
export async function refresh(
  series: Series, config: Config, published: (name: string) => Uint8Array | null, now: Date, log?: (message: string) => void,
): Promise<{ assets: Asset[]; changed: boolean }> {
  const first = published(assetNames(config)[0]!);
  const at = first && /(?:data-refreshed="|CommitCity refreshed )(\d{4}-\d\d-\d\dT\d\d:\d\dZ)/.exec(Buffer.from(first).toString("latin1"))?.[1];
  const same = (assets: Asset[]) => assets.every(({ name, data }) => {
    const old = published(name);
    return old !== null && Buffer.from(data).equals(old);
  });
  if (at && !Number.isNaN(Date.parse(at))) {
    const before = { at, timeZone: config.timezone };
    // The SVGs take milliseconds, so they settle most cases before any GIF is drawn.
    if (!config.svg || same(await generate(series, { ...config, gif: false }, log, before))) {
      const assets = await generate(series, config, log, before);
      if (same(assets)) return { assets, changed: false };
    }
  }
  return { assets: await generate(series, config, log, refreshedAt(now, config.timezone)), changed: true };
}
