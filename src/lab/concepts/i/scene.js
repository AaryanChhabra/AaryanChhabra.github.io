// Mock I: "Line engraving". The helix and the paper's story drawn only in ink
// lines, like a fine scientific engraving that turns in 3D.
//
// Helix: the two backbones are confident strokes that swell when near and thin
// when far, and are broken where they pass behind each other; each base pair
// is a thin rung drawn from both backbones with a small gap where the bases
// meet (G–C rungs a touch heavier than A–T); the major groove is shaded with
// fine helical hatching that only appears on the side turned away from the
// light. Hover inks nearby rungs in red; dragging spins the helix.
// Story: the same hand: ticked strands, open-circle pins, hatched bars, stems
// and dots, dashed and solid arcs, hatched boxes, a tonal ranking grid, and a
// red burst for the reporter.
import * as THREE from 'three';
import { NBP, PAIR_CLASS, TWIST, GROOVE, RADIUS, pairPoints, createPose, fitCamera } from '../../framework/helix.js';
import { storyFrame, STRAND_X0, STRAND_STEP } from '../../framework/story.js';
import { createPen } from './ink.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const BOX_W = 2.84; // the story's widest content is x = ±1.32, plus a margin inside the plate
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function createScene(canvas, { reducedMotion, colors }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);

  const C = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, new THREE.Color(v)]));
  const INK = C.ink;
  const RED = C.red;
  const FAINT = C.faint;
  const MID = C.mid;

  const helix = new THREE.Group();
  scene.add(helix);
  const hpen = createPen(helix, { cap: 9000, haloCap: 1200, order: 0 });
  const spen = createPen(scene, { cap: 9000, haloCap: 1200, order: 2 });

  const SPS = 4; // backbone samples per base pair
  const SAMPLES = (NBP - 1) * SPS + 1;
  const A = new Float32Array(SAMPLES * 3);
  const B = new Float32Array(SAMPLES * 3);
  const nearA = new Float32Array(SAMPLES);
  const nearB = new Float32Array(SAMPLES);
  const pa = [0, 0, 0];
  const pb = [0, 0, 0];
  const glow = new Float32Array(NBP);
  const glowT = new Float32Array(NBP);
  const mids = new Float32Array(NBP * 3);
  const v1 = new THREE.Vector3();
  const mv = new THREE.Matrix4();
  const nm = new THREE.Matrix3();
  const LIGHT = new THREE.Vector3(-0.85, 0.3, 0.25).normalize(); // from the upper left
  const col = new THREE.Color();
  const col2 = new THREE.Color();

  let isPhone = false;
  let hatchLines = 4;
  let unitPx = 300; // CSS px per world unit at the story plane
  let widthK = 1; // overall line-weight scale

  // view-space normal of the local radial direction (0, cy, cz) -> [x, y, z]
  const e = nm.elements;
  const nvx = (cy, cz) => e[3] * cy + e[6] * cz;
  const nvy = (cy, cz) => e[4] * cy + e[7] * cz;
  const nvz = (cy, cz) => e[5] * cy + e[8] * cz;

  // ---------- the helix ----------
  // from one backbone to just short of the middle, where the bases meet
  const RUNG_GAP = 0.47;
  function halfRung(px, py, pz, qx, qy, qz, n0, nMid, w, a0, aMid) {
    hpen.seg(
      px, py, pz,
      px + (qx - px) * RUNG_GAP, py + (qy - py) * RUNG_GAP, pz + (qz - pz) * RUNG_GAP,
      w * (1 + 0.5 * n0), w * (1 + 0.5 * nMid),
      col, col,
      a0 * (1 - 0.45 * Math.max(0, -n0)), aMid,
    );
  }

  function drawHelix(unwind, alpha) {
    helix.updateMatrixWorld();
    mv.multiplyMatrices(camera.matrixWorldInverse, helix.matrixWorld);
    nm.getNormalMatrix(mv).multiplyScalar(helix.scale.x); // unit normals (the scale is uniform)
    const u = unwind * unwind * (3 - 2 * unwind);
    const keep = 1 - u; // how much of the helix remains
    const alphaB = keep;

    // backbone samples and their nearness to the viewer
    for (let s = 0; s < SAMPLES; s++) {
      const fi = s / SPS;
      pairPoints(fi, unwind, pa, pb);
      A[s * 3] = pa[0];
      A[s * 3 + 1] = pa[1];
      A[s * 3 + 2] = pa[2];
      B[s * 3] = pb[0];
      B[s * 3 + 1] = pb[1];
      B[s * 3 + 2] = pb[2];
      const th = fi * TWIST * (1 - unwind);
      nearA[s] = nvz(Math.cos(th), Math.sin(th)) * keep;
      nearB[s] = nvz(Math.cos(th + GROOVE), Math.sin(th + GROOVE)) * keep;
    }

    // backbones: swell when near, thin and paler when far, haloed
    const W = 2.5;
    for (const [P, N, aStrand] of [
      [A, nearA, alpha],
      [B, nearB, alpha * alphaB],
    ]) {
      if (aStrand < 0.01) continue;
      for (let s = 0; s < SAMPLES - 1; s++) {
        const n0 = N[s];
        const n1 = N[s + 1];
        const k = s * 3;
        hpen.seg(
          P[k], P[k + 1], P[k + 2], P[k + 3], P[k + 4], P[k + 5],
          W * (1 + 0.68 * n0), W * (1 + 0.68 * n1),
          INK, INK,
          aStrand * (1 - 0.55 * Math.max(0, -n0)), aStrand * (1 - 0.55 * Math.max(0, -n1)),
          true,
        );
      }
    }

    // rungs: two half-rungs with a small gap where the bases meet
    if (alphaB > 0.01) {
      for (let i = 0; i < NBP; i++) {
        const s = i * SPS;
        const ax = A[s * 3], ay = A[s * 3 + 1], az = A[s * 3 + 2];
        const bx = B[s * 3], by = B[s * 3 + 1], bz = B[s * 3 + 2];
        mids[i * 3] = (ax + bx) / 2;
        mids[i * 3 + 1] = (ay + by) / 2;
        mids[i * 3 + 2] = (az + bz) / 2;
        glow[i] = reducedMotion ? glowT[i] : glow[i] + (glowT[i] - glow[i]) * 0.18;
        const g = glow[i];
        const gc = PAIR_CLASS[i] === 1;
        const w = (gc ? 1.35 : 0.95) * (1 + 1.0 * g);
        col.copy(INK).lerp(RED, g);
        const nMid = (nearA[s] + nearB[s]) / 2;
        const aMid = alpha * alphaB * (1 - 0.45 * Math.max(0, -nMid));
        halfRung(ax, ay, az, bx, by, bz, nearA[s], nMid, w, alpha * alphaB, aMid);
        halfRung(bx, by, bz, ax, ay, az, nearB[s], nMid, w, alpha * alphaB, aMid);
      }
    }

    // hatching: cross-contour strokes across the major groove where it turns
    // away from the light, so the groove reads as a shaded channel winding
    // round the helix; strokes swell toward the shadowed edge
    const hatchA = alpha * (1 - smooth(0.0, 0.4, unwind));
    if (hatchA > 0.01) {
      const r = RADIUS * keep;
      const margin = 0.2;
      const span = 2 * Math.PI - GROOVE - 2 * margin;
      const NS = 12;
      const nRings = (NBP - 1) * hatchLines;
      for (let ri = 0; ri <= nRings; ri++) {
        const fi = ri / hatchLines;
        const th0 = fi * TWIST * (1 - unwind) + GROOVE + margin;
        const x = STRAND_X0 + fi * STRAND_STEP;
        let px = 0, py = 0, pz = 0, pw = 0, pa2 = 0;
        for (let j = 0; j <= NS; j++) {
          const ang = th0 + (span * j) / NS;
          const cy = Math.cos(ang);
          const cz = Math.sin(ang);
          const front = nvz(cy, cz);
          const lit = nvx(cy, cz) * LIGHT.x + nvy(cy, cz) * LIGHT.y + front * LIGHT.z;
          const shade = smooth(0.05, 0.72, -lit);
          const vis = smooth(-0.12, 0.18, front);
          const w = 1.2 * shade * vis;
          const a2 = hatchA * (0.45 + 0.45 * shade);
          const y = r * cy;
          const z = r * cz;
          if (j > 0 && (w > 0.03 || pw > 0.03)) hpen.seg(px, py, pz, x, y, z, pw, w, INK, INK, pa2, a2);
          px = x;
          py = y;
          pz = z;
          pw = w;
          pa2 = a2;
        }
      }
    }
  }

  // ---------- the story, in the same hand ----------
  const near = (z) => Math.max(-1, Math.min(1, z / 0.65));
  const dw = (z) => 1 + 0.4 * near(z); // depth -> width factor
  const da = (z) => 1 - 0.55 * Math.max(0, -near(z)); // depth -> ink density

  // hatch a rectangle (x0,y0)-(x1,y1) at depth z with parallel lines at
  // angle ang, `spacing` apart (allocation-free: it runs for every tile)
  function hatchRect(x0, y0, x1, y1, z, spacing, ang, w, c, a) {
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    const nx = -dy; // lines are n·p = d
    const ny = dx;
    const d00 = x0 * nx + y0 * ny;
    const d10 = x1 * nx + y0 * ny;
    const d01 = x0 * nx + y1 * ny;
    const d11 = x1 * nx + y1 * ny;
    const dmin = Math.min(d00, d10, d01, d11);
    const dmax = Math.max(d00, d10, d01, d11);
    const first = Math.ceil((dmin + spacing * 0.5) / spacing) * spacing - spacing * 0.5;
    for (let d = first; d < dmax; d += spacing) {
      // clip the line o + t·dir to the rectangle (Liang–Barsky)
      const ox = nx * d;
      const oy = ny * d;
      let t0 = -1e3;
      let t1 = 1e3;
      if (Math.abs(dx) > 1e-9) {
        const ta = (x0 - ox) / dx;
        const tb = (x1 - ox) / dx;
        t0 = Math.max(t0, Math.min(ta, tb));
        t1 = Math.min(t1, Math.max(ta, tb));
      } else if (ox < x0 || ox > x1) continue;
      if (Math.abs(dy) > 1e-9) {
        const ta = (y0 - oy) / dy;
        const tb = (y1 - oy) / dy;
        t0 = Math.max(t0, Math.min(ta, tb));
        t1 = Math.min(t1, Math.max(ta, tb));
      } else if (oy < y0 || oy > y1) continue;
      if (t1 - t0 < 1e-4) continue;
      spen.line(ox + dx * t0, oy + dy * t0, z, ox + dx * t1, oy + dy * t1, z, w, c, a);
    }
  }

  function rect(x0, y0, x1, y1, z, w, c, a, withHalo = false) {
    spen.line(x0, y0, z, x1, y0, z, w, c, a, withHalo);
    spen.line(x1, y0, z, x1, y1, z, w, c, a, withHalo);
    spen.line(x1, y1, z, x0, y1, z, w, c, a, withHalo);
    spen.line(x0, y1, z, x0, y0, z, w, c, a, withHalo);
  }

  const ROLE_COLOR = {
    strand: INK,
    candidate: INK,
    site: RED,
    siteFaint: FAINT,
    bar: MID,
    barUsed: INK,
    arcCis: INK,
    arcTrans: MID,
    drop: FAINT,
    link: MID,
    linkWin: RED,
    splice: RED,
    corr: MID,
  };

  function drawStrand(st, fadeIn) {
    const n = st.pts.length / 3;
    const p = st.pts;
    const a = st.alpha * fadeIn;
    if (a < 0.01) return;
    const exonAt = (i) => !st.exonRanges || st.exonRanges.some(([s, z]) => i >= s && i <= z);
    for (let i = 0; i < n - 1; i++) {
      const k = i * 3;
      const ex = exonAt(i) && exonAt(i + 1);
      spen.line(p[k], p[k + 1], p[k + 2], p[k + 3], p[k + 4], p[k + 5], ex ? (st.exonRanges ? 3.2 : 2.2) : 1.0, INK, a, true);
    }
    // tick marks below the line, like a scale; every fifth a little longer
    if (isPhone && n > 100) return;
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      const j0 = Math.max(0, i - 1) * 3;
      const j1 = Math.min(n - 1, i + 1) * 3;
      let tx = p[j1] - p[j0];
      let ty = p[j1 + 1] - p[j0 + 1];
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      const len = i % 5 === 0 ? 0.03 : 0.016;
      const ex = exonAt(i);
      spen.line(p[k], p[k + 1], p[k + 2], p[k] + ty * len, p[k + 1] - tx * len, p[k + 2], i % 5 === 0 ? 0.9 : 0.6, ex ? INK : MID, a * (ex ? 0.9 : 0.6));
    }
  }

  function drawPin(pin) {
    const c = ROLE_COLOR[pin.role] ?? INK;
    const a = pin.alpha;
    if (a < 0.02) return;
    const r = 0.018;
    const strong = pin.role === 'site';
    const top = pin.y + pin.h;
    spen.line(pin.x, pin.y, pin.z, pin.x, top, pin.z, strong ? 1.3 : 0.9, c, a);
    spen.circle(pin.x, top + r, pin.z, r, strong ? 1.5 : 1.0, c, a, 14);
    if (strong) spen.dot(pin.x, top + r, pin.z, 3.4, c, a);
  }

  function drawArc(arc) {
    const c = ROLE_COLOR[arc.role] ?? MID;
    const dashed = arc.role === 'arcTrans' || arc.role === 'link';
    const dotted = arc.role === 'drop';
    const w = { arcCis: 1.4, arcTrans: 1.0, drop: 0.8, link: 0.9, linkWin: 1.5, splice: 2.2, corr: 0.75 }[arc.role] ?? 1;
    const steps = arc.h === 0 ? (dotted ? 18 : 12) : 30;
    const ax = arc.a[0], ay = arc.a[1], az = arc.a[2];
    const bx = arc.b[0], by = arc.b[1], bz = arc.b[2];
    // threads between species' grids start and stop at the grids' edges
    let u0 = 0;
    if (arc.role === 'corr') u0 = Math.min(0.45, 0.08 / Math.max(1e-3, Math.hypot(bx - ax, by - ay, bz - az)));
    const span = 1 - 2 * u0;
    const end = u0 + span * arc.progress;
    let px = 0, py = 0, pz = 0;
    for (let j = 0; j <= steps; j++) {
      const uu = Math.min(u0 + span * (j / steps), end);
      const x = ax + (bx - ax) * uu;
      const y = ay + (by - ay) * uu + Math.sin(Math.PI * uu) * arc.h;
      const z = az + (bz - az) * uu;
      if (dotted) spen.dot(x, y, z, 1.7, c, arc.alpha * 0.9);
      else if (j > 0 && (!dashed || j % 2 === 1)) spen.seg(px, py, pz, x, y, z, w * dw(pz), w * dw(z), c, c, arc.alpha * da(pz), arc.alpha * da(z));
      px = x;
      py = y;
      pz = z;
      if (uu >= end) break;
    }
  }

  // hexamer boxes: four nucleotide classes as four hatch patterns
  function drawCube(cube) {
    const a = cube.alpha;
    if (a < 0.02 || cube.size < 0.004) return;
    const h = cube.size / 2;
    const x0 = cube.x - h;
    const x1 = cube.x + h;
    const y0 = cube.y - h;
    const y1 = cube.y + h;
    const zf = cube.z + h;
    const zb = cube.z - h;
    // hidden back edges first, faint
    rect(x0, y0, x1, y1, zb, 0.5, MID, a * 0.35);
    for (const [x, y] of [
      [x0, y0],
      [x1, y0],
      [x0, y1],
      [x1, y1],
    ])
      spen.line(x, y, zf, x, y, zb, 0.6, INK, a * 0.6);
    rect(x0, y0, x1, y1, zf, 1.1, INK, a, true);
    const s = cube.size;
    const ins = s * 0.1;
    const X0 = x0 + ins;
    const X1 = x1 - ins;
    const Y0 = y0 + ins;
    const Y1 = y1 - ins;
    switch (cube.colorIdx) {
      case 0: // horizontal lines
        hatchRect(X0, Y0, X1, Y1, zf, s / 4.2, 0, 0.8, INK, a);
        break;
      case 1: // vertical lines
        hatchRect(X0, Y0, X1, Y1, zf, s / 4.2, Math.PI / 2, 0.8, INK, a);
        break;
      case 2: // dense cross-hatch
        hatchRect(X0, Y0, X1, Y1, zf, s / 5.5, Math.PI / 4, 0.75, INK, a);
        hatchRect(X0, Y0, X1, Y1, zf, s / 5.5, -Math.PI / 4, 0.75, INK, a);
        break;
      default: // a single solid dot
        spen.dot(cube.x, cube.y, zf, Math.max(2.5, (s * unitPx * 0.42) / widthK), INK, a);
    }
  }

  // ranking tiles: outlined cells, shaded by hatching density
  function drawTile(t, small) {
    const a = t.alpha * da(t.z);
    if (a < 0.02) return;
    const x0 = t.x - t.w / 2;
    const x1 = t.x + t.w / 2;
    const y0 = t.y - t.h / 2;
    const y1 = t.y + t.h / 2;
    const k = dw(t.z);
    if (t.highlight === 1) {
      rect(x0, y0, x1, y1, t.z, 1.8, RED, a);
      hatchRect(x0, y0, x1, y1, t.z, t.w / 6, Math.PI / 4, 0.9, RED, a);
      hatchRect(x0, y0, x1, y1, t.z, t.w / 6, -Math.PI / 4, 0.9, RED, a);
      return;
    }
    if (t.highlight === 2) {
      rect(x0, y0, x1, y1, t.z, 1.6, INK, a);
      return;
    }
    rect(x0, y0, x1, y1, t.z, (small ? 0.55 : 0.6) * k, INK, a * (isPhone ? 0.5 : 0.75));
    const levels = small || isPhone ? 3 : 5;
    const n = Math.round(Math.pow(1 - t.rank, 1.15) * levels);
    if (n > 0) hatchRect(x0, y0, x1, y1, t.z, t.w / (n + 0.6), Math.PI / 4, (small ? 0.55 : 0.7) * k, INK, a);
  }

  // the reporter: a red-ink burst of rays behind the gene
  function drawBurst(g, time) {
    const a = g.alpha;
    if (a < 0.02) return;
    const rays = isPhone ? 44 : 72;
    const z = -0.06;
    for (let r = 0; r < rays; r++) {
      const ang = (r / rays) * Math.PI * 2 + 0.03;
      const sn = Math.sin(ang);
      const cs = Math.cos(ang);
      if (Math.abs(sn) < 0.12) continue; // keep the strand clear
      const long = r % 2 === 0;
      const shimmer = 0.06 * Math.sin(time * 1.3 + r * 1.7);
      let len = g.r * ((long ? 0.95 : 0.66) + shimmer) * (0.75 + 0.25 * Math.abs(sn));
      const inner = g.r * 0.2;
      // stay inside the story box (y >= -0.45)
      if (sn < 0) len = Math.min(len, (g.y + 0.44) / -sn);
      if (len <= inner) continue;
      spen.seg(g.x + cs * inner, g.y + sn * inner, z, g.x + cs * len, g.y + sn * len, z, long ? 1.6 : 0.9, 0.2, RED, RED, a, a * 0.5);
    }
  }

  function drawStory(f, phase, time) {
    const fadeIn = f.chapter === 1 ? smooth(1.02, 1.3, phase) : 1;
    for (const st of f.strands) drawStrand(st, fadeIn);
    for (const p of f.pins) drawPin(p);
    for (const bar of f.bars) {
      if (bar.h < 0.004 || bar.alpha < 0.02) continue;
      const used = bar.role === 'barUsed';
      const c = used ? INK : MID;
      const x0 = bar.x - 0.017;
      const x1 = bar.x + 0.017;
      const y0 = bar.y + 0.012;
      const y1 = y0 + bar.h;
      rect(x0, y0, x1, y1, bar.z, used ? 1.1 : 0.7, c, bar.alpha);
      hatchRect(x0, y0, x1, y1, bar.z, used ? 0.009 : 0.016, Math.PI / 4, used ? 0.75 : 0.55, c, bar.alpha);
    }
    if (f.points) {
      const { pos, alpha, role, count } = f.points;
      const base = -0.12;
      let amax = 0;
      for (let j = 0; j < count; j++) {
        const a = alpha[j];
        if (a < 0.02) continue;
        const x = pos[j * 3];
        const y = pos[j * 3 + 1];
        const z = pos[j * 3 + 2];
        const peak = role[j] === 2;
        const c = peak ? RED : role[j] ? INK : MID;
        if (!isPhone && j % 3 === 0) spen.line(x, base, z, x, y, z, 0.4, peak ? RED : MID, a * (peak ? 0.45 : 0.3));
        spen.dot(x, y, z, peak ? 3.2 : 2.1, c, a);
        if (a > amax) amax = a;
      }
      // the baseline of the plot
      spen.line(-1.32, base, 0, 1.32, base, 0, 0.8, INK, amax * 0.7);
    }
    if (f.track) {
      const t = f.track;
      spen.line(t.x0, t.y, 0, t.x1, t.y, 0, 1.3, INK, t.alpha, true);
      for (let x = t.x0; x <= t.x1 + 1e-6; x += 0.1) spen.line(x, t.y, 0, x, t.y - 0.018, 0, 0.7, INK, t.alpha * 0.8);
    }
    for (const arc of f.arcs) if (arc.alpha > 0.02 && arc.progress > 0.001) drawArc(arc);
    for (const c of f.cubes) drawCube(c);
    const small = f.chapter === 6;
    for (const t of f.tiles) drawTile(t, small);
    if (f.glow) drawBurst(f.glow, time);
  }

  // ---------- frame ----------
  const pose = createPose();
  let width = 1;
  let height = 1;
  let hoverPx = null;

  function update(phase, time, dt) {
    const heroT = 1 - smooth(0.15, 0.95, phase);
    const heroScale = isPhone ? 4.2 : 3.4;
    pose.apply(helix, heroT, dt, { autoSpin: !reducedMotion, heroScale, roll: -1.16 });
    // shrink faster than the turn, so the long helix stays inside its area
    const sc = 1 + (heroScale - 1) * Math.pow(heroT, 2.2);
    helix.scale.setScalar(sc);
    const unwind = smooth(0.55, 1.2, phase);
    const helixAlpha = 1 - smooth(1.15, 1.35, phase);
    hpen.begin();
    if (helixAlpha > 0.01) {
      updateHover();
      drawHelix(unwind, helixAlpha);
    }
    hpen.end();
    spen.begin();
    drawStory(storyFrame(phase, time), phase, time);
    spen.end();
  }

  // hover: rungs near the cursor are drawn in red ink (no labels)
  function updateHover() {
    if (!hoverPx) {
      glowT.fill(0);
      return;
    }
    helix.updateMatrixWorld();
    for (let i = 0; i < NBP; i++) {
      v1.set(mids[i * 3], mids[i * 3 + 1], mids[i * 3 + 2]).applyMatrix4(helix.matrixWorld).project(camera);
      const sx = (v1.x * 0.5 + 0.5) * width;
      const sy = (-v1.y * 0.5 + 0.5) * height;
      const d = Math.hypot(sx - hoverPx[0], sy - hoverPx[1]);
      glowT[i] = Math.exp(-(d * d) / (2 * 40 * 40));
    }
  }

  return {
    update,
    render: () => renderer.render(scene, camera),
    resize(w, h, dpr, region) {
      width = w;
      height = h;
      isPhone = w < 760;
      hatchLines = isPhone ? 2 : 4;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      fitCamera(camera, w, h, region, { boxW: BOX_W, elevation: 0.1 });
      camera.updateMatrixWorld();
      // pixels per world unit at the story plane -> overall line weight
      const dist = camera.position.distanceTo(new THREE.Vector3(0, 0.2, 0));
      unitPx = h / (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      const k = Math.max(0.75, Math.min(1.25, h / 850));
      widthK = k;
      hpen.resize(w, h, dpr, k);
      spen.resize(w, h, dpr, k);
      hpen.setHalo(3.2 * k, 0.05);
      spen.setHalo(3.6 * k, 0.03);
    },
    // the story's box on screen (CSS px), for the plate mark around it
    plateRect() {
      const pt = (x, y) => {
        v1.set(x, y, 0).project(camera);
        return [(v1.x * 0.5 + 0.5) * width, (-v1.y * 0.5 + 0.5) * height];
      };
      const [l, t] = pt(-BOX_W / 2, 0.98);
      const [r, b] = pt(BOX_W / 2, -0.58);
      return { left: l, top: t, right: r, bottom: b };
    },
    drag: (dx, dy) => pose.drag(dx, dy),
    dragStart: () => (pose.dragging = true),
    dragEnd: () => (pose.dragging = false),
    pointer(px, py, w, h) {
      hoverPx = [px, py];
      pose.lean((px / w - 0.5) * 2, (py / h - 0.5) * 2);
    },
    leave() {
      hoverPx = null;
      pose.lean(0, 0);
    },
    dispose() {
      hpen.dispose();
      spen.dispose();
      renderer.dispose();
    },
  };
}
