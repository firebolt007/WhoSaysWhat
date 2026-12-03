import { defineConfig } from "vite";
import { siteData } from "./app/site-data";

export default defineConfig({
  root: "app",
  base: "./",
  plugins: [siteData()],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
  },
});
