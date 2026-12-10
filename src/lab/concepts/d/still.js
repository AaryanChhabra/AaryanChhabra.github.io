// List view figure: still frames of the splicing model on a 2D canvas, with a
// step button per stage. No continuous animation (used for reduced motion and
// on phones), and no three.js, so the list view stays light.
import { getState, STAGES, STAGE_FRAMES, BEADS, N, SEGMENT_RANGES, BOUNDS } from '../../../hero/model.js';
import { makeView, sizeCanvas } from '../../../hero/view.js';
import { COLORS } from './colors.js';
import { caption as captionFor } from './captions.js';

export function createStill(figure) {
  const canvas = figure.querySelector('canvas');
  const frame = figure.querySelector('.still-frame');
  const caption = figure.querySelector('.still-caption');
  const skipBtn = figure.querySelector('.still-skip');
  const steps = [...figure.querySelectorAll('[data-step]')];
  let step = 0;
  let skip = false;
  let visible = false;
  let view = null;
  let state = null;

  function draw() {
    if (!visible) return;
    const w = frame.clientWidth;
    const h = frame.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ctx = sizeCanvas(canvas, w, h, dpr);
    state = getState(STAGE_FRAMES[step], { skip, time: 0 });
    view = fitView(state, w, h);
    const { positions: P, alpha, bonds, blobs, labels } = state;
    const at = (i) => view.toScreen(P[i * 3], P[i * 3 + 1]);
    const unit = view.scale * 0.021; // one nucleotide, in px
    ctx.clearRect(0, 0, w, h);

    // Spliceosome: a soft cluster of dots.
    for (const b of blobs) {
      const c = view.toScreen(b.x, b.y);
      const r = b.r * view.scale;
      const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
      g.addColorStop(0, rgba(COLORS.splice, 0.22 * b.a));
      g.addColorStop(1, rgba(COLORS.splice, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.fill();
      for (let k = 0; k < 70; k++) {
        const a = rnd(k + b.unit * 100, 1) * Math.PI * 2;
        const rr = Math.sqrt(rnd(k + b.unit * 100, 2)) * r * 0.92;
        ctx.fillStyle = rgba(COLORS.splice, 0.55 * b.a);
        ctx.beginPath();
        ctx.arc(c.x + Math.cos(a) * rr, c.y + Math.sin(a) * rr, Math.max(1, unit * 0.28), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Bonds
    ctx.lineCap = 'round';
    for (const [i, j, a, kind] of bonds) {
      const A = at(i);
      const B = at(j);
      const ex = BEADS[i].kind === 'exon' && BEADS[j].kind === 'exon';
      ctx.strokeStyle = rgba(kind === 'branch' ? COLORS.splice : ex ? COLORS.exon : COLORS.intron, a);
      ctx.lineWidth = kind === 'branch' ? unit * 0.45 : ex ? unit * 0.5 : unit * 0.3;
      ctx.beginPath();
      ctx.moveTo(A.x, A.y);
      ctx.lineTo(B.x, B.y);
      ctx.stroke();
    }

    // Beads, back to front, with a soft highlight so they read as glossy.
    const order = [...Array(N).keys()].sort((a, b) => P[a * 3 + 2] - P[b * 3 + 2]);
    for (const i of order) {
      if (alpha[i] < 0.02) continue;
      const q = at(i);
      const ex = BEADS[i].kind === 'exon';
      const r = unit * (ex ? 0.5 : 0.32) * (1 + P[i * 3 + 2] * 0.6);
      const base = ex ? COLORS.exon : COLORS.intron;
      const g = ctx.createRadialGradient(q.x - r * 0.35, q.y - r * 0.4, r * 0.1, q.x, q.y, r);
      g.addColorStop(0, rgba(mix(base, '#ffffff', 0.55), alpha[i]));
      g.addColorStop(1, rgba(base, alpha[i]));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(q.x, q.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Exon-exon junctions: a thin dark seam across the strand, so the exons stay countable.
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 1.5;
    for (const [i, j, , kind] of bonds) {
      if (kind !== 'junction') continue;
      const A = at(i);
      const B = at(j);
      const len = Math.hypot(B.x - A.x, B.y - A.y) || 1;
      const nx = -(B.y - A.y) / len;
      const ny = (B.x - A.x) / len;
      const mx = (A.x + B.x) / 2;
      const my = (A.y + B.y) / 2;
      ctx.beginPath();
      ctx.moveTo(mx - nx * unit * 0.8, my - ny * unit * 0.8);
      ctx.lineTo(mx + nx * unit * 0.8, my + ny * unit * 0.8);
      ctx.stroke();
    }

    // Plain-language labels (nudged down if two would overlap)
    const fs = Math.max(11, Math.min(13, w / 50));
    ctx.font = `500 ${fs}px Onest, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const placed = [];
    for (const l of labels) {
      const q = view.toScreen(l.x, l.y);
      const half = ctx.measureText(l.text).width / 2 + 3;
      let y = q.y;
      for (let k = 0; k < 4 && placed.some((b) => Math.abs(b.x - q.x) < b.half + half && Math.abs(b.y - y) < fs + 2); k++) y += fs + 3;
      placed.push({ x: q.x, y, half });
      ctx.fillStyle = rgba(COLORS.ink, Math.min(1, l.a * 1.2));
      ctx.fillText(l.text, q.x, y);
    }

    const st = STAGES[step];
    const text = captionFor(step + 1, skip, { interactive: false });
    caption.textContent = text;
    canvas.setAttribute('aria-label', `Step ${step + 1} of 5, ${st.name}: ${text}`);
    steps.forEach((b, k) => b.setAttribute('aria-pressed', String(k === step)));
    skipBtn.hidden = step !== 4 && !skip;
    skipBtn.textContent = skip ? 'Include the middle exon' : 'Skip the middle exon';
    canvas.style.cursor = state.clickable ? 'pointer' : '';
  }

  figure.addEventListener('click', (e) => {
    const b = e.target.closest('[data-step]');
    if (b) {
      step = Number(b.dataset.step);
      draw();
    }
  });
  skipBtn.addEventListener('click', () => {
    skip = !skip;
    draw();
  });
  // Clicking exon 2 in the finished RNA also skips it.
  canvas.addEventListener('click', (e) => {
    if (!state?.clickable || !view) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const { start, end } = SEGMENT_RANGES.E2;
    for (let i = start; i <= end; i++) {
      const q = view.toScreen(state.positions[i * 3], state.positions[i * 3 + 1]);
      if (Math.hypot(q.x - x, q.y - y) < 14) {
        skip = true;
        draw();
        return;
      }
    }
  });
  const ro = new ResizeObserver(() => draw());
  ro.observe(frame);

  return {
    show() {
      visible = true;
      draw();
    },
    hide() {
      visible = false;
    },
  };
}

// Frame the visible molecule (zooming in up to 2.2x on the later, smaller
// stages) instead of the whole model box, so the still reads on a phone.
function fitView(state, w, h) {
  const base = makeView(w, h);
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  const P = state.positions;
  for (let i = 0; i < N; i++) {
    if (state.alpha[i] < 0.05) continue;
    x0 = Math.min(x0, P[i * 3]);
    x1 = Math.max(x1, P[i * 3]);
    y0 = Math.min(y0, P[i * 3 + 1]);
    y1 = Math.max(y1, P[i * 3 + 1]);
  }
  for (const b of state.blobs) {
    x0 = Math.min(x0, b.x - b.r);
    x1 = Math.max(x1, b.x + b.r);
    y0 = Math.min(y0, b.y - b.r);
    y1 = Math.max(y1, b.y + b.r);
  }
  if (!Number.isFinite(x0)) return base;
  // keep room for labels, and stay inside the model's own box
  x0 = Math.max(BOUNDS.xMin, x0 - 0.12);
  x1 = Math.min(BOUNDS.xMax, x1 + 0.12);
  y0 = Math.max(BOUNDS.yMin, y0 - 0.16);
  y1 = Math.min(BOUNDS.yMax, y1 + 0.16);
  const scale = Math.min(w / (x1 - x0), h / (y1 - y0), base.scale * 2.2);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  return { w, h, scale, toScreen: (x, y) => ({ x: w / 2 + (x - cx) * scale, y: h / 2 - (y - cy) * scale }) };
}

function rnd(i, s) {
  const x = Math.sin(i * 91.7 + s * 47.3) * 43758.5453;
  return x - Math.floor(x);
}
function hex(c) {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgba(c, a) {
  const [r, g, b] = hex(c);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}
function mix(a, b, t) {
  const A = hex(a);
  const B = hex(b);
  return '#' + A.map((v, k) => Math.round(v + (B[k] - v) * t).toString(16).padStart(2, '0')).join('');
}
