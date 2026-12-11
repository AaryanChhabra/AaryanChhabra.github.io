// Mock N: "Chalk". The Lariat layout; the string is drawn in chalk.
import '../../strings/base.css';
import { mountStringShell } from '../../strings/shell.js';
import { COLORS } from '../../strings/colors.js';
import { createScene } from './scene.js';

mountStringShell({
  id: 'n',
  hint: 'Smudge the chalk with your cursor · click to knock off some dust',
  createScene: (canvas, opts) => createScene(canvas, { ...opts, colors: COLORS }),
});
