"use client";

import { useEffect, useRef, useState } from "react";

export function CopyButton({ text, label, className = "" }: { text: string | (() => string); label: string; className?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(typeof text === "string" ? text : text());
      setState("copied");
    } catch { setState("failed"); }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2500);
  };
  return (
    <button type="button" onClick={copy} className={`btn ${className}`}>
      {label}
      <span role="status" className={state === "idle" ? "sr-only" : "text-amber"}>
        {state === "copied" ? "Copied" : state === "failed" ? "Blocked by the browser" : ""}
      </span>
    </button>
  );
}

export function CodeBlock({ code, label, copyLabel }: { code: string; label: string; copyLabel: string }) {
  return (
    <div className="mt-3 rounded-[3px] border border-line bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-line py-1.5 pl-4 pr-1.5">
        <span className="min-w-0 break-all font-mono text-[.8rem] text-soft">{label}</span>
        <CopyButton text={code} label={copyLabel} className="!min-h-10 !px-3 text-sm" />
      </div>
      {/* Focusable so keyboard users can scroll long lines. */}
      <pre tabIndex={0} role="region" aria-label={label} className="overflow-x-auto p-4 font-mono text-[.8rem] leading-relaxed"><code>{code}</code></pre>
    </div>
  );
}
