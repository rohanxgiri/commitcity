import type { Series } from "./data.ts";
import { buildPalette, GifEncoder } from "./gif.ts";
import type { Scale } from "./layout.ts";
import { renderSvg, type RenderOptions } from "./render.ts";
import type { ThemeName } from "./themes.ts";

/** Everything here is free of Node APIs, so the command line and the browser encode identical GIFs. */

const FPS = 20;
/** 1350 pixels wide: about 1.6 times a README column, sharp without inflating every daily commit. */
export const GIF_SCALE = 1.5;

export type Pixels = { width: number; height: number; rgba: Uint8Array };

/** The part of resvg-wasm used here. The caller loads and initialises the module. */
type ResvgConstructor = new (svg: string, options: {
  fitTo: { mode: "zoom"; value: number };
  font: { fontBuffers: Uint8Array[]; defaultFontFamily: string };
}) => { render(): { width: number; height: number; pixels: Uint8Array; free(): void }; free(): void };

export function rasterizeWith(
  Resvg: ResvgConstructor, svg: string, fontBuffers: Uint8Array[], family: string, scale = GIF_SCALE,
): Pixels {
  const resvg = new Resvg(svg, {
    fitTo: { mode: "zoom", value: scale },
    font: { fontBuffers, defaultFontFamily: family },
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

export async function encodeAnimation(
  series: Series, theme: ThemeName, scale: Scale, { seconds = 3, loop = true, hold = 12 }: Timing, options: RenderOptions,
  rasterize: (svg: string) => Pixels | Promise<Pixels>,
  { onProgress = () => {}, lookahead = 1 }: {
    onProgress?: (fraction: number) => void;
    /** Frames requested at once, for rasterizers that work in parallel. Never affects the output. */
    lookahead?: number;
  } = {},
): Promise<Uint8Array> {
  const last = Math.round(seconds * FPS);
  const frame = async (progress: number) => rasterize(renderSvg(series, theme, scale, progress, options));

  const final = await frame(1);
  const samples = [final.rgba];
  for (const progress of [0, 0.35, 0.7]) samples.push((await frame(progress)).rgba);
  const encoder = new GifEncoder(final.width, final.height, buildPalette(samples), {
    loop, comment: options.refreshed ? "CommitCity refreshed " + options.refreshed.at : "",
  });
  // Viewers that do not play GIFs show the first frame, so it is the finished city, not an empty street.
  encoder.add({ rgba: final.rgba, delay: 100 / FPS });

  const queue: Promise<Pixels>[] = [];
  let next = 0;
  for (let i = 0; i < last; i++) {
    while (next < last && queue.length < lookahead) {
      const pending = frame(next++ / last);
      pending.catch(() => {}); // reported when its turn comes
      queue.push(pending);
    }
    encoder.add({ rgba: (await queue.shift()!).rgba, delay: 100 / FPS });
    onProgress((i + 1) / last);
  }
  encoder.add({ rgba: final.rgba, delay: loop ? Math.round(hold * 100) : 300 });
  return encoder.finish();
}
