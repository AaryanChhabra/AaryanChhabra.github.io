import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const root = import.meta.dirname;

// Multi-page site: the main page and the photography gallery.
// The /lab/ design page (step 2) is preview-only and is deliberately
// NOT listed here, so it never ends up in the deployed build.
export default defineConfig({
  base: '/',
  // Dev server only: pre-bundle three.js and the add-on the glossy ribbon uses,
  // so the first time a 3D variant loads Vite doesn't re-bundle and reload the page.
  optimizeDeps: {
    include: [
      'three',
      'three/addons/environments/RoomEnvironment.js',
      'three/addons/lines/LineMaterial.js',
      'three/addons/lines/LineSegments2.js',
      'three/addons/lines/LineSegmentsGeometry.js',
      'three/addons/postprocessing/EffectComposer.js',
      'three/addons/postprocessing/RenderPass.js',
      'three/addons/postprocessing/UnrealBloomPass.js',
      'three/addons/postprocessing/OutputPass.js',
      'gsap',
      'gsap/ScrollTrigger',
      'lenis',
    ],
  },
  build: {
    rolldownOptions: {
      input: {
        main: resolve(root, 'index.html'),
        gallery: resolve(root, 'gallery/index.html'),
      },
    },
  },
});
