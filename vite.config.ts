import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// Project Pages are served from /<repo>/, so CI passes VITE_BASE from actions/configure-pages.
// The './' fallback keeps local builds and previews working from any location.
export default defineConfig({
  base: process.env.VITE_BASE || './',
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2022',
  },
});
