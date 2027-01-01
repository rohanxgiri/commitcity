import { drawBuilding, r } from "./architecture.ts";
import type { Refreshed, Series } from "./data.ts";
import { axisTicks, constructionProgress, groundProgress, layout, lightingProgress, scaledHeight, type Scale } from "./layout.ts";
import { themes, type ThemeName } from "./themes.ts";

export type RenderOptions = {
  showCounts?: boolean; showStats?: boolean;
  /** Narrow layout for phone screens. */
  compact?: boolean;
  /** Keeps ids unique when several skylines are inlined in one page. */
  idPrefix?: string;
  /** Shown next to the totals, and kept in the file so the next run can tell whether anything changed. */
  refreshed?: Refreshed;
};

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESCAPES[c]!);
const text = (x: number, y: number, value: string | number, attrs = "") =>
  `<text x="${r(x)}" y="${r(y)}" ${attrs}>${esc(String(value))}</text>`;

function dateLabel(date: string, year = false): string {
  return new Date(date + "T00:00:00Z").toLocaleDateString("en-US", {
    month: "short", day: "numeric", timeZone: "UTC", ...(year ? { year: "numeric" } : {}),
  });
}

/** For example "Jan 2, 00:37 GMT+5:30". */
function refreshLabel({ at, timeZone }: Refreshed): string {
  const get = (options: Intl.DateTimeFormatOptions) => new Date(at).toLocaleString("en-US", { timeZone, ...options });
  const zone = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" })
    .formatToParts(new Date(at)).find((p) => p.type === "timeZoneName")!.value;
  return `${get({ month: "short", day: "numeric" })}, ${get({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" })} ${zone}`;
}

const SOURCES = { demo: "Demo data", file: "Local input", github: "GitHub commits" };

/** Renders one frame. `progress` runs from 0 (empty ground) to 1 (the finished city). */
export function renderSvg(
  series: Series, themeName: ThemeName, scale: Scale = "sqrt", progress = 1, options: RenderOptions = {},
): string {
  if (!series.days.length) throw new Error("At least one day is required.");
  const t = themes[themeName];
  if (!t) throw new Error("Unknown theme.");
  const l = layout(series.days, scale, { counts: options.showCounts, stats: options.showStats, compact: options.compact });
  const id = options.idPrefix ?? "";
  if (!/^[\w-]*$/.test(id)) throw new Error("Invalid id prefix.");
  const { width: W, height: H, left, plotHeight, stats, max } = l;
  const right = W - l.right, count = l.buildings.length;
  const from = series.days[0]!.date, to = series.days.at(-1)!.date;
  const period = from === to ? dateLabel(to, true) : `${dateLabel(from, from.slice(0, 4) !== to.slice(0, 4))} – ${dateLabel(to, true)}`;
  const source = SOURCES[series.source] + (series.note ? ` (${series.note})` : "");
  const scaleName = scale === "sqrt" ? "Square-root scale" : "Linear scale";
  const summary = `${source}. ${scaleName}. ${period}. ${stats.total} commits across ${stats.active} active days. `
    + series.days.map((d) => `${d.date}: ${d.commits}`).join("; ");
  const terminal = themeName === "terminal";
  // Highlighting only means something when the peak is rare.
  const peaks = series.days.filter((d) => d.commits === stats.max).length;
  const isPeak = (commits: number) => stats.max > 0 && commits === stats.max && peaks <= 3;

  let out = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img"${options.refreshed ? ` data-refreshed="${options.refreshed.at}"` : ""} aria-labelledby="${id}title ${id}desc">
<title id="${id}title">CommitCity — ${esc(series.username)} — ${t.label}</title>
<desc id="${id}desc">${esc(summary)}</desc>
<defs>${l.rows.map((row) => `<clipPath id="${id}row${row.row}"><rect x="0" y="${row.base - plotHeight - 2}" width="${W}" height="${plotHeight + 2}"/></clipPath>`).join("")}</defs>
<rect width="${W}" height="${H}" rx="9" fill="${t.bg}"/>
<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="8.5" fill="none" stroke="${t.border}"/>
<g font-family="${t.font}" fill="${t.text}">`;

  const titleAttrs = `font-family="${t.titleFont}" font-size="${themeName === "paper" ? 22 : 19}" font-weight="${t.titleWeight}" fill="${t.title}"`;
  out += terminal
    ? text(22, 33, "$", `font-size="19" fill="${t.muted}"`) + text(42, 33, "commit-city", titleAttrs)
    : text(22, 33, themeName === "paper" ? "Commit City" : "COMMIT CITY", titleAttrs + (themeName === "graphite" ? ' letter-spacing="1.2"' : ""));
  out += text(22, 51, `${source} / @${series.username}`, `font-size="11" fill="${t.muted}"`);
  const extent = `${count} ${count === 1 ? "DAY" : "DAYS"} · ${scaleName.toUpperCase()}`;
  if (l.compact) {
    out += text(22, 69, period, `font-size="12"`);
    out += text(W - 24, 69, extent, `font-size="10" text-anchor="end" fill="${t.muted}"`);
  } else {
    out += text(W - 24, 32, period, `font-size="12" text-anchor="end"`);
    out += text(W - 24, 51, extent, `font-size="10" text-anchor="end" fill="${t.muted}"`);
  }

  const ground = groundProgress(progress);
  const ticks = axisTicks(stats.max, plotHeight, scale);
  const every = l.step >= 40 ? 2 : 5;
  for (const row of l.rows) {
    const plots = l.buildings.filter((b) => b.row === row.row);
    for (const n of ticks) {
      if (n === 0) { out += text(left - 10, row.base + 3, 0, `font-size="10" text-anchor="end" fill="${t.muted}"`); continue; }
      const y = row.base - scaledHeight(n, max, plotHeight, scale);
      if (ground > 0) out += `<path d="M${left} ${r(y)}H${r(left + (right - left) * ground)}" stroke="${t.grid}" stroke-width="1" stroke-dasharray="${terminal ? "1 5" : "2 5"}"/>`;
      const label = String(n);
      out += text(left - 10, y + 3, label, `font-size="${label.length > 5 ? 7 : 10}" text-anchor="end" fill="${t.muted}"`);
    }

    out += `<g clip-path="url(#${id}row${row.row})">`;
    for (const b of plots) {
      const rise = constructionProgress(b.i, count, progress);
      if (rise === 0) continue;
      const drop = (1 - rise) * Math.max(b.height, 14);
      out += `<g${drop > 0 ? ` transform="translate(0 ${r(drop)})"` : ""}>`
        + drawBuilding(b, plotHeight, t, lightingProgress(b.i, count, progress), isPeak(b.commits)) + "</g>";
    }
    out += "</g>";

    if (ground > 0) {
      const end = left + (right - left) * ground;
      out += `<path d="M${left} ${row.base + 0.5}H${r(end)}" stroke="${t.outline}" stroke-width="1"/>`;
      if (terminal) out += `<path d="M${left} ${row.base + 3}H${r(end)}" stroke="${t.window}" stroke-width="1" stroke-dasharray="3 3"/>`;
      if (themeName === "paper") out += `<path d="M${left} ${row.base + 2.5}H${r(end)}" stroke="${t.shade}" stroke-width="1"/>`;
    }

    plots.forEach((b, i) => {
      const value = String(b.commits);
      // Shrink long counts to their own plot instead of abbreviating or overlapping them.
      const size = Math.min(11, (l.step - 2) / (value.length * 0.64));
      if (l.counts) {
        out += text(b.center, row.base + 17, value, `text-anchor="middle" font-size="${r(size)}" fill="${b.commits === 0 ? t.muted : isPeak(b.commits) ? t.lit : t.text}"${isPeak(b.commits) ? ` font-weight="${t.titleWeight}"` : ""}`);
      }
      const last = i === plots.length - 1;
      if (i % every === 0 ? last || (plots.length - 1 - i) * l.step >= 44 : last) {
        out += text(b.center, row.base + (l.counts ? 32 : 17), dateLabel(b.date), `text-anchor="middle" font-size="10" fill="${t.muted}"`);
      }
    });
  }

  if (l.showStats) {
    const y = l.chartBottom + 8;
    out += `<path d="M22 ${y}H${W - 22}" stroke="${t.border}" stroke-width="1"/>`;
    const items = [[stats.total, "COMMITS"], [`${stats.active}/${count}`, "ACTIVE DAYS"], [stats.max, "PEAK DAY"]] as const;
    items.forEach(([value, label], i) => {
      const x = 24 + (W - 48) / 3 * i;
      out += text(x, y + 27, value, `fill="${t.title}" font-family="${t.titleFont}" font-size="19" font-weight="${t.titleWeight}"`);
      out += text(x, y + 43, label, `fill="${t.muted}" font-size="10" letter-spacing=".6"`);
    });
    if (options.refreshed) out += text(W - 24, y + 43, `Updated ${refreshLabel(options.refreshed)}`, `font-size="10" text-anchor="end" fill="${t.muted}"`);
  }
  return out + "</g></svg>\n";
}
