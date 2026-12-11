// Mock G: "Particle helix". One fixed set of soft glowing particles. In the
// hero it densely samples the DNA double helix (warm white backbones, base
// pairs in amber for A–T and ice blue for G–C); on scroll the SAME particles
// re-form into every scene of the paper story: each frame we sample target
// positions from storyFrame()'s primitives and every particle glides toward
// its target, so scenes flow into each other like a swarm. Particles with no
// job drift as faint dust. The cursor scatters particles locally (they spring
// back); dragging spins the helix. Nothing in the canvas is text.
//
// Particle slots are stable: the story fills slots from 0 upward in a fixed
// order per chapter; the helix's first backbone uses the same slots as the
// first story strand (so the unwound backbone literally becomes the strand),
// and its second backbone and base pairs use slots from the top end down.
import * as THREE from 'three';
import { NBP, PAIR_CLASS, pairPoints, createPose, fitCamera } from '../../framework/helix.js';
import { storyFrame } from '../../framework/story.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
// '#rrggbb' -> [r, g, b] in 0..1, kept in sRGB (the shader writes it as is)
const rgb = (hex) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createScene(canvas, { reducedMotion, colors, light = false }) {
  // ---------- budget ----------
  // per-primitive particle counts; phones and low-power devices get fewer
  const Q = light
    ? { bb: 16, rung: 26, bead: 16, stick: 5, head: 8, bar: 14, pt: 3, track: 70, dot: 2, cube: 3, tile: 3, glow: 900, dust: 1800, size: 1.45 }
    : { bb: 48, rung: 84, bead: 48, stick: 12, head: 18, bar: 36, pt: 9, track: 170, dot: 3, cube: 4, tile: 4, glow: 2600, dust: 6400, size: 1 };
  // tiles overlap more when there are fewer, bigger particles: dim them to match
  const TILE_GAIN = light ? 0.62 : 1;
  const HELIX_TOP = NBP * (Q.bb + Q.rung); // backbone B + base pairs, taken from the top end
  const N = NBP * Q.bb + HELIX_TOP + Q.dust;
  const TOP0 = N - HELIX_TOP;

  // ---------- renderer ----------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  const C = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, rgb(v)]));
  renderer.setClearColor(new THREE.Color().setRGB(...C.groundLo, THREE.SRGBColorSpace), 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 60);

  // background: a soft indigo field, a little lighter behind the scene
  const bgMat = new THREE.ShaderMaterial({
    uniforms: {
      uHi: { value: new THREE.Vector3(...C.groundHi) },
      uLo: { value: new THREE.Vector3(...C.groundLo) },
      uCenter: { value: new THREE.Vector2(0.5, 0.6) },
      uAspect: { value: 1.6 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uHi; uniform vec3 uLo; uniform vec2 uCenter; uniform float uAspect;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec2 p = (vUv - uCenter) * vec2(uAspect, 1.0);
        float d = length(p * vec2(0.62, 1.0));
        vec3 col = mix(uHi, uLo, smoothstep(0.0, 0.95, d));
        col += (hash(gl_FragCoord.xy) - 0.5) / 255.0; // dither against banding
        gl_FragColor = vec4(col, 1.0);
      }`,
    depthTest: false,
    depthWrite: false,
  });
  const bgGeo = new THREE.PlaneGeometry(2, 2);
  const bg = new THREE.Mesh(bgGeo, bgMat);
  bg.frustumCulled = false;
  bg.renderOrder = -1;
  scene.add(bg);

  // ---------- particles ----------
  const geo = new THREE.BufferGeometry();
  const P = new Float32Array(N * 3); // drawn position = base + scatter
  const COL = new Float32Array(N * 4); // drawn rgb + alpha
  const SIZE = new Float32Array(N); // world-space diameter
  const posAttr = new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage);
  const colAttr = new THREE.BufferAttribute(COL, 4).setUsage(THREE.DynamicDrawUsage);
  const sizeAttr = new THREE.BufferAttribute(SIZE, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('aColor', colAttr);
  geo.setAttribute('aSize', sizeAttr);
  const particleMat = (sizeMul, alphaMul, falloff) =>
    new THREE.ShaderMaterial({
      uniforms: { uProj: { value: 500 }, uMinPx: { value: 1.5 }, uGain: { value: (light ? 1.25 : 1) * alphaMul }, uSizeMul: { value: sizeMul } },
      vertexShader: /* glsl */ `
        attribute vec4 aColor;
        attribute float aSize;
        uniform float uProj; uniform float uMinPx; uniform float uGain; uniform float uSizeMul;
        varying vec4 vColor;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float px = aSize * uSizeMul * uProj / max(0.05, -mv.z);
          float a = aColor.a * uGain;
          // sub-pixel particles: keep a minimum sprite and dim it instead (no shimmer)
          if (px < uMinPx) { float k = px / uMinPx; a *= k * k; px = uMinPx; }
          gl_PointSize = min(px, 128.0);
          vColor = vec4(aColor.rgb, a);
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vColor;
        void main() {
          vec2 c = gl_PointCoord * 2.0 - 1.0;
          float d2 = dot(c, c);
          if (d2 > 1.0 || vColor.a < 0.002) discard;
          float core = exp(-d2 * ${falloff.toFixed(2)}) - 0.015; // soft round sprite
          gl_FragColor = vec4(vColor.rgb * max(core, 0.0) * vColor.a, 1.0);
        }`,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendEquation: THREE.AddEquation,
    });
  // the same particles drawn twice: a wide faint halo (cheap bloom), then the sprites
  const haloMat = particleMat(4.2, 0.045, 3.0);
  const mat = particleMat(1, 1, 4.2);
  const mats = [haloMat, mat];
  const halo = new THREE.Points(geo, haloMat);
  const points = new THREE.Points(geo, mat);
  for (const p of [halo, points]) {
    p.frustumCulled = false; // positions change every frame
    scene.add(p);
  }
  halo.renderOrder = 1;
  points.renderOrder = 2;

  // ---------- per-particle state (allocated once) ----------
  const B = new Float32Array(N * 3); // smoothed base position
  const D = new Float32Array(N * 3); // cursor scatter offset
  const V = new Float32Array(N * 3); // scatter velocity
  const SA = new Float32Array(N); // smoothed alpha (before the in-flight glow)
  const TP = new Float32Array(N * 3); // this frame's targets
  const TC = new Float32Array(N * 4);
  const TS = new Float32Array(N);
  const used = new Uint8Array(N);
  const J = new Float32Array(N * 3); // fixed jitter in the unit ball (gaussian-ish)
  const S = new Float32Array(N); // seeds 0..1
  const S2 = new Float32Array(N);
  const RATE = new Float32Array(N); // how quickly each particle follows (staggers the swarm)
  const DH = new Float32Array(N * 3); // dust homes
  const DA = new Float32Array(N); // dust brightness
  const rnd = mulberry32(20250829);
  for (let i = 0; i < N; i++) {
    // Box–Muller gaussian, clamped to the unit ball
    let gx, gy, gz;
    do {
      const u1 = Math.max(1e-6, rnd());
      const u2 = rnd();
      const u3 = Math.max(1e-6, rnd());
      const u4 = rnd();
      const r1 = Math.sqrt(-2 * Math.log(u1)) * 0.45;
      const r2 = Math.sqrt(-2 * Math.log(u3)) * 0.45;
      gx = r1 * Math.cos(2 * Math.PI * u2);
      gy = r1 * Math.sin(2 * Math.PI * u2);
      gz = r2 * Math.cos(2 * Math.PI * u4);
    } while (gx * gx + gy * gy + gz * gz > 1);
    J[i * 3] = gx;
    J[i * 3 + 1] = gy;
    J[i * 3 + 2] = gz;
    S[i] = rnd();
    S2[i] = rnd();
    RATE[i] = 3.4 + 4.4 * rnd();
    // dust: a deep, wide volume behind and around the scene
    const depth = rnd();
    DH[i * 3 + 2] = 0.5 - depth * depth * 3.2;
    const spread = 1 + (0.5 - DH[i * 3 + 2]) * 0.32; // further back = wider, to fill the view
    DH[i * 3] = (rnd() * 2 - 1) * 2.0 * spread;
    DH[i * 3 + 1] = 0.2 + (rnd() * 2 - 1) * 0.95 * spread;
    const b = rnd();
    DA[i] = 0.05 + 0.32 * b * b * b * b;
  }
  // start as dust: the helix condenses out of it on load
  for (let i = 0; i < N * 3; i++) B[i] = DH[i];

  // ---------- colours ----------
  const NUC = [C.nuc0, C.nuc1, C.nuc2, C.nuc3];
  const ROLE = {
    strand: C.ink,
    candidate: C.ice,
    site: C.amber,
    siteFaint: C.lilac,
    bar: C.lilac,
    barUsed: C.ink,
    arcCis: C.ink,
    arcTrans: C.lilac,
    drop: C.lilac,
    link: C.lilac,
    linkWin: C.amber,
    splice: C.amber,
    corr: C.lilac,
  };

  // ---------- target writer ----------
  let ptr = 0;
  function put(i, x, y, z, c, a, s) {
    const k = i * 3;
    TP[k] = x;
    TP[k + 1] = y;
    TP[k + 2] = z;
    const m = i * 4;
    TC[m] = c[0];
    TC[m + 1] = c[1];
    TC[m + 2] = c[2];
    TC[m + 3] = a;
    TS[i] = s * Q.size;
    used[i] = 1;
  }
  // a cluster of n particles around a point
  function cluster(x, y, z, r, c, a, n, s) {
    for (let j = 0; j < n && ptr < N; j++) {
      const i = ptr++;
      put(i, x + J[i * 3] * r, y + J[i * 3 + 1] * r, z + J[i * 3 + 2] * r, c, a, s);
    }
  }
  // n particles along a straight line or an arch (h = arch height); particles past
  // `progress` wait, unlit, at the growing tip
  function line(ax, ay, az, bx, by, bz, h, n, spread, c, a, s, progress = 1) {
    for (let j = 0; j < n && ptr < N; j++) {
      const i = ptr++;
      let u = (j + 0.2 + 0.6 * S[i]) / n;
      let aa = a;
      if (u > progress) {
        u = progress;
        aa = 0;
      }
      const lift = Math.sin(Math.PI * u) * h;
      put(i, ax + (bx - ax) * u + J[i * 3] * spread, ay + (by - ay) * u + lift + J[i * 3 + 1] * spread, az + (bz - az) * u + J[i * 3 + 2] * spread, c, aa, s);
    }
  }
  // a dotted curve: `dots` small clusters of Q.dot particles
  function dotted(ax, ay, az, bx, by, bz, h, dots, c, a, s, progress) {
    for (let d = 0; d < dots; d++) {
      let u = (d + 0.5) / dots;
      let aa = a;
      if (u > progress) {
        u = progress;
        aa = 0;
      }
      const lift = Math.sin(Math.PI * u) * h;
      cluster(ax + (bx - ax) * u, ay + (by - ay) * u + lift, az + (bz - az) * u, 0.003, c, aa, Q.dot, s);
    }
  }
  // a tiny lattice cube (m×m×m particles) or a flat lattice tile (m×m)
  function lattice(x, y, z, sx, sy, sz, m, flat, c, a, s) {
    const mz = flat ? 1 : m;
    for (let p = 0; p < m; p++)
      for (let q = 0; q < m; q++)
        for (let r = 0; r < mz && ptr < N; r++) {
          const i = ptr++;
          const fx = m > 1 ? p / (m - 1) - 0.5 : 0;
          const fy = m > 1 ? q / (m - 1) - 0.5 : 0;
          const fz = mz > 1 ? r / (mz - 1) - 0.5 : 0;
          put(i, x + fx * sx + J[i * 3] * 0.0012, y + fy * sy + J[i * 3 + 1] * 0.0012, z + fz * sz, c, a, s);
        }
  }

  // ---------- the helix ----------
  const pose = createPose();
  const holder = new THREE.Object3D(); // carries the hero pose; we transform targets by hand
  const pa = [0, 0, 0];
  const pb = [0, 0, 0];
  const w = [0, 0, 0];
  let e = null; // the pose matrix elements, this frame
  const tw = (x, y, z) => {
    w[0] = e[0] * x + e[4] * y + e[8] * z + e[12];
    w[1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    w[2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  };
  let heroOpts = { heroScale: 2.15, roll: -0.27 };

  function writeHelix(unwind, alpha, heroT, time) {
    holder.updateMatrix();
    e = holder.matrix.elements;
    const breathe = 1 + 0.055 * Math.sin(time * 0.85) * heroT;
    const tube = 0.0105;
    const shimmer = reducedMotion ? 0 : 1;
    let alphaB = 1;
    for (let bp = 0; bp < NBP; bp++) {
      // backbone A: slots [0, NBP*bb), the same slots as the first story strand
      for (let j = 0; j < Q.bb; j++) {
        const i = bp * Q.bb + j;
        const fi = Math.min(NBP - 1, Math.max(0, bp - 0.5 + (j + S[i]) / Q.bb));
        pairPoints(fi, unwind, pa, pb);
        const wob = 1 + 0.35 * shimmer * Math.sin(time * 1.6 + S[i] * 40);
        tw(pa[0] + J[i * 3] * tube * wob, pa[1] * breathe + J[i * 3 + 1] * tube * wob, pa[2] * breathe + J[i * 3 + 2] * tube * wob);
        put(i, w[0], w[1], w[2], C.ink, alpha * (0.34 + 0.12 * S2[i]), 0.0135);
      }
      // backbone B, then the base pair (two halves, coloured by pair class)
      const base = TOP0 + bp * (Q.bb + Q.rung);
      for (let j = 0; j < Q.bb; j++) {
        const i = base + j;
        const fi = Math.min(NBP - 1, Math.max(0, bp - 0.5 + (j + S[i]) / Q.bb));
        alphaB = pairPoints(fi, unwind, pa, pb);
        const wob = 1 + 0.35 * shimmer * Math.sin(time * 1.6 + S[i] * 40);
        tw(pb[0] + J[i * 3] * tube * wob, pb[1] * breathe + J[i * 3 + 1] * tube * wob, pb[2] * breathe + J[i * 3 + 2] * tube * wob);
        put(i, w[0], w[1], w[2], C.inkCool, alpha * alphaB * (0.3 + 0.12 * S2[i]), 0.0135);
      }
      alphaB = pairPoints(bp, unwind, pa, pb);
      const pc = PAIR_CLASS[bp] ? C.ice : C.amber;
      for (let j = 0; j < Q.rung; j++) {
        const i = base + Q.bb + j;
        const u = 0.07 + 0.86 * ((j + S[i]) / Q.rung);
        const x = pa[0] + (pb[0] - pa[0]) * u;
        const y = (pa[1] + (pb[1] - pa[1]) * u) * breathe;
        const z = (pa[2] + (pb[2] - pa[2]) * u) * breathe;
        tw(x + J[i * 3] * 0.0035, y + J[i * 3 + 1] * 0.0035, z + J[i * 3 + 2] * 0.0035);
        // the middle of a pair (where the bases meet) a touch dimmer
        const mid = 1 - 0.35 * Math.exp(-((u - 0.5) ** 2) / 0.004);
        put(i, w[0], w[1], w[2], pc, alpha * alphaB * 0.42 * mid, 0.0095);
      }
    }
  }

  // ---------- the story ----------
  const STRAND_ORDER_2 = [1, 0, 2];
  const inExon = (ranges, b) => {
    if (!ranges) return true;
    for (let r = 0; r < ranges.length; r++) if (b >= ranges[r][0] && b <= ranges[r][1]) return true;
    return false;
  };
  const ORDER_DEFAULT = ['points', 'strands', 'pins', 'bars', 'track', 'arcs', 'cubes', 'tiles', 'glow'];
  const ORDER_GRID = ['tiles', 'strands', 'cubes', 'pins', 'bars', 'arcs', 'glow'];
  function writeStory(f, time) {
    ptr = 0;
    if (!f.chapter) return;
    const order = f.chapter === 5 || f.chapter === 6 ? ORDER_GRID : ORDER_DEFAULT;
    for (const kind of order) {
      if (kind === 'strands') {
        // chapter 2: the middle strand (the one already visible) keeps the slots of chapter 1's strand
        const reorder = f.chapter === 2 && f.strands.length === 3;
        for (let sIdx = 0; sIdx < f.strands.length; sIdx++) {
          const st = f.strands[reorder ? STRAND_ORDER_2[sIdx] : sIdx];
          const n = st.pts.length / 3;
          for (let b = 0; b < n; b++) {
            const exon = inExon(st.exonRanges, b);
            cluster(st.pts[b * 3], st.pts[b * 3 + 1], st.pts[b * 3 + 2], exon ? 0.0125 : 0.008, exon ? ROLE[st.role] : C.lilac, st.alpha * (exon ? 0.13 : 0.16), Q.bead, exon ? 0.017 : 0.012);
          }
        }
      } else if (kind === 'pins') {
        for (const p of f.pins) {
          const c = ROLE[p.role] ?? C.ice;
          line(p.x, p.y, p.z, p.x, p.y + p.h, p.z, 0, Q.stick, 0.0018, c, p.alpha * 0.42, 0.011);
          cluster(p.x, p.y + p.h, p.z, 0.0085, c, p.alpha * 0.26, Q.head, 0.017);
        }
      } else if (kind === 'bars') {
        for (const bar of f.bars) {
          const c = ROLE[bar.role];
          const y0 = bar.y + 0.014;
          line(bar.x, y0, bar.z, bar.x, y0 + Math.max(0.004, bar.h), bar.z, 0, Q.bar, 0.005, c, bar.alpha * 0.34, 0.014);
        }
      } else if (kind === 'points' && f.points) {
        const { pos, alpha, role, count } = f.points;
        for (let j = 0; j < count; j++) {
          const r = role[j];
          const c = r === 2 ? C.amber : r ? C.ink : C.lilac;
          cluster(pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2], r === 2 ? 0.0065 : 0.005, c, alpha[j] * (r === 2 ? 0.36 : r ? 0.24 : 0.32), Q.pt, r === 2 ? 0.015 : 0.012);
        }
      } else if (kind === 'track' && f.track) {
        const t = f.track;
        line(t.x0, t.y, 0, t.x1, t.y, 0, 0, Q.track, 0.002, C.ink, t.alpha * 0.4, 0.012);
      } else if (kind === 'arcs') {
        for (const a of f.arcs) {
          const dots = a.role === 'corr' ? 9 : a.role === 'drop' ? 9 : 18;
          const strong = a.role === 'splice' || a.role === 'linkWin' || a.role === 'arcCis';
          dotted(a.a[0], a.a[1], a.a[2], a.b[0], a.b[1], a.b[2], a.h, dots, ROLE[a.role] ?? C.lilac, a.alpha * 0.6, strong ? 0.017 : 0.015, a.progress);
        }
      } else if (kind === 'cubes') {
        for (const c of f.cubes) lattice(c.x, c.y, c.z, c.size * 0.8, c.size * 0.8, c.size * 0.8, Q.cube, false, NUC[c.colorIdx], c.alpha * 0.34, 0.0135);
      } else if (kind === 'tiles') {
        for (const t of f.tiles) {
          const hi = t.highlight;
          const c = hi === 1 ? C.amber : hi === 2 ? C.ice : null;
          // tile particles overlap into one soft square; brightness follows the rank
          const sz = (t.w / Math.max(1, Q.tile - 1)) * 1.9;
          const a = t.alpha * TILE_GAIN * (hi ? 0.5 : 0.03 + 0.3 * (1 - t.rank) ** 1.6);
          if (c) lattice(t.x, t.y, t.z + 0.002, t.w * 0.72, t.h * 0.72, 0, Q.tile, true, c, a, sz * 1.15);
          else {
            // rank shades from warm white (most used) to lilac (least used)
            mix(C.ink, C.lilac, Math.min(1, t.rank * 1.3), tmpC);
            lattice(t.x, t.y, t.z, t.w * 0.72, t.h * 0.72, 0, Q.tile, true, tmpC, a, sz);
          }
        }
      } else if (kind === 'glow' && f.glow && f.glow.alpha > 0.002) {
        const g = f.glow;
        const swirl = time * 0.22;
        for (let j = 0; j < Q.glow && ptr < N; j++) {
          const i = ptr++;
          // a soft gaussian cloud, wider than tall, slowly turning; large faint
          // sprites so it overlaps into a glow rather than reading as specks
          const rad = Math.min(1.9, Math.sqrt(-2 * Math.log(Math.max(1e-4, S2[i])))) / 1.9; // 0..1, centre-heavy
          const r = g.r * 0.62 * rad;
          const ang = S[i] * 6.2832 + swirl * (1.3 - rad);
          put(i, g.x + Math.cos(ang) * r * 1.25, g.y + Math.sin(ang) * r * 0.62, g.z + J[i * 3 + 2] * 0.06, C.red, g.alpha * (0.05 + 0.05 * S[i]) * (1 - 0.5 * rad), 0.05);
        }
      }
    }
  }
  const tmpC = [0, 0, 0];
  function mix(a, b, t, out) {
    out[0] = a[0] + (b[0] - a[0]) * t;
    out[1] = a[1] + (b[1] - a[1]) * t;
    out[2] = a[2] + (b[2] - a[2]) * t;
  }

  // ---------- integrate: glide to targets, dust, cursor scatter ----------
  let hoverPx = null; // [x, y] in canvas pixels, or null
  const hoverXY = [0, 0];
  let width = 1;
  let height = 1;
  let energy = 0;
  const vp = new THREE.Matrix4();
  const R_PX = light ? 70 : 95;

  function integrate(time, dt) {
    const snap = reducedMotion || dt <= 0 ? 1 : 0;
    const drift = reducedMotion ? 0 : time;
    for (let i = 0; i < N; i++) {
      if (!used[i]) {
        const k = i * 3;
        const s = S[i] * 6.283;
        TP[k] = DH[k] + 0.05 * Math.sin(drift * 0.13 + s);
        TP[k + 1] = DH[k + 1] + 0.035 * Math.sin(drift * 0.11 + s * 1.7) + 0.02 * Math.sin(drift * 0.05 + s * 3.1);
        TP[k + 2] = DH[k + 2];
        const m = i * 4;
        TC[m] = C.dust[0];
        TC[m + 1] = C.dust[1];
        TC[m + 2] = C.dust[2];
        TC[m + 3] = DA[i] * (reducedMotion ? 1 : 0.75 + 0.25 * Math.sin(drift * 0.9 + s * 5));
        TS[i] = 0.0075 * Q.size;
      }
    }
    for (let i = 0; i < N; i++) {
      const kk = snap ? 1 : 1 - Math.exp(-dt * RATE[i]);
      const k = i * 3;
      const m = i * 4;
      const dx = TP[k] - B[k];
      const dy = TP[k + 1] - B[k + 1];
      const dz = TP[k + 2] - B[k + 2];
      B[k] += dx * kk;
      B[k + 1] += dy * kk;
      B[k + 2] += dz * kk;
      COL[m] += (TC[m] - COL[m]) * kk;
      COL[m + 1] += (TC[m + 1] - COL[m + 1]) * kk;
      COL[m + 2] += (TC[m + 2] - COL[m + 2]) * kk;
      SA[i] += (TC[m + 3] - SA[i]) * kk;
      SIZE[i] += (TS[i] - SIZE[i]) * kk;
      // particles in flight between shapes glow faintly, so the swarm stays visible
      const far = (Math.abs(dx) + Math.abs(dy) + Math.abs(dz)) * (1 - kk);
      COL[m + 3] = used[i] ? Math.max(SA[i], Math.min(0.24, far * 1.1)) : SA[i];
    }

    // cursor scatter: particles near the pointer (in screen space) are pushed out and spring back
    if (!reducedMotion && dt > 0 && (hoverPx || energy > 1e-5)) {
      camera.updateMatrixWorld();
      vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      const e = vp.elements;
      const cw = camera.matrixWorld.elements;
      const rx = cw[0], ry = cw[1], rz = cw[2]; // camera right
      const ux = cw[4], uy = cw[5], uz = cw[6]; // camera up
      const tanF = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const mx = hoverPx ? hoverPx[0] : 0;
      const my = hoverPx ? hoverPx[1] : 0;
      const R2 = R_PX * R_PX;
      const K = 34;
      const DAMP = 7.5;
      const PUSH = 2400; // px/s² at the cursor
      energy = 0;
      for (let i = 0; i < N; i++) {
        const k = i * 3;
        const x = B[k] + D[k];
        const y = B[k + 1] + D[k + 1];
        const z = B[k + 2] + D[k + 2];
        let fx = 0, fy = 0, fz = 0;
        if (hoverPx) {
          const w = e[3] * x + e[7] * y + e[11] * z + e[15];
          if (w > 0.05) {
            const sx = ((e[0] * x + e[4] * y + e[8] * z + e[12]) / w) * 0.5 * width + 0.5 * width;
            const sy = (0.5 - ((e[1] * x + e[5] * y + e[9] * z + e[13]) / w) * 0.5) * height;
            const ddx = sx - mx;
            const ddy = sy - my;
            const d2 = ddx * ddx + ddy * ddy;
            if (d2 < R2 && d2 > 0.01) {
              const d = Math.sqrt(d2);
              const fall = 1 - d / R_PX;
              const wpp = (2 * w * tanF) / height; // world units per pixel at this depth
              // each particle reacts a little differently, with a slight swirl: it scatters, not a clean lens
              const f = PUSH * fall * fall * wpp * (0.5 + S2[i]);
              const sw = (S[i] - 0.5) * 0.9;
              const sxn = (ddx + ddy * sw) / d;
              const syn = (-ddy + ddx * sw) / d;
              fx = (rx * sxn + ux * syn) * f;
              fy = (ry * sxn + uy * syn) * f;
              fz = (rz * sxn + uz * syn) * f;
            }
          }
        }
        V[k] += (fx - K * D[k] - DAMP * V[k]) * dt;
        V[k + 1] += (fy - K * D[k + 1] - DAMP * V[k + 1]) * dt;
        V[k + 2] += (fz - K * D[k + 2] - DAMP * V[k + 2]) * dt;
        D[k] += V[k] * dt;
        D[k + 1] += V[k + 1] * dt;
        D[k + 2] += V[k + 2] * dt;
        const amp = Math.abs(D[k]) + Math.abs(D[k + 1]) + Math.abs(D[k + 2]);
        energy += amp + Math.abs(V[k]) + Math.abs(V[k + 1]);
        // scattered particles brighten a little
        if (amp > 1e-4) COL[i * 4 + 3] *= 1 + Math.min(0.9, amp * 14);
      }
      energy /= N;
    }
    for (let i = 0; i < N * 3; i++) P[i] = B[i] + D[i];
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
  }

  // ---------- frame ----------
  function update(phase, time, dt) {
    used.fill(0);
    const heroT = 1 - smooth(0.15, 0.95, phase);
    const unwind = smooth(0.55, 1.2, phase);
    const helixAlpha = 1 - smooth(1.15, 1.35, phase);
    pose.apply(holder, heroT, dt, { autoSpin: !reducedMotion, ...heroOpts });
    if (helixAlpha > 0.01) writeHelix(unwind, helixAlpha, heroT, time);
    writeStory(storyFrame(phase, time), time);
    integrate(time, dt);
  }

  return {
    update,
    render: () => renderer.render(scene, camera),
    resize(w, h, dpr, region) {
      width = w;
      height = h;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      fitCamera(camera, w, h, region, { elevation: 0.1 });
      const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      for (const m of mats) {
        m.uniforms.uProj.value = (h * dpr) / (2 * tan);
        m.uniforms.uMinPx.value = 1.4 * dpr;
      }
      bgMat.uniforms.uCenter.value.set(region.centerX, 1 - region.centerY);
      bgMat.uniforms.uAspect.value = w / h;
      // hero pose: a long diagonal across a wide stage, nearly upright in a squarer one
      const ra = (region.regionW * w) / (region.regionH * h);
      heroOpts = ra > 1.8 ? { heroScale: 2.15, roll: -0.27 } : ra > 1.2 ? { heroScale: 1.9, roll: -0.62 } : { heroScale: 2.45, roll: -1.08 };
    },
    drag: (dx, dy) => pose.drag(dx, dy),
    dragStart: () => (pose.dragging = true),
    dragEnd: () => (pose.dragging = false),
    pointer(px, py, w, h) {
      hoverXY[0] = px;
      hoverXY[1] = py;
      hoverPx = hoverXY;
      pose.lean((px / w - 0.5) * 2, (py / h - 0.5) * 2);
    },
    leave() {
      hoverPx = null;
      pose.lean(0, 0);
    },
    dispose() {
      geo.dispose();
      mats.forEach((m) => m.dispose());
      bgGeo.dispose();
      bgMat.dispose();
      renderer.dispose();
    },
  };
}
