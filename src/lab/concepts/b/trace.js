// Concept B's strip renderer: the splicing model drawn as a sequencing
// printout. Each nucleotide is its base letter in the Sanger-trace colours
// (A green, C blue, G black, U red). Exons are bold capitals at full strength,
// introns lowercase and faint. When the strip is too small for letters, each
// nucleotide becomes a coloured bar (a colour-coded read), same rules.
//
// The strip is short and wide, so instead of one fixed framing the camera fits
// whatever is on screen at this stage (a pre-computed table per progress, so it
// never lags or jitters). Isotropic: shapes are never squashed. Everything is
// drawn inside the canvas; the canvas is the strip's own area.
//
// Draws only what getState() returns: bonds from `bonds`, one cluster per
// entry in `blobs`. The strip is too slim for the model's labels; the stage
// caption beside it and the labelled intron bands on the page do that job.
import { BEADS, N, SPACING, getState, blobPoints } from '../../../hero/model.js';
import { sizeCanvas } from '../../../hero/view.js';

export const BASE = { A: '#1E9E48', C: '#2459D6', G: '#000000', U: '#E0322B' };
const SITE_RED = '#E0322B';
const MONO = "'IBM Plex Mono', ui-monospace, Menlo, monospace";

// Framing table: for each progress step, the extent of the nucleotides that
// are clearly there, widened over neighbouring steps so the zoom changes
// smoothly.
const STEPS = 200;
function buildTable(skip) {
  const raw = [];
  for (let k = 0; k <= STEPS; k++) {
    const s = getState(k / STEPS, { skip, time: 0 });
    let xa = 0.18;
    let y0 = -0.04;
    let y1 = 0.04;
    for (let i = 0; i < N; i++) {
      // a released lariat is allowed to lift out of the frame as it fades
      if (s.alpha[i] < 0.75) continue;
      const x = Math.abs(s.positions[i * 3]);
      const y = s.positions[i * 3 + 1];
      if (x > xa) xa = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    raw.push({ xa, y0, y1 });
  }
  const R = 7; // window (in steps) for smoothing
  return raw.map((_, k) => {
    let xa = 0;
    let y0 = 0;
    let y1 = 0;
    for (let j = Math.max(0, k - R); j <= Math.min(STEPS, k + R); j++) {
      xa = Math.max(xa, raw[j].xa);
      y0 = Math.min(y0, raw[j].y0);
      y1 = Math.max(y1, raw[j].y1);
    }
    return { xa, y0, y1 };
  });
}
let TABLES = null;
function frameFor(p, skip) {
  TABLES ??= { false: buildTable(false), true: buildTable(true) };
  const t = TABLES[skip];
  const f = Math.min(STEPS, Math.max(0, p * STEPS));
  const a = t[Math.floor(f)];
  const b = t[Math.ceil(f)];
  const w = f - Math.floor(f);
  return { xa: a.xa + (b.xa - a.xa) * w, y0: a.y0 + (b.y0 - a.y0) * w, y1: a.y1 + (b.y1 - a.y1) * w };
}

const smooth = (p, a, b) => {
  const t = Math.min(1, Math.max(0, (p - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function createTrace(mount) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  mount.append(canvas);
  let ctx = canvas.getContext('2d');
  let W = 1;
  let H = 1;
  const cam = { s: 1, cy: 0, ready: false };
  const sx = new Float32Array(N);
  const sy = new Float32Array(N);
  const isSite = new Uint8Array(N);

  const toScreen = (x, y) => ({ x: W / 2 + x * cam.s, y: H / 2 - (y - cam.cy) * cam.s });

  function updateCamera(state, snap) {
    const fr = frameFor(state.p, state.skip);
    const padX = 12;
    const padY = 9;
    const maxS = 10.5 / SPACING; // never more than ~10px between letters
    const s = Math.min(maxS, (W - 2 * padX) / (2 * fr.xa + 2 * SPACING), (H - 2 * padY) / (fr.y1 - fr.y0 + 2 * SPACING));
    const cy = (fr.y0 + fr.y1) / 2;
    if (snap || !cam.ready) {
      cam.s = s;
      cam.cy = cy;
      cam.ready = true;
    } else {
      // fast when zooming out (nothing may leave the canvas), gentle when zooming in
      const k = s < cam.s ? 0.5 : 0.2;
      cam.s += (s - cam.s) * k;
      cam.cy += (cy - cam.cy) * 0.35;
    }
    cam.settled = Math.abs(s - cam.s) < s * 0.002 && Math.abs(cy - cam.cy) * cam.s < 0.3;
  }

  function render(state, { snap = false } = {}) {
    updateCamera(state, snap);
    const { positions: P, bonds, blobs, alpha, brightness, p } = state;
    ctx.clearRect(0, 0, W, H);
    for (let i = 0; i < N; i++) {
      const q = toScreen(P[i * 3], P[i * 3 + 1]);
      sx[i] = q.x;
      sy[i] = q.y;
    }
    const gap = cam.s * SPACING; // px between neighbouring nucleotides
    const letters = gap >= 5.6;
    const fs = Math.min(14, gap * 1.32);

    // 1. Spliceosome: one cluster of fine grey dots per splicing event.
    ctx.fillStyle = '#000';
    for (const b of blobs) {
      const pts = blobPoints(b, 110, 0);
      ctx.globalAlpha = b.a * 0.4;
      const d = Math.max(1, Math.min(2, gap * 0.22));
      for (const q of pts) {
        const c = toScreen(q.x, q.y);
        ctx.fillRect(c.x - d / 2, c.y - d / 2, d, d);
      }
    }

    // 2. Bonds. Backbone links are hairlines between letters (a cut shows as a
    // missing link); the 2'-5' branch link is a red arc; a new exon-exon join is
    // a heavy black link.
    const trim = letters ? fs * 0.38 : 0;
    ctx.lineCap = 'butt';
    for (const [i, j, a, kind] of bonds) {
      const dx = sx[j] - sx[i];
      const dy = sy[j] - sy[i];
      const l = Math.hypot(dx, dy) || 1;
      if (kind === 'branch') {
        const lar = state.lariats.reduce((m, q) =>
          Math.hypot(q.x - P[i * 3], q.y - P[i * 3 + 1]) < Math.hypot(m.x - P[i * 3], m.y - P[i * 3 + 1]) ? q : m,
        );
        const lc = toScreen(lar.x, lar.y);
        const mx = (sx[i] + sx[j]) / 2;
        const my = (sy[i] + sy[j]) / 2;
        ctx.strokeStyle = SITE_RED;
        ctx.globalAlpha = a;
        ctx.lineWidth = Math.max(1.2, gap * 0.2);
        ctx.beginPath();
        ctx.moveTo(sx[i], sy[i]);
        ctx.quadraticCurveTo(mx + (lc.x - mx) * 0.4, my + (lc.y - my) * 0.4, sx[j], sy[j]);
        ctx.stroke();
        continue;
      }
      if (letters && l < trim * 2 + 1) continue;
      // while the strand drifts in, a link shows once its two letters are close
      if (kind !== 'junction' && l > gap * 3.5 + trim * 2) continue;
      const ux = dx / l;
      const uy = dy / l;
      const exon = BEADS[i].kind === 'exon' && BEADS[j].kind === 'exon';
      if (kind === 'junction') {
        ctx.strokeStyle = '#000';
        ctx.globalAlpha = a;
        ctx.lineWidth = Math.max(2, gap * 0.32);
      } else {
        ctx.strokeStyle = '#000';
        ctx.globalAlpha = a * (exon ? 0.55 : 0.22);
        ctx.lineWidth = letters ? 1 : Math.max(0.75, gap * 0.25);
      }
      ctx.beginPath();
      ctx.moveTo(sx[i] + ux * trim, sy[i] + uy * trim);
      ctx.lineTo(sx[j] - ux * trim, sy[j] - uy * trim);
      ctx.stroke();
    }

    // 3. Splice sites in play: a black frame round the base (like a selected
    // base in a trace viewer) from recognition until the intron leaves.
    isSite.fill(0);
    for (const site of state.sites) isSite[site.bead] = 1;
    const siteA = smooth(p, 0.16, 0.24);

    // 4. Nucleotides.
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const exonFont = `600 ${fs.toFixed(1)}px ${MONO}`;
    const intronFont = `400 ${(fs * 0.96).toFixed(1)}px ${MONO}`;
    for (let i = 0; i < N; i++) {
      const a = alpha[i];
      if (a < 0.01) continue;
      const bead = BEADS[i];
      const exon = bead.kind === 'exon';
      const col = BASE[bead.letter.toUpperCase()];
      const strength = exon ? 1 : Math.min(1, brightness[i] * 1.0);
      if (isSite[i] && siteA > 0.01 && a > 0.05) {
        const bw = letters ? fs * 0.82 : Math.max(3, gap * 1.1);
        const bh = letters ? fs * 1.18 : Math.max(8, gap * 2.6);
        ctx.globalAlpha = a * siteA;
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1;
        ctx.strokeRect(Math.round(sx[i] - bw / 2) + 0.5, Math.round(sy[i] - bh / 2) + 0.5, Math.round(bw), Math.round(bh));
      }
      ctx.fillStyle = col;
      ctx.globalAlpha = a * strength * (isSite[i] ? 1 - 0.4 * (1 - siteA) : 1);
      if (letters) {
        ctx.font = exon ? exonFont : intronFont;
        ctx.fillText(bead.letter, sx[i], sy[i] + (exon ? fs * 0.04 : -fs * 0.04));
      } else {
        const bw = Math.max(1.2, gap * 0.78);
        const bh = exon ? Math.max(7, gap * 2.4) : Math.max(4, gap * 1.4);
        ctx.fillRect(sx[i] - bw / 2, sy[i] - bh / 2, bw, bh);
      }
    }

    // 5. The middle exon is clickable at the end: dotted underline under it.
    if (state.clickable) {
      const ids = state.clickBeads;
      const a = ids[0];
      const b = ids[ids.length - 1];
      const y = Math.max(...ids.map((i) => sy[i])) + (letters ? fs * 0.75 : gap * 1.8);
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(sx[a] - gap * 0.4, y);
      ctx.lineTo(sx[b] + gap * 0.4, y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.globalAlpha = 1;
    return cam.settled; // false while the camera is still moving to its framing
  }

  return {
    render,
    resize(w, h, dpr) {
      W = w;
      H = h;
      ctx = sizeCanvas(canvas, w, h, dpr);
      cam.ready = false;
    },
    // screen position of a bead (for hit testing the clickable exon)
    beadScreen: (i) => ({ x: sx[i], y: sy[i] }),
    gap: () => cam.s * SPACING,
    canvas,
    destroy() {
      canvas.remove();
    },
  };
}
