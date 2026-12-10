// Concept E: a flat, poster-like SVG drawing of the splicing model state.
//   exons      thick flat bars (white; the middle exon turns yellow when it can be clicked)
//   introns    a thin, dimmer line; the lariat is the same line closed into a ring + tail
//   spliceosome one flat red disc per splicing event (state.blobs)
//   sites      small yellow ticks (splice sites) and a dot (branch point) while they are in play
// Draws exactly what getState() returns: no bond is drawn that is not in state.bonds.
import { BEADS, getState } from '../../../hero/model.js';
import { makeView } from '../../../hero/view.js';

const NS = 'http://www.w3.org/2000/svg';
const smooth = (p, a, b) => {
  const t = Math.min(1, Math.max(0, (p - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const isExon = (i) => BEADS[i].kind === 'exon';
const f = (v) => v.toFixed(1);

// ---------------------------------------------------------------------------
// Framing. The model keeps everything inside BOUNDS, sized for the long
// pre-mRNA. Once the strand folds up, the drawing is much smaller, so the
// "camera" zooms in. The zoom is precomputed per progress value from the
// extent of everything visible nearby (so nothing can leave the frame), then
// smoothed so it changes gently.
const SAMPLES = 200;
const WIN = 10; // ± samples looked at when taking the extent (anticipates growth)
const AVG = 6; // ± samples for smoothing (≤ WIN keeps the guarantee)
const PAD = 0.06; // world units around the drawing
let extents = null; // [skip 0|1][i] = {x0,x1,y0,y1}

function extentOf(state) {
  const { positions: P, alpha } = state;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const add = (x, y, rx, ry) => {
    x0 = Math.min(x0, x - rx); x1 = Math.max(x1, x + rx);
    y0 = Math.min(y0, y - ry); y1 = Math.max(y1, y + ry);
  };
  for (let i = 0; i < alpha.length; i++) if (alpha[i] > 0.02) add(P[i * 3], P[i * 3 + 1], 0, 0);
  for (const b of state.blobs) if (b.a > 0.02) add(b.x, b.y, b.r, b.r);
  for (const l of state.labels) add(l.x, l.y, l.text.length * 0.011 + 0.03, 0.05);
  if (x0 === Infinity) return null;
  return { x0, x1, y0, y1 };
}

function precompute() {
  extents = [false, true].map((skip) => {
    const raw = [];
    for (let i = 0; i <= SAMPLES; i++) raw.push(extentOf(getState(i / SAMPLES, { skip })));
    return raw.map((_, i) => {
      let u = null;
      for (let j = Math.max(0, i - WIN); j <= Math.min(SAMPLES, i + WIN); j++) {
        const e = raw[j];
        if (!e) continue;
        u = u ? { x0: Math.min(u.x0, e.x0), x1: Math.max(u.x1, e.x1), y0: Math.min(u.y0, e.y0), y1: Math.max(u.y1, e.y1) } : { ...e };
      }
      return u;
    });
  });
}

function makeFrames(w, h, base, maxZoom) {
  return extents.map((list) => {
    const fit = list.map((e) => {
      if (!e) return { s: base, cx: 0, cy: 0 };
      const bw = e.x1 - e.x0 + 2 * PAD;
      const bh = e.y1 - e.y0 + 2 * PAD;
      return { s: Math.min(base * maxZoom, w / bw, h / bh), cx: (e.x0 + e.x1) / 2, cy: (e.y0 + e.y1) / 2 };
    });
    // erosion (the tightest scale nearby), then a moving average: never larger than allowed
    const ero = fit.map((_, i) => {
      let m = Infinity;
      for (let j = Math.max(0, i - WIN); j <= Math.min(SAMPLES, i + WIN); j++) m = Math.min(m, fit[j].s);
      return m;
    });
    return fit.map((_, i) => {
      let s = 0, cx = 0, cy = 0, n = 0;
      for (let j = Math.max(0, i - AVG); j <= Math.min(SAMPLES, i + AVG); j++) {
        s += ero[j]; cx += fit[j].cx; cy += fit[j].cy; n++;
      }
      return { s: s / n, cx: cx / n, cy: cy / n };
    });
  });
}

export function createPosterSplice(mount, colors) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'splice-svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  mount.append(svg);

  const layer = (name) => {
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', name);
    svg.append(g);
    return g;
  };
  const L = {
    blobs: layer('l-blobs'),
    thin: layer('l-thin'),
    thick: layer('l-thick'),
    marks: layer('l-marks'),
    labels: layer('l-labels'),
    hit: layer('l-hit'),
  };

  // Element pools, reused frame to frame.
  const pools = new Map();
  function pool(g, tag, n) {
    const key = g.getAttribute('class') + tag;
    let list = pools.get(key);
    if (!list) pools.set(key, (list = []));
    while (list.length < n) {
      const el = document.createElementNS(NS, tag);
      g.append(el);
      list.push(el);
    }
    for (let k = 0; k < list.length; k++) list[k].style.display = k < n ? '' : 'none';
    return list;
  }

  const hit = document.createElementNS(NS, 'rect');
  hit.setAttribute('class', 'exon2-hit');
  hit.setAttribute('fill', 'transparent');
  L.hit.append(hit);

  let W = 1, H = 1;
  let frames = null;
  let view = makeView(1, 1);
  let hover = false;
  let last = null;
  if (!extents) precompute();

  // The view for this frame: the precomputed zoom, centred so the actual
  // drawing stays inside the figure.
  function frameView(state) {
    const list = frames[state.skip ? 1 : 0];
    const f = state.p * SAMPLES;
    const i = Math.min(SAMPLES - 1, Math.floor(f));
    const t = f - i;
    const a = list[i], b = list[i + 1];
    const s = a.s + (b.s - a.s) * t;
    let cx = a.cx + (b.cx - a.cx) * t;
    let cy = a.cy + (b.cy - a.cy) * t;
    const e = extentOf(state);
    if (e) {
      const hw = W / 2 / s - PAD, hh = H / 2 / s - PAD;
      if (e.x1 - e.x0 <= 2 * hw) cx = Math.min(Math.max(cx, e.x1 - hw), e.x0 + hw);
      if (e.y1 - e.y0 <= 2 * hh) cy = Math.min(Math.max(cy, e.y1 - hh), e.y0 + hh);
    }
    return { scale: s, toScreen: (x, y) => ({ x: W / 2 + (x - cx) * s, y: H / 2 - (y - cy) * s }) };
  }

  hit.addEventListener('pointerenter', () => {
    hover = true;
    if (last) render(last);
  });
  hit.addEventListener('pointerleave', () => {
    hover = false;
    if (last) render(last);
  });

  function render(state) {
    last = state;
    if (!frames) return;
    view = frameView(state);
    const { positions: P, bonds, blobs, p } = state;
    const s = view.scale;
    const X = (i) => view.toScreen(P[i * 3], P[i * 3 + 1]);
    const barH = Math.max(7, s * 0.068);
    const thinW = Math.max(2, s * 0.0085);
    const e2 = state.clickBeads;
    const e2Lit = state.clickable;

    // --- Thin bonds (anything touching an intron) chain into runs in index order.
    // Thick bonds (exon to exon, including the new exon–exon junctions) are walked
    // as a chain, so each finished stretch is one bar; colour changes happen at
    // the middle of a junction, where the notch hides the seam.
    const thinRuns = [];
    const extraThin = [];
    const next = new Map();
    const hasIn = new Set();
    for (const b of bonds) {
      const [i, j, a, kind] = b;
      if (kind === 'branch') {
        extraThin.push(b);
        continue;
      }
      if (isExon(i) && isExon(j)) {
        next.set(i, b);
        hasIn.add(j);
        continue;
      }
      const lastRun = thinRuns[thinRuns.length - 1];
      if (lastRun && lastRun.end === i && Math.abs(lastRun.a - a) < 1e-3) {
        lastRun.pts.push(j);
        lastRun.end = j;
      } else thinRuns.push({ pts: [i, j], end: j, a });
    }
    const groupOf = (i) => (e2.includes(i) ? 2 : 0);
    const thickRuns = []; // { pts: [{x,y}], a, group }
    const joinsAt = [];
    for (const startBead of next.keys()) {
      if (hasIn.has(startBead)) continue;
      let i = startBead;
      let run = { pts: [X(i)], a: next.get(i)[2], group: groupOf(i) };
      thickRuns.push(run);
      let guard = 0;
      while (next.has(i) && guard++ < 400) {
        const [, j, a, kind] = next.get(i);
        const q = X(j);
        if (kind === 'junction') {
          const P0 = run.pts[run.pts.length - 1];
          const mid = { x: (P0.x + q.x) / 2, y: (P0.y + q.y) / 2, ang: Math.atan2(q.y - P0.y, q.x - P0.x) };
          run.pts.push(mid);
          joinsAt.push({ ...mid, a });
          run = { pts: [mid, q], a, group: groupOf(j) };
          thickRuns.push(run);
        } else if (Math.abs(a - run.a) > 1e-3 || groupOf(j) !== run.group) {
          const P0 = run.pts[run.pts.length - 1];
          run = { pts: [P0, q], a, group: groupOf(j) };
          thickRuns.push(run);
        } else run.pts.push(q);
        i = j;
      }
    }

    // Spliceosome: flat discs
    const discs = pool(L.blobs, 'circle', blobs.length);
    blobs.forEach((b, k) => {
      const c = view.toScreen(b.x, b.y);
      const el = discs[k];
      el.setAttribute('cx', f(c.x));
      el.setAttribute('cy', f(c.y));
      el.setAttribute('r', f(b.r * s * Math.sqrt(b.a))); // flat colour: it grows in and shrinks away
      el.setAttribute('fill', colors.splice);
    });

    // Thin runs: smoothed paths through the bead positions (clean rings for the lariat).
    const thin = pool(L.thin, 'path', thinRuns.length + extraThin.length);
    thinRuns.forEach((r, k) => {
      const el = thin[k];
      el.setAttribute('d', smoothPath(r.pts.map(X)));
      style(el, colors.intron, thinW, r.a, 'round');
    });
    extraThin.forEach(([i, j, a], k) => {
      const el = thin[thinRuns.length + k];
      const A = X(i);
      const B = X(j);
      el.setAttribute('d', `M${f(A.x)},${f(A.y)}L${f(B.x)},${f(B.y)}`);
      style(el, colors.intron, thinW, a, 'round');
    });

    // Thick runs: flat bars (butt caps, mitred joins).
    const thick = pool(L.thick, 'path', thickRuns.length);
    thickRuns.forEach((r, k) => {
      const el = thick[k];
      el.setAttribute('d', r.pts.map((q, n) => `${n ? 'L' : 'M'}${f(q.x)},${f(q.y)}`).join(''));
      const lit = r.group === 2 && e2Lit;
      style(el, lit ? (hover ? colors.exonHover : colors.exonLit) : colors.exon, barH, r.a, 'butt');
      el.setAttribute('stroke-linejoin', 'miter');
    });

    // Marks: junction notches (where exons were joined), splice-site ticks, branch-point dot.
    const joins = joinsAt;
    const siteA = smooth(p, 0.16, 0.24) * (1 - smooth(p, 0.5, 0.58));
    const sites = siteA > 0.01 ? state.sites : [];
    const marks = pool(L.marks, 'path', joins.length + sites.length);
    joins.forEach((m, k) => {
      // a clean notch across the bar, square to it
      const nx = -Math.sin(m.ang) * (barH / 2 + 1);
      const ny = Math.cos(m.ang) * (barH / 2 + 1);
      const el = marks[k];
      el.setAttribute('d', `M${f(m.x - nx)},${f(m.y - ny)}L${f(m.x + nx)},${f(m.y + ny)}`);
      style(el, colors.bg, Math.max(3, barH * 0.12), m.a, 'butt');
    });
    sites.forEach((site, k) => {
      const c = view.toScreen(site.x, site.y);
      const el = marks[joins.length + k];
      const r = Math.max(4, s * 0.016);
      const a = siteA * state.alpha[site.bead];
      if (site.type === 'bp') {
        el.setAttribute('d', `M${f(c.x - r)},${f(c.y)}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`);
        el.setAttribute('fill', colors.mark);
        el.setAttribute('stroke', 'none');
        el.setAttribute('opacity', a.toFixed(3));
      } else {
        el.setAttribute('d', `M${f(c.x)},${f(c.y - r * 2.2)}L${f(c.x)},${f(c.y + r * 2.2)}`);
        style(el, colors.mark, Math.max(3, s * 0.011), a, 'butt');
        el.setAttribute('fill', 'none');
      }
    });

    // Labels: plain words in small flat yellow tags; a tag that would overlap
    // another drops to the next lane below.
    const fs = Math.round(Math.min(16, Math.max(12, s * 0.04)));
    const tags = pool(L.labels, 'g', state.labels.length);
    const placed = [];
    const order = state.labels.map((l, k) => k).sort((a, b) => state.labels[a].x - state.labels[b].x);
    for (const k of order) {
      const lab = state.labels[k];
      const g = tags[k];
      if (!g.firstChild) g.append(document.createElementNS(NS, 'rect'), document.createElementNS(NS, 'text'));
      const [rect, text] = g.childNodes;
      const c = view.toScreen(lab.x, lab.y);
      const w = lab.text.length * fs * 0.53 + fs * 0.9; // flat tag, no measuring per frame
      const h = fs * 1.56;
      let y = c.y;
      for (let tries = 0; tries < 3; tries++) {
        const hitIt = placed.some((r) => Math.abs(r.x - c.x) < (r.w + w) / 2 + 4 && Math.abs(r.y - y) < h + 2);
        if (!hitIt) break;
        y += lab.y < 0.1 ? h + 3 : -(h + 3);
      }
      placed.push({ x: c.x, y, w });
      text.textContent = lab.text;
      text.setAttribute('x', f(c.x));
      text.setAttribute('y', f(y + fs * 0.35));
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('font-size', fs);
      text.setAttribute('font-family', colors.font);
      text.setAttribute('font-weight', '600');
      text.setAttribute('fill', colors.ink);
      rect.setAttribute('x', f(c.x - w / 2));
      rect.setAttribute('y', f(y - h / 2));
      rect.setAttribute('width', f(w));
      rect.setAttribute('height', f(h));
      rect.setAttribute('fill', colors.mark);
      g.setAttribute('opacity', lab.a.toFixed(3));
    }

    // Click target for exon 2 (only while state.clickable).
    if (state.clickable) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const i of e2) {
        const q = X(i);
        x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x);
        y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
      }
      const pad = Math.max(10, barH);
      hit.setAttribute('x', f(x0 - 4));
      hit.setAttribute('y', f(y0 - pad));
      hit.setAttribute('width', f(x1 - x0 + 8));
      hit.setAttribute('height', f(y1 - y0 + pad * 2));
      hit.style.display = '';
      hit.style.cursor = 'pointer';
    } else {
      hit.style.display = 'none';
      hover = false;
    }
  }

  return {
    svg,
    hit,
    render,
    resize(w, h) {
      W = Math.max(1, w);
      H = Math.max(1, h);
      view = makeView(W, H);
      frames = makeFrames(W, H, view.scale, 2.4);
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      svg.setAttribute('width', w);
      svg.setAttribute('height', h);
      if (last) render(last);
    },
    destroy() {
      svg.remove();
    },
  };
}

function style(el, color, width, opacity, cap) {
  el.setAttribute('fill', 'none');
  el.setAttribute('stroke', color);
  el.setAttribute('stroke-width', f(width));
  el.setAttribute('stroke-linecap', cap);
  el.setAttribute('opacity', Math.max(0, Math.min(1, opacity)).toFixed(3));
}

// Quadratic smoothing through midpoints: a clean curve through the beads.
function smoothPath(pts) {
  if (pts.length < 3) return pts.map((q, n) => `${n ? 'L' : 'M'}${f(q.x)},${f(q.y)}`).join('');
  let d = `M${f(pts[0].x)},${f(pts[0].y)}`;
  for (let k = 1; k < pts.length - 1; k++) {
    const m = { x: (pts[k].x + pts[k + 1].x) / 2, y: (pts[k].y + pts[k + 1].y) / 2 };
    d += `Q${f(pts[k].x)},${f(pts[k].y)} ${f(m.x)},${f(m.y)}`;
  }
  const z = pts[pts.length - 1];
  return d + `L${f(z.x)},${f(z.y)}`;
}
