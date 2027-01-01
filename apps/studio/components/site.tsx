import Link from "next/link";
import { REPOSITORY } from "../lib/install.ts";
import { ThemeToggle } from "./theme-toggle.tsx";

export function SiteHeader() {
  return (
    <header className="mx-auto flex max-w-[84rem] items-center justify-between gap-4 px-5 py-3 sm:px-8">
      <Link href="/" className="flex min-h-11 items-center gap-2.5 text-lg font-semibold tracking-tight">
        <svg viewBox="0 0 26 22" className="h-[22px] w-[26px]" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M3.5 20.500V13h5v7.500M10.5 20.500v-18h5v18M17.5 20.500V9h5v11.500M0 20.750h26" />
          <path d="M13 6.500v3M13 12.500v3" stroke="var(--amber)" strokeWidth="1.8" />
        </svg>
        CommitCity
      </Link>
      <nav aria-label="Site" className="flex items-center gap-4 text-[.95rem] sm:gap-7">
        <Link href="/studio" className="link hidden min-h-11 items-center sm:flex">Studio</Link>
        <a href={`${REPOSITORY}#readme`} className="link flex min-h-11 items-center">Docs</a>
        <a href={REPOSITORY} className="link flex min-h-11 items-center">GitHub</a>
        <ThemeToggle />
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-20 border-t border-line">
      <div className="mx-auto flex max-w-[84rem] flex-wrap justify-between gap-x-8 gap-y-2 px-5 py-6 text-sm text-soft sm:px-8">
        <p>Open source under the <a className="link" href={`${REPOSITORY}/blob/main/LICENSE`}>MIT license</a>, with <a className="link" href={`${REPOSITORY}/blob/main/THIRD_PARTY_NOTICES.md`}>third-party notices</a>. Not affiliated with GitHub.</p>
        <p>Studio reads public commit counts only and stores no accounts.</p>
      </div>
    </footer>
  );
}
