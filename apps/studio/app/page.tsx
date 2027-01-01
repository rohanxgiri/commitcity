import Link from "next/link";
import { dateRange } from "../../../src/data.ts";
import { CodeBlock } from "../components/copy.tsx";
import { Hero } from "../components/hero.tsx";
import { SiteFooter, SiteHeader } from "../components/site.tsx";
import { buildWorkflow, REPOSITORY } from "../lib/install.ts";
import { demoFor } from "../lib/series.ts";

const series = demoFor(dateRange("2026-12-31", 30));
const workflow = buildWorkflow({ theme: "auto", days: 30, timezone: "UTC", animate: true, duration: 3, scale: "sqrt", counts: true, stats: true }, "");

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[84rem] px-5 sm:px-8">
        <div className="grid items-end gap-x-16 gap-y-6 pb-8 pt-8 lg:grid-cols-[1.25fr_1fr] lg:pt-10">
          <div>
            <h1 className="headline text-[clamp(2.1rem,4.6vw,3.6rem)]">Your commits, drawn as a city</h1>
            <p className="mt-4 max-w-[52ch] text-lg text-soft">
              CommitCity turns daily GitHub commits into an architectural skyline. Explore any public history here, then let GitHub Actions keep the city current on your profile.
            </p>
          </div>
          {/* A plain form: it works before, and without, JavaScript. */}
          <form action="/studio" className="lg:pb-1">
            <label htmlFor="username" className="mb-2 block font-medium">GitHub username</label>
            <div className="flex flex-col gap-3 min-[420px]:flex-row">
              <input
                id="username" name="username" required maxLength={39} pattern="[A-Za-z0-9][A-Za-z0-9_\-]*"
                title="Letters, numbers and hyphens" autoComplete="off" autoCapitalize="none" spellCheck={false} className="field font-mono"
              />
              <button className="btn btn-solid shrink-0">Build my city</button>
            </div>
            <p className="mt-3 text-[.95rem] text-soft">
              No sign-in. Or <Link href="/studio" className="link text-ink">open the Studio with demo data</Link>.
            </p>
          </form>
        </div>
        <Hero series={series} />

        <section aria-labelledby="install" className="mt-24 grid gap-x-16 gap-y-8 lg:grid-cols-[1fr_1.25fr]">
          <div>
            <h2 id="install" className="headline text-3xl">Put it on your profile</h2>
            <p className="mt-4 max-w-[52ch] text-soft">
              A workflow in your profile repository refreshes the city about every six hours. It uses GitHub’s built-in token, so there is nothing to renew and no server involved.
            </p>
            <ol className="mt-6 max-w-[52ch] list-decimal space-y-2 pl-5 marker:text-soft">
              <li>Save this file in your profile repository, the public one named after you.</li>
              <li>Run it once from the Actions tab.</li>
              <li>Paste the README markup from the Studio.</li>
            </ol>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/studio#install" className="btn btn-solid">Configure my workflow</Link>
              <a href={`${REPOSITORY}#quick-start`} className="btn">Read the setup guide</a>
            </div>
          </div>
          <div className="min-w-0"><CodeBlock code={workflow} label=".github/workflows/commitcity.yml" copyLabel="Copy workflow" /></div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
