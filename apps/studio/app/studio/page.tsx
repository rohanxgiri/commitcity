import type { Metadata } from "next";
import { todayUtc } from "../../../../src/data.ts";
import { SiteFooter, SiteHeader } from "../../components/site.tsx";
import { Studio } from "../../components/studio.tsx";
import { publicSiteUrl } from "../../lib/install.ts";
import { liveDataConfigured } from "../../lib/server.ts";
import { latestAnywhere } from "../../lib/range.ts";
import { parseQuery } from "../../lib/studio-config.ts";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { config } = parseQuery(await searchParams, latestAnywhere());
  return { title: config.username ? `@${config.username}’s commit history` : "Studio" };
}

export default async function StudioPage({ searchParams }: Props) {
  const { config, issues } = parseQuery(await searchParams, latestAnywhere());
  return (
    <>
      <SiteHeader />
      <main id="main">
        <Studio initial={config} issues={issues} serverToday={todayUtc()} live={liveDataConfigured} siteUrl={publicSiteUrl(process.env.NEXT_PUBLIC_SITE_URL)} />
      </main>
      <SiteFooter />
    </>
  );
}
