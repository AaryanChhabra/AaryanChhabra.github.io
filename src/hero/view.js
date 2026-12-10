// Shared 2D framing: maps model (world) coordinates to pixels in the hero.
// 2D variants use it directly; 3D variants frame their camera to match it so
// labels and click targets line up everywhere.
export const WORLD = { width: 2.9, height: 1.55, centerY: 0.18 };

export function makeView(w, h) {
  // Portrait screens (phones): zoom in a little; the strand's tips may crop.
  const worldW = h > w ? 2.45 : WORLD.width;
  const scale = Math.min(w / worldW, h / WORLD.height);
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
