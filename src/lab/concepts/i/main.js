// Mock I: "Line engraving". Cool plate paper, indigo-black ink and a little
// carmine; the helix and the story drawn in ink lines. Text column on the
// left, the scene on the right inside a faint plate mark.
import './style.css';
import { mountShell } from '../../framework/shell.js';
import { createScene } from './scene.js';

const root = document.documentElement;
const css = getComputedStyle(root);
const v = (n) => css.getPropertyValue(n).trim();
const colors = {
  ink: v('--ink'),
  red: v('--red'),
  mid: v('--line-mid'),
  faint: v('--line-faint'),
};

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

mountShell({
  id: 'i',
  layout: 'left',
  createScene(canvas, opts) {
    const s = createScene(canvas, { ...opts, colors });
    // the plate mark around the figure shows only while the story plays
    let last = -1;
    const update = s.update;
    s.update = (phase, time, dt) => {
      const plate = smooth(0.85, 1.15, phase) * (1 - smooth(7.9, 8.25, phase));
      if (Math.abs(plate - last) > 0.004) {
        root.style.setProperty('--plate', plate.toFixed(3));
        last = plate;
      }
      update(phase, time, dt);
    };
    const resize = s.resize;
    s.resize = (w, h, dpr, region) => {
      resize(w, h, dpr, region);
      const r = s.plateRect();
      root.style.setProperty('--plate-l', `${Math.round(r.left)}px`);
      root.style.setProperty('--plate-t', `${Math.round(r.top)}px`);
      root.style.setProperty('--plate-w', `${Math.round(r.right - r.left)}px`);
      root.style.setProperty('--plate-h', `${Math.round(r.bottom - r.top)}px`);
    };
    return s;
  },
});
