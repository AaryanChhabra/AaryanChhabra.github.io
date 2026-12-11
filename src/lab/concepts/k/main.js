// Mock K: "Beads". The Lariat layout; the string is a necklace of glossy beads.
import '../../strings/base.css';
import { mountStringShell } from '../../strings/shell.js';
import { COLORS } from '../../strings/colors.js';
import { createScene } from './scene.js';

mountStringShell({
  id: 'k',
  hint: 'Run your cursor along the beads · click to send a wave down the string',
  createScene: (canvas, opts) => createScene(canvas, { ...opts, colors: COLORS }),
});
