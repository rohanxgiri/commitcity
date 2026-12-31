import { join } from "node:path";
import type { NextConfig } from "next";

// The rendering engine lives in the repository's own src/ and fonts/, two levels up.
const root = join(import.meta.dirname, "../..");
const dev = process.env.NODE_ENV === "development";

const csp = [
  "default-src 'self'",
  // Next.js inlines its bootstrap data, and nonces would make every page dynamic. No user input is
  // ever inlined as script. wasm-unsafe-eval is for the GIF rasterizer; eval is development only.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self'${dev ? " ws:" : ""}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const config: NextConfig = {
  turbopack: { root },
  outputFileTracingRoot: root,
  poweredByHeader: false,
  // Keeps `next dev` from writing an AGENTS.md into the repository.
  agentRules: false,
  headers: async () => [{
    source: "/:path*",
    headers: [
      { key: "Content-Security-Policy", value: csp },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    ],
  }],
};

export default config;
