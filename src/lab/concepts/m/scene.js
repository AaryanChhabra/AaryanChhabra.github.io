// Mock M: "Rope". The string is a dyed, three-strand rope with some weight to
// it: it sways behind the cursor, can be grabbed and swung, and a click cracks
// a kink along it like a whip (whip.js). The rope is drawn in the shader
// (material.js): laid strands, yarns, fibres, grooves. Its two outer ends are
// whipped with dark twine; an end the cell has just cut frays into its strands
// (knots.js). The cut-out loop leaves like a lasso, twirling flat as it flies
// off (a lariat is a lasso, after all). In the last step each of the six
// letters is a bright twine wrap around the rope.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createStringStage, sm } from '../../strings/stage.js';
import { N, EX_N, MAX_EXTRAS, INTRON, runsOf } from '../../strings/story.js';
import { createTube } from '../../strings/tube.js';
import { ropeMaterial } from './material.js';
import { createWhip } from './whip.js';
import { createKnots } from './knots.js';

const BP = 0.84; // the story's branch point, as a fraction of the intron: the lasso's tail starts here
const TAU = Math.PI * 2;
const LASSO_TURNS = 1.5; // turns driven by the scroll while the lariat drifts off
const LASSO_SPEED = TAU * 1.15; // and its own spin (radians per second) while it hangs in the air

function glowTexture() {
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
}

export function createScene(canvas, { reducedMotion, colors }) {
  const C = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, new THREE.Color(v)]));
  const phone = window.innerWidth < 760;

  let whip = null;
  const stage = createStringStage(canvas, {
    reducedMotion,
    story: { amp: 0.38, speed: 0.7 },
    // a heavier string: slower waves, more swing
    physics: { tension: 1500, home: 13, damping: 1.9, maxD: 1.7 },
    draw,
    // a click cracks like a whip: a little extra weight, and a kink that races off both ways
    onPluck: (i) => {
      stage.physics.pluck(i, 4, 0, 1);
      whip.add(i, stage.info.t);
    },
  });
  const { renderer, scene, camera } = stage;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.42;
  // a warm key from the top left, a cool rim from behind (it catches the fibres), a low warm fill
  const key = new THREE.DirectionalLight(0xfff1e2, 2.3);
  key.position.set(-3, 5, 6);
  const rim = new THREE.DirectionalLight(0xc4dcff, 1.6);
  rim.position.set(3, 3, -5);
  const fill = new THREE.DirectionalLight(0xffd8c4, 0.35);
  fill.position.set(2, -4, 3);
  scene.add(key, rim, fill);

  const glowTex = glowTexture();

  // the rope; its radius rides along in the tube's 'glow' attribute (the shader needs it)
  const rope = createTube({ maxPoints: N, radial: phone ? 16 : 24, cap: 5, rope: true, glow: true });
  const ropeMesh = new THREE.Mesh(rope.geometry, ropeMaterial({ fine: !phone }));
  ropeMesh.frustumCulled = false;
  scene.add(ropeMesh);

  // ghost loops: thin twine
  const twine = createTube({ maxPoints: EX_N * MAX_EXTRAS, radial: 6, cap: 2, maxRuns: MAX_EXTRAS, alpha: true, rope: true });
  const twineMesh = new THREE.Mesh(twine.geometry, ropeMaterial({ radiusAttr: false, fixedRadius: 0.02, scallop: 0, fine: false, transparent: true, depthWrite: false }));
  twineMesh.frustumCulled = false;
  scene.add(twineMesh);

  const sprite = (color) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    s.frustumCulled = false;
    scene.add(s);
    return s;
  };
  const clusterGlow = sprite(C.cluster);
  const joinGlow = sprite(C.join);

  whip = createWhip({ scene, camera, physics: stage.physics, glowTex });
  const knots = createKnots({ scene, glowTex, phone, colors: C });

  const runs = [];
  const radius = new Float32Array(N);
  const baseRad = new Float32Array(N);
  const colour = new Float32Array(N * 3);
  const dye = new Float32Array(N * 3); // colour before glow and highlights
  const tmpC = new THREE.Color();
  const exPts = new Float32Array(EX_N * MAX_EXTRAS * 3);
  const exRad = new Float32Array(EX_N * MAX_EXTRAS);
  const exCol = new Float32Array(EX_N * MAX_EXTRAS * 4);
  const exRuns = Array.from({ length: MAX_EXTRAS }, () => ({ a: 0, b: 0, closed: false }));
  const exActive = [];
  // draw order: pieces the story has joined (exon to exon) are drawn as one continuous rope
  const order = new Int32Array(N);
  const used = new Uint8Array(N);
  const dPts = new Float32Array(N * 3);
  const dRad = new Float32Array(N);
  const dCol = new Float32Array(N * 3);
  const dPool = Array.from({ length: N }, () => ({ a: 0, b: 0, closed: false }));
  const dRuns = [];
  // the run (index into runs) that starts at point i and is joined to point e, or -1
  function joinedFrom(frame, e) {
    for (let k = 0; k < frame.links.length; k++) {
      const L = frame.links[k];
      const o = L[0] === e ? L[1] : L[1] === e ? L[0] : -1;
      if (o < 0) continue;
      for (let r = 0; r < runs.length; r++) if (!used[r] && !runs[r].closed && runs[r].a === o) return r;
    }
    return -1;
  }
  function drawOrder(frame) {
    let n = 0;
    dRuns.length = 0;
    used.fill(0);
    for (let r = 0; r < runs.length; r++) {
      if (used[r]) continue;
      const start = n;
      let cur = r;
      while (cur >= 0) {
        used[cur] = 1;
        const run = runs[cur];
        for (let i = run.a; i <= run.b; i++) order[n++] = i;
        cur = run.closed ? -1 : joinedFrom(frame, run.b);
      }
      const d = dPool[dRuns.length];
      d.a = start;
      d.b = n - 1;
      d.closed = runs[r].closed && n - start === runs[r].b - runs[r].a + 1;
      dRuns.push(d);
    }
    for (let k = 0; k < n; k++) {
      const i = order[k];
      dPts[k * 3] = live_[i * 3];
      dPts[k * 3 + 1] = live_[i * 3 + 1];
      dPts[k * 3 + 2] = live_[i * 3 + 2];
      dRad[k] = radius[i];
      dCol[k * 3] = colour[i * 3];
      dCol[k * 3 + 1] = colour[i * 3 + 1];
      dCol[k * 3 + 2] = colour[i * 3 + 2];
    }
  }
  let live_ = null;
  const palette = [C.exon, C.intron, C.site, C.quiet];

  // ---------- the lasso: the released lariat tips over flat and twirls, its tail trailing ----------
  let spinS = 0;
  let lastDrift = 0;
  let omega = 0;
  function lasso(frame, live, info) {
    const L = frame.lasso;
    const d = L.spin;
    const dt = info.dt;
    if (d <= 0) {
      spinS = 0;
      lastDrift = 0;
      omega = 0;
      return;
    }
    // while it is in the air it keeps spinning on its own; near the start it finishes its turn
    const w = d < 0.995 ? sm(0.03, 0.2, d) : 0;
    if (dt > 0) {
      if (w > 0) spinS = (spinS + dt * LASSO_SPEED * w) % TAU;
      else if (spinS > 0) {
        spinS += dt * LASSO_SPEED * 2.5;
        if (spinS >= TAU) spinS = 0;
      }
      const now = (LASSO_TURNS * TAU * (d - lastDrift)) / dt + LASSO_SPEED * w;
      omega += (now - omega) * Math.min(1, dt * 6);
    }
    lastDrift = d;
    const phi = d * LASSO_TURNS * TAU + spinS;
    const lag = Math.max(-1, Math.min(1, omega * 0.09));
    const tilt = 1.05 * sm(0, 0.35, d);
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const cx = L.x;
    const cy = L.y;
    const cz = -1.2 * d;
    const nI = INTRON[1] - INTRON[0];
    for (let i = INTRON[0]; i < INTRON[1]; i++) {
      const v = (i - INTRON[0]) / (nI - 1);
      const a = phi - (v > BP ? (lag * (v - BP)) / (1 - BP) : 0);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const x = live[i * 3] - cx;
      const y = live[i * 3 + 1] - cy;
      const z = live[i * 3 + 2] - cz;
      // spin in the loop's own plane ...
      const x1 = x * ca - y * sa;
      const y1 = x * sa + y * ca;
      // ... then tip it back, like a lasso swung flat
      live[i * 3] = cx + x1;
      live[i * 3 + 1] = cy + y1 * ct - z * st;
      live[i * 3 + 2] = cz + y1 * st + z * ct;
    }
  }

  function draw(frame, live, info) {
    const R = 0.1 + 0.035 * info.heroT;
    runsOf(frame, runs);

    const kinked = !reducedMotion && whip.apply(live, runs, frame, info);
    lasso(frame, live, info);

    // the rope stays round under the six letters (they are drawn as wraps, see knots.js):
    // its radius there is that of the nearest bump-free point downstream
    let last = 1;
    for (let i = N - 1; i >= 0; i--) {
      if (frame.w[i * 4 + 2] < 1e-4) {
        last = frame.rad[i];
        baseRad[i] = last;
      } else baseRad[i] = Math.min(frame.rad[i], last);
    }

    for (let i = 0; i < N; i++) {
      const hv = info.hover >= 0 ? info.hoverAmt * Math.exp(-((i - info.hover) ** 2) / 60) : 0;
      radius[i] = R * baseRad[i] * (1 + 0.1 * hv);
      // the rope's own dye, without the six letters' colour (that is the twine's)
      const k = i * 4;
      const e = frame.w[k];
      const n = frame.w[k + 1];
      const q = frame.w[k + 3];
      const sum = e + n + q;
      if (sum > 0.02 || i === 0) {
        const inv = 1 / Math.max(sum, 1e-3);
        tmpC.setRGB((C.exon.r * e + C.intron.r * n + C.quiet.r * q) * inv, (C.exon.g * e + C.intron.g * n + C.quiet.g * q) * inv, (C.exon.b * e + C.intron.b * n + C.quiet.b * q) * inv);
      } else tmpC.setRGB(dye[(i - 1) * 3], dye[(i - 1) * 3 + 1], dye[(i - 1) * 3 + 2]);
      dye[i * 3] = tmpC.r;
      dye[i * 3 + 1] = tmpC.g;
      dye[i * 3 + 2] = tmpC.b;
      const g = 1 + frame.glow[i] * 0.45 + 0.22 * hv + (kinked ? whip.heat[i] * 0.4 : 0);
      colour[i * 3] = tmpC.r * g;
      colour[i * 3 + 1] = tmpC.g * g;
      colour[i * 3 + 2] = tmpC.b * g;
    }
    knots.prepare(frame, runs, radius, info, INTRON[0]);
    live_ = live;
    drawOrder(frame);
    rope.update(dPts, dRuns, dRad, dCol, dRad);
    knots.update(frame, live, runs, radius, colour, R);

    // ghost loops
    let base = 0;
    exActive.length = 0;
    for (let k = 0; k < frame.nExtras; k++) {
      const e = frame.extras[k];
      tmpC.setRGB(0, 0, 0);
      for (let q = 0; q < 4; q++) {
        tmpC.r += palette[q].r * e.w[q];
        tmpC.g += palette[q].g * e.w[q];
        tmpC.b += palette[q].b * e.w[q];
      }
      for (let j = 0; j < e.n; j++) {
        const o = base + j;
        exPts[o * 3] = e.pts[j * 3];
        exPts[o * 3 + 1] = e.pts[j * 3 + 1];
        exPts[o * 3 + 2] = e.pts[j * 3 + 2];
        exRad[o] = 0.022 * e.width;
        exCol[o * 4] = tmpC.r;
        exCol[o * 4 + 1] = tmpC.g;
        exCol[o * 4 + 2] = tmpC.b;
        exCol[o * 4 + 3] = e.alpha;
      }
      const r = exRuns[exActive.length];
      exActive.push(r);
      r.a = base;
      r.b = base + e.n - 1;
      base += e.n;
    }
    twine.update(exPts, exActive, exRad, exCol);

    const P = frame.pulses;
    clusterGlow.position.set(P.cluster.x, P.cluster.y, P.cluster.z);
    clusterGlow.scale.setScalar(P.cluster.r * 3);
    clusterGlow.material.opacity = P.cluster.a * 0.5;
    clusterGlow.visible = P.cluster.a > 0.002;
    joinGlow.position.set(P.join.x, P.join.y, P.join.z);
    joinGlow.scale.setScalar(P.join.r * 1.8);
    joinGlow.material.opacity = P.join.a * 0.5;
    joinGlow.visible = P.join.a > 0.002;

    whip.update(info);
  }

  return stage;
}
