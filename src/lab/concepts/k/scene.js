// Mock K: "Beads". The string is a necklace of glossy beads on a fine thread:
// big beads for the exons, smaller ones for the intron. Beads hop up towards
// you as the cursor passes; a click sends a wave of hops down the chain. The
// cut-out loop is a little bracelet that floats off and unthreads bead by bead.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createStringStage, mixColour } from '../../strings/stage.js';
import { N, EX_N, MAX_EXTRAS, runsOf } from '../../strings/story.js';
import { createTube } from '../../strings/tube.js';

const STRIDE = 3; // one bead every three points of the string
const NB = Math.ceil(N / STRIDE);

const clamp01 = (v) => Math.min(1, Math.max(0, v));
// a pop with a little overshoot
const backOut = (x) => {
  const c = 2.2;
  const t = clamp01(x) - 1;
  return 1 + (c + 1) * t * t * t + c * t * t;
};

export function createScene(canvas, { reducedMotion, colors }) {
  const C = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, new THREE.Color(v)]));
  const palette = [C.exon, C.intron, C.site, C.quiet];

  const stage = createStringStage(canvas, {
    reducedMotion,
    story: { amp: 0.42, speed: 0.85 },
    physics: { tension: 2000, home: 26, damping: 3.4 },
    draw,
  });
  const { renderer, scene } = stage;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(-2, 4, 6);
  const rim = new THREE.DirectionalLight(0xffd9c8, 0.6);
  rim.position.set(4, -2, 3);
  scene.add(key, rim);

  const glossy = () => new THREE.MeshPhysicalMaterial({ roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1 });
  const sphere = new THREE.SphereGeometry(1, 28, 18);
  const beads = new THREE.InstancedMesh(sphere, glossy(), NB);
  beads.frustumCulled = false;
  beads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  beads.setColorAt(0, C.exon);
  scene.add(beads);

  // small beads: the splicing machinery's clump, the sparks at the join, and the ghost loops
  const SMALL = 12 + 10 + MAX_EXTRAS * Math.ceil(EX_N / 3);
  const small = new THREE.InstancedMesh(sphere, glossy(), SMALL);
  small.frustumCulled = false;
  small.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  small.setColorAt(0, C.cluster);
  scene.add(small);

  // the thread
  const thread = createTube({ maxPoints: N, radial: 6, cap: 2 });
  const threadMesh = new THREE.Mesh(thread.geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
  scene.add(threadMesh);

  // per bead: when it drops off a fading piece, and its hop
  const drop = new Float32Array(NB);
  for (let b = 0; b < NB; b++) drop[b] = 0.15 + 0.75 * ((Math.sin(b * 91.7) * 43758.5) % 1 + 1) % 1;
  const hop = new Float32Array(NB);
  const hopV = new Float32Array(NB);
  const queued = []; // { b, at, power } hops waiting to start (a click's wave)
  let lastPlucks = 0;

  const runs = [];
  const tRad = new Float32Array(N);
  const tCol = new Float32Array(N * 3);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const vp = new THREE.Vector3();
  const vs = new THREE.Vector3();
  const tmpC = new THREE.Color();
  const threadC = C.thread;

  // fixed directions for the machinery clump
  const CLUMP = Array.from({ length: 12 }, (_, k) => {
    const a = k * 2.399;
    const y = 1 - (k / 11) * 2;
    const r = Math.sqrt(1 - y * y);
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  });

  function draw(frame, live, info) {
    const t = info.t;
    const dt = Math.min(info.dt, 1 / 30);

    // a click: hops roll out from the clicked bead in both directions
    if (info.plucks.length > lastPlucks) {
      const p = info.plucks[info.plucks.length - 1];
      const b0 = Math.round(p.i / STRIDE);
      for (let b = 0; b < NB; b++) {
        const d = Math.abs(b - b0);
        if (d < 26) queued.push({ b, at: t + d * 0.035, power: 5.5 * Math.exp(-d / 14) });
      }
    }
    lastPlucks = info.plucks.length;
    for (let k = queued.length - 1; k >= 0; k--) {
      if (t >= queued[k].at) {
        hopV[queued[k].b] += queued[k].power;
        queued.splice(k, 1);
      }
    }
    if (dt > 0) {
      for (let b = 0; b < NB; b++) {
        // the cursor lifts nearby beads towards you
        const i = Math.min(N - 1, b * STRIDE + 1);
        const lift = info.hover >= 0 ? 0.55 * info.hoverAmt * Math.exp(-((i - info.hover) ** 2) / 40) : 0;
        const a = -90 * (hop[b] - lift) - 9 * hopV[b];
        hopV[b] += a * dt;
        hop[b] += hopV[b] * dt;
      }
    }

    // beads
    for (let b = 0; b < NB; b++) {
      const i = Math.min(N - 1, b * STRIDE + 1);
      // the biggest radius and the strongest "six letters" colour among this bead's points
      let rad = 0;
      let site = 0;
      for (let k = b * STRIDE; k < Math.min(N, b * STRIDE + STRIDE); k++) {
        rad = Math.max(rad, frame.rad[k]);
        site = Math.max(site, frame.w[k * 4 + 2]);
      }
      // bead spacing along the string's resting shape, never across a cut
      let ia = i;
      while (ia > Math.max(0, i - STRIDE) && !frame.cut[ia - 1]) ia--;
      let ib = i;
      while (ib < Math.min(N - 1, i + STRIDE) && !frame.cut[ib]) ib++;
      const P0 = frame.pos;
      const spacing = ib > ia ? (Math.hypot(P0[ib * 3] - P0[ia * 3], P0[ib * 3 + 1] - P0[ia * 3 + 1], P0[ib * 3 + 2] - P0[ia * 3 + 2]) / (ib - ia)) * STRIDE : 0.15;
      const kind = frame.w[i * 4] * 0.66 + frame.w[i * 4 + 1] * 0.5 + site * 0.66 + frame.w[i * 4 + 3] * 0.44;
      // pieces that fade lose their beads one at a time, each with a little pop
      const present = rad >= 1 ? 1 : backOut(clamp01((rad - drop[b] * 0.8) / 0.2));
      const h = Math.max(0, hop[b]);
      const r = Math.min(0.2, spacing * kind) * Math.max(0, present) * (1 + 0.25 * h) * Math.min(1.5, 0.6 + 0.4 * rad);
      vp.set(live[i * 3], live[i * 3 + 1] + h * 0.18, live[i * 3 + 2] + h * 0.5);
      vs.setScalar(Math.max(1e-4, r));
      m4.compose(vp, q, vs);
      beads.setMatrixAt(b, m4);
      mixColour(tmpC, frame.w, i * 4, palette);
      if (site > 0) tmpC.lerp(C.site, site);
      const g = 1 + frame.glow[i] * 0.6;
      tmpC.multiplyScalar(g);
      beads.setColorAt(b, tmpC);
    }
    beads.instanceMatrix.needsUpdate = true;
    beads.instanceColor.needsUpdate = true;

    // the thread: thin, dark, and only where beads are
    for (let i = 0; i < N; i++) {
      tRad[i] = 0.012 * Math.min(1, frame.rad[i] * 1.5);
      tCol[i * 3] = threadC.r;
      tCol[i * 3 + 1] = threadC.g;
      tCol[i * 3 + 2] = threadC.b;
    }
    runsOf(frame, runs);
    thread.update(live, runs, tRad, tCol);

    // small beads
    let s = 0;
    const P = frame.pulses;
    // the machinery: a clump of small beads that gathers from all around
    for (let k = 0; k < CLUMP.length; k++, s++) {
      const a = P.cluster.a;
      const spread = 0.42 + (1 - a) * 2.4;
      const d = CLUMP[k];
      vp.set(P.cluster.x + d[0] * spread + Math.sin(t * 2 + k) * 0.02, P.cluster.y + d[1] * spread * 0.8, P.cluster.z + d[2] * spread * 0.6);
      vs.setScalar(Math.max(1e-4, 0.075 * a));
      m4.compose(vp, q, vs);
      small.setMatrixAt(s, m4);
      small.setColorAt(s, C.cluster);
    }
    // the join: a ring of sparks
    for (let k = 0; k < 10; k++, s++) {
      const a = (k / 10) * Math.PI * 2;
      const spread = 0.15 + (1 - P.join.a) * 0.4 + P.join.r * 0.5;
      vp.set(P.join.x + Math.cos(a) * spread, P.join.y + Math.sin(a) * spread, P.join.z + 0.2);
      vs.setScalar(Math.max(1e-4, 0.035 * P.join.a));
      m4.compose(vp, q, vs);
      small.setMatrixAt(s, m4);
      small.setColorAt(s, C.join);
    }
    // the ghost loops: dim little beads
    for (let e = 0; e < frame.nExtras; e++) {
      const ex = frame.extras[e];
      tmpC.setRGB(0, 0, 0);
      for (let w = 0; w < 4; w++) {
        tmpC.r += palette[w].r * ex.w[w];
        tmpC.g += palette[w].g * ex.w[w];
        tmpC.b += palette[w].b * ex.w[w];
      }
      for (let n = 0; n < ex.n && s < SMALL; n += 3, s++) {
        vp.set(ex.pts[n * 3], ex.pts[n * 3 + 1], ex.pts[n * 3 + 2]);
        vs.setScalar(Math.max(1e-4, 0.045 * ex.width * Math.min(1, ex.alpha * 1.6)));
        m4.compose(vp, q, vs);
        small.setMatrixAt(s, m4);
        small.setColorAt(s, tmpC);
      }
    }
    small.count = s;
    small.instanceMatrix.needsUpdate = true;
    if (small.instanceColor) small.instanceColor.needsUpdate = true;
  }

  return stage;
}
