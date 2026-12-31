import { renderGif } from "./animation.ts";
import type { Config } from "./config.ts";
import type { Series } from "./data.ts";
import type { Asset } from "./output.ts";
import { renderSvg } from "./render.ts";

/** Renders every requested asset in memory. Nothing is written, so a failure publishes nothing. */
export async function generate(series: Series, config: Config, log: (message: string) => void = () => {}): Promise<Asset[]> {
  const assets: Asset[] = [];
  const options = { showCounts: config.showCounts, showStats: config.showStats };
  for (const theme of config.themes) {
    if (config.svg) assets.push({ name: `commitcity-${theme}.svg`, data: renderSvg(series, theme, config.scale, 1, options) });
    if (config.gif) {
      log(`Rendering ${theme} animation...`);
      assets.push({ name: `commitcity-${theme}.gif`, data: await renderGif(series, theme, config.scale, config.duration, options) });
    }
  }
  return assets;
}
