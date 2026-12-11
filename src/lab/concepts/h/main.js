// Mock H: "Molecular model". A space-filling, museum-style DNA model on a
// cool lichen-grey ground; the story is told with the same matte, tactile
// exhibition pieces. Text column on the left, the 3D scene on the right.
import './style.css';
import { mountShell } from '../../framework/shell.js';
import { createScene } from './scene.js';

const css = getComputedStyle(document.documentElement);
const v = (n) => css.getPropertyValue(n).trim();
const colors = {
  bg: v('--bg'),
  ink: v('--ink'),
  boxwood: v('--boxwood'),
  boxwoodDark: v('--boxwood-dark'),
  stone: v('--stone'),
  tilePale: v('--tile-pale'),
  slate: v('--slate'),
  slateDeep: v('--slate-deep'),
  plum: v('--plum'),
  moss: v('--moss'),
  ochre: v('--ochre'),
  frost: v('--frost'),
  reporter: v('--reporter'),
  shadow: v('--shadow'),
};

mountShell({
  id: 'h',
  layout: 'left',
  hint: 'Drag the model to turn it, then scroll for the story.',
  createScene: (canvas, opts) => createScene(canvas, { ...opts, colors }),
});
