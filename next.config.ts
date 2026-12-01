import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Database, Excel and bot dependencies stay outside the bundler: they are
  // Node-only packages used exclusively by server code and background scripts.
  serverExternalPackages: ["pg", "exceljs", "node-cron"],
  // The cloud preview is served from a tunnel hostname, not localhost.
  allowedDevOrigins: ["*.agent37.app", "localhost", "127.0.0.1"],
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
