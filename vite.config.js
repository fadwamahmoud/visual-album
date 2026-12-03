import { defineConfig } from 'vite';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

// every folder in pieces/ is a page of its own; adding a piece needs no change here
const pieces = Object.fromEntries(readdirSync('pieces').map(p => [p, resolve('pieces', p, 'index.html')]));

export default defineConfig({
  base: './', // relative paths, so the built site runs from any folder or host path
  build: {
    chunkSizeWarningLimit: 700, // three.js alone is ~550 kB minified (140 kB gzipped)
    rolldownOptions: { input: { album: resolve('index.html'), ...pieces } },
  },
});
