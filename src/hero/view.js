// Shared 2D framing: maps model (world) coordinates to pixels.
// 2D variants use it directly; 3D variants frame their camera to match it so
// labels and click targets line up everywhere.
//
// The model promises to stay inside BOUNDS, so the whole animation fits the
// canvas: a layout only has to keep text off the canvas area to keep the
// animation from ever covering text.
import { BOUNDS } from './model.js';

const MARGIN = 0.06;
export const WORLD = {
  width: BOUNDS.xMax - BOUNDS.xMin + 2 * MARGIN,
  height: BOUNDS.yMax - BOUNDS.yMin + 2 * MARGIN,
  centerY: (BOUNDS.yMax + BOUNDS.yMin) / 2,
};

export function makeView(w, h) {
  const scale = Math.min(w / WORLD.width, h / WORLD.height);
  const cx = w / 2;
  const cy = h / 2 + WORLD.centerY * scale;
  return {
    w,
    h,
    scale,
    toScreen: (x, y) => ({ x: cx + x * scale, y: cy - y * scale }),
  };
}

// Canvas helper: size a canvas for the device pixel ratio (capped at 2).
export function sizeCanvas(canvas, w, h, dpr) {
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.max(1, Math.round(h * dpr));
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}
