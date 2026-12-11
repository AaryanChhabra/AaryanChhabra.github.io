// Mock O: "Chain". The string is a chain of interlocking metal links, anodised
// in the page colours: heavy links for the exons, a finer chain for the intron.
// It swings with some weight (links twist as it moves), rattles when you brush
// it, and a click sends a little clinking shake down the links. Cutting opens
// the link at the joint; joining closes one; the cut-out loop is a small ring of
// links that drifts off while its links drop away one by one.
//
// Every link hangs between two "joints" (points of the story string). Its inner
// ends sit on those joints, so neighbours always hook through each other, and
// joints are placed so that no link ever spans a place where the story cuts.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createStringStage, mixColour } from '../../strings/stage.js';
import { N, INTRON } from '../../strings/story.js';

const I5 = INTRON[0]; // first intron point
const I3 = INTRON[1]; // first point of the downstream exon
// mirrors story.js: the branch point, and the two possible cut points of the last step
// (each followed by its first six letters, one every three points)
const BPI = I5 + Math.round(0.84 * (I3 - I5 - 1));
const DA = I5;
const DB = I5 + 27;

// one link, in wire diameters: two round ends (centre-line radius RHO) joined by
// straight sides that grow with the per-link stretch
const RHO = 1.25;
const WIRE = 0.5;
const INNER = RHO - WIRE; // from an end's centre to the inside of the link
const SLACK = 0.18; // links are a little longer inside than the joint spacing, so they hang
const TILT0 = 0.42; // every link is turned a little, so the edge-on ones still read as ovals
const CLUSTER = 8; // loose links of the splicing machinery
const XS = 3; // extra links: the join, the loop's closing link

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (x) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const backOut = (x) => {
  const c = 2;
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

// a stadium-shaped torus; aSide = +1 / -1 marks the two round ends
function linkGeometry(radial, arc) {
  const rings = 2 * (arc + 1);
  const nv = rings * radial;
  const pos = new Float32Array(nv * 3);
  const nor = new Float32Array(nv * 3);
  const side = new Float32Array(nv);
  let v = 0;
  for (let s = 0; s < 2; s++) {
    for (let k = 0; k <= arc; k++) {
      const phi = -Math.PI / 2 + s * Math.PI + (k / arc) * Math.PI;
      const ox = Math.cos(phi);
      const oy = Math.sin(phi);
      for (let r = 0; r < radial; r++) {
        const a = (r / radial) * Math.PI * 2;
        const nx = Math.cos(a) * ox;
        const ny = Math.cos(a) * oy;
        const nz = Math.sin(a);
        pos[v * 3] = RHO * ox + WIRE * nx;
        pos[v * 3 + 1] = RHO * oy + WIRE * ny;
        pos[v * 3 + 2] = WIRE * nz;
        nor[v * 3] = nx;
        nor[v * 3 + 1] = ny;
        nor[v * 3 + 2] = nz;
        side[v] = s === 0 ? 1 : -1;
        v++;
      }
    }
  }
  const idx = [];
  for (let q = 0; q < rings; q++) {
    const q1 = (q + 1) % rings;
    for (let r = 0; r < radial; r++) {
      const r1 = (r + 1) % radial;
      const a = q * radial + r;
      const b = q1 * radial + r;
      const c = q1 * radial + r1;
      const d = q * radial + r1;
      idx.push(a, b, c, a, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  g.setIndex(idx);
  return g;
}

// anodised metal: coloured reflections under a thin clear coat. Per link: stretch
// (longer straight sides) and glow (x: in its own colour, y: a white clink).
function chainMaterial() {
  const m = new THREE.MeshPhysicalMaterial({
    metalness: 1,
    roughness: 0.26,
    clearcoat: 0.45,
    clearcoatRoughness: 0.16,
  });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aSide;
attribute float aStretch;
attribute vec2 aGlow;
varying vec2 vGlow;`,
      )
      .replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed.x += aSide * aStretch;\nvGlow = aGlow;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vGlow;`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
totalEmissiveRadiance += (diffuseColor.rgb + 0.12) * vGlow.x + vec3(1.0, 0.97, 0.9) * vGlow.y * 0.55;`,
      );
  };
  m.customProgramCacheKey = () => 'chain-link';
  return m;
}

function linkMesh(geo, count, material) {
  const g = geo.clone();
  const stretch = new THREE.InstancedBufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage);
  const glow = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aStretch', stretch);
  g.setAttribute('aGlow', glow);
  const mesh = new THREE.InstancedMesh(g, material, count);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.setColorAt(0, new THREE.Color(1, 1, 1));
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  return { mesh, stretch, glow, M: mesh.instanceMatrix.array, Cl: mesh.instanceColor.array, S: stretch.array, G: glow.array };
}

// where the joints go: every few points, always on both sides of a cut, and in
// threes where the six letters sit (so each letter gets its own link)
function layout(exS, inS) {
  const segs = [
    [0, I5 - 1, exS],
    [I5 - 1, I5, 1],
    [DA, DA + 18, 3],
    [DA + 18, DB, inS],
    [DB, DB + 18, 3],
    [DB + 18, BPI, inS],
    [BPI, I3 - 1, inS],
    [I3 - 1, I3, 1],
    [I3, N - 1, exS],
  ];
  const A = [];
  const B = [];
  for (const [a, b, s] of segs) {
    const k = Math.max(1, Math.round((b - a) / s));
    let prev = a;
    for (let m = 1; m <= k; m++) {
      const j = a + Math.round((m * (b - a)) / k);
      A.push(prev);
      B.push(j);
      prev = j;
    }
  }
  return { A: Int16Array.from(A), B: Int16Array.from(B) };
}

export function createScene(canvas, { reducedMotion, colors }) {
  const C = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, new THREE.Color(v)]));
  const palette = [C.exon, C.intron, C.site, C.quiet];
  const phone = window.innerWidth < 760;
  const EX_STRIDE = 4;
  // wire diameter per joint spacing (a classic link is ~1/3); a little chunkier at story size
  const THICK_HERO = phone ? 0.4 : 0.36;
  const THICK_STORY = phone ? 0.5 : 0.43;
  let thick = THICK_HERO;

  const stage = createStringStage(canvas, {
    reducedMotion,
    story: { amp: 0.4, speed: 0.75 },
    // a heavy string: slower waves, more swing
    physics: { tension: 1700, home: 12, damping: 2.0, maxD: 1.6 },
    draw,
    // a click jolts the chain sideways a little too, so the shake reads as metal
    onPluck: (i) => stage.physics.pluck(i, 3, 1, 0),
  });
  const { renderer, scene } = stage;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.8;
  const key = new THREE.DirectionalLight(0xffffff, 2.8);
  key.position.set(-3, 5, 6);
  const rim = new THREE.DirectionalLight(0xffe2d2, 1.0);
  rim.position.set(5, -1, -3);
  scene.add(key, rim);

  const { A: JA, B: JB } = layout(EX_STRIDE, 3);
  const NL = JA.length;
  const NM = NL + XS + CLUSTER;
  const geo = phone ? linkGeometry(7, 7) : linkGeometry(10, 10);
  const main = linkMesh(geo, NM, chainMaterial());
  scene.add(main.mesh);

  // soft light under the machinery's links, and the flash where the exons meet
  const glowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    const grd = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.3, 'rgba(255,255,255,0.35)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = grd;
    x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const sprite = (color) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    scene.add(s);
    return s;
  };
  const clusterGlow = sprite(C.cluster);
  const joinGlow = sprite(C.join);

  // per link (chain links, then the extra links): motion state
  const NS = NL + XS;
  const roll = new Float32Array(NS);
  const rollV = new Float32Array(NS);
  const tilt = new Float32Array(NS);
  const tiltV = new Float32Array(NS);
  const spark = new Float32Array(NS);
  const alive = new Float32Array(NS).fill(1);
  const want = new Uint8Array(NS).fill(1);
  const waveAt = new Float32Array(NS).fill(-1);
  const wavePow = new Float32Array(NS);
  const prev = new Float32Array(NS * 3);
  const hasPrev = new Uint8Array(NS);
  const seedA = new Float32Array(NS);
  const seedB = new Float32Array(NS);
  const rand = rng(7);
  for (let s = 0; s < NS; s++) {
    seedA[s] = rand();
    seedB[s] = rand();
  }
  for (let s = NL; s < NS; s++) {
    alive[s] = 0;
    want[s] = 0;
  }
  // extra links: which pair of points each slot joins
  const xKey = new Int32Array(XS).fill(-1);
  const xA = new Int16Array(XS);
  const xB = new Int16Array(XS);
  const xSeen = new Uint8Array(XS);
  let closeJ = BPI;
  let lastPluckT = -1;

  // the machinery's loose links: fixed directions and spin axes
  const cr = rng(31);
  const CL_DIR = [];
  const CL_AXIS = [];
  for (let k = 0; k < CLUSTER; k++) {
    const y = 1 - (k / (CLUSTER - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const a = k * 2.399;
    CL_DIR.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    CL_AXIS.push(new THREE.Vector3(cr() - 0.5, cr() - 0.5, cr() - 0.5).normalize());
  }

  const tmpC = new THREE.Color();
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const vp = new THREE.Vector3();
  const vs = new THREE.Vector3();
  // scratch for one link
  const L = { tx: 0, ty: 0, tz: 0, wx: 0, wy: 0, wz: 0, nx: 0, ny: 0, nz: 0 };
  let baseD = 0.06;
  let tNow = 0;
  let dtNow = 0;

  // the string's direction at point i, without looking across a cut
  function tangentAt(F, P, i) {
    const a = i > 0 && !F.cut[i - 1] ? i - 1 : i;
    const b = i < N - 1 && !F.cut[i] ? i + 1 : i;
    L.tx = P[b * 3] - P[a * 3];
    L.ty = P[b * 3 + 1] - P[a * 3 + 1];
    L.tz = P[b * 3 + 2] - P[a * 3 + 2];
  }

  // the link's frame: T along it, n its plane's normal (turned by angle th around T),
  // then tipped by tp around its width axis
  function frameOf(th, tp) {
    let len = Math.hypot(L.tx, L.ty, L.tz);
    if (len < 1e-6) {
      L.tx = 1;
      L.ty = 0;
      L.tz = 0;
      len = 1;
    }
    const tx = L.tx / len;
    const ty = L.ty / len;
    const tz = L.tz / len;
    // N0: towards the camera, made perpendicular to T
    let ax = -tz * tx;
    let ay = -tz * ty;
    let az = 1 - tz * tz;
    let al = Math.hypot(ax, ay, az);
    if (al < 0.1) {
      ax = -ty * tx;
      ay = 1 - ty * ty;
      az = -ty * tz;
      al = Math.hypot(ax, ay, az);
    }
    ax /= al;
    ay /= al;
    az /= al;
    // B0 = T x N0
    const bx = ty * az - tz * ay;
    const by = tz * ax - tx * az;
    const bz = tx * ay - ty * ax;
    const c = Math.cos(th);
    const s = Math.sin(th);
    let nx = c * ax + s * bx;
    let ny = c * ay + s * by;
    let nz = c * az + s * bz;
    // width axis w = n x T
    L.wx = ny * tz - nz * ty;
    L.wy = nz * tx - nx * tz;
    L.wz = nx * ty - ny * tx;
    const ct = Math.cos(tp);
    const st = Math.sin(tp);
    L.tx = ct * tx + st * nx;
    L.ty = ct * ty + st * ny;
    L.tz = ct * tz + st * nz;
    const nx2 = ct * nx - st * tx;
    const ny2 = ct * ny - st * ty;
    const nz2 = ct * nz - st * tz;
    nx = nx2;
    ny = ny2;
    nz = nz2;
    L.nx = nx;
    L.ny = ny;
    L.nz = nz;
    return len;
  }

  function writeMatrix(M, s, sc, cx, cy, cz) {
    const o = s * 16;
    M[o] = L.tx * sc;
    M[o + 1] = L.ty * sc;
    M[o + 2] = L.tz * sc;
    M[o + 3] = 0;
    M[o + 4] = L.wx * sc;
    M[o + 5] = L.wy * sc;
    M[o + 6] = L.wz * sc;
    M[o + 7] = 0;
    M[o + 8] = L.nx * sc;
    M[o + 9] = L.ny * sc;
    M[o + 10] = L.nz * sc;
    M[o + 11] = 0;
    M[o + 12] = cx;
    M[o + 13] = cy;
    M[o + 14] = cz;
    M[o + 15] = 1;
  }

  // the springy twist and tip of link s (weight, rattle, the clink wave)
  function animateLink(s, cx, cy, cz, parity) {
    const dt = dtNow;
    if (dt <= 0) return;
    const t = tNow;
    // the link turns as the chain moves under it, a little behind (weight)
    let target = 0;
    if (hasPrev[s]) {
      const vx = (cx - prev[s * 3]) / dt;
      const vy = (cy - prev[s * 3 + 1]) / dt;
      const tl = Math.hypot(L.tx, L.ty) || 1;
      const vperp = (-vx * L.ty + vy * L.tx) / tl;
      target = Math.max(-0.75, Math.min(0.75, vperp * 0.3));
    }
    prev[s * 3] = cx;
    prev[s * 3 + 1] = cy;
    prev[s * 3 + 2] = cz;
    hasPrev[s] = 1;
    // brushing past rattles the links
    const cur = stage.physics.state.cursor;
    if (cur) {
      const dx = cx - cur.x;
      const dy = cy - cur.y;
      const R2 = (baseD * 9) ** 2;
      const g = 1 - (dx * dx + dy * dy) / R2;
      if (g > 0) {
        const k = Math.min(10, Math.hypot(cur.vx, cur.vy)) * g;
        rollV[s] += (Math.random() - 0.5) * k * 55 * dt;
        tiltV[s] += (Math.random() - 0.5) * k * 30 * dt;
        spark[s] = Math.min(1.2, spark[s] + k * dt * 0.35);
      }
    }
    // a click: the shake reaches this link
    if (waveAt[s] >= 0 && t >= waveAt[s]) {
      const p = wavePow[s];
      rollV[s] += 11 * p * (parity ? 1 : -1);
      tiltV[s] += 7 * p * (seedA[s] < 0.5 ? -1 : 1);
      spark[s] = Math.max(spark[s], 1.1 * p);
      waveAt[s] = -1;
    }
    rollV[s] += (-70 * (roll[s] - target) - 3.2 * rollV[s]) * dt;
    tiltV[s] += (-150 * tilt[s] - 5 * tiltV[s]) * dt;
    roll[s] = Math.max(-1.3, Math.min(1.3, roll[s] + rollV[s] * dt));
    tilt[s] = Math.max(-0.7, Math.min(0.7, tilt[s] + tiltV[s] * dt));
    spark[s] *= Math.exp(-dt * 4.2);
  }

  // place link s between string points a and b. range: colour and size from all the
  // points it spans (chain links); otherwise from its two ends (extra links)
  function placeLink(F, live, info, s, a, b, parity, range, lasso) {
    const P = F.pos;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    let rMin = 9;
    let rMax = 0;
    let site = 0;
    let gl = 0;
    if (range) {
      for (let i = lo; i <= hi; i++) {
        const r = F.rad[i];
        if (r < rMin) rMin = r;
        if (r > rMax) rMax = r;
        if (F.w[i * 4 + 2] > site) site = F.w[i * 4 + 2];
        if (F.glow[i] > gl) gl = F.glow[i];
      }
    } else {
      rMin = Math.min(F.rad[a], F.rad[b]);
      rMax = Math.max(F.rad[a], F.rad[b]);
      gl = Math.max(F.glow[a], F.glow[b]);
    }
    const mid = range ? Math.round((lo + hi) / 2) : a;
    const k4 = mid * 4;
    const kind = F.w[k4] * 1 + F.w[k4 + 1] * 0.8 + F.w[k4 + 2] * 0.9 + F.w[k4 + 3] * 0.75;
    const rest = Math.hypot(P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]);
    const bump = Math.max(0, rMax - 1);
    const d = kind * Math.min(baseD * 1.25, Math.max(baseD * 0.8, rest * thick)) * (1 + 0.22 * bump);

    // where it hangs
    let cx = (live[a * 3] + live[b * 3]) / 2;
    let cy = (live[a * 3 + 1] + live[b * 3 + 1]) / 2;
    let cz = (live[a * 3 + 2] + live[b * 3 + 2]) / 2;
    L.tx = live[b * 3] - live[a * 3];
    L.ty = live[b * 3 + 1] - live[a * 3 + 1];
    L.tz = live[b * 3 + 2] - live[a * 3 + 2];
    let len = Math.hypot(L.tx, L.ty, L.tz);
    if (len < d * 0.3) {
      tangentAt(F, live, a);
      len = 0;
    }

    // how much of it is there: grown in, cut open, or dropping off the released loop
    let pres;
    let fall = 0;
    if (lasso && lo >= I5 && hi <= I3 - 1 && rMin < 1) {
      fall = clamp01((0.35 + 0.6 * seedA[s] - rMin) / 0.3);
      pres = 1 - smooth(fall);
    } else pres = rMin >= 1 ? 1 : backOut((rMin - 0.05) / 0.5);
    pres *= alive[s];
    // the joining link closes as the two ends meet (it never stretches across a gap)
    if (!range) pres *= clamp01((7 * d - len) / (3 * d));

    // the first guess at the frame, for the twist's velocity
    frameOf(TILT0 + parity * Math.PI * 0.5 + roll[s], tilt[s]);
    animateLink(s, cx, cy, cz, parity);
    const idle = 0.1 * Math.sin(tNow * 0.9 + mid * 0.13);
    // the six letters turn to 45 degrees, so all six links show as rings side by side
    const turn = TILT0 + (Math.PI / 4 - TILT0) * Math.min(1, site * 1.5);
    let th = turn + parity * Math.PI * 0.5 + roll[s] + idle;
    let tp = tilt[s];
    if (fall > 0) {
      const f2 = fall * fall;
      cy -= 0.75 * f2;
      cx += (seedB[s] - 0.5) * 0.35 * fall;
      cz += 0.25 * fall;
      th += fall * 4 * (seedB[s] - 0.5);
      tp += fall * 1.6 * (seedA[s] - 0.5);
    }
    L.tx = live[b * 3] - live[a * 3];
    L.ty = live[b * 3 + 1] - live[a * 3 + 1];
    L.tz = live[b * 3 + 2] - live[a * 3 + 2];
    if (len === 0) tangentAt(F, live, a);
    frameOf(th, tp);

    // hover: a soft highlight in the link's own colour
    const hv = info.hover >= 0 ? info.hoverAmt * Math.exp(-((mid - info.hover) ** 2) / 26) : 0;
    const sc = Math.max(1e-5, d * pres * (1 + 0.06 * hv + 0.12 * Math.min(1, gl) * (1 - site)));
    writeMatrix(main.M, s, sc, cx, cy, cz);
    main.S[s] = Math.max(0, len / (2 * d) - INNER + SLACK);
    main.G[s * 2] = Math.min(1, gl * 1.3) * (1 - 0.45 * site) + hv * 0.45;
    main.G[s * 2 + 1] = spark[s] + (!range && a === I5 - 1 ? F.pulses.join.a * 1.2 : 0);
    mixColour(tmpC, F.w, k4, palette);
    if (site > 0) tmpC.lerp(C.site, Math.min(1, site * 1.2));
    main.Cl[s * 3] = tmpC.r;
    main.Cl[s * 3 + 1] = tmpC.g;
    main.Cl[s * 3 + 2] = tmpC.b;
  }

  function ease(s) {
    const target = want[s];
    if (dtNow > 0) {
      const before = alive[s];
      alive[s] += (target - alive[s]) * (1 - Math.exp(-dtNow * 14));
      // a link snapping open or shut clinks
      if ((target === 1 && before < 0.05) || (target === 0 && before > 0.95)) {
        spark[s] = Math.max(spark[s], 1.3);
        // the neighbours that come apart (or together) clink too
        if (s < NL) {
          if (s > 0) spark[s - 1] = Math.max(spark[s - 1], 1);
          if (s < NL - 1) spark[s + 1] = Math.max(spark[s + 1], 1);
        }
      }
    } else alive[s] = target;
  }

  // give the extra link joining points i and j a slot (kept while it lasts)
  function claim(i, j) {
    const key = i * 1000 + j;
    let slot = -1;
    for (let x = 0; x < XS; x++) if (xKey[x] === key) slot = x;
    if (slot < 0) for (let x = 0; x < XS && slot < 0; x++) if (xKey[x] < 0) slot = x;
    if (slot < 0) return;
    xKey[slot] = key;
    xA[slot] = i;
    xB[slot] = j;
    xSeen[slot] = 1;
  }

  function draw(F, live, info) {
    tNow = info.t;
    dtNow = Math.min(info.dt, 1 / 30);
    const P = F.pos;

    // the wire thickness follows the spacing of the exons in the current shape
    let sp = 0;
    for (let i = 0; i < 40; i++) sp += Math.hypot(P[i * 3 + 3] - P[i * 3], P[i * 3 + 4] - P[i * 3 + 1], P[i * 3 + 5] - P[i * 3 + 2]);
    thick = THICK_STORY + (THICK_HERO - THICK_STORY) * info.heroT;
    baseD = (sp / 40) * EX_STRIDE * thick;

    // the released loop turns in space as it drifts off, so it reads as a ring
    const lasso = F.lasso.spin > 0.001;
    if (lasso) {
      const a = F.lasso.spin * 0.9;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      for (let i = I5; i < I3; i++) {
        const x = live[i * 3] - F.lasso.x;
        const z = live[i * 3 + 2];
        live[i * 3] = F.lasso.x + x * ca - z * sa;
        live[i * 3 + 2] = x * sa + z * ca;
      }
    }

    // a click: a shake runs out from the clicked link both ways
    const pl = info.plucks;
    if (pl.length && pl[pl.length - 1].t !== lastPluckT) {
      const p = pl[pl.length - 1];
      lastPluckT = p.t;
      for (let s = 0; s < NL; s++) {
        const dm = Math.abs((JA[s] + JB[s]) / 2 - p.i) / 3.5;
        if (dm < 30) {
          waveAt[s] = tNow + dm * 0.03;
          wavePow[s] = Math.exp(-dm / 11);
        }
      }
    }

    // chain links: gone where the story cuts between their joints
    for (let s = 0; s < NL; s++) {
      let cut = 0;
      for (let i = JA[s]; i < JB[s]; i++) cut |= F.cut[i];
      want[s] = cut ? 0 : 1;
      ease(s);
      placeLink(F, live, info, s, JA[s], JB[s], s & 1, true, lasso);
    }

    // extra links: where the story joins two points (the loop shut, the exons joined)
    xSeen.fill(0);
    for (let k = 0; k < F.links.length; k++) {
      const lk = F.links[k];
      if (lk[0] === I5) closeJ = lk[1];
      claim(lk[0], lk[1]);
    }
    // once let go, the loop stays a closed ring of links
    if (F.cut[I5 - 1] && F.cut[I3 - 1]) claim(I5, closeJ);
    for (let x = 0; x < XS; x++) {
      const s = NL + x;
      if (xKey[x] < 0) {
        main.M[s * 16] = main.M[s * 16 + 5] = main.M[s * 16 + 10] = 0;
        continue;
      }
      want[s] = xSeen[x];
      ease(s);
      if (!xSeen[x] && alive[s] < 0.01) {
        xKey[x] = -1;
        alive[s] = 0;
      }
      // turned against the chain link that ends at its first point
      let par = 0;
      for (let m = 0; m < NL; m++) if (JB[m] === xA[x] || JA[m] === xA[x]) par = 1 - (m & 1);
      placeLink(F, live, info, s, xA[x], xB[x], par, false, lasso);
    }

    // the splicing machinery: a few loose links that gather and tumble together
    const cl = F.pulses.cluster;
    const ca = smooth(cl.a);
    for (let k = 0; k < CLUSTER; k++) {
      const s = NS + k;
      const dir = CL_DIR[k];
      const spin = tNow * 0.45;
      const c = Math.cos(spin + k);
      const sn = Math.sin(spin + k);
      const spread = cl.r * 0.5 + (1 - ca) * 0.9;
      const x = dir.x * c - dir.z * sn;
      const z = dir.x * sn + dir.z * c;
      vp.set(cl.x + x * spread, cl.y + dir.y * spread * 0.75, cl.z + z * spread * 0.6);
      q.setFromAxisAngle(CL_AXIS[k], tNow * (k & 1 ? 0.8 : -0.7) + k * 1.3);
      vs.setScalar(Math.max(1e-5, baseD * 1.05 * smooth(ca * 1.6 - 0.3)));
      m4.compose(vp, q, vs);
      m4.toArray(main.M, s * 16);
      main.S[s] = INNER + 0.1;
      main.G[s * 2] = 0.35;
      main.G[s * 2 + 1] = 0;
      main.Cl[s * 3] = C.cluster.r;
      main.Cl[s * 3 + 1] = C.cluster.g;
      main.Cl[s * 3 + 2] = C.cluster.b;
    }
    main.mesh.count = NM;
    main.mesh.instanceMatrix.needsUpdate = true;
    main.mesh.instanceColor.needsUpdate = true;
    main.stretch.needsUpdate = true;
    main.glow.needsUpdate = true;

    clusterGlow.position.set(cl.x, cl.y, cl.z - 0.2);
    clusterGlow.scale.setScalar(cl.r * 3.2);
    clusterGlow.material.opacity = cl.a * 0.22;
    const jn = F.pulses.join;
    joinGlow.position.set(jn.x, jn.y, jn.z + 0.1);
    joinGlow.scale.setScalar(jn.r * 1.6);
    joinGlow.material.opacity = jn.a * 0.35;
  }

  return stage;
}
