// Variant: Ink sketch (canvas 2D).
// A lab-notebook pen drawing. Exons are hatched bands with a sketchy double
// outline; introns are a thin single pen line; the spliceosome is a scribbled,
// cross-hatched circle. During recognition the splice sites get a pen tick and
// the branch point a small hand-drawn ring, like notes in a margin.
// Every stroke wobbles a little. The wobble is deterministic (seeded per bead
// and per stroke) so it never flickers; it "boils" to a new hand position about
// four times a second, and holds still when time is frozen (reduced motion).
import { BEADS } from '../model.js';
import { makeView, sizeCanvas } from '../view.js';

const N = BEADS.length;
const isExon = (i) => BEADS[i].kind === 'exon';
const smooth = (p, a, b) => {
  const t = Math.min(1, Math.max(0, (p - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// Deterministic noise in -1..1
function noise(a, b, c) {
  const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

export function create(mount, { palette }) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  mount.append(canvas);
  let ctx = canvas.getContext('2d');
  let pal = palette;
  let view = makeView(1, 1);

  // Per-bead scratch: screen position, tangent along the exon band, band degree.
  const sx = new Float32Array(N);
  const sy = new Float32Array(N);
  const tx = new Float32Array(N);
  const ty = new Float32Array(N);
  const deg = new Uint8Array(N);

  function render(state) {
    const { positions: P, bonds, blobs, alpha, p } = state;
    const s = view.scale;
    ctx.clearRect(0, 0, view.w, view.h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const boil = Math.floor(state.time * 4) % 3;
    const J = Math.max(0.6, s * 0.0026); // size of the hand wobble in px
    const jit = (i, salt) => noise(i, salt, boil) * J;

    for (let i = 0; i < N; i++) {
      const q = view.toScreen(P[i * 3], P[i * 3 + 1]);
      sx[i] = q.x;
      sy[i] = q.y;
      tx[i] = ty[i] = deg[i] = 0;
    }

    const exonBonds = [];
    const penBonds = [];
    for (const b of bonds) (isExon(b[0]) && isExon(b[1]) ? exonBonds : penBonds).push(b);
    for (const [i, j] of exonBonds) {
      const dx = sx[j] - sx[i];
      const dy = sy[j] - sy[i];
      const l = Math.hypot(dx, dy) || 1;
      tx[i] += dx / l;
      ty[i] += dy / l;
      tx[j] += dx / l;
      ty[j] += dy / l;
      deg[i]++;
      deg[j]++;
    }

    // A point on one side of the exon band (side = +1 / -1), with wobble.
    const h = Math.max(3.5, s * 0.026);
    const edge = (i, side, salt = 0) => {
      const l = Math.hypot(tx[i], ty[i]);
      const nx = l ? -ty[i] / l : 0;
      const ny = l ? tx[i] / l : 1;
      return { x: sx[i] + nx * h * side + jit(i, side * 7 + salt), y: sy[i] + ny * h * side + jit(i, side * 13 + salt + 1) };
    };
    const seg = (a, b) => {
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    };

    // 1. Spliceosome: scribbled outline + cross-hatching, behind the strand.
    for (const b of blobs) {
      const c = view.toScreen(b.x, b.y);
      const R = b.r * s;
      const seed = b.unit * 10 + b.part;
      ctx.strokeStyle = pal.splice;
      ctx.globalAlpha = b.a * 0.9;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      const steps = 40;
      const a0 = noise(seed, 1, 0) * Math.PI;
      for (let k = 0; k <= steps * 1.8; k++) {
        const th = a0 + (k / steps) * Math.PI * 2;
        const rr = R * (1 + 0.07 * noise(seed, k, boil) + 0.04 * Math.sin(th * 3 + seed));
        const x = c.x + Math.cos(th) * rr;
        const y = c.y + Math.sin(th) * rr;
        k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
      ctx.globalAlpha = b.a * 0.3;
      ctx.lineWidth = 1;
      ctx.beginPath();
      const gap = Math.max(4, R / 6);
      for (const dir of [1, -1]) {
        for (let d = -R + gap / 2; d < R; d += gap) {
          const half = Math.sqrt(R * R - d * d) * 0.92;
          // line at 45 deg (dir) offset d from the centre
          const ux = Math.SQRT1_2;
          const uy = Math.SQRT1_2 * dir;
          const mx = c.x - uy * d;
          const my = c.y + ux * d;
          const w = noise(seed, d, boil) * J;
          ctx.moveTo(mx - ux * half + w, my - uy * half);
          ctx.lineTo(mx + ux * half, my + uy * half + w);
        }
      }
      ctx.stroke();
    }

    // 2. Pen line: introns (and exon–intron links), branch link in splice ink.
    ctx.lineWidth = Math.max(1.4, s * 0.005);
    for (const [i, j, a, kind] of penBonds) {
      const branch = kind === 'branch';
      ctx.strokeStyle = branch ? pal.splice : pal.intron;
      ctx.globalAlpha = a;
      const x0 = sx[i] + jit(i, 2);
      const y0 = sy[i] + jit(i, 3);
      const x1 = sx[j] + jit(j, 2);
      const y1 = sy[j] + jit(j, 3);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo((x0 + x1) / 2 + jit(i, 4), (y0 + y1) / 2 + jit(i, 5), x1, y1);
      ctx.stroke();
    }

    // 3. Exons: double outline + diagonal hatch per nucleotide, caps at the ends.
    ctx.strokeStyle = pal.exon;
    for (const [i, j, a] of exonBonds) {
      ctx.globalAlpha = a;
      ctx.lineWidth = Math.max(1.3, s * 0.0038);
      ctx.beginPath();
      seg(edge(i, 1), edge(j, 1));
      seg(edge(i, -1), edge(j, -1));
      ctx.stroke();
      ctx.globalAlpha = a * 0.45;
      ctx.lineWidth = 1;
      ctx.beginPath();
      seg(edge(i, 1, 20), edge(j, 1, 20)); // second, looser pass of the pen
      seg(edge(i, -1, 20), edge(j, -1, 20));
      seg(edge(i, 1, 40), edge(j, -1, 40)); // hatch
      ctx.stroke();
    }
    ctx.lineWidth = Math.max(1.3, s * 0.0038);
    for (let i = 0; i < N; i++) {
      if (!isExon(i) || alpha[i] < 0.02 || deg[i] > 1) continue;
      ctx.globalAlpha = alpha[i];
      ctx.beginPath();
      if (deg[i] === 1) seg(edge(i, 1), edge(i, -1));
      else ctx.arc(sx[i], sy[i], h * 0.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 4. Margin notes: ticks at the splice sites, a ring round the branch point,
    //    and a small splice-ink tick where exons have been joined.
    const siteA = smooth(p, 0.16, 0.24) * (1 - smooth(p, 0.56, 0.62));
    ctx.strokeStyle = pal.splice;
    ctx.lineWidth = 1.6;
    if (siteA > 0.01) {
      for (const site of state.sites) {
        const a = siteA * alpha[site.bead];
        if (a < 0.01) continue;
        const c = view.toScreen(site.x, site.y);
        const r = Math.max(4, s * 0.022);
        ctx.globalAlpha = a;
        ctx.beginPath();
        if (site.type === 'bp') ctx.ellipse(c.x + jit(site.bead, 8), c.y, r * 1.1, r * 0.95, 0.3, 0.2, Math.PI * 2.15);
        else seg({ x: c.x + jit(site.bead, 9), y: c.y - r * 2 }, { x: c.x - jit(site.bead, 9), y: c.y + r * 2 });
        ctx.stroke();
      }
    }
    for (const [i, j, a, kind] of exonBonds) {
      if (kind !== 'junction') continue;
      ctx.globalAlpha = a;
      ctx.beginPath();
      const m = { x: (sx[i] + sx[j]) / 2, y: (sy[i] + sy[j]) / 2 };
      seg({ x: m.x + jit(i, 11), y: m.y - h * 1.5 }, { x: m.x - jit(i, 11), y: m.y + h * 1.5 });
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  return {
    render,
    resize(w, h, dpr) {
      ctx = sizeCanvas(canvas, w, h, dpr);
      view = makeView(w, h);
    },
    project: (x, y) => view.toScreen(x, y),
    setPalette(p) {
      pal = p;
    },
    destroy() {
      canvas.remove();
    },
  };
}
