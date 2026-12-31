import { initWasm, Resvg } from "@resvg/resvg-wasm";
import { rasterizeWith } from "../../../src/frames.ts";

/** Draws single frames for gif-worker.ts, which runs several of these side by side. */
export type RasterRequest = { setup: { wasm: ArrayBuffer; fonts: Uint8Array[]; family: string } } | { id: number; svg: string };
export type RasterReply = { id: number; width: number; height: number; rgba: Uint8Array<ArrayBuffer> } | { id: number; error: string };

const port = self as unknown as Worker;
let ready: Promise<unknown>, fonts: Uint8Array[], family: string;

self.onmessage = async ({ data }: MessageEvent<RasterRequest>) => {
  if ("setup" in data) {
    ({ fonts, family } = data.setup);
    ready = initWasm(data.setup.wasm);
    ready.catch(() => {}); // reported by the first frame
    return;
  }
  try {
    await ready;
    const { width, height, rgba } = rasterizeWith(Resvg, data.svg, fonts, family);
    const own = new Uint8Array(rgba); // the original may be a view of WebAssembly memory
    port.postMessage({ id: data.id, width, height, rgba: own } satisfies RasterReply, [own.buffer]);
  } catch (error) {
    port.postMessage({ id: data.id, error: error instanceof Error ? error.message : "A frame could not be drawn." } satisfies RasterReply);
  }
};
