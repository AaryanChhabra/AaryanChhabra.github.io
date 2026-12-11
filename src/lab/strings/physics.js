// String mocks: the springy part. Every point of the string carries a small
// displacement on top of where the story puts it. Neighbours pull on each other
// (so a pluck runs along the string as a wave), a spring pulls every point home,
// and the cursor can drag through it, grab it, or pluck it.
import { N } from './story.js';

export function createPhysics({ tension = 2600, home = 26, damping = 3.2, maxD = 1.5 } = {}) {
  const d = new Float32Array(N * 2); // x, y displacement
  const v = new Float32Array(N * 2);
  const nb = Array.from({ length: N }, () => []);
  const state = {
    tension,
    home,
    damping,
    maxD,
    grab: -1,
    grabX: 0,
    grabY: 0,
    cursor: null, // { x, y, vx, vy } in world units, or null
  };

  function neighbours(frame) {
    for (let i = 0; i < N; i++) nb[i].length = 0;
    for (let i = 0; i < N - 1; i++) {
      if (frame.cut[i]) continue;
      nb[i].push(i + 1);
      nb[i + 1].push(i);
    }
    for (const [i, j] of frame.links) {
      nb[i].push(j);
      nb[j].push(i);
    }
  }

  // live = frame.pos + displacement (scaled by how much this scene allows)
  function step(dt, frame, live) {
    neighbours(frame);
    const weight = frame.physics;
    const sub = 6;
    const h = dt / sub;
    const c = state.cursor;
    for (let s = 0; s < sub; s++) {
      for (let i = 0; i < N; i++) {
        const ix = i * 2;
        let fx = -state.home * d[ix] - state.damping * v[ix];
        let fy = -state.home * d[ix + 1] - state.damping * v[ix + 1];
        const list = nb[i];
        for (let k = 0; k < list.length; k++) {
          const j = list[k] * 2;
          fx += state.tension * (d[j] - d[ix]);
          fy += state.tension * (d[j + 1] - d[ix + 1]);
        }
        if (c && frame.rad[i] > 0.05) {
          // the cursor drags the string along as it passes through
          const px = frame.pos[i * 3] + d[ix];
          const py = frame.pos[i * 3 + 1] + d[ix + 1];
          const dx = px - c.x;
          const dy = py - c.y;
          const r2 = dx * dx + dy * dy;
          if (r2 < 0.8) {
            const g = (1 - r2 / 0.8) ** 2;
            fx += c.vx * 9 * g + dx * 6 * g;
            fy += c.vy * 9 * g + dy * 6 * g;
          }
        }
        // a grab holds a short stretch around the point, so the string bends smoothly
        const gi = state.grab;
        if (gi >= 0 && Math.abs(i - gi) <= 6) {
          const gw = Math.exp(-((i - gi) ** 2) / 10);
          const tx = state.grabX + (frame.pos[i * 3] - frame.pos[gi * 3]) * 0.8;
          const ty = state.grabY + (frame.pos[i * 3 + 1] - frame.pos[gi * 3 + 1]) * 0.8;
          fx += gw * (700 * (tx - (frame.pos[i * 3] + d[ix])) - 24 * v[ix]);
          fy += gw * (700 * (ty - (frame.pos[i * 3 + 1] + d[ix + 1])) - 24 * v[ix + 1]);
        }
        v[ix] += fx * h;
        v[ix + 1] += fy * h;
      }
      for (let i = 0; i < N * 2; i += 2) {
        d[i] += v[i] * h;
        d[i + 1] += v[i + 1] * h;
        const m = Math.hypot(d[i], d[i + 1]);
        const max = state.maxD * (0.4 + 0.6 * weight);
        if (m > max) {
          d[i] *= max / m;
          d[i + 1] *= max / m;
          v[i] *= 0.5;
          v[i + 1] *= 0.5;
        }
      }
    }
    for (let i = 0; i < N; i++) {
      live[i * 3] = frame.pos[i * 3] + d[i * 2] * weight;
      live[i * 3 + 1] = frame.pos[i * 3 + 1] + d[i * 2 + 1] * weight;
      live[i * 3 + 2] = frame.pos[i * 3 + 2];
    }
  }

  // a pluck: a kick around point i0 that then travels both ways
  function pluck(i0, strength = 9, dirX = 0, dirY = 1) {
    for (let i = Math.max(0, i0 - 10); i <= Math.min(N - 1, i0 + 10); i++) {
      const g = Math.exp(-((i - i0) ** 2) / 18);
      v[i * 2] += dirX * strength * g;
      v[i * 2 + 1] += dirY * strength * g;
    }
  }

  // how far each point is from home, 0..1 (for squash, glow, sparkle)
  function energy(i) {
    return Math.min(1, Math.hypot(d[i * 2], d[i * 2 + 1]) / state.maxD + Math.hypot(v[i * 2], v[i * 2 + 1]) * 0.08);
  }

  function still() {
    d.fill(0);
    v.fill(0);
  }

  return { state, step, pluck, energy, still, d, v };
}
