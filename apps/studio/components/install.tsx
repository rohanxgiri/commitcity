"use client";

import { useState, useSyncExternalStore } from "react";
import type { ThemeName } from "../../../src/themes.ts";
import { buildExplorerLink, buildSnippet, buildWorkflow, RELEASE, REPOSITORY, type InstallOptions } from "../lib/install.ts";
import { PRESETS, type Preset } from "../lib/range.ts";
import type { StudioConfig } from "../lib/studio-config.ts";
import { CodeBlock } from "./copy.tsx";
import { Segments } from "./controls.tsx";

/** Some browsers still report the old name of this one. */
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone.replace("Asia/Calcutta", "Asia/Kolkata");

export function Install({ config, siteUrl }: { config: StudioConfig; siteUrl: string | null }) {
  const [theme, setTheme] = useState<"auto" | ThemeName>("auto");
  // A profile always shows a rolling window, so a month or custom period cannot carry over.
  const [chosenDays, setDays] = useState<Preset>();
  const days = chosenDays ?? (config.range.kind === "days" ? config.range.days : 30);
  const zone = useSyncExternalStore(() => () => {}, browserZone, () => "UTC");
  const [useUtc, setUseUtc] = useState(false);
  const timezone = useUtc ? "UTC" : zone;
  const options: InstallOptions = {
    theme, days, timezone, animate: config.animate, duration: config.duration, scale: config.scale, counts: config.counts, stats: config.stats,
  };
  const name = config.username || "USERNAME";

  return (
    <section id="install" aria-labelledby="install-title" className="scroll-mt-6 border-t border-line pt-10">
      <h2 id="install-title" className="headline text-2xl">Add it to your GitHub profile</h2>
      <p className="mt-3 max-w-[68ch] text-soft">
        GitHub shows READMEs as static pages, so your profile displays images that a workflow refreshes about every six hours. Picking dates and inspecting single days works only here in the Studio. Animation, scale and labels follow your settings above.
      </p>

      <div className="mt-7 grid gap-6 md:grid-cols-2">
        <Segments
          legend="Profile theme" value={theme} onChange={setTheme}
          options={[{ value: "auto", label: "Automatic" }, { value: "graphite", label: "Graphite" }, { value: "terminal", label: "Terminal" }, { value: "paper", label: "Paper" }]}
        />
        <Segments legend="Rolling window" value={days} onChange={setDays} options={PRESETS.map((n) => ({ value: n, label: `${n} days` }))} />
      </div>
      {zone !== "UTC" && (
        <div className="mt-6 max-w-md">
          <Segments
            legend="New day starts at midnight in" value={timezone} onChange={(value) => setUseUtc(value === "UTC")}
            options={[{ value: zone, label: zone.replaceAll("_", " ") }, { value: "UTC", label: "UTC" }]}
          />
        </div>
      )}
      <p className="mt-3 text-sm text-soft">
        {theme === "auto" ? "Automatic shows Graphite to visitors in dark mode and Paper in light mode." : "Every visitor sees this theme."}
      </p>

      <ol className="mt-9 space-y-10">
        <li>
          <h3 className="font-semibold">1. Save the workflow</h3>
          <p className="mt-1 max-w-[68ch] text-soft">
            Create this file in <span className="break-all font-mono text-[.9em] text-ink">{name}/{name}</span>, the public repository that holds your profile README. It uses GitHub’s built-in token and counts public repositories.
          </p>
          <CodeBlock code={buildWorkflow(options, config.username)} label=".github/workflows/commitcity.yml" copyLabel="Copy workflow" />
          <p className="mt-2 text-sm text-soft">
            Pinned to <a className="link" href={`${REPOSITORY}/releases/tag/${RELEASE.version}`}>{RELEASE.version}</a>, a release candidate. A pinned version never changes until you edit this line.
          </p>
        </li>
        <li>
          <h3 className="font-semibold">2. Run it once</h3>
          <p className="mt-1 max-w-[68ch] text-soft">
            Open the Actions tab, choose CommitCity, then Run workflow. It commits the images to <span className="font-mono text-[.9em] text-ink">assets/</span>. The same button refreshes them at any time.
          </p>
        </li>
        <li>
          <h3 className="font-semibold">3. Add the image to your README</h3>
          <CodeBlock code={buildSnippet(options)} label="README.md" copyLabel="Copy README markup" />
        </li>
        {siteUrl && config.username && (
          <li>
            <h3 className="font-semibold">4. Link to your full history (optional)</h3>
            <p className="mt-1 max-w-[68ch] text-soft">Place this below the image so visitors can explore any period.</p>
            <CodeBlock code={buildExplorerLink(siteUrl, config.username)} label="README.md" copyLabel="Copy link markup" />
          </li>
        )}
      </ol>
    </section>
  );
}
