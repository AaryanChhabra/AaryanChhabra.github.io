// Mock N: "Chalk". The string is drawn in chalk, as if a scientist sketched
// splicing on a blackboard: a thick, grainy, slightly wobbly stroke (blue chalk
// for the exons, coral for the intron, pale yellow for the six letters). It is
// flat, like a drawing, and re-drawn a few times a second like a stop-motion
// sketch (three drawings on a loop, the way hand-drawn lines "boil").
// Brushing it smudges and wobbles it; a click knocks off a puff of chalk dust
// and plucks it. The splicing machinery is a scribbled chalk blob, the joined
// exons get a few quick emphasis strokes, the possible loops are dashed, and
// the released lariat is rubbed out with an eraser instead of just fading.
import * as THREE from 'three';
import { createStringStage, mixColour, sm, clamp01 } from '../../strings/stage.js';
import { N, EX_N, MAX_EXTRAS, INTRON } from '../../strings/story.js';

// ---------------------------------------------------------------- shaders
const NOISE = /* glsl */ `
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
  }`;

const strokeVert = /* glsl */ `
  attribute vec2 aUV;
  attribute vec3 aColor;
  attribute vec4 aP;
  attribute float aEnd;
  varying vec2 vUV;
  varying vec3 vColor;
  varying vec4 vP;
  varying float vEnd;
  void main() {
    vUV = aUV;
    vColor = aColor;
    vP = aP;
    vEnd = aEnd;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

// aUV = (u: distance along the stroke, v: across it, in half-widths)
// aP = (presence, smudge, press, dashes per unit); aEnd: 0 on the stroke, >0 in a cap
const strokeFrag = /* glsl */ `
  uniform float uSeed;
  uniform float uPx;
  varying vec2 vUV;
  varying vec3 vColor;
  varying vec4 vP;
  varying float vEnd;
  ${NOISE}
  void main() {
    vec2 so = vec2(uSeed * 37.17, uSeed * 11.71);
    float u = vUV.x;
    float v = vUV.y;
    float r = vEnd > 0.0 ? length(vec2(vEnd, v)) : abs(v);
    float presence = vP.x;
    float smudge = vP.y;
    float press = vP.z;
    vec2 fc = gl_FragCoord.xy / uPx;
  #ifdef HAZE
    // rubbed chalk: a soft, streaky cloud
    float hz = 1.0 - smoothstep(0.0, 1.0, r);
    hz *= hz;
    float st = 0.6 * vnoise(vec2(u * 2.2, v * 4.0) + so) + 0.4 * vnoise(fc * 0.3 + so);
    gl_FragColor = vec4(vColor, hz * smudge * (0.3 + 0.9 * st) * 0.42);
  #else
    // the hand: an uneven edge that wanders along the stroke, and crumbles
    float edge = 0.84 + 0.24 * (vnoise(vec2(u * 2.3, 0.5) + so) - 0.5) + 0.16 * (vnoise(vec2(u * 9.0, 2.5) + so) - 0.5);
    edge += 0.34 * (vnoise(vec2(u * 46.0, v * 7.0) + so * 1.7) - 0.5);
    edge *= 1.0 + 0.8 * smudge;
    float body = 1.0 - smoothstep(edge * (0.5 - 0.3 * smudge), edge, r);
    // dry-brush streaks running along the stroke
    float streak = 0.55 * vnoise(vec2(u * 1.4, v * 3.0) + so * 0.6) + 0.45 * vnoise(vec2(u * 3.6, v * 7.5) + so);
    float c = body * (0.3 + 0.95 * streak) * (1.0 + 0.45 * press) * (1.0 - 0.5 * smudge);
    // the board's tooth: a fine grain that catches the chalk (or doesn't)
    float g = 0.6 * hash12(floor(fc * 0.8) + so) + 0.4 * vnoise(fc * 0.33 + so);
    float k = 0.08 + 0.3 * smudge;
    float a = smoothstep(g - k, g + k, c);
    // smudged chalk spreads into a soft haze around the line
    a = max(a, (1.0 - smoothstep(0.0, edge * 1.15, r)) * smudge * 0.32 * (0.5 + streak));
    // appearing and being rubbed out happen in patches, not as a fade
    float patchy = 0.7 * vnoise(vec2(u * 2.6, v * 0.9) + 3.0) + 0.3 * vnoise(vec2(u * 9.0, v * 2.0) + 9.0);
    a *= clamp((presence * 1.6 - 0.4 + 0.7 * (patchy - 0.5)) * 4.0, 0.0, 1.0);
    if (vP.w > 0.0) a *= 1.0 - smoothstep(0.5, 0.64, fract(u * vP.w));
    vec3 col = vColor * (0.8 + 0.3 * c + 0.22 * press);
    // a few bright specks where the chalk sits thick
    col += 0.16 * step(0.92, hash12(floor(fc * 0.8) + so + 7.0)) * body;
    gl_FragColor = vec4(col, a);
  #endif
    #include <colorspace_fragment>
  }`;

const dustVert = /* glsl */ `
  attribute vec3 aColor;
  attribute float aAlpha;
  attribute float aSize;
  attribute float aKind;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vKind;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = max(1.0, aSize * uScale / -mv.z);
    gl_Position = projectionMatrix * mv;
    vColor = aColor;
    vAlpha = aAlpha;
    vKind = aKind;
  }`;
const dustFrag = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vKind;
  ${NOISE}
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q) * 2.0;
    float a;
    if (vKind > 0.5) {
      // a little cloud: soft, lumpy
      a = (1.0 - smoothstep(0.0, 1.0, d)) * (0.3 + 0.7 * vnoise(gl_PointCoord * 7.0 + vKind * 13.0));
      a *= 0.55 + 0.45 * hash12(floor(gl_FragCoord.xy) + vKind * 7.0);
    } else {
      a = 1.0 - smoothstep(0.55, 1.0, d);
    }
    gl_FragColor = vec4(vColor, a * vAlpha);
    #include <colorspace_fragment>
  }`;

// ---------------------------------------------------------------- strip batches
// One dynamic mesh that polylines are written into every frame, as flat strips
// facing the camera, with rough round caps.
function createBatch(cap, material, order) {
  const B = {
    cap,
    nv: 0,
    ni: 0,
    pos: new Float32Array(cap * 3),
    uv: new Float32Array(cap * 2),
    col: new Float32Array(cap * 3),
    par: new Float32Array(cap * 4),
    end: new Float32Array(cap),
    idx: new Uint16Array(cap * 3),
  };
  const g = new THREE.BufferGeometry();
  const attr = (arr, n) => new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', attr(B.pos, 3));
  g.setAttribute('aUV', attr(B.uv, 2));
  g.setAttribute('aColor', attr(B.col, 3));
  g.setAttribute('aP', attr(B.par, 4));
  g.setAttribute('aEnd', attr(B.end, 1));
  g.setIndex(attr(B.idx, 1));
  B.geometry = g;
  B.mesh = new THREE.Mesh(g, material);
  B.mesh.frustumCulled = false;
  B.mesh.renderOrder = order;
  return B;
}
function flush(B) {
  const g = B.geometry;
  g.setDrawRange(0, B.ni);
  for (const name of ['position', 'aUV', 'aColor', 'aP', 'aEnd']) g.getAttribute(name).needsUpdate = true;
  g.index.needsUpdate = true;
  B.nv = 0;
  B.ni = 0;
}
function pair(B, cx, cy, cz, nx, ny, hw, vm, u, C, ci, Pp, pi, end) {
  for (let s = 0; s < 2; s++) {
    const sg = s === 0 ? 1 : -1;
    const n = B.nv++;
    B.pos[n * 3] = cx + nx * hw * sg;
    B.pos[n * 3 + 1] = cy + ny * hw * sg;
    B.pos[n * 3 + 2] = cz;
    B.uv[n * 2] = u;
    B.uv[n * 2 + 1] = vm * sg;
    B.col[n * 3] = C[ci];
    B.col[n * 3 + 1] = C[ci + 1];
    B.col[n * 3 + 2] = C[ci + 2];
    B.par[n * 4] = Pp[pi];
    B.par[n * 4 + 1] = Pp[pi + 1];
    B.par[n * 4 + 2] = Pp[pi + 2];
    B.par[n * 4 + 3] = Pp[pi + 3];
    B.end[n] = end;
  }
}
function quad(B, a, b) {
  B.idx[B.ni++] = a;
  B.idx[B.ni++] = a + 1;
  B.idx[B.ni++] = b;
  B.idx[B.ni++] = a + 1;
  B.idx[B.ni++] = b + 1;
  B.idx[B.ni++] = b;
}

// the hand's wobble: three drawings on a loop, re-drawn a few times a second
const boil = { s1: 1.3, s2: 4.1 };
const wob = (q) => 0.6 * Math.sin(q * 0.23 + boil.s1) + 0.4 * Math.sin(q * 0.61 + boil.s2);

// One polyline. L = { P (xyz), path (point indices), n, closed, W (half-width per
// point), C (rgb per point), Pp (4 params per point), VM (margin per point, or
// null: L.vm), JA (wobble per point, or null: 1), amp, ph, u0, uStep (or 0: arc length) }
function addLine(B, L) {
  const { P, path, n, closed, W, C, Pp, VM, JA } = L;
  if (n < 2 || B.nv + (n + 2) * 2 > B.cap) return;
  const start = B.nv;
  let u = L.u0;
  let nx = 0;
  let ny = 1;
  for (let k = 0; k < n; k++) {
    const i = path[k];
    const ip = path[k > 0 ? k - 1 : closed ? n - 1 : 0];
    const iq = path[k < n - 1 ? k + 1 : closed ? 0 : n - 1];
    let tx = P[iq * 3] - P[ip * 3];
    let ty = P[iq * 3 + 1] - P[ip * 3 + 1];
    const m = Math.hypot(tx, ty);
    if (m > 1e-6) {
      tx /= m;
      ty /= m;
      nx = -ty;
      ny = tx;
    } else {
      tx = ny;
      ty = -nx;
    }
    if (k > 0) {
      const h = path[k - 1];
      u += L.uStep || Math.hypot(P[i * 3] - P[h * 3], P[i * 3 + 1] - P[h * 3 + 1]);
    }
    const j = L.amp * (JA ? JA[i] : 1) * wob(k + L.ph);
    const cx = P[i * 3] + nx * j;
    const cy = P[i * 3 + 1] + ny * j;
    const cz = P[i * 3 + 2];
    const vm = VM ? VM[i] : L.vm;
    const hw = W[i] * vm;
    if (k === 0 && !closed) pair(B, cx - tx * hw, cy - ty * hw, cz, nx, ny, hw, vm, u - hw, C, i * 3, Pp, i * 4, vm);
    pair(B, cx, cy, cz, nx, ny, hw, vm, u, C, i * 3, Pp, i * 4, 0);
    if (k === n - 1 && !closed) pair(B, cx + tx * hw, cy + ty * hw, cz, nx, ny, hw, vm, u + hw, C, i * 3, Pp, i * 4, vm);
  }
  const pairs = (B.nv - start) / 2;
  for (let p = 0; p < pairs - 1; p++) quad(B, start + p * 2, start + p * 2 + 2);
  if (closed) quad(B, start + (pairs - 1) * 2, start);
}

// a seeded random, so the dust looks the same on every visit
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---------------------------------------------------------------- the scene
export function createScene(canvas, { reducedMotion, colors }) {
  const white = new THREE.Color('#ffffff');
  // chalk is a touch paler than the ink it imitates
  const C = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, new THREE.Color(v).lerp(white, 0.06)]));
  const palette = [C.exon, C.intron, C.site, C.quiet.clone().lerp(white, 0.25)];
  const phone = window.innerWidth < 760;

  const stage = createStringStage(canvas, {
    reducedMotion,
    story: { amp: 0.4, speed: 0.75 },
    physics: { tension: 2300, home: 18, damping: 2.5, maxD: 1.4 },
    draw,
  });
  const { renderer, scene, camera } = stage;

  const uniforms = { uSeed: { value: 1 }, uPx: { value: 1 } };
  const matOpts = { vertexShader: strokeVert, fragmentShader: strokeFrag, uniforms, transparent: true, depthWrite: false, depthTest: false };
  const chalk = new THREE.ShaderMaterial(matOpts);
  const hazeMat = new THREE.ShaderMaterial({ ...matOpts, defines: { HAZE: 1 } });
  stage.onResize = (w, h, dpr) => {
    uniforms.uPx.value = dpr;
  };

  const haze = createBatch(800, hazeMat, 0);
  const back = createBatch(3200, chalk, 1); // dashed loops, the scribbled cluster, emphasis strokes
  const main = createBatch(800, chalk, 2); // the string
  scene.add(haze.mesh, back.mesh, main.mesh);

  // ---------- chalk dust ----------
  const DP = phone ? 150 : 280;
  const dPos = new Float32Array(DP * 3);
  const dVel = new Float32Array(DP * 2);
  const dLife = new Float32Array(DP);
  const dMax = new Float32Array(DP).fill(1);
  const dSize0 = new Float32Array(DP);
  const dA0 = new Float32Array(DP);
  const dCol = new Float32Array(DP * 3);
  const dAlpha = new Float32Array(DP);
  const dSize = new Float32Array(DP);
  const dKind = new Float32Array(DP);
  const dg = new THREE.BufferGeometry();
  const dattr = (arr, n) => new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
  dg.setAttribute('position', dattr(dPos, 3));
  dg.setAttribute('aColor', dattr(dCol, 3));
  dg.setAttribute('aAlpha', dattr(dAlpha, 1));
  dg.setAttribute('aSize', dattr(dSize, 1));
  dg.setAttribute('aKind', dattr(dKind, 1));
  const dustMat = new THREE.ShaderMaterial({ vertexShader: dustVert, fragmentShader: dustFrag, uniforms: { uScale: { value: 400 } }, transparent: true, depthWrite: false, depthTest: false });
  const dust = new THREE.Points(dg, dustMat);
  dust.frustumCulled = false;
  dust.renderOrder = 3;
  scene.add(dust);
  const rand = rng(11);
  let dHead = 0;
  function spawn(x, y, col, cloud, speed) {
    const j = dHead;
    dHead = (dHead + 1) % DP;
    const ang = cloud ? rand() * Math.PI * 2 : Math.PI * (0.05 + 0.9 * rand()) + (rand() < 0.3 ? Math.PI : 0);
    const sp = speed * (cloud ? 0.25 + 0.3 * rand() : 0.35 + rand());
    dPos[j * 3] = x + (rand() - 0.5) * 0.08;
    dPos[j * 3 + 1] = y + (rand() - 0.5) * 0.08;
    dPos[j * 3 + 2] = 0;
    dVel[j * 2] = Math.cos(ang) * sp;
    dVel[j * 2 + 1] = Math.sin(ang) * sp;
    dMax[j] = dLife[j] = cloud ? 0.9 + 0.6 * rand() : 0.7 + 0.9 * rand();
    dSize0[j] = cloud ? 0.28 + 0.24 * rand() : 0.018 + 0.03 * rand() * rand();
    dA0[j] = cloud ? 0.13 + 0.08 * rand() : 0.55 + 0.4 * rand();
    dKind[j] = cloud ? 1 + rand() : 0;
    const p = cloud ? 0.55 : 0.25 * rand();
    dCol[j * 3] = col.r + (1 - col.r) * p;
    dCol[j * 3 + 1] = col.g + (1 - col.g) * p;
    dCol[j * 3 + 2] = col.b + (1 - col.b) * p;
  }
  function stepDust(dt) {
    const drag = Math.exp(-3.2 * dt);
    for (let j = 0; j < DP; j++) {
      if (dLife[j] <= 0) {
        dAlpha[j] = 0;
        continue;
      }
      dLife[j] -= dt;
      dVel[j * 2] *= drag;
      dVel[j * 2 + 1] = dVel[j * 2 + 1] * drag - 0.55 * dt * (dKind[j] > 0 ? 0.3 : 1); // chalk dust settles
      dPos[j * 3] += dVel[j * 2] * dt;
      dPos[j * 3 + 1] += dVel[j * 2 + 1] * dt;
      const f = Math.max(0, dLife[j] / dMax[j]);
      dAlpha[j] = dA0[j] * f * (dKind[j] > 0 ? Math.min(1, (1 - f) * 6) : Math.sqrt(f));
      dSize[j] = dSize0[j] * (dKind[j] > 0 ? 0.6 + 1.1 * (1 - f) : 1);
    }
    for (const name of ['position', 'aColor', 'aAlpha', 'aSize']) dg.getAttribute(name).needsUpdate = true;
  }

  // ---------- per-point state ----------
  const smud = new Float32Array(N); // how smudged each point is (fades over a few seconds)
  const smX = new Float32Array(N); // which way the smudge was pushed
  const smY = new Float32Array(N);
  const smB = new Float32Array(N); // smoothed, for drawing
  const erase = new Float32Array(N); // the released lariat being rubbed out
  const Wd = new Float32Array(N);
  const VMa = new Float32Array(N);
  const JA = new Float32Array(N);
  const Cl = new Float32Array(N * 3);
  const Pa = new Float32Array(N * 4);
  const hzPos = new Float32Array(N * 3);
  const hzW = new Float32Array(N);
  const hzP = new Float32Array(N * 4);
  // strokes are joined where the story joins them (the two exons)
  const paths = Array.from({ length: 8 }, () => new Uint16Array(N));
  const pLen = new Int32Array(8);
  const pClosed = new Uint8Array(8);
  let nPaths = 0;
  // scratch for the small strokes
  const SCR = 200;
  const ident = new Uint16Array(Math.max(SCR, EX_N));
  for (let k = 0; k < ident.length; k++) ident[k] = k;
  const sP = new Float32Array(SCR * 3);
  const sW = new Float32Array(SCR);
  const sC = new Float32Array(SCR * 3);
  const sPp = new Float32Array(SCR * 4);
  const line = { P: null, path: null, n: 0, closed: false, W: null, C: null, Pp: null, VM: null, JA: null, vm: 1.3, amp: 0, ph: 0, u0: 0, uStep: 0 };
  const TICKS = [0.95, 1.57, 2.19, 4.09, 4.71, 5.33]; // emphasis strokes, clear of the string itself
  const tmpC = new THREE.Color();
  let lastPluck = -1;
  let lastSpin = 0;
  let crumbs = 0;

  function fillSmall(n, w, col, presence, smudge, press, dash) {
    for (let k = 0; k < n; k++) {
      sW[k] = w;
      sC[k * 3] = col.r;
      sC[k * 3 + 1] = col.g;
      sC[k * 3 + 2] = col.b;
      sPp[k * 4] = presence;
      sPp[k * 4 + 1] = smudge;
      sPp[k * 4 + 2] = press;
      sPp[k * 4 + 3] = dash;
    }
  }
  function smallLine(n, amp, ph, uStep, B = back) {
    line.P = sP;
    line.path = ident;
    line.n = n;
    line.closed = false;
    line.W = sW;
    line.C = sC;
    line.Pp = sPp;
    line.VM = null;
    line.JA = null;
    line.vm = 1.3;
    line.amp = amp;
    line.ph = ph;
    line.u0 = ph * 0.37;
    line.uStep = uStep;
    addLine(B, line);
  }

  function draw(frame, live, info) {
    const t = info.t;
    const dt = Math.min(info.dt, 1 / 30);
    const moving = dt > 0;
    const W = (0.118 + 0.026 * info.heroT) * (phone ? 1.2 : 1);

    // re-drawn about five times a second, cycling through three drawings
    const b = moving ? Math.floor(t * 5) % 3 : 0;
    boil.s1 = 1.3 + b * 2.1;
    boil.s2 = 4.1 + b * 1.7;
    uniforms.uSeed.value = b + 1;
    dustMat.uniforms.uScale.value = renderer.domElement.height * 0.5 * camera.projectionMatrix.elements[5];

    // a drawing is flat
    for (let i = 0; i < N; i++) live[i * 3 + 2] *= 0.12;

    // ---- brushing smudges it ----
    const cur = stage.physics.state.cursor;
    if (moving) {
      if (cur) {
        const sp = Math.hypot(cur.vx, cur.vy);
        if (sp > 0.4) {
          for (let i = 0; i < N; i++) {
            if (frame.rad[i] < 0.2) continue;
            const dx = live[i * 3] - cur.x;
            const dy = live[i * 3 + 1] - cur.y;
            const d2 = dx * dx + dy * dy;
            if (d2 > 0.22) continue;
            const f = (1 - d2 / 0.22) ** 2;
            smud[i] = Math.min(1, smud[i] + f * Math.min(sp, 18) * dt * 0.3);
            smX[i] += cur.vx * f * dt * 0.05;
            smY[i] += cur.vy * f * dt * 0.05;
            const m = Math.hypot(smX[i], smY[i]);
            if (m > 0.28) {
              smX[i] *= 0.28 / m;
              smY[i] *= 0.28 / m;
            }
          }
        }
      }
      const kS = Math.exp(-dt * 0.42);
      const kO = Math.exp(-dt * 0.3);
      for (let i = 0; i < N; i++) {
        smud[i] *= kS;
        smX[i] *= kO;
        smY[i] *= kO;
      }
    }
    for (let i = 0; i < N; i++) {
      const a = smud[i > 0 ? i - 1 : i];
      const c = smud[i < N - 1 ? i + 1 : i];
      smB[i] = 0.25 * a + 0.5 * smud[i] + 0.25 * c;
    }

    // ---- a click: a puff of chalk dust (the stage plucks the string) ----
    const pk = info.plucks.length ? info.plucks[info.plucks.length - 1] : null;
    if (pk && pk.t !== lastPluck) {
      lastPluck = pk.t;
      mixColour(tmpC, frame.w, pk.i * 4, palette);
      const x = live[pk.i * 3];
      const y = live[pk.i * 3 + 1];
      const nDots = phone ? 26 : 46;
      for (let k = 0; k < nDots; k++) spawn(x, y, tmpC, false, 1.5);
      for (let k = 0; k < 6; k++) spawn(x, y, tmpC, true, 1);
      for (let i = Math.max(0, pk.i - 8); i <= Math.min(N - 1, pk.i + 8); i++) smud[i] = Math.min(1, smud[i] + 0.45 * Math.exp(-((i - pk.i) ** 2) / 12));
    }

    // ---- the released lariat is rubbed out ----
    const Ls = frame.lasso;
    const sp = Ls.spin;
    const rubbing = sp > 0 && sp < 0.999;
    erase.fill(0);
    let rubX = 0;
    if (rubbing) {
      const rub = sm(0.05, 0.75, sp);
      // the eraser goes back and forth as it works
      rubX = 0.07 * Math.sin(sp * Math.PI * 9) * sm(0, 0.12, sp) * (1 - sm(0.55, 0.8, sp));
      for (let i = INTRON[0]; i < INTRON[1]; i++) {
        const xn = (live[i * 3] - Ls.x) * 0.8 + (live[i * 3 + 1] - Ls.y) * 0.4;
        erase[i] = clamp01(rub * 1.6 - 0.3 + xn * 0.3);
        live[i * 3] += rubX * (1 - erase[i]);
      }
      // crumbs fall off the eraser
      if (moving && sp > lastSpin && sp < 0.8) {
        crumbs += (sp - lastSpin) * (phone ? 90 : 160);
        let made = 0;
        while (crumbs >= 1 && made < 8) {
          crumbs -= 1;
          made += 1;
          const i = INTRON[0] + Math.floor(rand() * (INTRON[1] - INTRON[0]));
          if (erase[i] > 0.05 && erase[i] < 0.95) spawn(live[i * 3], live[i * 3 + 1], C.intron, false, 0.5);
        }
        crumbs = Math.min(crumbs, 2);
      }
    }
    lastSpin = sp;

    // ---- every point: width, colour, chalk parameters, and its smudge cloud ----
    let maxHaze = 0;
    for (let i = 0; i < N; i++) {
      const rad = frame.rad[i];
      const glow = frame.glow[i];
      const hv = info.hover >= 0 ? info.hoverAmt * Math.exp(-((i - info.hover) ** 2) / 40) : 0;
      let presence = clamp01(rad * 1.4);
      let s = smB[i];
      let wf = rad >= 1 ? 1 + 0.3 * Math.min(1, rad - 1) : 0.7 + 0.3 * rad;
      let hz = Math.max(0.34 * glow, 0.62 * s, 0.22 * hv);
      let ox = smX[i];
      let oy = smY[i];
      if (rubbing && i >= INTRON[0] && i < INTRON[1]) {
        const e = erase[i];
        const se = sm(0, 0.3, e);
        presence = 1 - e;
        s = Math.max(s, 0.85 * se);
        wf = 1;
        hz = Math.max(hz, 0.55 * se * (1 - sm(0.72, 0.98, sp)));
        ox += rubX * 2.4 * se;
        oy -= 0.07 * se;
      }
      Wd[i] = W * wf * (1 + 0.3 * glow + 0.25 * hv);
      VMa[i] = 1.3 + 1.3 * s;
      JA[i] = 1 + 2.5 * s;
      mixColour(tmpC, frame.w, i * 4, palette);
      Cl[i * 3] = tmpC.r;
      Cl[i * 3 + 1] = tmpC.g;
      Cl[i * 3 + 2] = tmpC.b;
      Pa[i * 4] = presence;
      Pa[i * 4 + 1] = s;
      Pa[i * 4 + 2] = Math.min(1.2, 0.85 * glow + 1.0 * hv);
      Pa[i * 4 + 3] = 0;
      hzPos[i * 3] = live[i * 3] + ox;
      hzPos[i * 3 + 1] = live[i * 3 + 1] + oy;
      hzPos[i * 3 + 2] = live[i * 3 + 2];
      hzW[i] = W * (1.7 + 1.5 * s);
      hzP[i * 4] = 1;
      hzP[i * 4 + 1] = rad < 0.05 && !rubbing ? 0 : hz;
      hzP[i * 4 + 2] = 0;
      hzP[i * 4 + 3] = 0;
      if (hzP[i * 4 + 1] > maxHaze) maxHaze = hzP[i * 4 + 1];
    }

    // ---- the strokes: runs of connected points, joined where the story joins them ----
    nPaths = 0;
    let a = 0;
    for (let i = 0; i < N; i++) {
      if (!frame.cut[i] && i !== N - 1) continue;
      // does a link join this run's start onto the end of a stroke we already have?
      let into = -1;
      for (const [p, q] of frame.links) {
        const other = p === a ? q : q === a ? p : -1;
        if (other < 0) continue;
        for (let s = 0; s < nPaths; s++) if (!pClosed[s] && paths[s][pLen[s] - 1] === other) into = s;
      }
      if (into < 0 && nPaths < paths.length) {
        into = nPaths++;
        pLen[into] = 0;
        pClosed[into] = 0;
        for (const [p, q] of frame.links) if (Math.min(p, q) === a && Math.max(p, q) === i) pClosed[into] = 1;
      }
      if (into >= 0) for (let k = a; k <= i; k++) paths[into][pLen[into]++] = k;
      a = i + 1;
    }

    line.W = Wd;
    line.C = Cl;
    line.Pp = Pa;
    line.VM = VMa;
    line.JA = JA;
    line.uStep = 0.045;
    for (let s = 0; s < nPaths; s++) {
      line.P = live;
      line.path = paths[s];
      line.n = pLen[s];
      line.closed = !!pClosed[s];
      line.amp = 0.022;
      line.ph = paths[s][0];
      line.u0 = paths[s][0] * 0.045;
      addLine(main, line);
    }

    // ---- the six letters: six chalk tally marks across the line (taller = better) ----
    for (let i = 1; i < N - 1; i++) {
      const rad = frame.rad[i];
      if (rad < 0.3 || rad <= frame.rad[i - 1] || rad < frame.rad[i + 1]) continue;
      const site = frame.w[i * 4 + 2];
      if (site < 0.05) continue;
      const ia = i - 2;
      const ib = i + 2;
      let tx = live[ib * 3] - live[ia * 3];
      let ty = live[ib * 3 + 1] - live[ia * 3 + 1];
      const m = Math.hypot(tx, ty) || 1;
      tx /= m;
      ty /= m;
      // a tally mark leans a little
      const nx = -ty + 0.28 * tx;
      const ny = tx + 0.28 * ty;
      const half = W * (0.7 + 2.6 * Math.max(0, rad - 1));
      for (let q = 0; q < 4; q++) {
        const f = q / 3 - 0.5;
        sP[q * 3] = live[i * 3] + nx * half * 2 * f + tx * 0.012 * Math.sin(q * 2 + boil.s1);
        sP[q * 3 + 1] = live[i * 3 + 1] + ny * half * 2 * f + ty * 0.012 * Math.sin(q * 2 + boil.s1);
        sP[q * 3 + 2] = 0;
      }
      tmpC.setRGB(Cl[i * 3], Cl[i * 3 + 1], Cl[i * 3 + 2]);
      fillSmall(4, W * 0.3, tmpC, clamp01(site * 2.2) * (rubbing ? 1 - erase[i] : 1), 0, Math.min(1.2, 0.9 * frame.glow[i]), 0);
      smallLine(4, 0, i, 0, main);
    }

    flush(main);

    // smudge clouds (also the faint halo around a glowing stretch)
    if (maxHaze > 0.004) {
      line.W = hzW;
      line.Pp = hzP;
      line.VM = null;
      line.JA = null;
      line.vm = 1;
      for (let s = 0; s < nPaths; s++) {
        line.P = hzPos;
        line.path = paths[s];
        line.n = pLen[s];
        line.closed = !!pClosed[s];
        line.amp = 0.01;
        line.ph = paths[s][0];
        line.u0 = paths[s][0] * 0.045;
        addLine(haze, line);
      }
    }
    flush(haze);

    // ---- possible loops: dashed chalk ----
    for (let e = 0; e < frame.nExtras; e++) {
      const ex = frame.extras[e];
      tmpC.setRGB(0, 0, 0);
      for (let q = 0; q < 4; q++) {
        tmpC.r += palette[q].r * ex.w[q];
        tmpC.g += palette[q].g * ex.w[q];
        tmpC.b += palette[q].b * ex.w[q];
      }
      sP.set(ex.pts.subarray(0, ex.n * 3));
      fillSmall(ex.n, 0.05 * ex.width, tmpC, Math.min(1, ex.alpha * 1.6), 0.1, 0, 3.4);
      smallLine(ex.n, 0.012, e * 40, 0);
    }

    // ---- the splicing machinery: one scribbled chalk blob ----
    const cl = frame.pulses.cluster;
    if (cl.a > 0.01) {
      const R = cl.r;
      const gathering = info.phase < 3 || (info.phase >= 4 && info.phase < 4.7);
      const shown = gathering ? Math.max(2, Math.round(SCR * sm(0, 0.8, cl.a))) : SCR;
      for (let k = 0; k < shown; k++) {
        const th = (k / (SCR - 1)) * Math.PI * 2 * 1.15 + boil.s1 * 0.3;
        const rr = 0.4 * R * (0.85 + 0.15 * Math.sin(k * 0.11 + boil.s2));
        const ph = th * 9.3 + boil.s2;
        sP[k * 3] = cl.x + 1.2 * R * Math.cos(th) + rr * Math.cos(ph);
        sP[k * 3 + 1] = cl.y + 0.5 * R * Math.sin(th) + 0.8 * rr * Math.sin(ph);
        sP[k * 3 + 2] = 0;
      }
      fillSmall(shown, 0.03, C.cluster, gathering ? sm(0, 0.45, cl.a) : sm(0.4, 0.85, cl.a), 0.12, 0, 0);
      smallLine(shown, 0.008, 0, 0);
    }

    // ---- the exons are joined: a few quick emphasis strokes ----
    const jn = frame.pulses.join;
    if (jn.a > 0.02) {
      const grow = sm(0, 0.55, jn.a);
      for (let k = 0; k < TICKS.length; k++) {
        const ang = TICKS[k] + 0.1 * Math.sin(boil.s1 * 3 + k);
        const r0 = 0.24 + 0.06 * grow;
        const r1 = r0 + 0.3 * grow * (0.8 + 0.25 * Math.sin(k * 2.3 + boil.s2));
        for (let q = 0; q < 4; q++) {
          const f = q / 3;
          const r = r0 + (r1 - r0) * f;
          const bend = 0.04 * Math.sin(Math.PI * f);
          sP[q * 3] = jn.x + Math.cos(ang) * r - Math.sin(ang) * bend;
          sP[q * 3 + 1] = jn.y + Math.sin(ang) * r + Math.cos(ang) * bend;
          sP[q * 3 + 2] = 0;
        }
        fillSmall(4, 0.034, C.join, sm(0, 0.5, jn.a), 0, 0.4, 0);
        smallLine(4, 0, k * 7, 0);
      }
    }
    flush(back);

    if (moving) stepDust(dt);
  }

  return stage;
}
