import type { Building } from "./layout.ts";
import type { Theme } from "./themes.ts";

/**
 * Procedural buildings.
 *
 * The rule every design follows: the highest inked point of a building is exactly
 * `base - height`. Roofs, gables, setbacks and masts are carved out of that height and never
 * added on top, so architecture cannot change the value a building represents.
 */

export type BuildingType = "park" | "house" | "apartment" | "commercial" | "office" | "skyscraper";

type Plot = {
  x: number; w: number; base: number; top: number; h: number; seed: number;
  type: BuildingType; t: Theme; stroke: string; strokeWidth: number;
  /** Fraction of floors, from the ground up, whose lights are on. */
  light: number;
};

export const r = (n: number) => Number(n.toFixed(2));
const box = (x: number, y: number, w: number, h: number) => `M${r(x)} ${r(y)}h${r(w)}v${r(h)}h${r(-w)}z`;
const hline = (x: number, y: number, w: number) => `M${r(x)} ${r(y)}h${r(w)}`;
const vline = (x: number, y: number, h: number) => `M${r(x)} ${r(y)}v${r(h)}`;
const fill = (d: string, color: string, extra = "") => (d ? `<path d="${d}" fill="${color}"${extra}/>` : "");
const line = (d: string, color: string, width: number, extra = "") =>
  (d ? `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}"${extra}/>` : "");

/** FNV-1a with a final mix, so consecutive dates give unrelated designs. */
export function hash(text: string): number {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Height decides the class; the date only picks between classes that suit that height. */
export function classify(height: number, plotHeight: number, commits: number, seed: number): BuildingType {
  if (commits === 0) return "park";
  const share = height / plotHeight;
  if (share < 0.17) return "house";
  if (share < 0.27) return (["house", "commercial", "apartment"] as const)[seed % 3]!;
  if (share < 0.4) return (["apartment", "commercial"] as const)[seed % 2]!;
  if (share < 0.6) return (["apartment", "office", "commercial"] as const)[seed % 3]!;
  if (share < 0.8) return "office";
  return "skyscraper";
}

/** Splits windows into lit and unlit paths. Lights come on floor by floor. */
function windows(p: Plot, area: { x: number; w: number; top: number; bottom: number }, o: {
  cols: number; ww: number; wh: number; pitch: number; shape?: (x: number, y: number, w: number, h: number) => string;
}) {
  const shape = o.shape ?? box;
  const floors = Math.max(0, Math.floor((area.bottom - area.top) / o.pitch));
  const pitch = (area.bottom - area.top) / Math.max(1, floors); // spread leftover height evenly
  const gap = (area.w - o.cols * o.ww) / (o.cols + 1);
  let lit = "", unlit = "";
  for (let f = 0; f < floors; f++) {
    const y = area.bottom - (f + 1) * pitch + (pitch - o.wh) / 2;
    for (let c = 0; c < o.cols; c++) {
      const d = shape(area.x + gap + c * (o.ww + gap), y, o.ww, o.wh);
      const on = hash(`${p.seed}/${f}/${c}`) % 100 < 27 && (f + 1) / floors <= p.light;
      if (on) lit += d; else unlit += d;
    }
  }
  return { lit, unlit };
}

/* ------------------------------------------------------------------ Graphite: modern towers */

function graphite(p: Plot): string {
  const { x, w, base, top, h, seed, t, type } = p;
  const mass = (d: string) => `<path d="${d}" fill="${t.building}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}" stroke-linejoin="round"/>`;
  const glass = (g: { lit: string; unlit: string }) => fill(g.unlit, t.window) + fill(g.lit, t.lit);

  if (h < 9) return mass(box(x, top, w, h));

  if (type === "house") {
    const roof = Math.min(9, h * 0.42), eave = top + roof;
    const flat = seed % 3 === 0;
    const shell = flat
      ? `M${x} ${base}V${r(eave - 1)}L${x + w} ${r(top)}V${base}z`
      : `M${x + 1} ${base}V${r(eave)}L${r(x + w / 2)} ${r(top)}L${x + w - 1} ${r(eave)}V${base}z`;
    const room = base - eave;
    const wh = Math.min(5, room * 0.45), y = base - room * 0.72;
    const on = p.light > 0.5;
    return mass(shell)
      + fill(box(x + w * 0.2, y, w * 0.2, wh), on ? t.lit : t.window)
      + fill(box(x + w * 0.62, base - Math.min(8, room * 0.7), w * 0.16, Math.min(8, room * 0.7)), t.accent);
  }

  if (type === "commercial") {
    // Low retail block: tall glazed ground floor under a projecting canopy.
    const shop = Math.min(13, h * 0.4);
    const g = windows(p, { x, w, top: top + 5, bottom: base - shop - 2 }, { cols: 1, ww: w * 0.72, wh: 3, pitch: 8 });
    return mass(box(x, top, w, h)) + line(hline(x, top + 3, w), t.accent, 0.7) + glass(g)
      + fill(box(x + 3, base - shop + 3, w * 0.42, shop - 3), p.light > 0.3 ? t.lit : t.window, ' opacity=".85"')
      + fill(box(x + w - 6, base - shop + 3, 3, shop - 3), t.window)
      + line(hline(x - 1, base - shop, w + 2), p.stroke, 1.2);
  }

  if (type === "apartment") {
    const roof = seed % 4;
    const drop = roof === 0 ? 0 : Math.min(6, h * 0.12), body = top + drop;
    let out = "";
    if (roof === 1) out += mass(box(x + w * 0.58, top, w * 0.26, drop)); // stair head
    if (roof === 2) out += mass(box(x + w * 0.2, top, w * 0.36, drop)) + line(vline(x + w * 0.38, top + 1, drop - 1), t.accent, 0.6); // plant room
    if (roof === 3) out += line(`M${x + 2} ${r(top + 0.5)}H${x + w - 2}` + [0.12, 0.38, 0.62, 0.88].map((f) => vline(x + w * f, top, drop)).join(""), p.stroke, 0.7); // terrace
    const cols = w >= 28 ? 4 : 3;
    out += mass(box(x, body, w, base - body))
      + glass(windows(p, { x: x + 1, w: w - 2, top: body + 3, bottom: base - 3 }, { cols, ww: 3, wh: 4.5, pitch: 9 }));
    if (seed % 2) { // balconies
      let d = "";
      for (let y = base - 12.5; y > body + 8; y -= 18) d += hline(x + 2.5, y, w - 5);
      out += line(d, t.accent, 0.6);
    }
    return out;
  }

  if (type === "office") {
    const roof = seed % 3, crown = Math.min(9, h * 0.1);
    const body = roof === 0 ? top : top + crown;
    const shell = roof === 1
      ? `M${x} ${base}V${r(top + crown)}L${x + w} ${r(top)}V${base}z` // raked roof
      : box(x, body, w, base - body);
    let out = roof === 2 ? mass(box(x + w * 0.22, top, w * 0.56, crown)) : "";
    out += mass(shell);
    const area = { x: x + 1, w: w - 2, top: (roof === 1 ? top + crown : body) + 3, bottom: base - 9 };
    if ((seed >>> 3) % 2) { // ribbon glazing
      out += glass(windows(p, area, { cols: 1, ww: w - 7, wh: 2.6, pitch: 7 }));
    } else { // curtain wall behind vertical fins
      out += glass(windows(p, area, { cols: 4, ww: Math.max(2.4, (w - 10) / 4), wh: 5, pitch: 7.5 }));
    }
    return out + line(hline(x, base - 8, w), t.accent, 0.7)
      + fill(box(x + w / 2 - 3, base - 6, 6, 6), p.light > 0.2 ? t.lit : t.window, ' opacity=".8"');
  }

  // Skyscraper: tapering tiers, or a braced slab, each finished by a crown at the exact height.
  const design = seed % 3, crown = Math.min(14, h * 0.09);
  let out = "", glazed: { x: number; w: number; top: number; bottom: number }[];
  if (design === 0) {
    const tiers = [[0, 0.52], [w * 0.11, 0.8], [w * 0.24, 1]] as const;
    const roofs = tiers.map(([, share]) => base - (h - crown) * share);
    out += line(vline(x + w / 2, top, crown), p.stroke, 1.4);
    glazed = tiers.map(([inset], i) => ({
      x: x + inset, w: w - inset * 2, top: roofs[i]! + 3, bottom: i ? roofs[i - 1]! - 1 : base - 11,
    }));
    for (const i of [2, 1, 0]) out += mass(box(x + tiers[i]![0], roofs[i]!, w - tiers[i]![0] * 2, (i ? roofs[i - 1]! : base) - roofs[i]!));
  } else if (design === 1) {
    const s = top + crown;
    out += mass(`M${x} ${base}V${r(s)}L${r(x + w * 0.3)} ${r(top)}H${r(x + w * 0.7)}L${x + w} ${r(s)}V${base}z`);
    glazed = [{ x: x + 1, w: w - 2, top: s + 2, bottom: base - 11 }];
  } else {
    const s = top + crown * 0.55;
    out += mass(box(x + w * 0.14, top, w * 0.3, s - top)) + mass(box(x + w * 0.56, top + 2, w * 0.3, s - top - 2)) + mass(box(x, s, w, base - s));
    glazed = [{ x: x + 1, w: w - 2, top: s + 3, bottom: base - 11 }];
  }
  for (const area of glazed) {
    out += glass(windows(p, area, design === 1
      ? { cols: 1, ww: area.w - 5, wh: 2.6, pitch: 6.5 }
      : { cols: Math.max(2, Math.floor(area.w / 6)), ww: 2.8, wh: 4.4, pitch: 7.5 }));
  }
  if (design === 2) { // cross bracing
    let d = "";
    const area = glazed[0]!, bay = (area.bottom - area.top) / Math.max(1, Math.round((area.bottom - area.top) / 46));
    for (let y = area.top; y < area.bottom - 1; y += bay) d += `M${x} ${r(y)}L${x + w} ${r(y + bay)}M${x + w} ${r(y)}L${x} ${r(y + bay)}`;
    out += line(d, t.accent, 0.7);
  }
  return out + line(hline(x, base - 9, w), t.accent, 0.8)
    + fill(box(x + w / 2 - 4, base - 7, 8, 7), p.light > 0.2 ? t.lit : t.window, ' opacity=".8"');
}

/* ------------------------------------------------------------------ Terminal: character grids */

/** textLength pins the grid width, so a fallback monospace font cannot spill onto a neighbour. */
function glyphs(p: Plot, value: string, y: number, color: string, cell: number): string {
  const text = value.replace(/ /g, "\u00a0").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const width = value.length * cell;
  return `<text x="${r(p.x + (p.w - width) / 2)}" y="${r(y)}" textLength="${r(width)}" font-size="7.5" fill="${color}">${text}</text>`;
}

const FACADES: Record<Exclude<BuildingType, "park">, string[]> = {
  house: ["n", "u"], apartment: [":", "o", "'"], commercial: ["=", "$"], office: ["#", "=", "H"], skyscraper: ["#", "H", "%"],
};

function terminal(p: Plot): string {
  const { x, w, base, top, h, seed, t, type } = p;
  const chars = Math.max(5, Math.floor(w / 4.4)), cell = w / chars, inner = chars - 2;
  const rows = Math.max(1, Math.round(h / 8)), pitch = h / rows;
  const center = (s: string, n = inner) => {
    const left = Math.floor((n - s.length) / 2);
    return " ".repeat(Math.max(0, left)) + s + " ".repeat(Math.max(0, n - s.length - left));
  };
  // Upper floors of a tower step in by one character on each side.
  const setback = type === "skyscraper" ? Math.max(3, Math.round(rows * 0.3)) : 0;
  const pointed = type === "house" && rows >= 2;
  const capWidth = pointed ? cell : setback ? w - cell * 2 : w;
  const shoulder = top + setback * pitch;
  const silhouette = setback
    ? box(x + cell, top, w - cell * 2, shoulder - top) + box(x, shoulder, w, base - shoulder)
    : pointed ? `M${x} ${base}V${r(top + pitch)}L${r(x + w / 2)} ${r(top)}L${x + w} ${r(top + pitch)}V${base}z` : box(x, top, w, h);
  let out = fill(silhouette, t.building) + line(hline(x + (w - capWidth) / 2, top + 0.5, capWidth), p.stroke, 1);
  if (h < 6) return out;

  const face = FACADES[type as keyof typeof FACADES][seed % FACADES[type as keyof typeof FACADES].length]!;
  for (let row = 0; row < rows; row++) {
    const y = base - row * pitch - (pitch - 5.4) / 2; // caps are about 5.4px tall at 7.5px
    const narrow = setback > 0 && row >= rows - setback;
    const n = narrow ? inner - 2 : inner;
    let text: string, color = t.window;
    if (row === 0 && rows > 1) {
      text = "|" + center(type === "commercial" ? "[_]" : "[]") + "|";
      color = t.outline;
    } else if (row === rows - 1 && rows > 1) {
      text = pointed ? "/" + " ".repeat(n) + "\\"
        : narrow ? "/" + "^".repeat(n) + "\\"
        : [".", "+", "["][seed % 3]! + ["-", "=", "_"][(seed >>> 2) % 3]!.repeat(n) + [".", "+", "]"][seed % 3]!;
      color = p.stroke;
    } else if (setback && row === rows - setback - 1) {
      text = "/" + "-".repeat(n) + "\\";
      color = p.stroke;
    } else {
      let cells = "";
      for (let c = 0; c < n; c++) cells += type === "office" || type === "commercial" || (c + (type === "apartment" ? 0 : row)) % 2 === 0 ? face : " ";
      text = "|" + cells + "|";
      if (hash(`${seed}/${row}`) % 100 < 27 && (row + 1) / rows <= p.light) color = t.lit;
    }
    out += glyphs(p, text, y, color, cell);
  }
  return out;
}

/* ------------------------------------------------------------------ Paper: drafted, classical */

const arched = (x: number, y: number, w: number, h: number) =>
  `M${r(x)} ${r(y + h)}V${r(y + w / 2)}a${r(w / 2)} ${r(w / 2)} 0 0 1 ${r(w)} 0V${r(y + h)}z`;

function paper(p: Plot): string {
  const { x, w, base, top, h, seed, t, type } = p;
  const mass = (d: string, color = t.building) => `<path d="${d}" fill="${color}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}" stroke-linejoin="round"/>`;
  // Shaded side elevation: fine vertical hatching, as in a pen drawing.
  const hatch = (from: number, to: number, right = x + w) =>
    line([2, 4, 6].map((o) => vline(right - o, from + 1.5, Math.max(0, to - from - 2))).join(""), t.shade, 0.6);
  const sash = (g: { lit: string; unlit: string }) => line(g.unlit, t.window, 0.7) + fill(g.lit, t.lit);

  if (h < 9) return mass(box(x, top, w, h));

  if (type === "house") {
    const roof = Math.min(11, h * 0.48), eave = top + roof, room = base - eave;
    const hip = seed % 2 === 0;
    const cap = hip
      ? `M${x} ${r(eave)}L${r(x + w * 0.25)} ${r(top)}H${r(x + w * 0.75)}L${x + w} ${r(eave)}z`
      : `M${x} ${r(eave)}L${r(x + w / 2)} ${r(top)}L${x + w} ${r(eave)}z`;
    const door = Math.min(8, room * 0.75);
    return mass(box(x + 2, eave, w - 4, room)) + hatch(eave, base, x + w - 2) + mass(cap, seed % 3 ? t.accent : t.shade)
      + line(box(x + 5, base - room * 0.75, 4, Math.min(5, room * 0.45)), t.window, 0.7)
      + fill(box(x + w * 0.5, base - door, 4, door), p.light > 0.5 ? t.lit : t.outline);
  }

  const crown = Math.min(type === "skyscraper" ? 20 : 9, h * 0.16), body = top + crown;
  let out = "";

  if (type === "skyscraper") {
    // Art-deco ziggurat: three stone tiers, continuous pilasters, a needle at the exact height.
    const usable = base - body, tiers = [[0, 0.58], [w * 0.13, 0.84], [w * 0.27, 1]] as const;
    out += line(vline(x + w / 2, top, crown * 0.6), p.stroke, 1.1)
      + (seed % 2
        ? mass(`M${r(x + w * 0.34)} ${r(body)}L${r(x + w / 2)} ${r(top + crown * 0.4)}L${r(x + w * 0.66)} ${r(body)}z`, t.accent)
        : mass(`M${r(x + w * 0.33)} ${r(body)}a${r(w * 0.17)} ${r(crown * 0.6)} 0 0 1 ${r(w * 0.34)} 0z`, t.accent));
    const roofs = tiers.map(([, share]) => base - usable * share);
    for (const i of [2, 1, 0]) {
      const inset = tiers[i]![0], from = roofs[i]!, to = i ? roofs[i - 1]! : base;
      const tx = x + inset, tw = w - inset * 2;
      out += mass(box(tx, from, tw, to - from)) + hatch(from, to, tx + tw);
      out += sash(windows(p, { x: tx, w: tw - 6, top: from + 3, bottom: i ? to - 1 : to - 14 }, { cols: i === 2 ? 1 : 2, ww: 2.6, wh: 5.5, pitch: 9 }));
    }
    return out + line(hline(x, base - 13, w), p.stroke, 0.7) + fill(arched(x + w / 2 - 3.5, base - 10, 7, 10), p.light > 0.2 ? t.lit : t.outline);
  }

  if (type === "commercial") {
    // Shopfront with a stepped gable and a striped awning.
    const mid = x + w / 2;
    out += mass(`M${x} ${base}V${r(body)}H${r(x + w * 0.18)}V${r(top + crown / 2)}H${r(x + w * 0.34)}V${r(top)}H${r(x + w * 0.66)}V${r(top + crown / 2)}H${r(x + w * 0.82)}V${r(body)}H${x + w}V${base}z`);
    const shop = Math.min(15, h * 0.42), sign = base - shop;
    out += hatch(body, sign) + sash(windows(p, { x, w: w - 6, top: body, bottom: sign - 1 }, { cols: 2, ww: 4, wh: 6, pitch: 10 }));
    const flap = shop * 0.34, stripe = (w + 2) / 6;
    for (let i = 0; i < 6; i++) out += fill(box(x - 1 + i * stripe, sign, stripe, flap), i % 2 ? t.building : t.accent);
    return out + line(box(x - 1, sign, w + 2, flap), p.stroke, 0.7)
      + line(box(x + 3, sign + flap + 2, w * 0.4, Math.max(1, shop - flap - 4)), t.window, 0.7)
      + fill(box(mid + 3, sign + flap + 1, 4, shop - flap - 1), t.outline);
  }

  if (type === "apartment") {
    // Mansard roof, or a cornice with chimneys, over tall sash windows.
    if (seed % 2) {
      out += mass(`M${x} ${r(body)}L${r(x + 3.5)} ${r(top)}H${r(x + w - 3.5)}L${x + w} ${r(body)}z`, t.accent);
    } else {
      out += mass(box(x + 3, top, 4, crown)) + mass(box(x + w - 7, top + crown * 0.3, 4, crown * 0.7));
    }
    out += mass(box(x, body, w, base - body)) + hatch(body, base) + line(hline(x - 1, body, w + 2), p.stroke, 1.4);
    out += sash(windows(p, { x, w: w - 6, top: body + 2, bottom: base - 11 }, { cols: w >= 28 ? 3 : 2, ww: 3.4, wh: 6, pitch: 10.5 }));
    return out + fill(box(x + w / 2 - 4, base - 9, 5, 9), t.accent);
  }

  // Office: pedimented or domed civic building with arched windows and string courses.
  const roofs = [
    `M${x} ${r(body)}L${r(x + w / 2)} ${r(top)}L${x + w} ${r(body)}z`,
    `M${r(x + w * 0.16)} ${r(body)}a${r(w * 0.34)} ${r(crown)} 0 0 1 ${r(w * 0.68)} 0z`,
    box(x + w * 0.15, top, w * 0.7, crown),
  ];
  out += mass(roofs[seed % 3]!, seed % 3 === 1 ? t.accent : t.building) + mass(box(x, body, w, base - body)) + hatch(body, base);
  out += line(hline(x - 1, body, w + 2), p.stroke, 1.5) + line(hline(x, body + 3, w) + hline(x, base - 13, w), p.stroke, 0.6);
  out += sash(windows(p, { x, w: w - 6, top: body + 4, bottom: base - 14 }, { cols: 2, ww: 4, wh: 8, pitch: 12.5, shape: arched }));
  return out + line([4, 8].map((o) => vline(x + o, base - 12, 12) + vline(x + w - o, base - 12, 12)).join(""), t.window, 0.7)
    + fill(arched(x + w / 2 - 2.5, base - 9, 5, 9), p.light > 0.2 ? t.lit : t.outline);
}

/* ------------------------------------------------------------------ Zero-commit plots */

/** Parks stay below 13px in every theme, so they never read as a building with commits. */
function park(b: Building, t: Theme, seed: number): string {
  const { base, center: c } = b;
  if (t.name === "terminal") {
    const [crown, trunk] = [["^", "|"], ["*", "|"], ["%", "Y"]][seed % 3]!;
    return `<text x="${r(c)}" y="${base - 5.5}" text-anchor="middle" font-size="8" fill="${t.park}">${crown}</text>`
      + `<text x="${r(c)}" y="${base - 0.5}" text-anchor="middle" font-size="6" fill="${t.window}">${trunk}</text>`;
  }
  const tree = (x: number, size: number, round: boolean) => line(vline(x, base - size * 0.5, size * 0.5), t.park, 0.9)
    + (round
      ? `<circle cx="${r(x)}" cy="${r(base - size * 0.68)}" r="${r(size * 0.3)}" fill="${t.building}" stroke="${t.park}" stroke-width=".9"/>`
      : `<path d="M${r(x)} ${r(base - size)}l${r(size * 0.28)} ${r(size * 0.72)}h${r(-size * 0.56)}z" fill="${t.building}" stroke="${t.park}" stroke-width=".9" stroke-linejoin="round"/>`);
  if (seed % 3 === 0) return tree(c - 4, 12, t.name === "paper") + tree(c + 5, 9, true);
  if (seed % 3 === 1) return tree(c, 12, true) + line(hline(c + 5, base - 3, 5) + vline(c + 6, base - 3, 3) + vline(c + 9, base - 3, 3), t.accent, 0.8); // bench
  return tree(c - 5, 9, false) + tree(c + 3, 12, false);
}

const STYLES = { graphite, terminal, paper };

export function drawBuilding(b: Building, plotHeight: number, t: Theme, light: number, peak: boolean): string {
  const seed = hash(b.date), type = classify(b.height, plotHeight, b.commits, seed);
  if (type === "park") return park(b, t, seed);
  return STYLES[t.name]({
    x: b.x, w: b.width, base: b.base, top: b.base - b.height, h: b.height, seed: seed >>> 4, type, t, light,
    stroke: peak ? t.lit : t.outline, strokeWidth: peak ? 1.3 : 0.85,
  });
}
