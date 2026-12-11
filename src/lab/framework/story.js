// Round 3: the scroll story of the splice-site framework paper, as 3D scenes.
//
// storyFrame(phase, time) describes what to draw at a given scroll phase as
// plain primitives in world coordinates (x right, y up, z toward the viewer;
// everything stays inside x -1.4..1.4, y -0.45..0.85). Each mock draws these
// primitives in its own style (glossy, particles, molecular, line art...).
//
//   phase 1–2  candidates : one RNA strand with many candidate sites (pins)
//   phase 2–3  measure    : three strands (three species); bars = how much each
//                           site is used, flickering between individuals
//   phase 3–4  gwas       : a Manhattan plot of variants rising into peaks
//   phase 4–5  cis        : arcs link each peak to the site it affects; most short
//   phase 5–6  hexamer    : two competing donor sites, each with a six-block
//                           hexamer; a 16×16 ranking grid; the higher rank wins
//   phase 6–7  species    : the ranking repeated in 25 species on a ring
//   phase 7–8  rewrite    : a reporter gene; swapping hexamers switches the
//                           splicing, and the red reporter glow, off and on
//
// The values shown (bar heights, peak shapes, ranks) are illustrative, not data.

export const NB = 120; // beads on the story strand (= base pairs of the helix)
export const STRAND_X0 = -1.3;
export const STRAND_LEN = 2.6;
export const STRAND_STEP = STRAND_LEN / (NB - 1);

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
function rand(i, salt = 0) {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// ---------- fixed layouts (computed once) ----------

// Candidate splice sites along the strand: a few used sites, many decoys.
export const CANDIDATES = [];
for (let k = 0; k < 24; k++) {
  const bead = Math.min(NB - 2, Math.round(3 + k * 4.85 + rand(k, 1) * 2));
  const used = k % 3 === 0; // 8 used sites, 16 decoys
  CANDIDATES.push({ bead, used, seed: rand(k, 2) });
}

// Usage per candidate and species (0..1), and how much it varies between people.
function usage(c, species, time) {
  const base = c.used ? 0.55 + 0.4 * rand(c.bead, 10 + species) : 0.04 + 0.18 * rand(c.bead, 20 + species);
  const vary = rand(c.bead, 30 + species) > 0.45 ? 0.16 : 0.03;
  return clamp01(base + vary * Math.sin(time * 1.4 + c.seed * 12 + species * 2));
}

// Manhattan plot: variants along a genome of 12 chromosomes; 9 peaks.
const NPTS = 1400;
const MANHATTAN = [];
const PEAKS = [];
for (let k = 0; k < 9; k++) {
  const x = -1.25 + (k + 0.5) * (2.5 / 9) + (rand(k, 40) - 0.5) * 0.12;
  const trans = k === 2 || k === 6; // two trans associations, the rest cis
  const siteX = trans ? -x * 0.8 + (rand(k, 41) - 0.5) * 0.3 : x + (rand(k, 42) - 0.5) * 0.06;
  PEAKS.push({ x, height: 0.35 + 0.4 * rand(k, 43), width: 0.012 + 0.01 * rand(k, 44), trans, siteX });
}
for (let j = 0; j < NPTS; j++) {
  const x = -1.3 + rand(j, 50) * 2.6;
  const chrom = Math.floor(((x + 1.3) / 2.6) * 12);
  const noise = -Math.log10(Math.max(1e-6, rand(j, 51))) * 0.035; // most points low
  let boost = 0;
  let peak = -1;
  PEAKS.forEach((p, k) => {
    const g = Math.exp(-((x - p.x) ** 2) / (2 * p.width ** 2));
    const b = p.height * g * (0.55 + 0.45 * rand(j, 52));
    if (b > boost) {
      boost = b;
      peak = b > 0.06 ? k : -1;
    }
  });
  MANHATTAN.push({ x, noise, boost, chrom, peak, z: (rand(j, 53) - 0.5) * 0.08 });
}

// Hexamer chapter: nucleotide colour classes (0..3) for two six-block hexamers,
// and their ranks among 256 (0 = most used).
const HEX_A = { bead: 10, rank: 2, nts: [2, 3, 0, 0, 2, 3] }; // a strong, top-ranked hexamer
const HEX_B = { bead: 21, rank: 213, nts: [2, 3, 1, 1, 0, 0] }; // a weak, low-ranked one
const ACCEPTOR_BEAD = 35;
const SEG_N = 44; // beads in the zoomed-in segment

// Species ring: 25 small 4×4 rankings that resemble each other.
const NSPECIES = 25;

// ---------- the frame ----------

export function storyFrame(phase, time = 0) {
  const f = { chapter: 0, local: 0, strands: [], pins: [], bars: [], points: null, arcs: [], cubes: [], tiles: [], glow: null, track: null };
  if (phase < 1 || phase >= 8.5) return f;
  const k = Math.min(7, Math.floor(phase));
  const t = phase - k;
  f.chapter = k;
  f.local = t;
  const fin = (a = 0, b = 0.18) => smooth(a, b, t);
  const fout = (a = 0.82, b = 1) => 1 - smooth(a, b, t);

  // ----- 1 & 2: candidates, then measure -----
  if (k === 1 || k === 2) {
    const split = k === 2 ? smooth(0.0, 0.35, t) : 0;
    const rows = k === 2 ? [0.3, 0, -0.3] : [0];
    rows.forEach((rowY, species) => {
      const pts = new Float32Array(NB * 3);
      for (let i = 0; i < NB; i++) {
        const x = STRAND_X0 + i * STRAND_STEP;
        pts[i * 3] = x;
        pts[i * 3 + 1] = lerp(0, rowY, split) + 0.02 * Math.sin(x * 3 + time * 0.8 + species);
        pts[i * 3 + 2] = 0;
      }
      const alpha = (species === 1 || k === 1 ? 1 : split) * (k === 2 ? fout() : 1);
      f.strands.push({ pts, alpha, role: 'strand' });
      if (k === 2) {
        for (const c of CANDIDATES) {
          const h = usage(c, species, time) * 0.24 * smooth(0.25, 0.6, t);
          f.bars.push({ x: pts[c.bead * 3], y: pts[c.bead * 3 + 1], z: 0, h, alpha: alpha * split, role: c.used ? 'barUsed' : 'bar' });
        }
      }
    });
    if (k === 1) {
      for (const c of CANDIDATES) {
        const flicker = 0.55 + 0.45 * Math.sin(time * 2.6 + c.seed * 20);
        f.pins.push({ x: STRAND_X0 + c.bead * STRAND_STEP, y: 0, z: 0, h: 0.07 * fin(0.1, 0.5), alpha: flicker * fin(0.1, 0.5), role: 'candidate' });
      }
    }
    return f;
  }

  // ----- 3 & 4: GWAS, then cis -----
  if (k === 3 || k === 4) {
    const rise = k === 3 ? smooth(0.15, 0.85, t) : 1;
    const base = -0.12;
    const pos = new Float32Array(NPTS * 3);
    const alpha = new Float32Array(NPTS);
    const role = new Uint8Array(NPTS); // 0, 1 = alternating chromosomes, 2 = peak
    const appear = k === 3 ? fin(0, 0.25) : fout(0.85, 1);
    MANHATTAN.forEach((m, j) => {
      pos[j * 3] = m.x;
      pos[j * 3 + 1] = base + m.noise + m.boost * rise;
      pos[j * 3 + 2] = m.z;
      const isPeak = m.peak >= 0 && rise > 0.6;
      role[j] = isPeak ? 2 : m.chrom % 2;
      alpha[j] = appear * (k === 4 && !isPeak ? 0.45 : 1);
    });
    f.points = { pos, alpha, role, count: NPTS };
    if (k === 4) {
      const trackY = -0.33;
      f.track = { y: trackY, x0: -1.3, x1: 1.3, alpha: fin(0, 0.2) * fout() };
      const grow = smooth(0.1, 0.65, t);
      PEAKS.forEach((p) => {
        f.arcs.push({
          a: [p.x, trackY, 0],
          b: [p.siteX, trackY, 0],
          h: 0.06 + Math.abs(p.siteX - p.x) * 0.35,
          progress: grow,
          alpha: (p.trans ? 0.35 : 1) * fout(),
          role: p.trans ? 'arcTrans' : 'arcCis',
        });
        // drop line from the peak to the track
        f.arcs.push({ a: [p.x, base + p.height * 0.9, 0], b: [p.x, trackY, 0], h: 0, progress: grow, alpha: 0.5 * fout(), role: 'drop' });
      });
      // the splice sites on the track
      PEAKS.forEach((p) => f.pins.push({ x: p.siteX, y: trackY, z: 0, h: 0.05, alpha: grow * fout(), role: p.trans ? 'siteFaint' : 'site' }));
    }
    return f;
  }

  // ----- 5: hexamer competition -----
  if (k === 5) {
    const a = fin(0, 0.2) * fout();
    const decide = smooth(0.5, 0.75, t);
    const y0 = -0.18;
    const x0 = -1.3;
    const step = 1.45 / (SEG_N - 1);
    const pts = new Float32Array(SEG_N * 3);
    const da = HEX_A.bead;
    for (let i = 0; i < SEG_N; i++) {
      pts[i * 3] = x0 + i * step;
      pts[i * 3 + 1] = y0;
      // the intron between the winning donor and the acceptor lifts into an arch
      if (i > da && i < ACCEPTOR_BEAD) {
        const u = (i - da) / (ACCEPTOR_BEAD - da);
        pts[i * 3 + 1] += Math.sin(Math.PI * u) * 0.28 * decide;
      }
      pts[i * 3 + 2] = 0;
    }
    f.strands.push({ pts, alpha: a, role: 'strand' });
    // hexamer blocks: six stacked cubes above each competing donor
    const size = 0.05;
    for (const [hex, win] of [
      [HEX_A, true],
      [HEX_B, false],
    ]) {
      const bx = x0 + hex.bead * step;
      const lose = win ? 1 : 1 - 0.7 * decide;
      const grow = fin(0.1, 0.35);
      hex.nts.forEach((n, j) => {
        f.cubes.push({ x: bx, y: y0 + 0.08 + j * size * 1.12 * grow, z: 0, size: size * grow, alpha: a * lose, colorIdx: n });
      });
      f.pins.push({ x: bx, y: y0, z: 0, h: 0.05, alpha: a * lose, role: win ? 'site' : 'candidate' });
    }
    // the ranking grid: 256 hexamers, most used at the top left
    const gx = 0.45;
    const gy = 0.5;
    const cell = 0.05;
    const reveal = fin(0.15, 0.45);
    for (let r = 0; r < 256; r++) {
      const col = r % 16;
      const row = Math.floor(r / 16);
      const hi = r === HEX_A.rank ? 1 : r === HEX_B.rank ? 2 : 0;
      f.tiles.push({ x: gx + col * cell, y: gy - row * cell, z: 0, w: cell * 0.86, h: cell * 0.86, rank: r / 255, highlight: hi, alpha: a * reveal });
    }
    // links from each hexamer to its place in the ranking
    const link = smooth(0.3, 0.5, t);
    for (const hex of [HEX_A, HEX_B]) {
      const bx = x0 + hex.bead * step;
      const tx = gx + (hex.rank % 16) * cell;
      const ty = gy - Math.floor(hex.rank / 16) * cell;
      const win = hex === HEX_A;
      f.arcs.push({ a: [bx, y0 + 0.08 + 6 * size * 1.12, 0], b: [tx, ty, 0], h: 0.12, progress: link, alpha: a * (win ? 1 : 1 - 0.6 * decide), role: win ? 'linkWin' : 'link' });
    }
    // the winner is used: donor joined to the acceptor
    f.arcs.push({ a: [x0 + da * step, y0, 0], b: [x0 + ACCEPTOR_BEAD * step, y0, 0], h: -0.08, progress: decide, alpha: a, role: 'splice' });
    f.pins.push({ x: x0 + ACCEPTOR_BEAD * step, y: y0, z: 0, h: 0.05, alpha: a, role: 'site' });
    return f;
  }

  // ----- 6: one logic across 25 species -----
  if (k === 6) {
    const a = fin(0, 0.25) * fout();
    const spin = time * 0.12 + t * 0.9;
    const R = 0.95;
    const cy = 0.12;
    const cell = 0.034;
    const centers = [];
    for (let s = 0; s < NSPECIES; s++) {
      const ang = (s / NSPECIES) * Math.PI * 2 + spin;
      // a tilted ring: depth plus a little height, so it reads as a ring in 3D
      const cx = Math.cos(ang) * R;
      const cz = Math.sin(ang) * R * 0.7;
      const ry = cy + Math.sin(ang) * 0.24;
      centers.push([cx, ry, cz]);
      for (let r = 0; r < 16; r++) {
        // each species' ranking resembles the shared one, with a little noise
        const rank = clamp01(r / 15 + (rand(s * 16 + r, 60) - 0.5) * 0.25);
        f.tiles.push({ x: cx + ((r % 4) - 1.5) * cell, y: ry + (1.5 - Math.floor(r / 4)) * cell, z: cz, w: cell * 0.85, h: cell * 0.85, rank, highlight: 0, alpha: a });
      }
    }
    // correlation threads: neighbours, plus a few longer chords
    const thread = smooth(0.15, 0.55, t);
    for (let s = 0; s < NSPECIES; s++) {
      const n = (s + 1) % NSPECIES;
      f.arcs.push({ a: centers[s], b: centers[n], h: 0, progress: thread, alpha: a * 0.6, role: 'corr' });
      if (s % 5 === 0) {
        const m = (s + 7) % NSPECIES;
        f.arcs.push({ a: centers[s], b: centers[m], h: 0.05, progress: thread, alpha: a * 0.3, role: 'corr' });
      }
    }
    return f;
  }

  // ----- 7: rewrite the hexamers, switch the reporter -----
  const a = fin(0, 0.2) * fout(0.88, 1);
  // good -> bad over the first half, bad -> good over the second
  const good = t < 0.5 ? 1 - smooth(0.15, 0.4, t) : smooth(0.6, 0.85, t);
  const n = 64;
  const x0 = -1.05;
  const step = 2.1 / (n - 1);
  const i0 = 20; // intron start
  const i1 = 43; // intron end
  const pts = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pts[i * 3] = x0 + i * step;
    pts[i * 3 + 1] = 0;
    if (i >= i0 && i <= i1) pts[i * 3 + 1] += Math.sin(Math.PI * ((i - i0) / (i1 - i0))) * 0.32 * good;
    pts[i * 3 + 2] = 0;
  }
  f.strands.push({ pts, alpha: a, role: 'strand', exonRanges: [[0, i0 - 1], [i1 + 1, n - 1]] });
  // hexamer blocks at both ends of the intron (strong set or weak set)
  const strong = [2, 3, 0, 0, 2, 3];
  const weak = [2, 3, 1, 1, 0, 0];
  const set = good > 0.5 ? strong : weak;
  for (let j = 0; j < 6; j++) {
    for (const [start, dir] of [
      [i0, 1],
      [i1, -1],
    ]) {
      const bi = start + dir * j;
      f.cubes.push({ x: pts[bi * 3], y: pts[bi * 3 + 1] + 0.055, z: 0, size: 0.04, alpha: a, colorIdx: set[j] });
    }
  }
  f.arcs.push({ a: [pts[(i0 - 1) * 3], 0, 0], b: [pts[(i1 + 1) * 3], 0, 0], h: -0.06, progress: good, alpha: a * good, role: 'splice' });
  f.glow = { x: 0, y: -0.05, z: 0.05, r: 0.55, alpha: a * good * 0.9, role: 'reporter' };
  return f;
}

// Representative still frames per chapter (reduced motion).
export const STORY_STILLS = [1.6, 2.6, 3.8, 4.7, 5.85, 6.6, 7.2];
