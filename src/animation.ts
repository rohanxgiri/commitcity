import { readFile } from "node:fs/promises";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import type { Series } from "./data.ts";
import { buildPalette, GifEncoder } from "./gif.ts";
import type { Scale } from "./layout.ts";
import { renderSvg, type RenderOptions } from "./render.ts";
import { themes, type ThemeName } from "./themes.ts";

const FPS = 20;
/** 1350 pixels wide: about 1.6 times a README column, sharp without inflating every daily commit. */
export const GIF_SCALE = 1.5;

let ready: Promise<void> | undefined;
const fonts = new Map<ThemeName, Promise<Uint8Array[]>>();

async function prepare(theme: ThemeName): Promise<Uint8Array[]> {
  ready ??= readFile(new URL(import.meta.resolve("@resvg/resvg-wasm/index_bg.wasm"))).then((wasm) => initWasm(wasm));
  await ready;
  if (!fonts.has(theme)) {
    fonts.set(theme, Promise.all(themes[theme].files.map((file) => readFile(new URL("../fonts/" + file, import.meta.url)))));
  }
  return fonts.get(theme)!;
}

/** Rasterizes SVG with the bundled fonts only, so every machine produces the same pixels. */
export async function rasterize(svg: string, theme: ThemeName, scale = GIF_SCALE) {
  const fontBuffers = await prepare(theme);
  const resvg = new Resvg(svg, {
    fitTo: { mode: "zoom", value: scale },
    font: { fontBuffers, defaultFontFamily: themes[theme].family },
  });
  const image = resvg.render();
  try {
    return { width: image.width, height: image.height, rgba: image.pixels };
  } finally {
    // Both live in WebAssembly memory, which JavaScript never collects. Leaking one image
    // per frame exhausts it after a few hundred frames.
    image.free();
    resvg.free();
  }
}

export type Timing = {
  /** Construction time. */
  seconds?: number;
  loop?: boolean;
  /** How long the finished city stays before the loop starts again. */
  hold?: number;
};

export async function renderGif(
  series: Series, theme: ThemeName, scale: Scale, { seconds = 3, loop = true, hold = 12 }: Timing = {}, options: RenderOptions = {},
): Promise<Uint8Array> {
  const last = Math.round(seconds * FPS);
  const frame = async (progress: number) => rasterize(renderSvg(series, theme, scale, progress, options), theme);

  const final = await frame(1);
  const samples = [final.rgba];
  for (const progress of [0, 0.35, 0.7]) samples.push((await frame(progress)).rgba);
  const encoder = new GifEncoder(final.width, final.height, buildPalette(samples), {
    loop, comment: options.refreshed ? "CommitCity refreshed " + options.refreshed.at : "",
  });

  // Viewers that do not play GIFs show the first frame, so it is the finished city, not an empty street.
  encoder.add({ rgba: final.rgba, delay: 100 / FPS });
  for (let i = 0; i < last; i++) encoder.add({ rgba: (await frame(i / last)).rgba, delay: 100 / FPS });
  encoder.add({ rgba: final.rgba, delay: loop ? Math.round(hold * 100) : 300 });
  return encoder.finish();
}
