"use client";

import { useEffect } from "react";

export function ThemeToggle() {
  // Follows the system until the visitor chooses.
  useEffect(() => {
    const query = matchMedia("(prefers-color-scheme: light)");
    const follow = () => {
      let stored: string | null = null;
      try { stored = localStorage.getItem("theme"); } catch { /* storage may be blocked */ }
      if (!stored) document.documentElement.dataset.theme = query.matches ? "light" : "dark";
    };
    query.addEventListener("change", follow);
    return () => query.removeEventListener("change", follow);
  }, []);

  const toggle = () => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch { /* lasts for this page only */ }
  };

  return (
    <button type="button" onClick={toggle} className="-mr-2 grid size-11 place-items-center rounded-[3px] text-soft hover:text-ink">
      <span className="sr-only">Switch between light and dark</span>
      <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <circle cx="10" cy="10" r="7" /><path d="M10 3a7 7 0 0 1 0 14z" fill="currentColor" />
      </svg>
    </button>
  );
}
