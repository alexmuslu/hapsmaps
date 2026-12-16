import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://haps.co.nz",
  server: { host: "0.0.0.0", port: 4321 },
  vite: {
    build: { chunkSizeWarningLimit: 1500 },
  },
});
