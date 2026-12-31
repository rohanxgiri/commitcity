import { initWasm, Resvg } from "@resvg/resvg-wasm";
import type { Series } from "../../../src/data.ts";
import { encodeAnimation, rasterizeWith } from "../../../src/frames.ts";
import type { Scale } from "../../../src/layout.ts";
import type { RenderOptions } from "../../../src/render.ts";
import { themes, type ThemeName } from "../../../src/themes.ts";

export type GifJob = { series: Series; theme: ThemeName; scale: Scale; seconds: number; options: RenderOptions };
export type GifMessage = { progress: number } | { gif: Uint8Array<ArrayBuffer> } | { error: string };

// Written out one by one because the bundler only finds literal paths.
const FONTS: Record<string, URL> = {
  "Inter-400.ttf": new URL("../../../fonts/Inter-400.ttf", import.meta.url),
  "Inter-600.ttf": new URL("../../../fonts/Inter-600.ttf", import.meta.url),
  "JetBrainsMono-400.ttf": new URL("../../../fonts/JetBrainsMono-400.ttf", import.meta.url),
  "JetBrainsMono-700.ttf": new URL("../../../fonts/JetBrainsMono-700.ttf", import.meta.url),
  "Gelasio-400.ttf": new URL("../../../fonts/Gelasio-400.ttf", import.meta.url),
  "Gelasio-600.ttf": new URL("../../../fonts/Gelasio-600.ttf", import.meta.url),
};
const WASM = new URL("../node_modules/@resvg/resvg-wasm/index_bg.wasm", import.meta.url);

async function download(url: URL): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("A file needed for the animation could not be loaded.");
  return new Uint8Array(await response.arrayBuffer());
}

const post = (message: GifMessage, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(message, transfer);

self.onmessage = async ({ data }: MessageEvent<GifJob>) => {
  try {
    const { family, files } = themes[data.theme];
    const [fonts] = await Promise.all([
      Promise.all(files.map((file) => download(FONTS[file]!))),
      download(WASM).then((bytes) => initWasm(bytes)),
    ]);
    const gif = await encodeAnimation(
      data.series, data.theme, data.scale, data.seconds, data.options,
      (svg) => rasterizeWith(Resvg, svg, fonts, family), (progress) => post({ progress }),
    ) as Uint8Array<ArrayBuffer>;
    post({ gif }, [gif.buffer]);
  } catch (error) {
    post({ error: error instanceof Error ? error.message : "The animation could not be created." });
  }
};
