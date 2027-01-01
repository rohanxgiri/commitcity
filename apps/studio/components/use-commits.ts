"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Series } from "../../../src/data.ts";
import { isApiErrorCode, type ApiErrorCode } from "../lib/errors.ts";
import { demoFor, seriesFromResponse } from "../lib/series.ts";

export type CommitState =
  | { status: "ready"; series: Series }
  | { status: "loading"; previous?: Series }
  | { status: "error"; error: ApiErrorCode };

const DEBOUNCE_MS = 300;
/** Matches how long the server keeps recent answers, so asking sooner would change nothing. */
const FRESH_MS = 600_000;

/**
 * Loads one person's days. Changing the request cancels the one in flight. A `rolling` range still
 * grows today, so it is looked up again every ten minutes, out of sight, while the page is open.
 */
export function useCommits(username: string, dates: string[], live: boolean, attempt: number, rolling: boolean): CommitState {
  const demo = useMemo(() => demoFor(dates), [dates]);
  const [result, setResult] = useState<{ key: string; state: CommitState }>();
  const loaded = useRef(new Map<string, { series: Series; at: number }>());
  const started = useRef(false);
  const [round, setRound] = useState(0);
  const from = dates[0]!, to = dates.at(-1)!;
  const id = `${username.toLowerCase()}|${from}|${to}`;
  const key = `${id}|${attempt}`;

  useEffect(() => {
    if (!username || !live || !rolling) return;
    const check = () => {
      const known = loaded.current.get(id);
      if (document.visibilityState === "visible" && known && Date.now() - known.at >= FRESH_MS) setRound((n) => n + 1);
    };
    const timer = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", check); };
  }, [id, username, live, rolling]);

  useEffect(() => {
    if (!username || !live) return;
    const known = loaded.current.get(id);
    if (known) {
      setResult({ key, state: { status: "ready", series: known.series } });
      if (!rolling || Date.now() - known.at < FRESH_MS) return;
    }
    const controller = new AbortController();
    const load = async () => {
      // Whatever comes of it, wait another ten minutes before asking again. Marked only now, because
      // a second check can still replace this one while it waits.
      if (known) known.at = Date.now();
      try {
        // Same order and case every time, so identical lookups share one CDN entry.
        const query = new URLSearchParams({ username: username.toLowerCase(), from, to });
        const response = await fetch(`/api/commits?${query}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(40_000)]) });
        const body = await response.json().catch(() => null);
        if (!response.ok && known) return; // the city on screen is still the last good answer
        if (!response.ok) {
          const error = isApiErrorCode(body?.error) ? body.error : response.status === 429 ? "too_many_requests" : "unavailable";
          setResult({ key, state: { status: "error", error } });
          return;
        }
        const series = seriesFromResponse(body, dates);
        // The same counts must stay the same object, or the city would be built again for nothing.
        if (known && JSON.stringify(known.series) === JSON.stringify(series)) return;
        loaded.current.set(id, { series, at: Date.now() });
        setResult({ key, state: { status: "ready", series } });
      } catch (error) {
        if (controller.signal.aborted || known) return;
        setResult({ key, state: { status: "error", error: (error as Error).name === "TimeoutError" ? "timeout" : "unavailable" } });
      }
    };
    const timer = setTimeout(load, started.current ? DEBOUNCE_MS : 0);
    started.current = true;
    return () => { clearTimeout(timer); controller.abort(); };
    // `dates` is fully described by its two ends, which are in the key.
  }, [key, live, round]);

  if (!username) return { status: "ready", series: demo };
  if (!live) return { status: "error", error: "not_configured" };
  if (result?.key === key) return result.state;
  const last = result?.state.status === "ready" ? result.state.series : undefined;
  return { status: "loading", ...(last && last.username.toLowerCase() === username.toLowerCase() ? { previous: last } : {}) };
}
