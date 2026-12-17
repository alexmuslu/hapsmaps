import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://haps.co.nz",
  trailingSlash: "never",
  build: { format: "file" },
  server: { host: "0.0.0.0", port: 4321 },
  vite: {
    build: { chunkSizeWarningLimit: 1500 },
  },
});
