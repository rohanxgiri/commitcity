"use client";

import { useEffect, useRef, useState } from "react";
import type { Series } from "../../../src/data.ts";
import { renderSvg } from "../../../src/render.ts";
import type { GifJob, GifMessage } from "../lib/gif-worker.ts";
import type { StudioConfig } from "../lib/studio-config.ts";

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function Downloads({ series, config }: { series: Series; config: StudioConfig }) {
  const [progress, setProgress] = useState<number>();
  const [message, setMessage] = useState("");
  const worker = useRef<Worker>(undefined);
  const stop = () => { worker.current?.terminate(); worker.current = undefined; setProgress(undefined); };
  // A result for settings that are no longer on screen would be a trap, so changes cancel it.
  useEffect(() => { setMessage(""); return stop; }, [series, config]);

  const options = { showCounts: config.counts, showStats: config.stats };
  const name = (type: string) =>
    `commitcity-${series.username}-${series.days[0]!.date}-to-${series.days.at(-1)!.date}-${config.theme}.${type}`;

  const saveSvg = () => save(
    new Blob([renderSvg(series, config.theme, config.scale, 1, options)], { type: "image/svg+xml" }), name("svg"));

  const saveGif = () => {
    setMessage("");
    setProgress(0);
    const failed = "The GIF could not be created in this browser. The SVG download still works.";
    try {
      const job = new Worker(new URL("../lib/gif-worker.ts", import.meta.url), { type: "module" });
      worker.current = job;
      job.onmessage = ({ data }: MessageEvent<GifMessage>) => {
        if ("progress" in data) { setProgress(data.progress); return; }
        stop();
        if ("gif" in data) {
          save(new Blob([data.gif], { type: "image/gif" }), name("gif"));
          setMessage(`GIF saved, ${Math.round(data.gif.length / 1024)} KB.`);
        } else setMessage(failed);
      };
      job.onerror = () => { stop(); setMessage(failed); };
      job.postMessage({ series, theme: config.theme, scale: config.scale, seconds: config.duration, options } satisfies GifJob);
    } catch { stop(); setMessage(failed); }
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className="btn" onClick={saveSvg}>Download SVG</button>
      {progress === undefined
        ? <button type="button" className="btn" onClick={saveGif}>Download GIF</button>
        : (
          <>
            <button type="button" className="btn" onClick={stop}>Cancel GIF</button>
            <progress className="h-1.5 w-32 accent-amber" max={1} value={progress} aria-label="Creating the GIF" />
          </>
        )}
      <span role="status" className="text-sm text-soft">{message}</span>
    </div>
  );
}
