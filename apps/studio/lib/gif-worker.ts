import type { Series } from "../../../src/data.ts";
import { encodeAnimation, type Pixels } from "../../../src/frames.ts";
import type { Scale } from "../../../src/layout.ts";
import type { RenderOptions } from "../../../src/render.ts";
import { themes, type ThemeName } from "../../../src/themes.ts";
import type { RasterReply, RasterRequest } from "./raster-worker.ts";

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

/** Spreads frames over several workers. Each frame is about 5 MB, so the number stays small. */
function rasterPool(size: number, setup: { wasm: ArrayBuffer; fonts: Uint8Array[]; family: string }) {
  const waiting = new Map<number, PromiseWithResolvers<Pixels>>();
  const workers = Array.from({ length: size }, () => {
    const worker = new Worker(new URL("./raster-worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<RasterReply>) => {
      const frame = waiting.get(data.id)!;
      waiting.delete(data.id);
      if ("error" in data) frame.reject(new Error(data.error)); else frame.resolve(data);
    };
    worker.onerror = () => { for (const frame of waiting.values()) frame.reject(new Error("A frame could not be drawn.")); };
    worker.postMessage({ setup } satisfies RasterRequest);
    return worker;
  });
  let next = 0;
  return (svg: string) => {
    const id = next++, frame = Promise.withResolvers<Pixels>();
    waiting.set(id, frame);
    workers[id % size]!.postMessage({ id, svg } satisfies RasterRequest);
    return frame.promise;
  };
}

self.onmessage = async ({ data }: MessageEvent<GifJob>) => {
  try {
    const { family, files } = themes[data.theme];
    const [wasm, ...fonts] = await Promise.all([download(WASM), ...files.map((file) => download(FONTS[file]!))]);
    // One core is left for the page and one encodes.
    const size = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 2));
    const gif = await encodeAnimation(
      data.series, data.theme, data.scale, { seconds: data.seconds }, data.options,
      rasterPool(size, { wasm: wasm!.buffer as ArrayBuffer, fonts, family }),
      { onProgress: (progress) => post({ progress }), lookahead: size * 2 },
    ) as Uint8Array<ArrayBuffer>;
    // The page terminates this worker, and its helpers with it, once the result arrives.
    post({ gif }, [gif.buffer]);
  } catch (error) {
    post({ error: error instanceof Error ? error.message : "The animation could not be created." });
  }
};
