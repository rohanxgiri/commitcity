"use client";

import { useEffect, useEffectEvent, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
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
  paused?: boolean;
  /** 2 builds twice as fast. */
  speed?: number;
  onFinished?: (finished: boolean) => void;
};

const FADE_MS = 280;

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
  paused = false, speed = 1, onFinished,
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

  // Construction waits until a good part of the city is on screen, and stops while it is not.
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry!.isIntersecting), { threshold: 0.25 });
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const progress = useRef(animate ? 0 : 1), generation = useRef(0);
  const [finished, setFinished] = useState(!animate);

  const paint = useEffectEvent((fade: boolean) => {
    const target = (compact ? narrow : wide).current!;
    const current = target.querySelector<SVGElement>(":scope > svg:not([data-leaving])");
    // Two drawings are in the page during a fade, so each needs ids of its own.
    if (fade) generation.current++;
    const template = document.createElement("template");
    template.innerHTML = renderSvg(series, theme, scale, progress.current, {
      showCounts: counts, showStats: stats, compact, idPrefix: id + (compact ? "n" : "w") + (generation.current || ""),
    }).trimEnd();
    const next = template.content.firstElementChild!;
    if (!current || !fade) {
      if (current?.getAttribute("viewBox") === next.getAttribute("viewBox")) patch(current!, next);
      else target.replaceChildren(next);
      return;
    }
    const before = target.offsetHeight;
    target.replaceChildren(next, current);
    current.setAttribute("data-leaving", "");
    current.animate({ opacity: [1, 0] }, { duration: FADE_MS, easing: "ease-out" }).finished.then(() => current.remove(), () => {});
    const after = target.offsetHeight;
    if (before !== after) target.animate({ height: [before + "px", after + "px"] }, { duration: FADE_MS, easing: "ease-out" });
  });

  // New data, a new duration or a request builds the city again. Anything else redraws it where it is.
  const drawn = useRef<{ series: Series; theme: ThemeName; compact: boolean; seconds: number; animate: boolean; replay: number }>(undefined);
  useEffect(() => {
    if (compact === undefined) return;
    const before = drawn.current;
    drawn.current = { series, theme, compact, seconds, animate, replay };
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const requested = before !== undefined && before.replay !== replay;
    const changed = !before || before.series !== series || before.seconds !== seconds || before.animate !== animate;
    if (requested || changed) progress.current = requested || (animate && !still) ? 0 : 1;
    setFinished(progress.current === 1);
    paint(!still && before?.compact === compact && (before.series !== series || before.theme !== theme));
  }, [series, theme, scale, counts, stats, animate, seconds, replay, compact]);

  useEffect(() => {
    if (finished || paused || !visible || compact === undefined) return;
    let last: number | undefined;
    const step = (time: number) => {
      last ??= time;
      // 30 frames a second look smooth here and halve the work on slow phones.
      if (time - last >= 32) {
        // A tab that was in the background continues where it stopped instead of jumping ahead.
        progress.current = Math.min(1, progress.current + Math.min(time - last, 250) * speed / (seconds * 1000));
        last = time;
        paint(false);
        if (progress.current === 1) { setFinished(true); return; }
      }
      frame = requestAnimationFrame(step);
    };
    let frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [finished, paused, visible, speed, seconds, compact]);

  useEffect(() => { onFinished?.(finished); }, [finished, onFinished]);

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
