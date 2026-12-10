// The splicing model: the one place where the biology lives.
//
// Every hero variant draws the state returned by getState(progress, { skip }).
// Variants only decide how things look; this file decides what happens.
//
// Pre-mRNA:  exon 1 – intron 1 – exon 2 – intron 2 – exon 3   (5' on the left)
//
// Stages (progress 0..1, driven by scroll):
//   1 Pre-mRNA        0.00–0.15  the strand drifts in and settles
//   2 Recognition     0.15–0.35  one generic spliceosome cluster gathers on the
//                                5' splice site, branch point and 3' splice site,
//                                and draws them together
//   3 Branching       0.35–0.60  chemical step 1: the branch point attacks the 5'
//                                splice site; the 5' exon is cut free (held nearby);
//                                the intron closes into a lariat (loop + tail) that
//                                is STILL attached to the 3' exon
//   4 Exon ligation   0.60–0.80  chemical step 2: the 5' exon joins the 3' exon and,
//                                at the same moment, the lariat is released; it
//                                drifts off and fades
//   5 Mature mRNA     0.80–1.00  the spliced mRNA glides on
//
// Skipping (skip: true): the 5' splice site of intron 1 pairs with the 3' splice
// site of intron 2, so ONE lariat removes intron 1 + exon 2 + intron 2, and the
// mRNA is exon 1 – exon 3. Otherwise both introns are spliced (the animation
// shows them at the same time and makes no claim about their order).
//
// Coordinates: world units, x to the right (5' -> 3'), y up, z towards the
// viewer. The pre-mRNA spans roughly x = -1.25 … 1.25.

export const STAGES = [
  { id: 1, name: 'Pre-mRNA', start: 0.0, end: 0.15, caption: 'A gene’s raw RNA copy: exons to keep, introns to remove.' },
  { id: 2, name: 'Recognition', start: 0.15, end: 0.35, caption: 'The splicing machinery gathers on each intron.' },
  { id: 3, name: 'Branching', start: 0.35, end: 0.6, caption: 'The intron is cut at one end and curls into a loop.' },
  { id: 4, name: 'Exon ligation', start: 0.6, end: 0.8, caption: 'The exons are joined and the loop is let go.' },
  { id: 5, name: 'Mature mRNA', start: 0.8, end: 1.0, caption: 'The finished RNA. Click the middle exon to skip it.' },
];

// A representative still frame for each stage (reduced motion, stage buttons).
export const STAGE_FRAMES = [0.13, 0.34, 0.58, 0.72, 1.0];

export function stageAt(p) {
  return STAGES.find((s) => p < s.end) ?? STAGES[STAGES.length - 1];
}

// ---------------------------------------------------------------------------
// The sequence. Exons in CAPITALS, introns in lowercase.
// Each intron (30 nt here, far shorter than real introns) follows the consensus:
//   gu aagu …filler… cugAc (branch point = the 'a' of yUnAy) ucuu ag
// The letters are plausible but invented; they are not a real gene.

const INTRON_1 = 'guaagu' + 'cauggcuaggcuc' + 'cugac' + 'ucuu' + 'ag';
const INTRON_2 = 'guaggu' + 'aucgcugaagcau' + 'cucac' + 'uucu' + 'ag';
const BRANCH_OFFSET = 22; // index of the branch-point 'a' inside each intron

const SEGMENTS = [
  { id: 'E1', kind: 'exon', seq: 'AUGGCCUCCAACAG' },
  { id: 'I1', kind: 'intron', seq: INTRON_1 },
  { id: 'E2', kind: 'exon', seq: 'GUUCAGGAAG' },
  { id: 'I2', kind: 'intron', seq: INTRON_2 },
  { id: 'E3', kind: 'exon', seq: 'GCUGAAUUCCAGUA' },
];

// Bead table (one bead per nucleotide).
export const BEADS = [];
for (const seg of SEGMENTS) {
  const start = BEADS.length;
  [...seg.seq].forEach((letter, k) => {
    BEADS.push({
      index: start + k,
      segment: seg.id,
      kind: seg.kind,
      letter,
      // 0..1 along its own segment, handy for gradients
      along: seg.seq.length > 1 ? k / (seg.seq.length - 1) : 0,
    });
  });
  seg.start = start;
  seg.end = BEADS.length - 1;
}
export const N = BEADS.length;
export const SEGMENT_RANGES = Object.fromEntries(SEGMENTS.map((s) => [s.id, { start: s.start, end: s.end, kind: s.kind }]));

const seg = SEGMENT_RANGES;
const BP1 = seg.I1.start + BRANCH_OFFSET;
const BP2 = seg.I2.start + BRANCH_OFFSET;

// Splicing "units": what each spliceosome removes.
//   ss5 = first intron nucleotide (the g of gu), bp = branch-point a,
//   ss3 = last intron nucleotide (the g of ag).
const UNITS_INCLUDE = [
  { from: seg.I1.start, bp: BP1, to: seg.I1.end },
  { from: seg.I2.start, bp: BP2, to: seg.I2.end },
];
const UNITS_SKIP = [{ from: seg.I1.start, bp: BP2, to: seg.I2.end }];

// ---------------------------------------------------------------------------
// Small helpers

const S = 0.026; // spacing between neighbouring nucleotides
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)); // smoothstep
const window01 = (p, a, b) => ease(clamp01((p - a) / (b - a)));

// Deterministic pseudo-random numbers so every frame is reproducible.
function rand(i, salt = 0) {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// ---------------------------------------------------------------------------
// Layout of the straight pre-mRNA (stage 1/2 start).

function preLayout(out, time) {
  const x0 = -((N - 1) * S) / 2;
  for (let i = 0; i < N; i++) {
    const x = x0 + i * S;
    out[i * 3] = x;
    out[i * 3 + 1] = 0.05 * Math.sin(x * 3.1 + time * 0.6);
    out[i * 3 + 2] = 0.04 * Math.cos(x * 2.3 + time * 0.4);
  }
}

// Compact layout: kept exons along the baseline, each splicing unit drawn as a
// loop (from ss5 round to the branch point) plus a tail (branch point -> ss3).
//   open:   0 = loop closed (lariat), 1 = loop open (5' splice site near, not
//           joined to, the branch point)
//   held:   gap between the 5' exon and the intron after step 1
//   gap:    1 = room for the intron between the exons, 0 = exons joined
//   release: 0 = lariat in place, 1 = lariat gone (drifted up and away)
function compactLayout(out, units, { open, held, gap, release, glide, time }) {
  let cursor = 0; // x of the next kept bead
  const unitInfo = [];
  let i = 0;
  while (i < N) {
    const unit = units.find((u) => u.from === i);
    if (!unit) {
      out[i * 3] = cursor;
      out[i * 3 + 1] = 0;
      out[i * 3 + 2] = 0;
      cursor += S;
      i++;
      continue;
    }

    const loopN = unit.bp - unit.from; // beads from ss5 to bp
    const tailN = unit.to - unit.bp; // beads from bp to ss3
    const r = (loopN * S) / (2 * Math.PI) * 1.04;
    const A = cursor - S; // last bead of the upstream exon
    const gapOpen = S * (2.2 + tailN * 0.9);
    const width = gapOpen * gap; // shrinks to 0 at ligation
    const B = A + S + width; // first bead of the downstream exon

    // Lariat anchor: rises and drifts as it is released.
    const rx = release * 0.16;
    const ry = release * 0.55;
    const neck = { x: A + S * 0.9 + held + rx, y: S * 1.4 + ry, z: release * 0.25 };
    const center = { x: neck.x, y: neck.y + r };
    const delta = lerp(0.12, 0.85, open); // angular opening of the loop
    const spin = release * 1.2 + Math.sin(time * 0.5) * 0.03;
    for (let j = 0; j <= loopN; j++) {
      const phi = delta + ((2 * Math.PI - 2 * delta) * j) / loopN;
      const k = (unit.from + j) * 3;
      const px = -Math.sin(phi) * r;
      const py = -Math.cos(phi) * r;
      out[k] = center.x + px * Math.cos(spin) - py * Math.sin(spin);
      out[k + 1] = center.y + px * Math.sin(spin) + py * Math.cos(spin);
      out[k + 2] = neck.z + 0.06 * Math.sin(phi);
    }
    // Tail from the branch point to the 3' splice site. While attached it ends
    // just before the downstream exon; once released it hangs off the loop.
    const bpk = unit.bp * 3;
    const end = {
      x: lerp(B - S * 0.9, out[bpk] + S * tailN * 0.55, release),
      y: lerp(S * 0.5, out[bpk + 1] - S * tailN * 0.6, release),
    };
    for (let j = 1; j <= tailN; j++) {
      const t = j / tailN;
      const k = (unit.bp + j) * 3;
      out[k] = lerp(out[bpk], end.x, t);
      out[k + 1] = lerp(out[bpk + 1], end.y, t) + Math.sin(t * Math.PI) * S * 0.6;
      out[k + 2] = neck.z;
    }

    unitInfo.push({ unit, neck, center, r });
    cursor = B;
    i = unit.to + 1;
  }

  // Centre the kept strand and let it glide on at the end.
  const keptLast = cursor - S;
  const shift = -keptLast / 2 + glide * 0.18;
  for (let k = 0; k < N; k++) {
    out[k * 3] += shift;
    // gentle life in the strand
    if (!units.some((u) => k >= u.from && k <= u.to)) {
      out[k * 3 + 1] += 0.03 * Math.sin(out[k * 3] * 3 + time * 0.7) * (0.4 + glide * 0.6);
    }
  }
  for (const u of unitInfo) {
    u.neck.x += shift;
    u.center.x += shift;
  }
  return unitInfo;
}

// ---------------------------------------------------------------------------
// The state for one frame.

const preBuf = new Float32Array(N * 3);
const compBuf = new Float32Array(N * 3);

/**
 * @param {number} p     progress 0..1
 * @param {object} opts  { skip: boolean, time: seconds (for idle motion) }
 */
export function getState(p, { skip = false, time = 0 } = {}) {
  p = clamp01(p);
  const units = skip ? UNITS_SKIP : UNITS_INCLUDE;
  const stage = stageAt(p);

  // Timelines within the stages
  const tIn = window01(p, 0.0, 0.13); // drift in
  const tGather = window01(p, 0.15, 0.33); // strand folds as the spliceosome gathers
  const tBranch = window01(p, 0.38, 0.56); // step 1
  const tLig = window01(p, 0.62, 0.74); // step 2 (exons join)
  const tRelease = window01(p, 0.64, 0.8); // lariat leaves
  const tGlide = window01(p, 0.8, 1.0);

  preLayout(preBuf, time);
  const unitInfo = compactLayout(compBuf, units, {
    open: 1 - tBranch,
    held: S * 1.6 * tBranch * (1 - tLig), // 5' exon cut free in step 1, rejoined in step 2
    gap: 1 - tLig,
    release: tRelease,
    glide: tGlide,
    time,
  });

  const positions = new Float32Array(N * 3);
  const alpha = new Float32Array(N);
  const brightness = new Float32Array(N);
  const inUnit = new Int8Array(N).fill(-1);
  units.forEach((u, ui) => {
    for (let i = u.from; i <= u.to; i++) inUnit[i] = ui;
  });

  for (let i = 0; i < N; i++) {
    // Drift in: start scattered, arrive with a left-to-right stagger.
    const stagger = clamp01(tIn * 1.6 - (i / N) * 0.6);
    const sx = (rand(i, 1) - 0.5) * 1.6 - 0.9;
    const sy = (rand(i, 2) - 0.5) * 1.0;
    const sz = (rand(i, 3) - 0.5) * 0.8;
    for (let a = 0; a < 3; a++) {
      const k = i * 3 + a;
      const settled = lerp(preBuf[k], compBuf[k], tGather);
      const scattered = [sx, sy, sz][a] + preBuf[k] * 0.3;
      positions[k] = lerp(scattered, settled, ease(stagger));
    }
    const isExon = BEADS[i].kind === 'exon';
    const removed = inUnit[i] >= 0;
    brightness[i] = isExon ? 1 : 0.45;
    alpha[i] = ease(stagger) * (removed ? 1 - tRelease : 1);
  }

  // Bonds (links between nucleotides), each with an opacity 0..1.
  const bonds = [];
  for (let i = 0; i < N - 1; i++) {
    let a = 1;
    for (const u of units) {
      if (i === u.from - 1) a = 1 - step(tBranch, 0.5); // 5' exon – intron: cut in step 1
      if (i === u.to) a = 1 - step(tLig, 0.5); // intron – 3' exon: cut in step 2
    }
    a *= Math.min(alpha[i], alpha[i + 1]);
    if (a > 0) bonds.push([i, i + 1, a]);
  }
  for (const u of units) {
    // 2'–5' link that closes the lariat (formed in step 1)
    const a = step(tBranch, 0.5) * (1 - tRelease);
    if (a > 0) bonds.push([u.from, u.bp, a, 'branch']);
    // exon–exon join (formed in step 2)
    const j = step(tLig, 0.5);
    if (j > 0) bonds.push([u.from - 1, u.to + 1, j, 'junction']);
  }

  // Spliceosome: one generic cluster per unit. It first appears on the three
  // sites, then the three parts merge into one cluster over the folded intron.
  // It stays through both chemical steps and leaves with the lariat.
  const blobs = [];
  const appear = window01(p, 0.16, 0.27);
  const merge = window01(p, 0.25, 0.35);
  const leave = window01(p, 0.7, 0.82);
  units.forEach((u, ui) => {
    const sites = [u.from, u.bp, u.to].map((b) => pt(positions, b));
    const c = {
      x: (sites[0].x + sites[1].x + sites[2].x) / 3,
      y: (sites[0].y + sites[1].y + sites[2].y) / 3 + 0.02,
      z: (sites[0].z + sites[1].z + sites[2].z) / 3,
    };
    sites.forEach((s, si) => {
      const delay = si * 0.25; // 5' site first, then branch point, then 3' site
      const a = clamp01(appear * 1.5 - delay) * (1 - leave);
      if (a <= 0) return;
      blobs.push({
        unit: ui,
        part: si,
        x: lerp(s.x, c.x, merge),
        y: lerp(s.y, c.y, merge) + 0.01,
        z: lerp(s.z, c.z, merge),
        r: lerp(0.05, 0.09, merge) * (0.6 + 0.4 * a),
        a,
      });
    });
  });

  // Sites currently in play (for labels and markers)
  const sites = [];
  units.forEach((u) => {
    sites.push({ type: 'ss5', bead: u.from, ...pt(positions, u.from) });
    sites.push({ type: 'bp', bead: u.bp, ...pt(positions, u.bp) });
    sites.push({ type: 'ss3', bead: u.to, ...pt(positions, u.to) });
  });

  // Plain-language labels: exon, intron, splice site, branch point, lariat.
  const labels = [];
  const show = (key, text, a, where) => a > 0.02 && labels.push({ key, text, a, ...where });
  const mid = (r) => pt(positions, Math.round((r.start + r.end) / 2));
  const above = (q, dy = 0.08) => ({ x: q.x, y: q.y + dy, z: q.z });
  const below = (q, dy = 0.1) => ({ x: q.x, y: q.y - dy, z: q.z });
  const early = window01(p, 0.06, 0.12) * (1 - window01(p, 0.2, 0.26));
  show('exon', 'exon', early, below(mid(seg.E1)));
  show('intron', 'intron', early, above(mid(seg.I1)));
  const sitesA = window01(p, 0.22, 0.28) * (1 - window01(p, 0.4, 0.46));
  const u0 = units[0];
  show('ss5', 'splice site', sitesA, below(pt(positions, u0.from), 0.12));
  show('bp', 'branch point', sitesA, above(pt(positions, u0.bp), 0.1));
  show('ss3', 'splice site', sitesA, below(pt(positions, u0.to), 0.12));
  const lariatA = window01(p, 0.5, 0.56) * (1 - window01(p, 0.72, 0.78));
  if (unitInfo[0]) show('lariat', 'lariat', lariatA, above(unitInfo[0].center, unitInfo[0].r + 0.06));

  // Exon 2 is clickable once the mRNA is finished (and it is in the mRNA).
  const clickable = p >= 0.8 && !skip;

  return {
    p,
    skip,
    time,
    stage,
    positions,
    alpha,
    brightness,
    removed: inUnit, // -1 = kept in the mRNA, otherwise index of the unit removing it
    bonds,
    blobs,
    sites,
    labels,
    lariats: unitInfo.map((u, ui) => ({ unit: ui, x: u.center.x, y: u.center.y, z: u.neck.z, r: u.r, a: 1 - tRelease })),
    clickable,
    clickBeads: range(seg.E2.start, seg.E2.end),
    timelines: { tIn, tGather, tBranch, tLig, tRelease, tGlide },
  };
}

function step(t, at) {
  return t >= at ? 1 : 0;
}
function pt(arr, i) {
  return { x: arr[i * 3], y: arr[i * 3 + 1], z: arr[i * 3 + 2] };
}
function range(a, b) {
  const r = [];
  for (let i = a; i <= b; i++) r.push(i);
  return r;
}

// For swarm-style variants: deterministic points inside a spliceosome blob.
export function blobPoints(blob, count, time = 0) {
  const out = [];
  for (let k = 0; k < count; k++) {
    const seed = blob.unit * 1000 + blob.part * 100 + k;
    const u = rand(seed, 7) * 2 - 1;
    const th = rand(seed, 8) * Math.PI * 2 + time * 0.3 * (rand(seed, 9) - 0.5);
    const rr = Math.cbrt(rand(seed, 10)) * blob.r;
    const s = Math.sqrt(1 - u * u);
    out.push({ x: blob.x + rr * s * Math.cos(th), y: blob.y + rr * s * Math.sin(th), z: blob.z + rr * u });
  }
  return out;
}
