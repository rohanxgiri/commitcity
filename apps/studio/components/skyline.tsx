"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Series } from "../../../src/data.ts";
import { layout, type Scale } from "../../../src/layout.ts";
import { renderSvg } from "../../../src/render.ts";
import type { ThemeName } from "../../../src/themes.ts";
import { formatDate } from "../lib/range.ts";
import { plural } from "../lib/series.ts";

type Props = {
  series: Series;
  theme: ThemeName;
  scale?: Scale;
  counts?: boolean;
  stats?: boolean;
  animate?: boolean;
  /** Construction time in seconds. */
  seconds?: number;
  /** Raise to replay the construction. A replay the visitor asked for also runs with reduced motion. */
  replay?: number;
};

/**
 * Replaces only what differs from the previous frame. Most buildings are unchanged between two
 * frames, and keeping their elements spares slow phones most of the layout and paint work.
 */
function patch(current: Element, next: Element): void {
  const before = [...current.childNodes], after = [...next.childNodes];
  after.forEach((node, i) => {
    const old = before[i];
    if (!old) current.append(node);
    else if (old.isEqualNode(node)) return;
    // Descend through the drawing group and the clipped rows of buildings, but not into buildings.
    else if (old instanceof SVGGElement && node instanceof SVGGElement && old.cloneNode(false).isEqualNode(node.cloneNode(false))
      && (node.hasAttribute("font-family") || node.hasAttribute("clip-path"))) patch(old, node);
    else old.replaceWith(node);
  });
  before.slice(after.length).forEach((node) => node.remove());
}

/**
 * The engine's own drawing, inlined. Frames come from the same renderSvg() that makes the GIFs.
 *
 * The initial markup holds the wide and the narrow drawing, and CSS shows the one that fits. Later
 * frames go straight into the visible one, because React has nothing to reconcile in them.
 */
export function Skyline({
  series, theme, scale = "sqrt", counts = true, stats = true, animate = false, seconds = 3, replay = 0,
}: Props) {
  const id = "s" + useId().replace(/\W/g, "");
  const box = useRef<HTMLDivElement>(null), wide = useRef<HTMLDivElement>(null), narrow = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState<boolean>();
  const [active, setActive] = useState<number>();

  const [first] = useState(() => [false, true].map((small) => ({
    __html: renderSvg(series, theme, scale, animate ? 0 : 1, {
      showCounts: counts, showStats: stats, compact: small, idPrefix: id + (small ? "n" : "w"),
    }),
  })));

  useEffect(() => {
    const element = box.current!;
    const measure = () => { if (element.clientWidth) setCompact(element.clientWidth < 620); };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Construction replays for new data, a new duration, or on request. Restyling is instant.
  const played = useRef<{ series: Series; seconds: number; animate: boolean; replay: number }>(undefined);
  useEffect(() => {
    if (compact === undefined) return;
    const target = (compact ? narrow : wide).current!;
    const paint = (progress: number) => {
      const markup = renderSvg(series, theme, scale, progress, {
        showCounts: counts, showStats: stats, compact, idPrefix: id + (compact ? "n" : "w"),
      });
      const template = document.createElement("template");
      template.innerHTML = markup.trimEnd();
      const current = target.firstElementChild, next = template.content.firstElementChild!;
      const same = current?.getAttribute("viewBox") === next.getAttribute("viewBox");
      if (current && same) patch(current, next); else target.replaceChildren(next);
    };
    const before = played.current;
    const requested = before !== undefined && before.replay !== replay;
    const changed = !before || before.series !== series || before.seconds !== seconds || before.animate !== animate;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const remember = () => { played.current = { series, seconds, animate, replay }; };
    if (!requested && !(changed && animate && !still)) { remember(); paint(1); return; }

    const start = performance.now();
    let frame = 0, last = -Infinity;
    const step = (time: number) => {
      const progress = Math.min(1, Math.max(0, (time - start) / (seconds * 1000)));
      // 30 frames a second look smooth here and halve the work on slow phones.
      if (progress === 1 || time - last >= 32) { last = time; paint(progress); }
      if (progress < 1) frame = requestAnimationFrame(step);
      else remember();
    };
    // Counts as played once it starts, so a restyle midway jumps to the finished city.
    paint(0);
    frame = requestAnimationFrame((time) => { remember(); step(time); });
    return () => cancelAnimationFrame(frame);
  }, [series, theme, scale, counts, stats, animate, seconds, replay, compact, id]);

  const plan = useMemo(() => layout(series.days, scale, { counts, stats, compact }), [series, scale, counts, stats, compact]);
  const building = active === undefined ? undefined : plan.buildings[active];

  const pick = (event: PointerEvent) => {
    const area = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - area.left) / area.width * plan.width;
    const y = (event.clientY - area.top) / area.height * plan.height;
    const row = plan.rows.find(({ base }) => y >= base - plan.plotHeight - 8 && y <= base + (counts ? 36 : 22));
    const near = row && plan.buildings.find((b) => b.row === row.row && Math.abs(b.center - x) <= plan.step / 2);
    setActive(near?.i);
  };

  const count = plan.buildings.length;
  const move = (event: KeyboardEvent) => {
    const from = active ?? -1;
    const to = {
      ArrowRight: from + 1, ArrowUp: from + 1, ArrowLeft: from - 1, ArrowDown: from - 1,
      PageDown: from + 7, PageUp: from - 7, Home: 0, End: count - 1,
    }[event.key];
    if (event.key === "Escape") setActive(undefined);
    if (to === undefined) return;
    event.preventDefault();
    setActive(Math.min(count - 1, Math.max(0, to)));
  };

  const describe = (b: { date: string; commits: number }) => `${formatDate(b.date)}: ${plural(b.commits, "commit")}`;

  return (
    <div ref={box} className="skyline relative">
      <div ref={wide} className="wide" aria-hidden="true" suppressHydrationWarning dangerouslySetInnerHTML={first[0]!} />
      <div ref={narrow} className="narrow" aria-hidden="true" suppressHydrationWarning dangerouslySetInnerHTML={first[1]!} />
      {/* One tab stop for the whole city: arrow keys walk from day to day. */}
      <div
        role="slider" tabIndex={0} aria-label="Explore the city day by day"
        aria-valuemin={1} aria-valuemax={count} aria-valuenow={(active ?? count - 1) + 1}
        aria-valuetext={describe(plan.buildings[active ?? count - 1]!)}
        className="absolute inset-0 touch-pan-y rounded-[1%]"
        onPointerMove={(e) => { if (e.pointerType !== "touch") pick(e); }}
        onPointerDown={pick}
        onPointerLeave={(e) => { if (e.pointerType !== "touch") setActive(undefined); }}
        onFocus={(e) => { if (active === undefined && e.currentTarget.matches(":focus-visible")) setActive(count - 1); }}
        onBlur={() => setActive(undefined)}
        onKeyDown={move}
      >
        {building && (
          <>
            <span
              className="pointer-events-none absolute border-b-2 border-amber bg-amber/12"
              style={{
                left: `${(building.center - plan.step / 2) / plan.width * 100}%`, width: `${plan.step / plan.width * 100}%`,
                top: `${(building.base - plan.plotHeight) / plan.height * 100}%`, height: `${plan.plotHeight / plan.height * 100}%`,
              }}
            />
            <span
              data-testid="day-details"
              className="pointer-events-none absolute z-10 w-44 -translate-x-1/2 -translate-y-full rounded-[3px] border border-edge bg-panel px-3 py-2 text-center text-sm leading-snug"
              style={{
                left: `clamp(5.75rem, ${building.center / plan.width * 100}%, calc(100% - 5.75rem))`,
                top: `max(4rem, calc(${(building.base - Math.max(building.height, 14)) / plan.height * 100}% - 6px))`,
              }}
            >
              <strong className="block font-semibold">{plural(building.commits, "commit")}</strong>
              <span className="text-soft">{formatDate(building.date)}</span>
            </span>
          </>
        )}
      </div>
    </div>
  );
}
