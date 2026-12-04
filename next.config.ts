import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  serverExternalPackages: ["exceljs", "pdfjs-dist"],
  outputFileTracingIncludes: {
    "/admin/tournaments/*/roster-file": [
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      "./node_modules/pdfjs-dist/cmaps/**/*",
      "./node_modules/pdfjs-dist/standard_fonts/**/*",
      // PDF.js loads its Node polyfills dynamically, outside automatic tracing.
      "./node_modules/@napi-rs/canvas*/**/*",
    ],
  },
  partialPrefetching: true,
  // T7 (D46): Standings and knockout moved into the desk's Standings tab. Next keeps the query (?match=).
  async redirects() {
    return [{ source: "/admin/tournaments/:id/advancement", destination: "/admin/tournaments/:id/standings", permanent: false }];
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
