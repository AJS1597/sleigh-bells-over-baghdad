import { defineConfig } from 'vite';

// Relative base keeps the build working on GitHub Pages project sites and custom domains.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
  server: { host: '0.0.0.0' },
  preview: { host: '0.0.0.0' },
});
