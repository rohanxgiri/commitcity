import type { Series } from "./data.ts";

/**
 * Compares new data with the previously published SVG, whose description lists every day.
 *
 * GitHub's own total cannot reveal commits the token is unable to see: a token with no visibility
 * reports zero and itemises zero. If days that had commits all turn to zero at once, lost access
 * is far likelier than lost commits.
 */
export function lostAllHistory(previousSvg: string, series: Series): boolean {
  const heading = /<title[^>]*>CommitCity — ([^<]*?) — /.exec(previousSvg)?.[1];
  const description = /<desc[^>]*>([^<]*)<\/desc>/.exec(previousSvg)?.[1] ?? "";
  const sameSettings = heading?.toLowerCase() === series.username.toLowerCase()
    && description.startsWith(`GitHub commits (${series.note}).`);
  if (series.source !== "github" || !sameSettings) return false;
  const now = new Map(series.days.map((d) => [d.date, d.commits]));
  let before = 0, after = 0;
  for (const [, date, count] of description.matchAll(/(\d{4}-\d{2}-\d{2}): (\d+)/g)) {
    if (now.has(date!)) { before += Number(count); after += now.get(date!)!; }
  }
  return before > 0 && after === 0;
}
