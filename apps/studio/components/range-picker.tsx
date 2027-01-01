"use client";

import { useId, useState } from "react";
import { EARLIEST, horizon, isPreset, MONTHS, PRESETS, resolveRange, type Range } from "../lib/range.ts";
import { Segments } from "./controls.tsx";

type Mode = Range["kind"];
const MODES = [{ value: "days", label: "Recent" }, { value: "month", label: "Month" }, { value: "custom", label: "Dates" }] as const;

export function RangePicker({ range, today, onChange }: { range: Range; today: string; onChange: (range: Range) => void }) {
  const last = horizon(range, today);
  const id = useId();
  const [mode, setMode] = useState<Mode>(range.kind);
  const [month, setMonth] = useState(range.kind === "month" ? range.month : today.slice(0, 7));
  const [dates, setDates] = useState(() => {
    if (range.kind === "custom") return { from: range.from, to: range.to };
    const list = resolveRange(range, last);
    return { from: list[0]!, to: list.at(-1)! };
  });

  const [year, number] = [month.slice(0, 4), month.slice(5)];
  const thisYear = Number(today.slice(0, 4));
  const years = Array.from({ length: thisYear - 2008 + 1 }, (_, i) => String(thisYear - i));

  let error = "";
  if (mode === "custom") {
    try { resolveRange({ kind: "custom", ...dates }, last); } catch (e) { error = (e as Error).message; }
  }

  const chooseMode = (next: Mode) => {
    setMode(next);
    if (next === "days") onChange({ kind: "days", days: 30 });
    if (next === "month") onChange({ kind: "month", month });
    if (next === "custom") {
      // Starts from what is on screen, so switching never changes the picture by itself.
      const list = resolveRange(range, last);
      const shown = { from: list[0]!, to: list.at(-1)! };
      setDates(shown);
      onChange({ kind: "custom", ...shown });
    }
  };
  const chooseMonth = (next: string) => {
    // Changing the year can land on a month that has not started.
    const safe = next > today.slice(0, 7) ? today.slice(0, 7) : next;
    setMonth(safe);
    onChange({ kind: "month", month: safe });
  };
  const chooseDates = (next: { from: string; to: string }) => {
    setDates(next);
    try {
      resolveRange({ kind: "custom", ...next }, last);
      onChange({ kind: "custom", ...next });
    } catch { /* shown below the fields; the last valid range stays on screen */ }
  };

  return (
    <div className="space-y-3">
      <Segments legend="Period" value={mode} options={MODES} onChange={chooseMode} />
      {mode === "days" && (
        <Segments
          legend="Number of days" hideLegend value={range.kind === "days" ? range.days : undefined}
          options={PRESETS.map((n) => ({ value: n, label: `${n} days` }))}
          onChange={(days) => { if (isPreset(days)) onChange({ kind: "days", days }); }}
        />
      )}
      {mode === "month" && (
        <div className="grid grid-cols-[1.4fr_1fr] gap-2">
          <select aria-label="Month" className="field" value={number} onChange={(e) => chooseMonth(`${year}-${e.target.value}`)}>
            {MONTHS.map((name, i) => {
              const value = String(i + 1).padStart(2, "0");
              return <option key={value} value={value} disabled={`${year}-${value}` > today.slice(0, 7)}>{name}</option>;
            })}
          </select>
          <select aria-label="Year" className="field" value={year} onChange={(e) => chooseMonth(`${e.target.value}-${number}`)}>
            {years.map((y) => <option key={y}>{y}</option>)}
          </select>
        </div>
      )}
      {mode === "custom" && (
        <div>
          <div className="grid grid-cols-2 gap-2">
            {(["from", "to"] as const).map((key) => (
              <label key={key} className="text-sm text-soft">
                {key === "from" ? "Start" : "End"}
                <input
                  type="date" className="field mt-1 !px-2 text-ink" min={EARLIEST} max={last} value={dates[key]}
                  aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined}
                  onChange={(e) => chooseDates({ ...dates, [key]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <p id={`${id}-error`} role="alert" className="mt-2 text-sm text-alert empty:hidden">{error}</p>
        </div>
      )}
    </div>
  );
}
