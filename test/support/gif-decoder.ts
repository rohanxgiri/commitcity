import assert from "node:assert/strict";

/** An independent decoder that composites frames the way a browser does. */
export function decode(gif: Uint8Array) {
  assert.equal(Buffer.from(gif.slice(0, 6)).toString(), "GIF89a");
  const u16 = (at: number) => gif[at]! | (gif[at + 1]! << 8);
  const width = u16(6), height = u16(8), palette = gif.slice(13, 13 + 768);
  const canvas = new Uint8Array(width * height * 4), delays: number[] = [];
  let at = 13 + 768, loops = false, clear = -1, first: Uint8Array | null = null;
  while (gif[at] !== 0x3b) {
    if (gif[at] === 0x21) {
      if (gif[at + 1] === 0xff) loops = true;
      if (gif[at + 1] === 0xf9) { delays.push(u16(at + 4)); clear = gif[at + 3]! & 1 ? gif[at + 6]! : -1; }
      at += 2;
      while (gif[at]) at += gif[at]! + 1;
      at++;
      continue;
    }
    assert.equal(gif[at], 0x2c);
    const [x, y, w, h] = [u16(at + 1), u16(at + 3), u16(at + 5), u16(at + 7)];
    assert.ok(x + w <= width && y + h <= height);
    at += 11;
    const data: number[] = [];
    while (gif[at]) { for (let i = 1; i <= gif[at]!; i++) data.push(gif[at + i]!); at += gif[at]! + 1; }
    at++;
    const pixels: number[] = [];
    let table: number[][] = [], size = 9, buffer = 0, bits = 0, previous: number[] | null = null, ended = false;
    const reset = () => { table = Array.from({ length: 258 }, (_, i) => [i]); size = 9; previous = null; };
    reset();
    for (const byte of data) {
      buffer |= byte << bits; bits += 8;
      while (bits >= size && !ended) {
        const code = buffer & ((1 << size) - 1);
        buffer >>>= size; bits -= size;
        if (code === 256) { reset(); continue; }
        if (code === 257) { ended = true; break; }
        const entry: number[] = table[code] ?? [...previous!, previous![0]!];
        for (const p of entry) pixels.push(p);
        if (previous && table.length < 4096) table.push([...previous, entry[0]!]);
        if (table.length === 1 << size && size < 12) size++;
        previous = entry;
      }
    }
    assert.ok(ended, "image data has an end marker");
    assert.equal(pixels.length, w * h);
    pixels.forEach((p, i) => {
      if (p === clear) return;
      const to = ((y + Math.floor(i / w)) * width + x + i % w) * 4;
      canvas.set([palette[p * 3]!, palette[p * 3 + 1]!, palette[p * 3 + 2]!, 255], to);
    });
    first ??= canvas.slice();
  }
  return { width, height, canvas, first: first!, delays, loops };
}
