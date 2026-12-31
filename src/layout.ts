import { metrics, type Day } from "./data.ts";

export type Scale = "sqrt" | "linear";

export const WIDTH = 900;
/** Narrow drawing for phone screens, where a 900-unit image would shrink its labels beyond reading. */
export const COMPACT_WIDTH = 400;
const LEFT = 46, RIGHT = 24, HEADER = 74, COMPACT_HEADER = 92;
/** Longer ranges wrap into rows, so labels stay readable at GitHub's README column width. */
const DAYS_PER_ROW = 31;

export type Building = {
  date: string; commits: number; i: number; row: number;
  x: number; width: number; base: number; height: number; center: number;
};

/** Fraction of full height. Zero stays zero; the busiest day is always 1. */
export function scaledHeight(value: number, max: number, pixels: number, scale: Scale): number {
  const ratio = Math.min(1, Math.max(0, value / Math.max(1, max)));
  return pixels * (scale === "sqrt" ? Math.sqrt(ratio) : ratio);
}

/** Zero, the exact maximum, and round values between them that have room for a label. */
export function axisTicks(max: number, plotHeight: number, scale: Scale): number[] {
  if (max === 0) return [0];
  const ticks = [0, max];
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const candidates = [5, 2, 1, 0.5, 0.2, 0.1].map((f) => f * magnitude).filter((n) => Number.isInteger(n) && n < max);
  const at = (n: number) => scaledHeight(n, max, plotHeight, scale);
  for (const n of candidates) {
    if (ticks.length < 5 && ticks.every((other) => Math.abs(at(other) - at(n)) >= 24)) ticks.push(n);
  }
  return ticks.sort((a, b) => a - b);
}

export function layout(days: Day[], scale: Scale, options: { counts?: boolean; stats?: boolean; compact?: boolean } = {}) {
  const { counts = true, stats: showStats = true, compact = false } = options;
  const width = compact ? COMPACT_WIDTH : WIDTH, header = compact ? COMPACT_HEADER : HEADER;
  const stats = metrics(days);
  const max = Math.max(1, stats.max);
  const chartWidth = width - LEFT - RIGHT;
  const rowLimit = compact ? Math.floor(DAYS_PER_ROW * chartWidth / (WIDTH - LEFT - RIGHT)) : DAYS_PER_ROW;
  const rowCount = Math.ceil(days.length / rowLimit);
  const perRow = Math.ceil(days.length / rowCount);
  const plotHeight = rowCount === 1 ? 172 : 124;
  const labels = counts ? 36 : 22;
  const step = Math.min(60, chartWidth / perRow);
  const inset = (chartWidth - step * perRow) / 2;
  const buildingWidth = Math.round(Math.min(34, step * 0.8));
  const rows = Array.from({ length: rowCount }, (_, row) => ({
    row, base: header + plotHeight + row * (plotHeight + labels + 20),
  }));
  const buildings: Building[] = days.map((day, i) => {
    const row = Math.floor(i / perRow);
    const center = LEFT + inset + (i % perRow + 0.5) * step;
    return {
      ...day, i, row, center,
      x: Math.round(center - buildingWidth / 2), width: buildingWidth,
      base: rows[row]!.base, height: scaledHeight(day.commits, max, plotHeight, scale),
    };
  });
  const chartBottom = rows.at(-1)!.base + labels;
  return {
    width, height: chartBottom + (showStats ? 66 : 12), left: LEFT, right: RIGHT,
    plotHeight, max, step, stats, scale, rows, perRow, buildings, chartBottom, counts, showStats, compact,
  };
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const RISE_START = 0.06, RISE_TIME = 0.26, LIGHT_END = 0.97;

/** Start of building `index`'s construction on the 0–1 timeline: strictly left to right. */
function startOf(index: number, count: number): number {
  return RISE_START + (count <= 1 ? 0 : index / (count - 1) * 0.54);
}

/** How far a building has risen: 0 is below ground, 1 is its final height. */
export function constructionProgress(index: number, count: number, progress: number): number {
  const p = clamp((progress - startOf(index, count)) / RISE_TIME);
  return 1 - (1 - p) ** 3;
}

/** How many floors, as a fraction from the ground up, have their lights on. */
export function lightingProgress(index: number, count: number, progress: number): number {
  const start = startOf(index, count) + RISE_TIME * 0.55;
  const full = LIGHT_END - (startOf(count - 1, count) + RISE_TIME * 0.55);
  return clamp((progress - start) / full);
}

/** The street and chart draw first, before any building appears. */
export function groundProgress(progress: number): number {
  return clamp(progress / 0.1);
}
