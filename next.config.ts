import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Standalone server for the Docker image (see Dockerfile).
  output: "standalone",
  // Every page reads the session and Google Calendar per request: the
  // previous, fully dynamic model is simpler here than Cache Components.
  cacheComponents: false,
  poweredByHeader: false,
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
