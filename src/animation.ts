import { readFile } from "node:fs/promises";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import type { Series } from "./data.ts";
import { encodeAnimation, GIF_SCALE, rasterizeWith, type Timing } from "./frames.ts";
import type { Scale } from "./layout.ts";
import type { RenderOptions } from "./render.ts";
import { themes, type ThemeName } from "./themes.ts";

export { GIF_SCALE };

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
  return rasterizeWith(Resvg, svg, await prepare(theme), themes[theme].family, scale);
}

export async function renderGif(
  series: Series, theme: ThemeName, scale: Scale, timing: Timing = {}, options: RenderOptions = {},
): Promise<Uint8Array> {
  return encodeAnimation(series, theme, scale, timing, options, (svg) => rasterize(svg, theme));
}
