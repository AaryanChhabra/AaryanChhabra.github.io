// The splicing model: the one place where the biology lives.
//
// Every hero variant / concept draws the state returned by
// getState(progress, { skip }). Variants only decide how things look; this
// file decides what happens.
//
// Pre-mRNA:  exon 1 – intron 1 – exon 2 – intron 2 – exon 3   (5' on the left)
//
// Stages (progress 0..1, driven by scroll):
//   1 Pre-mRNA        0.00–0.15  the strand drifts in and settles
//   2 Recognition     0.15–0.35  ONE spliceosome cluster per intron gathers on the
//                                5' splice site, branch point and 3' splice site.
//                                The intron stands up as an OPEN arch (not a loop).
//   3 Branching       0.35–0.60  chemical step 1: the branch point attacks the 5'
//                                splice site; the 5' exon is cut free (held nearby);
//                                the intron curls shut into a lariat (loop + tail)
//                                that is STILL attached to the 3' exon
//   4 Exon ligation   0.60–0.80  the 3' exon is brought next to the freed 5' exon;
//                                at one instant (LIGATION) the exons are joined AND
//                                the lariat is released; it then drifts off and fades
//   5 Mature mRNA     0.80–1.00  the spliced mRNA glides on
//
// Skipping (skip: true): the 5' splice site of intron 1 pairs with the 3' splice
// site of intron 2, so ONE lariat removes intron 1 + exon 2 + intron 2, and the
// mRNA is exon 1 – exon 3. Otherwise both introns are spliced (the animation
// shows them at the same time and makes no claim about their order).
//
// Coordinates: world units, x to the right (5' -> 3'), y up, z towards the
// viewer. Everything stays inside BOUNDS at every moment, so a layout that
// keeps text outside that box never has the animation covering text.

export const BOUNDS = { xMin: -1.35, xMax: 1.35, yMin: -0.3, yMax: 0.8 };

export const STAGES = [
  { id: 1, name: 'Pre-mRNA', start: 0.0, end: 0.15, caption: 'A gene’s raw RNA copy: exons to keep, introns to remove.' },
  { id: 2, name: 'Recognition', start: 0.15, end: 0.35, caption: 'The splicing machinery gathers on each intron.' },
  { id: 3, name: 'Branching', start: 0.35, end: 0.6, caption: 'The intron is cut at one end and curls into a loop.' },
  { id: 4, name: 'Exon ligation', start: 0.6, end: 0.8, caption: 'The exons are joined and the loop is let go.' },
  { id: 5, name: 'Mature mRNA', start: 0.8, end: 1.0, caption: 'The finished RNA. Click the middle exon to skip it.' },
];

// A representative still frame for each stage (reduced motion, stage buttons).
export const STAGE_FRAMES = [0.13, 0.33, 0.56, 0.72, 1.0];

// The single instant of exon ligation + lariat release.
export const LIGATION = 0.66;

export function stageAt(p) {
  return STAGES.find((s) => p < s.end) ?? STAGES[STAGES.length - 1];
}

// ---------------------------------------------------------------------------
// The sequence. Exons in CAPITALS, introns in lowercase. Invented, but each
// intron follows the human consensus:
//   gu(r)agu  …  branch point yUnAy  …  14-nt pyrimidine tract  …  cag
// The branch-point 'a' is 18 nt upstream of the intron's last nucleotide
// (real range ~18–40 nt), with no 'ag' between it and the 3' splice site.
// Exon 2 is 12 nt (a multiple of 3), so skipping it keeps the reading frame.

const INTRON_1 = 'guaagu' + 'auggcuaggcucaag' + 'cugac' + 'uuccuuuucccuuc' + 'cag';
const INTRON_2 = 'guaggu' + 'aucgcugaagcaucu' + 'cucac' + 'uuucccuucuuucu' + 'cag';
const BRANCH_OFFSET = 6 + 15 + 3; // index of the branch-point 'a' inside each intron (24)

const SEGMENTS = [
  { id: 'E1', kind: 'exon', seq: 'AUGGCCUCCAACAG' },
  { id: 'I1', kind: 'intron', seq: INTRON_1 },
  { id: 'E2', kind: 'exon', seq: 'GUUCAGGAACAG' },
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
      along: seg.seq.length > 1 ? k / (seg.seq.length - 1) : 0, // 0..1 along its segment
    });
  });
  seg.start = start;
  seg.end = BEADS.length - 1;
}
export const N = BEADS.length;
export const SEGMENT_RANGES = Object.fromEntries(SEGMENTS.map((s) => [s.id, { start: s.start, end: s.end, kind: s.kind }]));

const seg = SEGMENT_RANGES;

// Splicing "units": what each spliceosome removes.
//   from = first intron nucleotide (g of gu, the 5' splice site)
//   bp   = branch-point a
//   to   = last intron nucleotide (g of ag, the 3' splice site)
const UNITS_INCLUDE = [
  { from: seg.I1.start, bp: seg.I1.start + BRANCH_OFFSET, to: seg.I1.end },
  { from: seg.I2.start, bp: seg.I2.start + BRANCH_OFFSET, to: seg.I2.end },
];
const UNITS_SKIP = [{ from: seg.I1.start, bp: seg.I2.start + BRANCH_OFFSET, to: seg.I2.end }];

// ---------------------------------------------------------------------------
// Helpers

export const SPACING = 0.021; // distance between neighbouring nucleotides
const S = SPACING;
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
// Straight pre-mRNA (stage 1)

function preLayout(out, time) {
  const x0 = -((N - 1) * S) / 2;
  for (let i = 0; i < N; i++) {
    const x = x0 + i * S;
    out[i * 3] = x;
    out[i * 3 + 1] = 0.05 * Math.sin(x * 3.1 + time * 0.6);
    out[i * 3 + 2] = 0.04 * Math.cos(x * 2.3 + time * 0.4);
  }
}

// Opening angle of the stage-2 arch: wide (1.35 rad), but never so wide that the
// feet (5' splice site and branch point) are more than OPEN_CHORD apart, so one
// spliceosome cluster can sit over all three sites. For the long skipping loop
// this gives a horseshoe: clearly open, not yet a loop.
const OPEN_CHORD = 0.44;
function openDelta(loopN) {
  const chordAt = (d) => 2 * ((loopN * S) / (2 * Math.PI - 2 * d)) * Math.sin(d);
  if (chordAt(1.35) <= OPEN_CHORD) return 1.35;
  let lo = 0.05;
  let hi = 1.35;
  for (let k = 0; k < 30; k++) {
    const mid = (lo + hi) / 2;
    if (chordAt(mid) > OPEN_CHORD) hi = mid;
    else lo = mid;
  }
  return lo;
}

// Folded layout (stages 2–5). Kept exons lie on the baseline. Each splicing
// unit is drawn as a loop (5' splice site round to the branch point) standing
// on the baseline just right of the upstream exon, plus a tail (branch point ->
// 3' splice site) running to the downstream exon.
//   open:    1 = open arch (stage 2), 0 = closed lariat (after step 1)
//   held:    gap between the freed 5' exon and the lariat (after step 1)
//   gap:     1 = room for the intron between the exons, 0 = exons side by side
//   release: 0 = lariat in place, 1 = lariat gone
function foldedLayout(out, units, { open, held, gap, release, glide, time }) {
  let cursor = 0; // x of the next kept bead
  const info = [];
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

    const loopN = unit.bp - unit.from;
    const tailN = unit.to - unit.bp;
    const Lt = tailN * S; // tail length
    const A = cursor - S; // last bead of the upstream exon
    // Angular opening at the foot of the loop: wide in stage 2, and when closed
    // just enough that the 5' splice site sits one nucleotide from the branch point.
    const rClosed = (loopN * S) / (2 * Math.PI);
    const closedDelta = Math.asin(Math.min(1, (0.6 * S) / rClosed));
    const delta = lerp(closedDelta, openDelta(loopN), open);
    const r = (loopN * S) / (2 * Math.PI - 2 * delta); // keeps bead spacing = S
    const chord = 2 * r * Math.sin(delta);
    // As the loop closes it leans right, away from the upstream exon.
    const lean = -0.6 * (1 - open);
    const lift = 0.06 * (1 - gap) * (1 - release); // rise a little while the exons meet
    const drift = { x: release * 0.14, y: release * 0.16, z: release * 0.25 };
    const spin = release * 0.5 + Math.sin(time * 0.5) * 0.02;

    // Loop, in a local frame with the 5' splice site at the origin.
    const local = [];
    const cx = chord / 2;
    const cy = r * Math.cos(delta);
    for (let j = 0; j <= loopN; j++) {
      const phi = delta + ((2 * Math.PI - 2 * delta) * j) / loopN;
      local.push([cx - Math.sin(phi) * r, cy - Math.cos(phi) * r, 0.05 * Math.sin(phi)]);
    }
    const origin = { x: A + S + held, y: lift };
    const ang = lean + spin;
    const place = (lx, ly) => ({
      x: origin.x + lx * Math.cos(ang) - ly * Math.sin(ang) + drift.x,
      y: origin.y + lx * Math.sin(ang) + ly * Math.cos(ang) + drift.y,
    });
    for (let j = 0; j <= loopN; j++) {
      const q = place(local[j][0], local[j][1]);
      const k = (unit.from + j) * 3;
      out[k] = q.x;
      out[k + 1] = q.y;
      out[k + 2] = local[j][2] + drift.z;
    }

    // Tail: from the branch point to the 3' splice site. While attached, the
    // 3' splice site sits just before the downstream exon; the tail sags below
    // the baseline whenever it is longer than the span it has to cover.
    const bpk = unit.bp * 3;
    const bp = { x: out[bpk], y: out[bpk + 1] };
    // (0.35 * Lt: the tail hangs in a short U, keeping the 3' site near the branch point)
    const attachedEnd = { x: lerp(A, bp.x - drift.x + 0.35 * Lt, gap) + drift.x, y: lift * 0.5 + drift.y };
    const freeEnd = { x: bp.x + Lt * 0.35, y: bp.y - Lt * 0.75 };
    const end = { x: lerp(attachedEnd.x, freeEnd.x, release), y: lerp(attachedEnd.y, freeEnd.y, release) };
    const span = Math.hypot(end.x - bp.x, end.y - bp.y);
    const sag = Math.sqrt(Math.max(0, (Lt / 1.15) ** 2 - span ** 2)) / 2;
    for (let j = 1; j <= tailN; j++) {
      const t = j / tailN;
      const k = (unit.bp + j) * 3;
      out[k] = lerp(bp.x, end.x, t);
      out[k + 1] = lerp(bp.y, end.y, t) - sag * Math.sin(Math.PI * t);
      out[k + 2] = drift.z;
    }

    const B = attachedEnd.x - drift.x + S; // first bead of the downstream exon
    info.push({ unit, origin, r, lean: ang, local, drift });
    cursor = Math.max(B, A + S);
    i = unit.to + 1;
  }

  // Centre the kept strand, then let it glide on at the end.
  const keptLast = cursor - S;
  const shift = -keptLast / 2 + glide * 0.15;
  const inUnit = (k) => units.some((u) => k >= u.from && k <= u.to);
  for (let k = 0; k < N; k++) {
    out[k * 3] += shift;
    if (!inUnit(k)) out[k * 3 + 1] += 0.025 * Math.sin(out[k * 3] * 3 + time * 0.7) * (0.4 + glide * 0.6);
  }
  for (const u of info) u.origin.x += shift;
  return info;
}

// ---------------------------------------------------------------------------
// The state for one frame.

const preBuf = new Float32Array(N * 3);
const foldBuf = new Float32Array(N * 3);

/**
 * @param {number} p     progress 0..1
 * @param {object} opts  { skip: boolean, time: seconds (for idle motion) }
 */
export function getState(p, { skip = false, time = 0 } = {}) {
  p = clamp01(p);
  const units = skip ? UNITS_SKIP : UNITS_INCLUDE;
  const stage = stageAt(p);

  // Timelines
  const tIn = window01(p, 0.0, 0.13); // drift in
  const tGather = window01(p, 0.15, 0.3); // intron stands up as an open arch
  const tBranch = window01(p, 0.38, 0.56); // step 1: loop curls shut, 5' exon freed
  const tMeet = window01(p, 0.6, LIGATION); // 3' exon brought next to the 5' exon
  const ligated = p >= LIGATION; // step 2: exons joined + lariat released, same instant
  const tRelease = window01(p, LIGATION, 0.8); // lariat drifts off and fades
  const tGlide = window01(p, 0.8, 1.0);

  preLayout(preBuf, time);
  const unitInfo = foldedLayout(foldBuf, units, {
    open: 1 - tBranch,
    held: S * 1.8 * clamp01((tBranch - 0.5) * 2) * (1 - tMeet), // only after the step-1 cut
    gap: 1 - tMeet,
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
    // Drift in: start scattered (inside BOUNDS), arrive with a left-to-right stagger.
    const arrive = ease(clamp01(tIn * 1.6 - (i / N) * 0.6));
    const k = i * 3;
    const sx = -1.3 + rand(i, 1) * 1.1;
    const sy = -0.2 + rand(i, 2) * 0.7;
    const sz = (rand(i, 3) - 0.5) * 0.8;
    positions[k] = lerp(sx, lerp(preBuf[k], foldBuf[k], tGather), arrive);
    positions[k + 1] = lerp(sy, lerp(preBuf[k + 1], foldBuf[k + 1], tGather), arrive);
    positions[k + 2] = lerp(sz, lerp(preBuf[k + 2], foldBuf[k + 2], tGather), arrive);
    brightness[i] = BEADS[i].kind === 'exon' ? 1 : 0.45;
    alpha[i] = arrive * (inUnit[i] >= 0 ? 1 - tRelease : 1);
  }

  // Bonds (links between nucleotides), each with an opacity 0..1.
  const stepOne = tBranch >= 0.5; // the moment of chemical step 1
  const bonds = [];
  for (let i = 0; i < N - 1; i++) {
    let a = 1;
    for (const u of units) {
      if (i === u.from - 1 && stepOne) a = 0; // 5' exon – intron: cut in step 1
      if (i === u.to && ligated) a = 0; // intron – 3' exon: cut in step 2
    }
    a *= Math.min(alpha[i], alpha[i + 1]);
    if (a > 0) bonds.push([i, i + 1, a]);
  }
  for (const u of units) {
    // 2'–5' link that closes the lariat (formed in step 1, leaves with the lariat)
    if (stepOne && 1 - tRelease > 0) bonds.push([u.from, u.bp, 1 - tRelease, 'branch']);
    // exon–exon join (formed in step 2)
    if (ligated) bonds.push([u.from - 1, u.to + 1, 1, 'junction']);
  }

  // Spliceosome: ONE cluster per splicing event, from the start. It gathers
  // (tightening) over the three sites, stays through both chemical steps and
  // leaves with the lariat after ligation.
  const blobs = [];
  const appear = window01(p, 0.15, 0.27);
  const leave = window01(p, LIGATION + 0.02, 0.8);
  units.forEach((u, ui) => {
    const s5 = pt(positions, u.from);
    const sb = pt(positions, u.bp);
    const s3 = pt(positions, u.to);
    const c = { x: (s5.x + sb.x + s3.x) / 3, y: (s5.y + sb.y + s3.y) / 3 + 0.02, z: (s5.z + sb.z + s3.z) / 3 };
    const spread = Math.max(Math.hypot(s5.x - c.x, s5.y - c.y), Math.hypot(sb.x - c.x, sb.y - c.y), Math.hypot(s3.x - c.x, s3.y - c.y));
    const r = Math.min(0.34, Math.max(0.07, spread + 0.015)) * (1.2 - 0.2 * appear); // covers all three sites; tightens as it gathers
    c.y = Math.max(c.y, BOUNDS.yMin + r + 0.01); // stay inside BOUNDS
    const a = appear * (1 - leave);
    if (a > 0) blobs.push({ unit: ui, part: 0, x: c.x, y: c.y, z: c.z, r, a });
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
  const offset = (q, dx, dy) => ({ x: q.x + dx, y: q.y + dy, z: q.z });
  const early = window01(p, 0.06, 0.12) * (1 - window01(p, 0.18, 0.24));
  show('exon', 'exon', early, offset(mid(seg.E1), 0, -0.1));
  show('intron', 'intron', early, offset(mid(seg.I1), 0, 0.1));
  const sitesA = window01(p, 0.22, 0.28) * (1 - window01(p, 0.4, 0.46));
  const u0 = units[0];
  show('ss5', 'splice site', sitesA, offset(pt(positions, u0.from), -0.04, -0.11));
  show('bp', 'branch point', sitesA, offset(pt(positions, u0.bp), 0, -0.11));
  show('ss3', 'splice site', sitesA, offset(pt(positions, u0.to), 0.04, -0.11));
  const lariatA = window01(p, 0.5, 0.56) * (1 - window01(p, 0.72, 0.78));
  if (unitInfo[0]) {
    const top = topOf(positions, units[0].from, units[0].bp);
    show('lariat', 'lariat', lariatA, offset(top, 0, 0.07));
  }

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
    lariats: unitInfo.map((u, ui) => ({ unit: ui, ...topOf(positions, units[ui].from, units[ui].bp), r: u.r, a: 1 - tRelease })),
    clickable,
    clickBeads: range(seg.E2.start, seg.E2.end),
    timelines: { tIn, tGather, tBranch, tMeet, ligated, tRelease, tGlide },
  };
}

function pt(arr, i) {
  return { x: arr[i * 3], y: arr[i * 3 + 1], z: arr[i * 3 + 2] };
}
function topOf(arr, a, b) {
  let best = a;
  for (let i = a; i <= b; i++) if (arr[i * 3 + 1] > arr[best * 3 + 1]) best = i;
  return pt(arr, best);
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
