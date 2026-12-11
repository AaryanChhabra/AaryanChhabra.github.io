// Mock F: "Porcelain ribbon". Light porcelain page; glossy ribbon helix;
// text column on the right, the 3D story on the left.
import './style.css';
import { mountShell } from '../../framework/shell.js';
import { createScene } from './scene.js';

const css = getComputedStyle(document.documentElement);
const v = (n) => css.getPropertyValue(n).trim();
const colors = {
  bg: v('--bg'),
  backboneA: v('--backbone-a'),
  backboneB: v('--backbone-b'),
  at: v('--at'),
  gc: v('--gc'),
  highlight: v('--highlight'),
  strand: v('--strand'),
  candidate: v('--candidate'),
  site: v('--site'),
  muted: v('--quiet'),
  nuc0: v('--at'),
  nuc1: v('--gc'),
  nuc2: v('--strand'),
  nuc3: v('--candidate'),
  tileHi: v('--strand'),
  tileLo: v('--tile-lo'),
  reporter: v('--reporter'),
};

mountShell({
  id: 'f',
  layout: 'right',
  createScene: (canvas, opts) => createScene(canvas, { ...opts, colors }),
});
