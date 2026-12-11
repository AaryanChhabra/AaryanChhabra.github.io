// Mock J: "Light". The Lariat layout; the string is a swirl of tiny lights.
import '../../strings/base.css';
import { mountStringShell } from '../../strings/shell.js';
import { COLORS } from '../../strings/colors.js';
import { createScene } from './scene.js';

mountStringShell({
  id: 'j',
  hint: 'Move your cursor through the lights · click to burst them',
  createScene: (canvas, opts) => createScene(canvas, { ...opts, colors: COLORS }),
});
