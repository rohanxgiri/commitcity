import Link from "next/link";
import { SiteHeader } from "../components/site.tsx";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-6xl px-5 py-24 sm:px-8">
        <h1 className="headline text-3xl">Nothing is built here</h1>
        <p className="mt-3 text-soft">This page does not exist. <Link className="link text-ink" href="/studio">Open the Studio</Link> instead.</p>
      </main>
    </>
  );
}
