import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { publicSiteUrl } from "../lib/install.ts";
import "./globals.css";

const description = "Explore anyone’s public GitHub commits as an architectural skyline, then add the city to your profile.";
const site = publicSiteUrl(process.env.NEXT_PUBLIC_SITE_URL);

export const metadata: Metadata = {
  title: { default: "CommitCity: your commits, drawn as a city", template: "%s | CommitCity" },
  description,
  ...(site ? { metadataBase: new URL(site) } : {}),
  openGraph: { title: "CommitCity", description, type: "website" },
};

export const viewport: Viewport = {
  width: "device-width", initialScale: 1,
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#e9ebec" }, { color: "#101214" }],
};

// Runs before first paint, so the page never flashes the wrong colours.
const applyTheme = `(()=>{let t;try{t=localStorage.getItem("theme")}catch{}
document.documentElement.dataset.theme=t==="light"||t==="dark"?t:matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"})()`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: applyTheme }} /></head>
      <body>
        <a href="#main" className="btn btn-solid absolute left-4 top-3 z-20 -translate-y-24 focus:translate-y-0">Skip to content</a>
        {children}
      </body>
    </html>
  );
}
