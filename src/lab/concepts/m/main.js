// Mock M: "Rope". The Lariat layout; the string is a dyed three-strand rope.
import '../../strings/base.css';
import { mountStringShell } from '../../strings/shell.js';
import { COLORS } from '../../strings/colors.js';
import { createScene } from './scene.js';

mountStringShell({
  id: 'm',
  hint: 'Swing the rope with your cursor · grab it, or click to crack it like a whip',
  createScene: (canvas, opts) => createScene(canvas, { ...opts, colors: COLORS }),
});
