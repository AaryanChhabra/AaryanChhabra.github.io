// Mock K: "Beads". The string is a necklace of glazed beads on a fine silk
// thread: turquoise-glazed beads for the exons, coral ones for the intron, and
// six flat gold rondelles for the six letters. The splicing machine is a little
// cluster of pearls. Beads hop towards you as the cursor passes; a click sends a
// wave of hops rolling down the necklace (and across a join, once the exons are
// joined). The cut-out loop floats off and unthreads bead by bead.
//
// Beads are pinned to the material (to fixed places along the string), so every
// bead keeps its identity through the splicing. In the hero there is one bead per
// three points; in the story every other bead steps aside so the remaining ones
// can be big enough to read at story size.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createStringStage, mixColour } from '../../strings/stage.js';
import { N, EX_N, INTRON, runsOf } from '../../strings/story.js';
import { createTube } from '../../strings/tube.js';

const HS = 3; // hero: one bead every three points
const NS = Math.floor((N - 1) / HS) + 1; // bead slots (anchors 1, 4, ... 217)
const R_BASE = 0.152; // an exon bead's radius
const KIND = [1, 0.8, 0.86, 0.62]; // relative size: exon, intron, site, quiet
const OBLATE_H = 0.96; // beads are a touch flattened along the thread in the hero ...
const OBLATE_S = 0.86; // ... and a little more in the story

// the six letters (story.js, sixLetters()): two possible cut points, the winner at
// the start of the intron and its rival 27 points further in; six bumps 3 points apart
const RIVAL = INTRON[0] + 27;
const SIX = [];
for (const d of [INTRON[0], RIVAL]) for (let k = 0; k < 6; k++) SIX.push(d + 2 + k * 3);
const SIX_ON = (site) => sm(0.12, 0.35, site); // a six-letter bead shows once its letter is lit

const SEEDS = 4 * EX_N; // tiny beads for the ghost loops
const PEARLS = 21;

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const sm = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const backOut = (x) => {
  const c = 2.2;
  const t = clamp01(x) - 1;
  return 1 + (c + 1) * t * t * t + c * t * t;
};
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Story layout: beads spread evenly inside each piece (exon, intron, exon), so a
// piece's end bead sits half a gap from the cut. Each story bead takes over the
// nearest hero slot and slides to its story place as the hero scrolls away.
function storyLayout(stride) {
  const u = new Float32Array(NS).fill(-1);
  const pieces = [
    [0, INTRON[0] - 1],
    [INTRON[0], INTRON[1] - 1],
    [INTRON[1], N - 1],
  ];
  for (const [a, b] of pieces) {
    const n = b - a + 1;
    const nb = Math.max(1, Math.round(n / stride));
    const sp = n / nb;
    for (let k = 0; k < nb; k++) {
      const uk = a - 0.5 + sp * (k + 0.5);
      const slot = Math.min(NS - 1, Math.max(0, Math.round((uk - 1) / HS)));
      u[slot] = uk;
    }
  }
  return u;
}

// a four-pointed glint, drawn once
function glintTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const core = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  core.addColorStop(0, 'rgba(255,255,255,1)');
  core.addColorStop(0.12, 'rgba(255,255,255,0.55)');
  core.addColorStop(0.4, 'rgba(255,255,255,0.08)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = core;
  g.fillRect(0, 0, 128, 128);
  for (const [w, h] of [
    [128, 5],
    [5, 128],
  ]) {
    const lin = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    lin.addColorStop(0, 'rgba(255,255,255,0.95)');
    lin.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lin;
    g.save();
    g.translate(64, 64);
    g.scale(w / 128, h / 128);
    g.beginPath();
    g.arc(0, 0, 64, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function haloTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)');
  grd.addColorStop(0.3, 'rgba(255,255,255,0.32)');
  grd.addColorStop(0.65, 'rgba(255,255,255,0.06)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createScene(canvas, { reducedMotion, colors }) {
  const C = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, new THREE.Color(v)]));
  const palette = [C.exon, C.intron, C.site, C.quiet];
  const phoneAtStart = window.innerWidth < 760;

  const stage = createStringStage(canvas, {
    reducedMotion,
    story: { amp: 0.42, speed: 0.85 },
    physics: { tension: 2000, home: 26, damping: 3.4 },
    draw,
  });
  const { renderer, scene } = stage;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.7;
  const key = new THREE.DirectionalLight(0xffffff, 1.35);
  key.position.set(-2, 4, 6);
  const rim = new THREE.DirectionalLight(0xffd9c8, 0.7);
  rim.position.set(4, -2, 3);
  scene.add(key, rim);

  // ---------- the beads: glazed ceramic with a clear glaze, a faint pearly film,
  // light caught inside, and (for the six letters) gold ----------
  const seg = phoneAtStart ? [20, 14] : [32, 22];
  const sphere = new THREE.SphereGeometry(1, seg[0], seg[1]);
  const NBEADS = NS + SIX.length + SEEDS;
  const beadGeo = sphere.clone();
  const aGlow = new THREE.InstancedBufferAttribute(new Float32Array(NBEADS), 1).setUsage(THREE.DynamicDrawUsage);
  const aMetal = new THREE.InstancedBufferAttribute(new Float32Array(NBEADS), 1).setUsage(THREE.DynamicDrawUsage);
  beadGeo.setAttribute('aGlow', aGlow);
  beadGeo.setAttribute('aMetal', aMetal);
  const glaze = new THREE.MeshPhysicalMaterial({
    roughness: 0.3, // a soft body ...
    metalness: 0,
    clearcoat: 1, // ... under a crisp clear glaze
    clearcoatRoughness: 0.03,
    sheen: 0.22, // a faint pearly lustre at the rims
    sheenRoughness: 0.35,
    sheenColor: new THREE.Color('#fff4ec'),
    iridescence: 0.3,
    iridescenceIOR: 1.35,
    iridescenceThicknessMaximum: 380,
    envMapIntensity: 1,
  });
  glaze.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow;\nattribute float aMetal;\nvarying float vGlow;\nvarying float vMetal;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvGlow = aGlow;\nvMetal = aMetal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;\nvarying float vMetal;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(metalness + vMetal, 0.0, 1.0);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.3, vMetal);')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float facing = abs(dot(normal, normalize(vViewPosition)));
        // light caught inside the glaze, brightest where the bead faces you; plus the glow
        totalEmissiveRadiance += diffuseColor.rgb * (0.035 * (1.0 - vMetal) * facing * facing + vGlow * (0.35 + 0.65 * facing));`,
      );
  };
  const beads = new THREE.InstancedMesh(beadGeo, glaze, NBEADS);
  beads.frustumCulled = false;
  beads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  beads.setColorAt(0, C.exon);
  beads.instanceColor.setUsage(THREE.DynamicDrawUsage);
  scene.add(beads);

  // ---------- the splicing machine: one little cluster of pearls ----------
  // the shared cluster colour, a little paler, so the pearls never read as intron beads
  const pearlC = C.cluster.clone().lerp(new THREE.Color(1, 1, 1), 0.35);
  const pearlMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.28,
    metalness: 0,
    clearcoat: 0.6,
    clearcoatRoughness: 0.15,
    iridescence: 0.9,
    iridescenceIOR: 1.3,
    iridescenceThicknessMaximum: 460,
    sheen: 0.6,
    sheenRoughness: 0.4,
    sheenColor: new THREE.Color('#ffe9df'),
  });
  const pearls = new THREE.InstancedMesh(sphere, pearlMat, PEARLS);
  pearls.frustumCulled = false;
  pearls.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(pearls);
  // packed shape: a core, twelve around it (icosahedron), eight small ones in the dips
  const PEARL = [];
  {
    const p = (1 + Math.sqrt(5)) / 2;
    PEARL.push({ d: [0, 0, 0], r: 0.14 });
    const ico = [
      [-1, p, 0], [1, p, 0], [-1, -p, 0], [1, -p, 0],
      [0, -1, p], [0, 1, p], [0, -1, -p], [0, 1, -p],
      [p, 0, -1], [p, 0, 1], [-p, 0, -1], [-p, 0, 1],
    ];
    for (const v of ico) {
      const m = Math.hypot(...v);
      PEARL.push({ d: v.map((x) => (x / m) * 0.2), r: 0.112 });
    }
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const m = Math.sqrt(3);
      PEARL.push({ d: [(sx / m) * 0.26, (sy / m) * 0.26, (sz / m) * 0.26], r: 0.068 });
    }
    const rand = rng(11);
    for (const q of PEARL) {
      // where each pearl comes from, and when it arrives
      const a = rand() * Math.PI * 2;
      q.from = [Math.cos(a) * (0.55 + 0.35 * rand()), Math.sin(a) * (0.45 + 0.3 * rand()), 0.3 * (rand() - 0.5)];
      q.delay = rand() * 0.45;
      q.tint = 0.95 + 0.1 * rand();
    }
  }

  // ---------- the thread ----------
  const thread = createTube({ maxPoints: N, radial: 6, cap: 2 });
  const threadMesh = new THREE.Mesh(thread.geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.2 }));
  scene.add(threadMesh);
  const threadC = C.thread.clone().lerp(C.quiet, 0.55);

  // light that adds to what is behind it, without touching the canvas alpha
  // (so it brightens the page instead of darkening it)
  const asLight = (m) => {
    m.blending = THREE.CustomBlending;
    m.blendEquation = THREE.AddEquation;
    m.blendSrc = THREE.SrcAlphaFactor;
    m.blendDst = THREE.OneFactor;
    m.blendSrcAlpha = THREE.ZeroFactor;
    m.blendDstAlpha = THREE.OneFactor;
    m.transparent = true;
    m.depthWrite = false;
    m.toneMapped = false;
    return m;
  };

  // ---------- soft halos behind glowing beads ----------
  const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), asLight(new THREE.MeshBasicMaterial({ map: haloTexture() })), NS + SIX.length);
  halos.frustumCulled = false;
  halos.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  halos.setColorAt(0, C.exon);
  halos.instanceColor.setUsage(THREE.DynamicDrawUsage);
  halos.renderOrder = 2;
  scene.add(halos);

  // ---------- the glint where the exons are joined ----------
  const glint = new THREE.Sprite(asLight(new THREE.SpriteMaterial({ map: glintTexture(), depthTest: false })));
  glint.visible = false;
  glint.renderOrder = 5;
  scene.add(glint);

  // ---------- a small sparkle where you click ----------
  const spark = new THREE.Sprite(asLight(new THREE.SpriteMaterial({ map: glint.material.map, depthTest: false })));
  spark.visible = false;
  spark.renderOrder = 6;
  scene.add(spark);
  let sparkT = -10;
  let sparkI = 0;

  // ---------- per-slot state ----------
  const layoutDesk = storyLayout(6);
  const layoutPhone = storyLayout(9);
  const rand = rng(7);
  const drop = new Float32Array(NS); // when a bead drops off a fading piece
  const tint = new Float32Array(NS); // each bead's glaze is a touch lighter or darker
  for (let b = 0; b < NS; b++) {
    drop[b] = 0.15 + 0.75 * rand();
    tint[b] = 0.93 + 0.12 * rand();
  }
  const hop = new Float32Array(NS);
  const hopV = new Float32Array(NS);
  const hopAt = new Float32Array(NS).fill(Infinity); // a click's wave: when each slot is kicked
  const hopPow = new Float32Array(NS);
  const dist = new Int16Array(NS);
  const bfs = new Int16Array(NS);
  let lastPluckT = -1;

  // ---------- per-point scratch ----------
  const P = new Float32Array(N * 3); // live + the hop field
  const H = new Float32Array(N); // the hop field along the string
  const NX = new Float32Array(N); // the string's in-plane normal (the side beads hop to)
  const NY = new Float32Array(N);
  const tRad = new Float32Array(N);
  const tCol = new Float32Array(N * 3);
  const runs = [];
  for (let i = 0; i < N; i++) {
    tCol[i * 3] = threadC.r;
    tCol[i * 3 + 1] = threadC.g;
    tCol[i * 3 + 2] = threadC.b;
  }

  const m4 = new THREE.Matrix4();
  const vp = new THREE.Vector3();
  const vT = new THREE.Vector3();
  const vN = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const tmpC = new THREE.Color();
  const tmpC2 = new THREE.Color();
  const white = new THREE.Color(1, 1, 1);
  const gold = new THREE.Color('#f2bf55'); // the six letters' colour, as polished gold
  const q = new THREE.Quaternion();
  const ax = new THREE.Euler();

  // runs of connected points, from frame.cut (frame.links are joined in the wave below)
  function connected(frame, i, j) {
    for (let k = Math.min(i, j); k < Math.max(i, j); k++) if (frame.cut[k]) return false;
    return true;
  }

  // a click: a wave of hops rolls out from the clicked bead, along the material,
  // never across a cut, but across a join
  function launchWave(frame, i0, t, boost) {
    const b0 = Math.min(NS - 1, Math.max(0, Math.round((i0 - 1) / HS)));
    dist.fill(-1);
    let head = 0;
    let tail = 0;
    dist[b0] = 0;
    bfs[tail++] = b0;
    while (head < tail) {
      const b = bfs[head++];
      const d = dist[b];
      if (d >= 34) continue;
      const visit = (c) => {
        if (c >= 0 && c < NS && dist[c] < 0) {
          dist[c] = d + 1;
          bfs[tail++] = c;
        }
      };
      if (b > 0 && connected(frame, b * HS - 2, b * HS + 1)) visit(b - 1);
      if (b < NS - 1 && connected(frame, b * HS + 1, b * HS + 4)) visit(b + 1);
      for (const [li, lj] of frame.links) {
        const si = Math.round((li - 1) / HS);
        const sj = Math.round((lj - 1) / HS);
        if (si === b) visit(sj);
        else if (sj === b) visit(si);
      }
    }
    for (let b = 0; b < NS; b++) {
      if (dist[b] < 0) continue;
      hopAt[b] = t + dist[b] * 0.028;
      hopPow[b] = 7.5 * boost * Math.exp(-dist[b] / 20);
    }
  }

  // sample the displaced string at a fractional place u along the material
  function sampleU(u, out) {
    const i0 = Math.max(0, Math.min(N - 2, Math.floor(u)));
    const f = Math.min(1, Math.max(0, u - i0));
    out.set(P[i0 * 3] + (P[i0 * 3 + 3] - P[i0 * 3]) * f, P[i0 * 3 + 1] + (P[i0 * 3 + 4] - P[i0 * 3 + 1]) * f, P[i0 * 3 + 2] + (P[i0 * 3 + 5] - P[i0 * 3 + 2]) * f);
    return out;
  }
  // the thread's direction at u (within its run), and the spacing of points there
  function tangentU(frame, u, out) {
    const i = Math.round(u);
    let a = Math.max(0, i - 1);
    let b = Math.min(N - 1, i + 1);
    if (a < i && frame.cut[a]) a = i;
    if (b > i && frame.cut[i]) b = i;
    if (a === b) {
      out.set(1, 0, 0);
      return 0.05;
    }
    out.set(P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]);
    const len = out.length();
    if (len < 1e-6) out.set(1, 0, 0);
    else out.multiplyScalar(1 / len);
    // spacing from the resting shape, so a jostled string never shrinks its beads
    const F = frame.pos;
    return Math.hypot(F[b * 3] - F[a * 3], F[b * 3 + 1] - F[a * 3 + 1], F[b * 3 + 2] - F[a * 3 + 2]) / (b - a);
  }

  // place one bead: centre, axes from the thread, radius, flattening, squash
  function placeBead(k, centre, tangent, radius, flat, stretch) {
    vT.copy(tangent);
    // the in-plane normal: the side of the string a hop goes to
    vN.set(-vT.y, vT.x, 0);
    if (vN.lengthSq() < 1e-6) vN.set(0, 1, 0);
    vN.normalize();
    vB.crossVectors(vT, vN).normalize();
    vN.crossVectors(vB, vT);
    m4.makeBasis(vT, vN, vB);
    const rn = radius * (1 + stretch);
    const rt = radius * flat * (1 - 0.45 * stretch);
    const rb = radius * (1 - 0.45 * stretch);
    m4.scale(vp.set(Math.max(1e-4, rt), Math.max(1e-4, rn), Math.max(1e-4, rb)));
    m4.setPosition(centre);
    beads.setMatrixAt(k, m4);
  }

  const cen = new THREE.Vector3();
  const tan = new THREE.Vector3();

  // a soft halo behind the bead just placed at cen (colour from tmpC)
  let nh = 0;
  function addHalo(r, g) {
    if (g < 0.03 || r < 0.01) return;
    const s = r * (4.2 + 1.2 * Math.min(1, g));
    m4.makeScale(s, s, s);
    m4.setPosition(cen.x, cen.y, cen.z - r * 0.4);
    halos.setMatrixAt(nh, m4);
    halos.setColorAt(nh, tmpC.multiplyScalar(Math.min(1.2, g) * 0.7));
    nh++;
  }

  function draw(frame, live, info) {
    const t = info.t;
    const dt = Math.min(info.dt, 1 / 30);
    const phone = info.phone;
    const layout = phone ? layoutPhone : layoutDesk;
    const storyStride = phone ? 9 : 6;
    const heroT = info.heroT;
    // hero-only beads step aside early in the scroll; story beads slide to their places
    const extraVis = sm(0.5, 0.95, heroT);
    const slide = sm(0.05, 0.9, heroT);
    const strideEff = storyStride + (HS - storyStride) * extraVis;
    const R = R_BASE * (1 + (phone ? 0.42 : 0) * (1 - heroT));
    const oblate = OBLATE_S + (OBLATE_H - OBLATE_S) * heroT;
    nh = 0;

    // ---------- clicks: a wave of hops ----------
    const pl = info.plucks.length ? info.plucks[info.plucks.length - 1] : null;
    if (pl && pl.t > lastPluckT) {
      lastPluckT = pl.t;
      launchWave(frame, pl.i, t, 1 + 0.25 * (1 - heroT));
      sparkT = t;
      sparkI = pl.i;
    }
    if (dt > 0) {
      for (let b = 0; b < NS; b++) {
        if (t >= hopAt[b]) {
          hopV[b] += hopPow[b];
          hopAt[b] = Infinity;
        }
        const ua = b * HS + 1;
        const lift = info.hover >= 0 ? 0.16 * info.hoverAmt * Math.exp(-((ua - info.hover) ** 2) / 70) : 0;
        hopV[b] += (-210 * (hop[b] - lift) - 10 * hopV[b]) * dt;
        hop[b] += hopV[b] * dt;
      }
    }

    // ---------- the hop field and the displaced string ----------
    for (let i = 0; i < N; i++) {
      const s = (i - 1) / HS;
      const b = Math.max(0, Math.min(NS - 2, Math.floor(s)));
      const f = Math.min(1, Math.max(0, s - b));
      const h = hop[b] * (1 - f) + hop[b + 1] * f;
      H[i] = h;
      let a = i > 0 && !frame.cut[i - 1] ? i - 1 : i;
      let c = i < N - 1 && !frame.cut[i] ? i + 1 : i;
      let tx = live[c * 3] - live[a * 3];
      let ty = live[c * 3 + 1] - live[a * 3 + 1];
      const m = Math.hypot(tx, ty) || 1;
      NX[i] = -ty / m;
      NY[i] = tx / m;
      const off = h > 0 ? h : h * 0.25;
      P[i * 3] = live[i * 3] + NX[i] * off * 0.55;
      P[i * 3 + 1] = live[i * 3 + 1] + NY[i] * off * 0.55;
      P[i * 3 + 2] = live[i * 3 + 2] + off * 1.0;
    }

    let k = 0;
    const jn = frame.pulses.join;
    // ---------- the necklace beads ----------
    for (let b = 0; b < NS; b++, k++) {
      const uH = b * HS + 1;
      const uS = layout[b];
      const isStory = uS >= 0;
      const u = isStory ? uS + (uH - uS) * slide : uH;
      const vis = isStory ? 1 : extraVis;
      const i = Math.min(N - 1, Math.max(0, Math.round(u)));
      // the six letters take the place of the beads around them
      let site = 0;
      let rad = 0;
      for (let j = Math.max(0, Math.ceil(u - 1.5)); j <= Math.min(N - 1, Math.floor(u + 1.5)); j++) {
        site = Math.max(site, frame.w[j * 4 + 2]);
        rad = Math.max(rad, frame.rad[j]);
      }
      const hide = SIX_ON(site);
      const present = rad >= 1 ? 1 : Math.max(0, backOut(clamp01((rad - drop[b] * 0.8) / 0.2)));
      const kind = frame.w[i * 4] * KIND[0] + frame.w[i * 4 + 1] * KIND[1] + frame.w[i * 4 + 3] * KIND[3];
      let r = R * kind * vis * (1 - hide) * present;
      sampleU(u, cen);
      const sp = tangentU(frame, u, tan);
      // never let neighbours sink into each other: flatten first, then shrink
      const along = Math.min(r * oblate, 0.54 * sp * strideEff);
      const flat = r > 1e-5 ? along / r : oblate;
      if (flat < 0.62) r *= flat / 0.62;
      // a hop: the bead leaps towards you, swells, stretches on the way up and
      // squashes as it lands
      const hv = hopV[b];
      const hn = clamp01(hop[b] / 0.32);
      const stretch = hop[b] >= 0 ? Math.max(-0.2, Math.min(0.3, hv * 0.035)) : Math.max(-0.3, hop[b] * 1.6);
      // a stretch changing between exon and intron changes bead by bead, from the
      // winning cut point onwards, instead of every bead turning a muddy mix
      const we = frame.w[i * 4];
      const wi = frame.w[i * 4 + 1];
      let flip = 1;
      if (we > 0.01 && wi > 0.01 && u >= INTRON[0] && u < RIVAL) {
        const th = 0.85 - 0.5 * ((u - INTRON[0]) / (RIVAL - INTRON[0]));
        const e = sm(th - 0.1, th + 0.1, we / (we + wi)) * (we + wi);
        tmpC.copy(C.exon).multiplyScalar(e).add(tmpC2.copy(C.intron).multiplyScalar(we + wi - e));
        // the bead is swapped: it dips small as it changes colour
        const x = e / (we + wi);
        flip = 1 - 2.2 * x * (1 - x);
        tmpC.r += C.site.r * frame.w[i * 4 + 2] + C.quiet.r * frame.w[i * 4 + 3];
        tmpC.g += C.site.g * frame.w[i * 4 + 2] + C.quiet.g * frame.w[i * 4 + 3];
        tmpC.b += C.site.b * frame.w[i * 4 + 2] + C.quiet.b * frame.w[i * 4 + 3];
      } else mixColour(tmpC, frame.w, i * 4, palette);
      tmpC.multiplyScalar(tint[b]);
      // the joined exons flash for a moment
      const dj = jn.a > 0.01 ? jn.a * jn.a * Math.exp(-((cen.x - jn.x) ** 2 + (cen.y - jn.y) ** 2) / 0.12) : 0;
      if (dj > 0) tmpC.lerp(white, Math.min(0.7, dj));
      if (hn > 0) tmpC.lerp(white, (0.3 + 0.15 * (1 - heroT)) * hn);
      beads.setColorAt(k, tmpC);
      const g = frame.glow[i] * 0.8 + hn * 1.3 + dj * 0.9;
      aGlow.array[k] = g;
      aMetal.array[k] = 0;
      placeBead(k, cen, tan, r * (1 + 0.4 * hn) * flip, Math.max(0.62, flat), stretch);
      addHalo(r * flip, g);
    }

    // ---------- the six letters: small round gold beads, one per letter ----------
    for (let s = 0; s < SIX.length; s++, k++) {
      const i = SIX[s];
      const site = frame.w[i * 4 + 2];
      // the letters leave with the intron: the bump's base fades with the loop
      const base = Math.min(frame.rad[i - 2], frame.rad[i + 2]);
      const present = base >= 1 ? 1 : Math.max(0, backOut(clamp01((base - drop[(i / HS) | 0] * 0.8) / 0.2)));
      const vis = SIX_ON(site) * present;
      sampleU(i, cen);
      const sp = tangentU(frame, i, tan);
      // they grow with their bump (the winner's grow, the rival's shrink); they sit
      // only three points apart, so neighbours nestle, one a touch in front of the next
      let r = (phone ? 0.066 : 0.05) * frame.rad[i] / Math.max(0.2, Math.min(1, base));
      r = Math.min(r, (phone ? 0.8 : 0.68) * sp * HS) * backOut(vis);
      cen.z += (0.05 + (s % 2 ? 0.035 : -0.035)) * vis;
      placeBead(k, cen, tan, r, 1, Math.max(0, hop[(i / HS) | 0]) * 0.2);
      mixColour(tmpC, frame.w, i * 4, palette);
      const metal = site * site;
      tmpC.lerp(gold, metal * 0.6);
      beads.setColorAt(k, tmpC);
      const g = frame.glow[i] * 0.6 + Math.max(0, H[i]) * 1.2;
      aGlow.array[k] = g;
      aMetal.array[k] = metal;
      addHalo(r * 1.15, g * 1.5);
    }
    halos.count = nh;
    halos.instanceMatrix.needsUpdate = true;
    halos.instanceColor.needsUpdate = true;

    // ---------- the ghost loops: a dotted line of tiny pearls ----------
    for (let e = 0; e < frame.nExtras; e++) {
      const ex = frame.extras[e];
      const a = Math.min(1, ex.alpha * 1.5);
      if (a < 0.02) continue;
      tmpC.setRGB(0, 0, 0);
      for (let w = 0; w < 4; w++) {
        tmpC.r += palette[w].r * ex.w[w];
        tmpC.g += palette[w].g * ex.w[w];
        tmpC.b += palette[w].b * ex.w[w];
      }
      tmpC.multiplyScalar(0.35 + 0.65 * a);
      for (let n = 1; n < ex.n - 1 && k < NBEADS; n++, k++) {
        cen.set(ex.pts[n * 3], ex.pts[n * 3 + 1], ex.pts[n * 3 + 2]);
        const r = 0.042 * ex.width * (0.6 + 0.4 * a) * (phone ? 1.4 : 1);
        m4.makeScale(r, r, r);
        m4.setPosition(cen);
        beads.setMatrixAt(k, m4);
        beads.setColorAt(k, tmpC);
        aGlow.array[k] = 0.15 * a;
        aMetal.array[k] = 0;
      }
    }
    beads.count = k;
    beads.instanceMatrix.needsUpdate = true;
    beads.instanceColor.needsUpdate = true;
    aGlow.needsUpdate = true;
    aMetal.needsUpdate = true;

    // ---------- the thread: fine, and only where there are beads ----------
    const tr = phone ? 0.018 : 0.013;
    for (let i = 0; i < N; i++) tRad[i] = tr * Math.min(1, frame.rad[i] * 1.5);
    thread.update(P, runsOf(frame, runs), tRad, tCol);

    // ---------- the pearl cluster ----------
    const cl = frame.pulses.cluster;
    const ca = cl.a;
    const S = (cl.r / 0.55) * (phone ? 1.35 : 1.12);
    const spin = reducedMotion ? 0.4 : t * 0.35;
    q.setFromEuler(ax.set(0.35, spin, 0.15));
    // gathering (step 2) the pearls roll in and snap together; letting go (step 3)
    // the cluster loosens and its pearls melt away where they are
    const leaving = (info.phase > 3.1 && info.phase < 4) || info.phase > 4.7;
    let np = 0;
    if (ca > 0.002) {
      for (let p = 0; p < PEARL.length; p++) {
        const pr = PEARL[p];
        const arrive = leaving ? clamp01((ca - pr.delay * 0.6) / 0.4) : clamp01((ca - pr.delay) / 0.55);
        const e = leaving ? 1 : 1 - (1 - arrive) ** 3;
        const loose = leaving ? 1 + 0.3 * (1 - ca) : 1;
        vp.set(pr.d[0], pr.d[1], pr.d[2]).applyQuaternion(q).multiplyScalar(S * loose);
        cen.set(
          cl.x + vp.x + pr.from[0] * (1 - e) * S * 1.6,
          cl.y + vp.y + pr.from[1] * (1 - e) * S * 1.6,
          cl.z + 0.3 + vp.z + pr.from[2] * (1 - e),
        );
        const r = pr.r * S * (leaving ? arrive * arrive * (3 - 2 * arrive) : backOut(arrive));
        m4.makeScale(Math.max(1e-4, r), Math.max(1e-4, r), Math.max(1e-4, r));
        m4.setPosition(cen);
        pearls.setMatrixAt(np, m4);
        tmpC.copy(pearlC).multiplyScalar(pr.tint);
        pearls.setColorAt(np, tmpC);
        np++;
      }
    }
    pearls.count = np;
    pearls.instanceMatrix.needsUpdate = true;
    if (pearls.instanceColor) pearls.instanceColor.needsUpdate = true;

    // ---------- the click sparkle ----------
    const sa = (t - sparkT) / 0.55;
    spark.visible = sa >= 0 && sa < 1;
    if (spark.visible) {
      spark.position.set(P[sparkI * 3], P[sparkI * 3 + 1], P[sparkI * 3 + 2] + 0.45);
      spark.scale.setScalar((phone ? 1.4 : 1) * 0.9 * Math.sin(Math.PI * Math.min(1, sa * 1.6)) ** 0.7 * (1 - 0.3 * sa));
      spark.material.rotation = 0.4 + sa * 0.9;
      spark.material.opacity = 1 - sa * sa;
    }

    // ---------- the glint at the join ----------
    glint.visible = jn.a > 0.01;
    if (glint.visible) {
      glint.position.set(jn.x, jn.y, jn.z + 0.5);
      const g = jn.a;
      glint.scale.setScalar((phone ? 1.6 : 1.15) * g * (0.85 + 0.15 * Math.sin(t * 7)));
      glint.material.rotation = 0.3 + g * 0.6;
      glint.material.opacity = Math.min(1, g * 1.3);
    }
  }

  return stage;
}
