"use client";

import { useSyncExternalStore } from "react";

const two = (n: number) => String(n).padStart(2, "0");

/** The visitor's own calendar date. */
function localDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** Checked often instead of timed to midnight, because timers stop while a laptop sleeps. */
function watch(changed: () => void) {
  const timer = setInterval(changed, 15_000);
  document.addEventListener("visibilitychange", changed);
  return () => { clearInterval(timer); document.removeEventListener("visibilitychange", changed); };
}

/** Today where the visitor is. Moves on by itself at midnight. The server cannot know it, so it starts from UTC. */
export const useToday = (serverToday: string): string => useSyncExternalStore(watch, localDate, () => serverToday);
