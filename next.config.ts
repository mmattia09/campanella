import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Standalone server for the Docker image (see Dockerfile).
  output: "standalone",
  // Every page reads the session and Google Calendar per request: the
  // previous, fully dynamic model is simpler here than Cache Components.
  cacheComponents: false,
  poweredByHeader: false,
  experimental: {
    // Keep visited pages in the browser for 5 minutes: going back to one is
    // instant, and CalendarSync re-renders it only if the calendar changed.
    staleTimes: { dynamic: 300 },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Organise links carry their credential in the path: never leak it in Referer.
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://accounts.google.com; object-src 'none'" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  // No next/image in the app, so sharp is never needed. Keeping its native
  // binaries out of the standalone output lets the Docker image build once on
  // the CI's own platform and run unchanged on both amd64 and arm64.
  images: { unoptimized: true },
  outputFileTracingExcludes: {
    "*": [
      "**/node_modules/sharp/**",
      "**/node_modules/@img/**",
      "**/node_modules/.pnpm/sharp@*/**",
      "**/node_modules/.pnpm/@img+*/**",
      // next/font fallback metrics (4 MB): only next/font uses them, and the app doesn't.
      "**/next/dist/server/capsize-font-metrics.json",
      "**/next/dist/server/font-utils.js",
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
