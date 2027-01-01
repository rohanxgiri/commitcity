/**
 * A small GIF89a encoder for flat vector artwork.
 *
 * One global palette, no dithering, and each frame stores only the rectangle that changed.
 * Output is byte-for-byte reproducible, which is what lets the workflow skip empty commits.
 */

export type Frame = { rgba: Uint8Array; delay: number };

const TRANSPARENT = 255;
const EXACT_COLORS = 48;

/** Plain typed arrays instead of Buffer, so the encoder also runs in browsers. */
function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

const key = (rgba: Uint8Array, i: number) => (rgba[i]! << 16) | (rgba[i + 1]! << 8) | rgba[i + 2]!;

/** Up to 255 colors: the most common ones exactly, the rest (antialiasing) by median cut. */
export function buildPalette(samples: Uint8Array[]): number[] {
  const histogram = new Map<number, number>();
  for (const rgba of samples) {
    for (let i = 0; i < rgba.length; i += 4) {
      if (rgba[i + 3]! >= 128) { const k = key(rgba, i); histogram.set(k, (histogram.get(k) ?? 0) + 1); }
    }
  }
  const colors = [...histogram].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  if (colors.length <= TRANSPARENT) return colors.map(([c]) => c);

  const exact = colors.slice(0, EXACT_COLORS).map(([c]) => c);
  const boxes: [number, number][][] = [colors.slice(EXACT_COLORS)];
  const channel = (c: number, shift: number) => (c >> shift) & 255;
  const widest = (box: [number, number][]) => {
    let best = { range: -1, shift: 0 };
    for (const shift of [16, 8, 0]) {
      let lo = 255, hi = 0;
      for (const [c] of box) { const v = channel(c, shift); if (v < lo) lo = v; if (v > hi) hi = v; }
      if (hi - lo > best.range) best = { range: hi - lo, shift };
    }
    return best;
  };
  while (exact.length + boxes.length < TRANSPARENT) {
    let index = -1, score = 0, shift = 0;
    boxes.forEach((box, i) => {
      const w = widest(box);
      if (box.length > 1 && w.range * Math.sqrt(box.length) > score) { score = w.range * Math.sqrt(box.length); index = i; shift = w.shift; }
    });
    if (index < 0) break;
    const box = boxes[index]!.sort((a, b) => channel(a[0], shift) - channel(b[0], shift) || a[0] - b[0]);
    boxes.splice(index, 1, box.slice(0, box.length >> 1), box.slice(box.length >> 1));
  }
  const average = (box: [number, number][]) => {
    let n = 0; const sum = [0, 0, 0];
    for (const [c, weight] of box) { n += weight; [16, 8, 0].forEach((s, i) => { sum[i]! += channel(c, s) * weight; }); }
    return (Math.round(sum[0]! / n) << 16) | (Math.round(sum[1]! / n) << 8) | Math.round(sum[2]! / n);
  };
  return [...exact, ...boxes.map(average)];
}

/** GIF's variable-width LZW, packed into length-prefixed sub-blocks. */
function lzw(pixels: Uint8Array): Uint8Array {
  const CLEAR = 256, END = 257;
  const bytes: number[] = [];
  let buffer = 0, bits = 0, size = 9, next = END + 1;
  let table = new Map<number, number>();
  const emit = (code: number) => {
    buffer |= code << bits; bits += size;
    while (bits >= 8) { bytes.push(buffer & 255); buffer >>>= 8; bits -= 8; }
  };
  emit(CLEAR);
  let prefix = pixels[0]!;
  for (let i = 1; i < pixels.length; i++) {
    const k = (prefix << 8) | pixels[i]!;
    const found = table.get(k);
    if (found !== undefined) { prefix = found; continue; }
    emit(prefix);
    if (next < 4096) {
      if (next === 1 << size) size++;
      table.set(k, next++);
    } else {
      emit(CLEAR); table = new Map(); next = END + 1; size = 9;
    }
    prefix = pixels[i]!;
  }
  emit(prefix);
  // The decoder adds one more entry after the last code, which can widen the end marker.
  if (next === 1 << size && size < 12) size++;
  emit(END);
  if (bits > 0) bytes.push(buffer & 255);
  const out = [8];
  for (let i = 0; i < bytes.length; i += 255) out.push(Math.min(255, bytes.length - i), ...bytes.slice(i, i + 255));
  out.push(0);
  return Uint8Array.from(out);
}

/** Streams frames into a GIF that plays once, or for ever with `loop`. */
export class GifEncoder {
  private readonly width: number;
  private readonly height: number;
  private readonly palette: number[];
  private readonly cache = new Map<number, number>();
  private readonly chunks: Uint8Array[] = [];
  private canvas: Uint8Array | null = null;
  private pending: { body: Uint8Array; delay: number } | null = null;

  constructor(width: number, height: number, palette: number[], { loop = false, comment = "" } = {}) {
    this.width = width; this.height = height; this.palette = palette;
    const header = [...new TextEncoder().encode("GIF89a"), width & 255, width >> 8, height & 255, height >> 8, 0xf7, 0, 0];
    for (let i = 0; i < 256; i++) { const c = palette[i] ?? 0; header.push(c >> 16, (c >> 8) & 255, c & 255); }
    this.chunks.push(Uint8Array.from(header));
    const ascii = (value: string) => [value.length, ...new TextEncoder().encode(value)];
    // The NETSCAPE2.0 extension with a count of 0, which means "repeat without end".
    if (loop) this.chunks.push(Uint8Array.from([0x21, 0xff, ...ascii("NETSCAPE2.0"), 3, 1, 0, 0, 0]));
    if (comment) this.chunks.push(Uint8Array.from([0x21, 0xfe, ...ascii(comment), 0]));
  }

  private nearest(color: number): number {
    let index = this.cache.get(color);
    if (index !== undefined) return index;
    let best = Infinity; index = 0;
    for (let i = 0; i < this.palette.length; i++) {
      const p = this.palette[i]!;
      const dr = (p >> 16) - (color >> 16), dg = ((p >> 8) & 255) - ((color >> 8) & 255), db = (p & 255) - (color & 255);
      const d = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
      if (d < best) { best = d; index = i; }
    }
    this.cache.set(color, index);
    return index;
  }

  add({ rgba, delay }: Frame): void {
    const { width: W, height: H } = this;
    const indexed = new Uint8Array(W * H);
    // Flat artwork is mostly runs of one color, so remembering the last one skips most lookups.
    let lastKey = -1, lastIndex = 0;
    for (let i = 0; i < indexed.length; i++) {
      if (rgba[i * 4 + 3]! < 128) { indexed[i] = TRANSPARENT; continue; }
      const k = key(rgba, i * 4);
      if (k !== lastKey) { lastKey = k; lastIndex = this.nearest(k); }
      indexed[i] = lastIndex;
    }

    let x0 = 0, y0 = 0, x1 = W - 1, y1 = H - 1;
    const previous = this.canvas;
    if (previous) {
      x0 = W; y0 = H; x1 = -1; y1 = -1;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (indexed[y * W + x] !== previous[y * W + x]) {
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
      if (x1 < 0) { this.pending!.delay += delay; return; } // identical frame: hold the last one
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1, pixels = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const at = (y + y0) * W + x + x0;
      pixels[y * w + x] = previous && indexed[at] === previous[at] ? TRANSPARENT : indexed[at]!;
    }
    this.flush();
    this.pending = {
      delay,
      body: concat([
        Uint8Array.of(TRANSPARENT, 0, 0x2c, x0 & 255, x0 >> 8, y0 & 255, y0 >> 8, w & 255, w >> 8, h & 255, h >> 8, 0),
        lzw(pixels),
      ]),
    };
    this.canvas = indexed;
  }

  private flush(): void {
    if (!this.pending) return;
    const { body, delay } = this.pending;
    // Disposal 1 keeps the canvas, so unchanged pixels can stay transparent.
    this.chunks.push(Uint8Array.from([0x21, 0xf9, 4, 0x05, delay & 255, delay >> 8]), body);
    this.pending = null;
  }

  finish(): Uint8Array {
    this.flush();
    return concat([...this.chunks, Uint8Array.of(0x3b)]);
  }
}
