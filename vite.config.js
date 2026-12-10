import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const root = import.meta.dirname;

// Multi-page site: the main page and the photography gallery.
// The /lab/ design page (step 2) is preview-only and is deliberately
// NOT listed here, so it never ends up in the deployed build.
export default defineConfig({
  base: '/',
  build: {
    rolldownOptions: {
      input: {
        main: resolve(root, 'index.html'),
        gallery: resolve(root, 'gallery/index.html'),
      },
    },
  },
});
