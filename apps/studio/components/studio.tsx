"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { metrics, type Series } from "../../../src/data.ts";
import { layout } from "../../../src/layout.ts";
import { MESSAGES, type ApiErrorCode } from "../lib/errors.ts";
import { formatDate, horizon, resolveRange } from "../lib/range.ts";
import { longestStreak, plural } from "../lib/series.ts";
import { isUsername, toQuery, type StudioConfig } from "../lib/studio-config.ts";
import { Check, Segments } from "./controls.tsx";
import { CopyButton } from "./copy.tsx";
import { Downloads } from "./downloads.tsx";
import { Install } from "./install.tsx";
import { RangePicker } from "./range-picker.tsx";
import { Skyline } from "./skyline.tsx";
import { useCommits } from "./use-commits.ts";
import { useToday } from "./use-today.ts";

type Props = { initial: StudioConfig; issues: string[]; serverToday: string; live: boolean; siteUrl: string | null };

export function Studio({ initial, issues, serverToday, live, siteUrl }: Props) {
  const [config, setConfig] = useState(initial);
  const [notes, setNotes] = useState(issues);
  const [replay, setReplay] = useState(0);
  const [paused, setPaused] = useState(false);
  const [finished, setFinished] = useState(false);
  const [speed, setSpeed] = useState<Speed>(1);
  const today = useToday(serverToday);
  const [attempt, setAttempt] = useState(0);
  const set = (change: Partial<StudioConfig>) => { setNotes([]); setConfig((c) => ({ ...c, ...change })); };

  const dates = useMemo(() => resolveRange(config.range, horizon(config.range, today)), [config.range, today]);
  const state = useCommits(config.username, dates, live, attempt, config.range.kind === "days");
  const series = state.status === "ready" ? state.series : state.status === "loading" ? state.previous : undefined;

  const city = useRef<HTMLDivElement>(null);
  // Construction only runs on screen, so asking for it from further down brings the city back.
  const show = () => city.current?.scrollIntoView({
    block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
  });
  const again = () => { show(); setPaused(false); setReplay((n) => n + 1); };
  const toggle = () => { if (finished) again(); else { if (paused) show(); setPaused(!paused); } };

  // The address always reproduces what is on screen, so it can be shared or reloaded.
  useEffect(() => {
    const query = toQuery(config);
    window.history.replaceState(null, "", window.location.pathname + (query ? "?" + query : "") + window.location.hash);
  }, [config]);

  return (
    <div className="mx-auto grid max-w-[84rem] gap-x-10 gap-y-8 px-5 pt-4 sm:px-8 lg:grid-cols-[19rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr_auto]">
      <h1 className="sr-only">CommitCity Studio</h1>

      {/* On phones the city follows directly after the settings that change it most. */}
      <section aria-label="City settings" className="space-y-7">
        <UsernameForm key={config.username} current={config.username} onSubmit={(username) => set({ username })} />
        <RangePicker range={config.range} today={today} onChange={(range) => set({ range })} />
        <Segments
          legend="Theme" value={config.theme} onChange={(theme) => set({ theme })}
          options={[{ value: "graphite", label: "Graphite" }, { value: "terminal", label: "Terminal" }, { value: "paper", label: "Paper" }]}
        />
      </section>

      <div className="min-w-0 space-y-10 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <section aria-label="Skyline preview">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[.95rem] text-soft" role="status">
              {!config.username ? "Demo data. Enter a GitHub username to see real commits."
                : state.status === "loading" ? `Loading @${config.username}’s commits…`
                : series ? <><a className="link text-ink" href={`https://github.com/${series.username}`}>@{series.username}</a>, public repositories</> : ""}
            </p>
            <div className="flex gap-3">
              <CopyButton text={() => window.location.href} label="Copy link" className="!min-h-10 text-sm" />
            </div>
          </div>

          {notes.map((note) => <p key={note} role="alert" className="mb-3 border-l-2 border-amber pl-3 text-[.95rem]">{note}</p>)}

          {series ? (
            <div ref={city} aria-busy={state.status === "loading"} className={`transition-opacity duration-200 motion-reduce:transition-none ${state.status === "loading" ? "opacity-45" : ""}`}>
              <Skyline series={series} theme={config.theme} scale={config.scale} counts={config.counts} stats={config.stats} animate={config.animate} seconds={config.duration} replay={replay} paused={paused} speed={speed} onFinished={setFinished} />
              <Player playing={!finished && !paused} onToggle={toggle} onReplay={again} speed={speed} onSpeed={setSpeed} />
              {metrics(series.days).total === 0 && (
                <p className="mt-3 text-[.95rem] text-soft">No public commits in this period. Try another month, or check that the commits are in public repositories.</p>
              )}
            </div>
          ) : state.status === "error"
            ? <Failure error={state.error} onRetry={() => setAttempt((n) => n + 1)} onDemo={() => set({ username: "" })} />
            : <Placeholder dates={dates} config={config} />}
        </section>

        {state.status === "ready" && (
          <>
            <Statistics series={state.series} />
            <Downloads series={state.series} config={config} />
          </>
        )}
      </div>

      <section aria-label="Drawing settings" className="space-y-7 lg:col-start-1 lg:row-start-2">
        <div>
          <Segments
            legend="Height scale" value={config.scale} onChange={(scale) => set({ scale })}
            options={[{ value: "sqrt", label: "Square root" }, { value: "linear", label: "Linear" }]}
          />
          <p className="mt-2 text-sm text-soft">
            {config.scale === "sqrt" ? "Keeps quiet days visible next to busy ones." : "Twice the commits, twice the height."}
          </p>
        </div>
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Show</legend>
          <Check checked={config.counts} onChange={(counts) => set({ counts })}>Commit counts</Check>
          <Check checked={config.stats} onChange={(stats) => set({ stats })}>Summary statistics</Check>
          <Check checked={config.animate} onChange={(animate) => set({ animate })}>Construction animation</Check>
          <label className={`mt-1 block text-sm ${config.animate ? "" : "opacity-50"}`}>
            <span className="flex justify-between"><span>Duration</span><span className="font-mono">{config.duration.toFixed(1)} s</span></span>
            <input type="range" min={1} max={6} step={0.5} value={config.duration} disabled={!config.animate} onChange={(e) => set({ duration: Number(e.target.value) })} />
          </label>
        </fieldset>
      </section>

      <div className="min-w-0 lg:col-start-2"><Install config={config} siteUrl={siteUrl} /></div>
    </div>
  );
}

const SPEEDS = [{ value: 0.5, label: "0.5×" }, { value: 1, label: "1×" }, { value: 2, label: "2×" }] as const;
type Speed = (typeof SPEEDS)[number]["value"];

function Player({ playing, onToggle, onReplay, speed, onSpeed }: {
  playing: boolean; onToggle: () => void; onReplay: () => void; speed: Speed; onSpeed: (speed: Speed) => void;
}) {
  return (
    <div role="group" aria-label="Construction playback" className="mt-3 flex flex-wrap items-center gap-3">
      <button type="button" className="btn !min-h-10 w-20 text-sm" onClick={onToggle}>{playing ? "Pause" : "Play"}</button>
      <button type="button" className="btn !min-h-10 text-sm" onClick={onReplay}>Replay</button>
      <div className="w-44"><Segments legend="Playback speed" hideLegend value={speed} options={SPEEDS} onChange={onSpeed} /></div>
    </div>
  );
}

function UsernameForm({ current, onSubmit }: { current: string; onSubmit: (username: string) => void }) {
  const [value, setValue] = useState(current);
  const [error, setError] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const name = value.trim().replace(/^@/, "");
    if (name && !isUsername(name)) { setError("Use letters, numbers and hyphens, up to 39 characters."); return; }
    setError("");
    if (name !== current) onSubmit(name);
  };
  return (
    // The action and field name make it work even when submitted before the page is interactive.
    <form action="/studio" onSubmit={submit} noValidate>
      <label htmlFor="studio-username" className="mb-2 block text-sm font-medium">GitHub username</label>
      <div className="flex gap-2">
        <input
          id="studio-username" name="username" className="field font-mono" value={value} onChange={(e) => setValue(e.target.value)}
          autoComplete="off" autoCapitalize="none" spellCheck={false} aria-invalid={Boolean(error)} aria-describedby={error ? "username-error" : undefined}
        />
        <button className="btn shrink-0">Load</button>
      </div>
      <p id="username-error" role="alert" className="mt-2 text-sm text-alert empty:hidden">{error}</p>
    </form>
  );
}

/** Holds the exact space the finished drawing will need, without inventing any data. */
function Placeholder({ dates, config }: { dates: string[]; config: StudioConfig }) {
  const days = dates.map((date) => ({ date, commits: 0 }));
  const [wide, narrow] = [false, true].map((compact) => layout(days, config.scale, { counts: config.counts, stats: config.stats, compact }));
  return (
    <div className="skyline" aria-hidden="true">
      {[["wide", wide!], ["narrow", narrow!]].map(([name, l]) => typeof l === "object" && (
        <div key={String(name)} className={`${name} rounded-[1%] border border-line bg-panel`} style={{ aspectRatio: `${l.width} / ${l.height}` }} />
      ))}
    </div>
  );
}

function Failure({ error, onRetry, onDemo }: { error: ApiErrorCode; onRetry: () => void; onDemo: () => void }) {
  const { title, detail, retry } = MESSAGES[error];
  return (
    <div role="alert" className="grid min-h-72 content-center rounded-[3px] border border-line bg-panel px-6 py-10 sm:px-12">
      <h2 className="text-xl font-semibold">{title}</h2>
      <p className="mt-2 max-w-[56ch] text-soft">{detail}</p>
      <div className="mt-6 flex flex-wrap gap-3">
        {retry && <button type="button" className="btn btn-solid" onClick={onRetry}>Try again</button>}
        <button type="button" className="btn" onClick={onDemo}>Show demo data</button>
      </div>
    </div>
  );
}

function Statistics({ series }: { series: Series }) {
  const { total, active, max } = metrics(series.days);
  const busiest = series.days.filter((d) => d.commits === max);
  const items = [
    ["Commits", total.toLocaleString("en-US"), active ? `${(total / active).toFixed(1)} per active day` : ""],
    ["Active days", `${active} of ${series.days.length}`, ""],
    ["Busiest day", max ? plural(max, "commit") : "None", max ? (busiest.length === 1 ? formatDate(busiest[0]!.date, "short") : `on ${busiest.length} days`) : ""],
    ["Longest streak", plural(longestStreak(series.days), "day"), ""],
  ] as const;
  return (
    <section aria-label="Commit statistics">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-4">
        {items.map(([label, value, detail]) => (
          <div key={label}>
            <dt className="text-sm text-soft">{label}</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}{detail && <span className="block text-sm font-normal text-soft">{detail}</span>}</dd>
          </div>
        ))}
      </dl>
      <details className="mt-5">
        <summary className="link w-fit py-2 text-[.95rem]">Show every day as a table</summary>
        <div tabIndex={0} role="region" aria-label="Commits per day" className="mt-2 max-h-80 max-w-md overflow-y-auto border border-line">
          <table className="w-full text-left text-[.95rem] tabular-nums">
            <thead className="sticky top-0 bg-panel"><tr><th scope="col" className="px-4 py-2 font-medium">Date</th><th scope="col" className="px-4 py-2 text-right font-medium">Commits</th></tr></thead>
            <tbody>
              {series.days.map((d) => <tr key={d.date} className="border-t border-line"><td className="px-4 py-1.5">{formatDate(d.date, "short")}</td><td className="px-4 py-1.5 text-right">{d.commits}</td></tr>)}
            </tbody>
          </table>
        </div>
        <p className="mt-2 max-w-[60ch] text-sm text-soft">Counts are the commits GitHub credits to this person, co-authored ones included. GitHub dates a commit by its author’s own calendar day. Recent ranges end on today’s date where you are.</p>
      </details>
    </section>
  );
}
