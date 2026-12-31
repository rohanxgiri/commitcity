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

/** Loads one person's days. Changing the request cancels the one in flight. */
export function useCommits(username: string, dates: string[], live: boolean, attempt: number): CommitState {
  const demo = useMemo(() => demoFor(dates), [dates]);
  const [result, setResult] = useState<{ key: string; state: CommitState }>();
  const loaded = useRef(new Map<string, Series>());
  const started = useRef(false);
  const from = dates[0]!, to = dates.at(-1)!;
  const key = `${username.toLowerCase()}|${from}|${to}|${attempt}`;

  useEffect(() => {
    if (!username || !live) return;
    const known = loaded.current.get(`${username.toLowerCase()}|${from}|${to}`);
    if (known) { setResult({ key, state: { status: "ready", series: known } }); return; }
    const controller = new AbortController();
    const load = async () => {
      try {
        // Same order and case every time, so identical lookups share one CDN entry.
        const query = new URLSearchParams({ username: username.toLowerCase(), from, to });
        const response = await fetch(`/api/commits?${query}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(40_000)]) });
        const body = await response.json().catch(() => null);
        if (!response.ok) {
          const error = isApiErrorCode(body?.error) ? body.error : response.status === 429 ? "too_many_requests" : "unavailable";
          setResult({ key, state: { status: "error", error } });
          return;
        }
        const series = seriesFromResponse(body, dates);
        loaded.current.set(`${username.toLowerCase()}|${from}|${to}`, series);
        setResult({ key, state: { status: "ready", series } });
      } catch (error) {
        if (controller.signal.aborted) return;
        setResult({ key, state: { status: "error", error: (error as Error).name === "TimeoutError" ? "timeout" : "unavailable" } });
      }
    };
    const timer = setTimeout(load, started.current ? DEBOUNCE_MS : 0);
    started.current = true;
    return () => { clearTimeout(timer); controller.abort(); };
    // `dates` is fully described by its two ends, which are in the key.
  }, [key, live]);

  if (!username) return { status: "ready", series: demo };
  if (!live) return { status: "error", error: "not_configured" };
  if (result?.key === key) return result.state;
  const last = result?.state.status === "ready" ? result.state.series : undefined;
  return { status: "loading", ...(last && last.username.toLowerCase() === username.toLowerCase() ? { previous: last } : {}) };
}
