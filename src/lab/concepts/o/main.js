// Mock O: "Chain". The Lariat layout; the string is a chain of anodised metal links.
import '../../strings/base.css';
import { mountStringShell } from '../../strings/shell.js';
import { COLORS } from '../../strings/colors.js';
import { createScene } from './scene.js';

mountStringShell({
  id: 'o',
  hint: 'Brush the chain to rattle it · grab it and swing it, or click a link to make it clink',
  createScene: (canvas, opts) => createScene(canvas, { ...opts, colors: COLORS }),
});
