import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const root = import.meta.dirname;

// Multi-page site: the main page and the photography gallery.
export default defineConfig({
  base: '/',
  // Dev server only: pre-bundle three.js so the first load of the 3D film strip
  // doesn't make Vite re-bundle and reload the page.
  optimizeDeps: { include: ['three'] },
  build: {
    // three.js (the 3D film strip) is one ~540 kB chunk, loaded only after the page is up
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      input: {
        main: resolve(root, 'index.html'),
        gallery: resolve(root, 'gallery/index.html'),
      },
    },
  },
});
