<<<<<<< HEAD
import { defineConfig } from 'vite'

export default defineConfig({
  root: 'app',
  base: './',
  resolve: { dedupe: ['pixi.js'] },
  optimizeDeps: {
    exclude: [
      'untitled-pixi-live2d-engine',
      'untitled-pixi-live2d-engine/import',
      'untitled-pixi-live2d-engine/pngtuber',
    ],
=======
import { defineConfig } from "vite";
import { siteData } from "./app/site-data";

export default defineConfig({
  root: "app",
  base: "./",
  plugins: [siteData()],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
>>>>>>> frontend
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        website: new URL('./app/index.html', import.meta.url).pathname,
        avatarPreview: new URL('./app/avatar-preview.html', import.meta.url)
          .pathname,
      },
    },
  },
})
