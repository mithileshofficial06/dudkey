import { defineConfig } from 'vite';

export default defineConfig({
  root: import.meta.dirname,
  // Works at any address, also below /dudkey/ on GitHub Pages.
  base: './',
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1500 },
  server: { port: 5199, strictPort: true },
  preview: { port: 5198, strictPort: true },
});
