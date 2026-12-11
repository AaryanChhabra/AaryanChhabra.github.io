// Mock L: "Ribbon". The Lariat layout; the string is a satin ribbon.
import '../../strings/base.css';
import { mountStringShell } from '../../strings/shell.js';
import { COLORS } from '../../strings/colors.js';
import { createScene } from './scene.js';

mountStringShell({
  id: 'l',
  hint: 'Sweep your cursor across the ribbon · click to spin it',
  createScene: (canvas, opts) => createScene(canvas, { ...opts, colors: COLORS }),
});
