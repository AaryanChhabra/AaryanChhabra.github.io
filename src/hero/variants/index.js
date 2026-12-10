// The hero variants. Each module exports create(mount, { palette }) returning
//   { render(state), resize(w, h, dpr), project(x, y, z) -> {x, y} | null,
//     setPalette(palette), destroy() }
// and is only downloaded when picked.
export const VARIANTS = [
  { id: 'particles', name: 'Particles', load: () => import('./particles.js') },
  { id: 'ribbon', name: 'Glossy ribbon', load: () => import('./ribbon.js') },
  { id: 'ink', name: 'Ink sketch', load: () => import('./ink.js') },
  { id: 'genemodel', name: 'Gene model', load: () => import('./genemodel.js') },
  { id: 'molecular', name: 'Space-filling', load: () => import('./molecular.js') },
  { id: 'halftone', name: 'Halftone print', load: () => import('./halftone.js') },
  { id: 'sequence', name: 'Sequence', load: () => import('./sequence.js') },
];
