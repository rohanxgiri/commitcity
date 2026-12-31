"use client";

import { useState, useSyncExternalStore } from "react";
import type { Series } from "../../../src/data.ts";
import type { ThemeName } from "../../../src/themes.ts";
import { Segments } from "./controls.tsx";
import { Skyline } from "./skyline.tsx";

const OPTIONS = [
  { value: "graphite", label: "Graphite" }, { value: "terminal", label: "Terminal" }, { value: "paper", label: "Paper" },
] as const;

function watchPage(changed: () => void) {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

export function Hero({ series }: { series: Series }) {
  // Until a theme is picked, the city matches the page, as it does on a GitHub profile.
  const [theme, setTheme] = useState<ThemeName>();
  const matching = useSyncExternalStore(
    watchPage, () => document.documentElement.dataset.theme === "light" ? "paper" as const : "graphite" as const, () => undefined);
  return (
    <figure>
      {theme ? <Skyline series={series} theme={theme} animate={false} /> : (
        <>
          <div className="only-dark"><Skyline series={series} theme="graphite" animate /></div>
          <div className="only-light"><Skyline series={series} theme="paper" animate /></div>
        </>
      )}
      <figcaption className="mt-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <p className="max-w-[58ch] text-[.95rem] text-soft">
          One building per day, as tall as that day’s commits. Quiet days are parks. This city uses demo data.
        </p>
        <div className="w-full sm:w-80"><Segments legend="Skyline theme" hideLegend value={theme ?? matching} options={OPTIONS} onChange={setTheme} /></div>
      </figcaption>
    </figure>
  );
}
