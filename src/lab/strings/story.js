// String mocks (J-M): what the string does at every point of the scroll.
//
// The string is one piece of RNA "material": N points that keep their identity
// through the whole page. The story places those points, colours them and says
// where the material is cut or joined; each mock only decides how a point looks
// (light, beads, ribbon, rope). Scene values are illustrative shapes, not data.
//
//   phase 0      hero: a long exon-intron-exon string, waving
//   phase 1..2   every gene arrives in pieces: the intron glows so you can find it
//   phase 2..3   the intron loops out: one generic cluster (the spliceosome) gathers
//                and the intron stands up as an open arch
//   phase 3..4   the intron is cut at its start and curls into a lariat that is still
//                attached to the next exon; then the exons are joined and the lariat
//                is let go at the same instant, and drifts off
//   phase 4..5   six letters: two possible cut points; the one with the better six
//                letters wins, and the loop forms there
//
// Colour weights per point (w, 4 per point): exon, intron, site (the six letters), quiet.

export const N = 220;
export const EX_N = 40; // points per extra (thin arcs and ghost loops)
export const MAX_EXTRAS = 24;
export const STEP_COUNT = 4;
export const INTRON = [66, 153]; // first intron point, first point after it

// gene layout used by the hero, the splicing chapter and the reporter
const I5 = 66; // first intron point (INTRON[0])
const I3 = 153; // first point of the downstream exon (INTRON[1])
const BP = 0.84; // branch point, as a fraction of the intron (near its 3' end)

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const sm = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
const bump = (l, a, b) => sm(a, a + (b - a) * 0.35, l) * (1 - sm(b - (b - a) * 0.35, b, l));

export function createFrame() {
  const extras = [];
  for (let k = 0; k < MAX_EXTRAS; k++) extras.push({ pts: new Float32Array(EX_N * 3), n: 0, alpha: 0, w: [0, 0, 1, 0], width: 1 });
  return {
    pos: new Float32Array(N * 3),
    w: new Float32Array(N * 4),
    rad: new Float32Array(N),
    glow: new Float32Array(N),
    cut: new Uint8Array(N), // 1: point i is not connected to i + 1
    links: [], // [i, j]: extra connections (a closed loop)
    extras,
    nExtras: 0,
    pulses: {
      cluster: { x: 0, y: 0, z: 0, r: 0.5, a: 0 }, // the splicing machinery, one generic cluster
      join: { x: 0, y: 0, z: 0, r: 0.5, a: 0 }, // exons joined
      reporter: { x: 0, y: 0, z: 0, r: 2, a: 0 }, // red fluorescent reporter
    },
    lasso: { spin: 0, x: 0, y: 0 }, // the released lariat: how far it has drifted, and its centre
    physics: 1, // how much the string may be pushed around
    step: 0,
    local: 0,
  };
}

function reset(f) {
  f.rad.fill(1);
  f.glow.fill(0);
  f.cut.fill(0);
  f.cut[N - 1] = 1;
  f.links.length = 0;
  f.nExtras = 0;
  for (const p of Object.values(f.pulses)) p.a = 0;
  f.physics = 0.6;
  f.lasso.spin = 0;
}

function setW(f, i, e, n, s, q) {
  const k = i * 4;
  f.w[k] = e;
  f.w[k + 1] = n;
  f.w[k + 2] = s;
  f.w[k + 3] = q;
}
function setP(f, i, x, y, z) {
  const k = i * 3;
  f.pos[k] = x;
  f.pos[k + 1] = y;
  f.pos[k + 2] = z;
}
function geneColours(f) {
  for (let i = 0; i < N; i++) {
    const intron = i >= I5 && i < I3;
    setW(f, i, intron ? 0 : 1, intron ? 1 : 0, 0, 0);
  }
}
// a bump on the string centred on point c
function addBump(f, c, height, sigma = 1.6, siteWeight = 1) {
  const r = Math.ceil(sigma * 3);
  for (let i = Math.max(0, c - r); i <= Math.min(N - 1, c + r); i++) {
    const g = Math.exp(-((i - c) ** 2) / (2 * sigma * sigma));
    f.rad[i] += height * g;
    if (siteWeight > 0) {
      const k = i * 4;
      const s = Math.min(1, g * 1.6) * siteWeight;
      f.w[k] *= 1 - s;
      f.w[k + 1] *= 1 - s;
      f.w[k + 3] *= 1 - s;
      f.w[k + 2] = f.w[k + 2] * (1 - s) + s;
    }
  }
}
function addExtra(f, fn, { alpha = 1, w = [0, 0, 1, 0], width = 1, progress = 1 } = {}) {
  if (f.nExtras >= MAX_EXTRAS || alpha <= 0.002 || progress <= 0.002) return;
  const e = f.extras[f.nExtras++];
  e.n = EX_N;
  e.alpha = alpha;
  e.w = w;
  e.width = width;
  for (let k = 0; k < EX_N; k++) {
    const s = (progress * k) / (EX_N - 1);
    const p = fn(s);
    e.pts[k * 3] = p[0];
    e.pts[k * 3 + 1] = p[1];
    e.pts[k * 3 + 2] = p[2] ?? 0;
  }
}
const arc = (x0, y0, x1, y1, h) => (s) => [lerp(x0, x1, s), lerp(y0, y1, s) + h * Math.sin(Math.PI * s), 0];

// ---------------------------------------------------------------- hero
function hero(f, t, o) {
  reset(f);
  f.physics = 1;
  geneColours(f);
  const L = o.heroLength;
  for (let i = 0; i < N; i++) {
    const x = (i / (N - 1) - 0.5) * L;
    const y = o.amp * Math.sin(x * 0.55 + t * 0.9 * o.speed) + o.amp * 0.4 * Math.sin(x * 1.3 - t * 0.6 * o.speed);
    const z = 0.5 * Math.cos(x * 0.45 + t * 0.7 * o.speed);
    setP(f, i, x, y, z);
  }
}

// ---------------------------------------------------------------- splicing
// timing: { lift: [a, b], step1: [a, b], step2: [a, b], drift: [a, b] }
function splice(f, l, t, { G, y0, timing, archH = 2.4 }) {
  geneColours(f);
  const lift = sm(...timing.lift, l);
  const s1 = sm(...timing.step1, l);
  const s2 = sm(...timing.step2, l);
  const drift = sm(...timing.drift, l);
  const settle = sm(timing.step2[0], timing.drift[1], l);
  const gx = (i) => (i / (N - 1) - 0.5) * G;
  const wv = (x) => y0 + 0.22 * Math.sin(x * 0.7 + t * 0.9) * (1 - 0.6 * lift);

  const A0 = gx(I5);
  const B0 = gx(I3);
  const A = lerp(A0, -1.05, lift);
  const B = lerp(B0, 1.05, lift);
  const dA = A - A0;
  const dB = B - B0;
  // step 1 frees the upstream exon; it hangs back a little
  const hangX = -0.18 * s1;
  const hangY = -0.12 * s1;
  // step 2 joins the exons at the midpoint, then the mRNA re-centres
  const e1End = A + hangX;
  const meet = (e1End + B) / 2;
  const j1 = (meet - e1End) * s2;
  const j2 = (meet - B) * s2;
  const centre = -meet * settle;

  const yA = wv(A);
  const yB = wv(B);
  // exon heights follow their current position, so the joined ends meet exactly
  for (let i = 0; i < I5; i++) {
    const xs = gx(i) + dA + hangX + j1;
    setP(f, i, xs + centre, wv(xs) + hangY * (i / I5) * (1 - s2), 0.15 * Math.cos(xs * 0.6 + t * 0.5));
  }
  for (let i = I3; i < N; i++) {
    const xs = gx(i) + dB + j2;
    setP(f, i, xs + centre, wv(xs), 0.15 * Math.cos(xs * 0.6 + t * 0.5));
  }

  // the intron: flat -> open arch -> lariat (loop + tail) -> released
  const cx = (A + B) / 2;
  const half = (B - A) / 2;
  const bp = { x: B - 0.32, y: yB + 0.95 };
  const R = 0.92;
  const cdx = -0.42;
  const cdy = 0.91;
  const C = { x: bp.x + R * cdx, y: bp.y + R * cdy };
  const phi0 = Math.atan2(bp.y - C.y, bp.x - C.x);
  // where the released lariat drifts: up and to the right, turning, shrinking
  const rot = drift * 1.1;
  const sc = 1 - 0.3 * drift;
  const pivot = { x: C.x, y: C.y };
  const nI = I3 - I5;
  for (let i = I5; i < I3; i++) {
    const v = (i - I5) / (nI - 1);
    // flat
    const fx = lerp(A, B, v);
    const fy = wv(fx);
    // open arch (an omega, wider above the base)
    const th = Math.PI * v;
    const ax = cx - (half + 0.55 * Math.sin(th)) * Math.cos(th);
    const ay = lerp(yA, yB, v) + archH * Math.pow(Math.sin(th), 0.85);
    const az = 0.3 * Math.sin(th * 2);
    let x = lerp(fx, ax, lift);
    let y = lerp(fy, ay, lift);
    let z = az * lift;
    if (s1 > 0) {
      // lariat: the 5' end has joined the branch point; loop, then the tail to the 3' splice site
      let lx;
      let ly;
      let lz = 0;
      if (v <= BP) {
        const a = phi0 - 2 * Math.PI * (v / BP);
        lx = C.x + R * Math.cos(a);
        ly = C.y + R * Math.sin(a);
        lz = 0.22 * Math.sin(2 * Math.PI * (v / BP));
      } else {
        const s = (v - BP) / (1 - BP);
        lx = lerp(bp.x, B, s) + 0.12 * Math.sin(Math.PI * s);
        ly = lerp(bp.y, yB, s);
      }
      x = lerp(x, lx, s1);
      y = lerp(y, ly, s1);
      z = lerp(z, lz, s1);
    }
    if (drift > 0) {
      const dx = (x - pivot.x) * sc;
      const dy = (y - pivot.y) * sc;
      x = pivot.x + dx * Math.cos(rot) - dy * Math.sin(rot) + drift * 1.6;
      y = pivot.y + dx * Math.sin(rot) + dy * Math.cos(rot) + drift * 0.9;
      z -= drift * 1.2;
      f.rad[i] = 1 - sm(0.45, 1, drift);
    }
    setP(f, i, x, y, z);
  }

  // cuts and joins
  f.lasso.spin = drift;
  f.lasso.x = pivot.x + drift * 1.6;
  f.lasso.y = pivot.y + drift * 0.9;
  if (s1 > 0.02) f.cut[I5 - 1] = 1; // upstream exon cut free (step 1)
  if (s1 > 0.97 && s2 < 0.5) f.links.push([I5, I5 + Math.round(BP * (nI - 1))]); // the loop is closed
  if (s2 > 0.5) {
    f.cut[I3 - 1] = 1; // lariat let go (step 2) ...
    f.links.push([I5 - 1, I3]); // ... at the same instant the exons are joined
  }

  // one generic cluster gathers on the intron's ends and branch point
  const cl = f.pulses.cluster;
  cl.x = cx;
  cl.y = (yA + yB) / 2 + 0.55 * lift + 0.25 * s1;
  cl.z = 0.1;
  cl.r = 0.55 + 0.06 * Math.sin(t * 3);
  cl.a = sm(timing.lift[0], timing.lift[1], l) * (1 - sm(timing.step2[0], timing.step2[1], l));
  const jn = f.pulses.join;
  jn.x = meet + centre;
  jn.y = wv(meet);
  jn.z = 0.1;
  jn.r = 0.4 + 0.5 * sm(timing.step2[0], timing.drift[0] + 0.1, l);
  jn.a = bump(l, timing.step2[0], timing.drift[0] + 0.14);
  return { lift, s1, s2, drift, centre };
}


// the first three steps share one continuous splice (L runs 0..1 over phases 1..4)
const STORY_TIMING = { lift: [0.38, 0.6], step1: [0.68, 0.78], step2: [0.82, 0.86], drift: [0.86, 1] };
function splicing(f, L, t) {
  reset(f);
  splice(f, L, t, { G: 9.2, y0: -0.55, timing: STORY_TIMING });
  // step 1: the intron glows, so you can see the part that will go
  const g = bump(L, 0.06, 0.32) * 0.9;
  for (let i = I5; i < I3; i++) f.glow[i] = Math.max(f.glow[i], g * (0.75 + 0.25 * Math.sin(t * 3 + i * 0.15)));
}

// ---------------------------------------------------------------- six letters decide
const DA = Math.round(0.3 * (N - 1)); // higher-ranked donor
const DB = Math.round(0.43 * (N - 1)); // lower-ranked donor, downstream
const ACC = Math.round(0.84 * (N - 1)); // the shared acceptor
function hexamer(f, l, t) {
  reset(f);
  const X = (i) => (i / (N - 1) - 0.5) * 9.4;
  const Y = (x) => -1.1 + 0.15 * Math.sin(x * 0.8 + t * 0.8);
  const show = sm(0.02, 0.2, l);
  const rank = sm(0.3, 0.48, l);
  const recolour = sm(0.45, 0.6, l);
  const lift = sm(0.52, 0.86, l);
  const xa0 = X(DA);
  const xc0 = X(ACC);
  const A = lerp(xa0, -1.6, lift);
  const B = lerp(xc0, 1.9, lift);
  const half = (B - A) / 2;
  const cx = (A + B) / 2;
  for (let i = 0; i < N; i++) {
    let x = X(i);
    let y;
    let z = 0;
    if (i < DA) {
      x += A - xa0;
      y = Y(X(i));
    } else if (i >= ACC) {
      x += B - xc0;
      y = Y(X(i));
    } else {
      const v = (i - DA) / (ACC - DA);
      const fx = lerp(A, B, v);
      const th = Math.PI * v;
      const ax = cx - (half + 0.45 * Math.sin(th)) * Math.cos(th);
      const ay = Y(fx) + 2.3 * Math.pow(Math.sin(th), 0.85);
      x = lerp(fx, ax, lift);
      y = lerp(Y(fx), ay, lift);
      z = 0.25 * Math.sin(th * 2) * lift;
    }
    setP(f, i, x, y, z);
    if (i < DA || i >= ACC) setW(f, i, 1, 0, 0, 0);
    else if (i < DB) setW(f, i, 1 - recolour, recolour, 0, 0);
    else setW(f, i, 0, 1, 0, 0);
  }
  // the first six intron letters at each donor, drawn as six small bumps
  const six = (d, h, s, g) => {
    for (let k = 0; k < 6; k++) {
      const c = d + 2 + k * 3;
      addBump(f, c, h, 0.8, s);
      for (let i = c - 1; i <= c + 1; i++) f.glow[i] = Math.max(f.glow[i], g * (i === c ? 1 : 0.5));
    }
  };
  six(DA, show * (0.42 + 0.3 * rank), show, rank * (0.6 + 0.4 * Math.sin(t * 3) ** 2));
  six(DB, show * (0.42 - 0.2 * rank), show * (1 - 0.8 * rank), 0);
  // before the rule decides, both loops are possible
  const ghost = show * (1 - sm(0.4, 0.55, l));
  const yA = Y(X(DA));
  const yB = Y(X(DB));
  const yC = Y(X(ACC));
  addExtra(f, arc(X(DA), yA, X(ACC), yC, 1.9), { alpha: ghost * (0.25 + 0.4 * Math.max(0, Math.sin(t * 1.6))), w: [0, 0, 0, 1], width: 0.7 });
  addExtra(f, arc(X(DB), yB, X(ACC), yC, 1.4), { alpha: ghost * (0.25 + 0.4 * Math.max(0, -Math.sin(t * 1.6))), w: [0, 0, 0, 1], width: 0.7 });
}

// ---------------------------------------------------------------- frame for a scroll phase
const tmp = createFrame();
export const DEFAULTS = { heroLength: 17, amp: 0.45, speed: 1 };

export function stringFrame(phase, t, out, opts = DEFAULTS) {
  const o = { ...DEFAULTS, ...opts };
  if (phase < 1) {
    hero(tmp, t, o);
    splicing(out, 0, t);
    blend(tmp, out, sm(0.25, 1, phase));
    out.step = 0;
    out.local = phase;
    return out;
  }
  if (phase < 4) {
    splicing(out, (phase - 1) / 3, t);
    out.step = Math.floor(phase);
    out.local = phase - out.step;
    return out;
  }
  const l = Math.min(1, phase - 4);
  hexamer(out, l, t);
  if (l < 0.2) {
    splicing(tmp, 1, t);
    blend(tmp, out, sm(0, 0.2, l));
  }
  out.step = 4;
  out.local = l;
  return out;
}

// out = mix(a, out, b), in place
function blend(a, out, b) {
  for (let i = 0; i < N * 3; i++) out.pos[i] = lerp(a.pos[i], out.pos[i], b);
  for (let i = 0; i < N * 4; i++) out.w[i] = lerp(a.w[i], out.w[i], b);
  for (let i = 0; i < N; i++) {
    out.rad[i] = lerp(a.rad[i], out.rad[i], b);
    out.glow[i] = lerp(a.glow[i], out.glow[i], b);
  }
  if (b < 0.5) {
    out.cut.set(a.cut);
    out.links = a.links.slice();
  }
  // extras: the old ones fade out while the new ones fade in
  const nb = out.nExtras;
  for (let k = 0; k < nb; k++) out.extras[k].alpha *= b;
  for (let k = 0; k < a.nExtras && out.nExtras < MAX_EXTRAS; k++) {
    const src = a.extras[k];
    const dst = out.extras[out.nExtras++];
    dst.pts.set(src.pts);
    dst.n = src.n;
    dst.alpha = src.alpha * (1 - b);
    dst.w = src.w;
    dst.width = src.width;
  }
  for (const key of Object.keys(out.pulses)) {
    const pa = a.pulses[key];
    const pb = out.pulses[key];
    if (pb.a < 0.001 && pa.a > 0.001) Object.assign(pb, pa, { a: pa.a * (1 - b) });
    else pb.a = lerp(pa.a, pb.a, b);
  }
  out.physics = lerp(a.physics, out.physics, b);
  if (b < 0.5) Object.assign(out.lasso, a.lasso);
}

// runs of connected points: [{ a, b, closed }] (inclusive)
export function runsOf(frame, out = []) {
  out.length = 0;
  let a = 0;
  for (let i = 0; i < N; i++) {
    if (frame.cut[i] || i === N - 1) {
      out.push({ a, b: i, closed: false });
      a = i + 1;
    }
  }
  for (const [i, j] of frame.links) {
    const r = out.find((run) => run.a === Math.min(i, j) && run.b === Math.max(i, j));
    if (r) r.closed = true;
  }
  return out;
}
