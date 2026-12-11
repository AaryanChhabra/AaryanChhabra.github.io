// Mock J: "Light". The string is a stream of tiny lights swirling around an
// invisible thread, like a ribbon of fireflies: a bright, whiter core and a
// softer coloured halo, with the odd glint. In the hero the lights drift along
// the string and a few quick comets run through it, so it feels alive.
//
// The story, drawn in light:
//   - the splicing machinery is a small swarm of warm lights that gathers out of
//     the dark into one ball at the foot of the arch, and scatters when it lets go
//   - the moment the exons are joined (and the lariat let go) plays a small
//     four-point sparkle with a ring of sparks, a ripple of light runs out along
//     the joined exons, and the swarm scatters
//   - the released lariat breaks up into glinting dust that drifts and fades
//   - the six letters: the lights gather into six bright knots, one by one; the
//     winners glow, the rivals fade, and the winners leave with the intron
// The cursor scatters the lights and they drift back; a click bursts them.
// Phones get fewer lights and no bloom (a softer halo is drawn instead).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createStringStage, mixColour } from '../../strings/stage.js';
import { N, EX_N, MAX_EXTRAS, INTRON } from '../../strings/story.js';

const vert = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aAlpha;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * uScale / -mv.z, 1.0, 96.0);
    gl_Position = projectionMatrix * mv;
    vColor = aColor;
    vAlpha = aAlpha;
  }`;
// a tight core; without bloom (phones) a soft halo is added around it
const frag = /* glsl */ `
  uniform float uHalo;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = min(1.0, length(gl_PointCoord - 0.5) * 2.0);
    float e = 1.0 - d;
    float core = e * e;
    core *= core;
    float a = core + uHalo * 0.3 * pow(e, 1.5);
    gl_FragColor = vec4(vColor * a * vAlpha, 1.0);
    #include <colorspace_fragment>
  }`;

// a small four-point sparkle: two thin crossed rays and a soft core
function starTexture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.globalCompositeOperation = 'lighter';
  const ray = (w, h, alpha) => {
    const grd = g.createLinearGradient(S / 2 - w / 2, 0, S / 2 + w / 2, 0);
    grd.addColorStop(0, 'rgba(255,255,255,0)');
    grd.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.save();
    g.fillStyle = grd;
    g.beginPath();
    // a lens shape, thick in the middle and pointed at the tips
    g.moveTo(S / 2, S / 2 - h / 2);
    g.quadraticCurveTo(S / 2 + w / 2, S / 2, S / 2, S / 2 + h / 2);
    g.quadraticCurveTo(S / 2 - w / 2, S / 2, S / 2, S / 2 - h / 2);
    g.fill();
    g.restore();
  };
  ray(14, 124, 0.95);
  g.save();
  g.translate(S / 2, S / 2);
  g.rotate(Math.PI / 2);
  g.translate(-S / 2, -S / 2);
  ray(14, 124, 0.95);
  g.restore();
  g.save();
  g.translate(S / 2, S / 2);
  g.rotate(Math.PI / 4);
  g.translate(-S / 2, -S / 2);
  ray(8, 56, 0.35);
  g.translate(S / 2, S / 2);
  g.rotate(Math.PI / 2);
  g.translate(-S / 2, -S / 2);
  ray(8, 56, 0.35);
  g.restore();
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 9);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)');
  grd.addColorStop(0.4, 'rgba(255,255,255,0.3)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// a seeded random, so the lights look the same on every visit
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
// a brief glint: sin^30, positive half only
const glint = (x) => {
  const s = x > 0 ? x : 0;
  const s2 = s * s;
  const s4 = s2 * s2;
  const s8 = s4 * s4;
  return s8 * s8 * s8 * s4 * s2;
};
const ATTRS = ['position', 'aColor', 'aAlpha', 'aSize'];

export function createScene(canvas, { reducedMotion, colors }) {
  const C = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, new THREE.Color(v)]));
  const palette = [C.exon, C.intron, C.site, C.quiet];
  const phone = window.innerWidth < 760;
  const bloomOn = !phone;

  const stage = createStringStage(canvas, {
    reducedMotion,
    alpha: false,
    story: { amp: 0.45, speed: 1 },
    physics: { tension: 2400, home: 22, damping: 2.8 },
    draw,
  });
  const { renderer, scene, camera } = stage;

  if (bloomOn) {
    // the bloom chain encodes the clear colour once more: hand it a pre-linearised one
    renderer.setClearColor(C.bg.clone().convertSRGBToLinear(), 1);
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.95, 0, 0.18);
    // mostly the small, close glow: no wide haze around the string
    bloom.compositeMaterial.uniforms.bloomFactors.value = [1.0, 0.65, 0.26, 0.04, 0.0];
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    stage.render = () => composer.render();
    stage.onResize = (w, h, dpr) => {
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
    };
  } else {
    renderer.setClearColor(C.bg, 1);
  }

  const mat = new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: { uScale: { value: 400 }, uHalo: { value: bloomOn ? 0 : 1 } },
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  // a pool of lights: one Points object with its own buffers
  function pool(n, order = 0) {
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const alp = new Float32Array(n);
    const siz = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alp, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(siz, 1).setUsage(THREE.DynamicDrawUsage));
    const obj = new THREE.Points(geo, mat);
    obj.frustumCulled = false;
    obj.renderOrder = order;
    scene.add(obj);
    return {
      n,
      pos,
      col,
      alp,
      siz,
      flush(count) {
        for (let k = 0; k < ATTRS.length; k++) geo.getAttribute(ATTRS[k]).needsUpdate = true;
        geo.setDrawRange(0, count);
      },
    };
  }

  const rand = rng(7);
  const sizeBase = bloomOn ? 1 : 1.45; // without bloom, bigger and softer lights

  // ---------- the stream: a core of whiter lights and a coloured halo ----------
  const P = phone ? 1300 : 3000;
  const CORE = Math.round(P * 0.32);
  const s0 = new Float32Array(P); // home along the string (material coordinate)
  const rr = new Float32Array(P); // distance from the thread
  const th = new Float32Array(P); // angle around the thread
  const om = new Float32Array(P); // swirl speed
  const sz = new Float32Array(P);
  const tw = new Float32Array(P); // twinkle phase
  const gf = new Float32Array(P); // glint frequency
  const thr = new Float32Array(P); // when this light breaks off as dust
  const dd = new Float32Array(P * 3); // which way it drifts as dust
  const kq = new Float32Array(P); // sideways share of a burst
  for (let j = 0; j < P; j++) {
    const core = j < CORE;
    s0[j] = rand() * (N - 1);
    rr[j] = core ? 0.28 * Math.pow(rand(), 1.3) : 0.12 + 0.88 * Math.pow(rand(), 1.5);
    th[j] = rand() * Math.PI * 2;
    om[j] = (core ? 1.1 + rand() * 1.6 : 0.4 + rand() * 1.1) * (rand() < 0.5 ? -1 : 1);
    sz[j] = core ? 0.7 + 0.5 * rand() : 0.6 + rand() * rand() * 1.5;
    tw[j] = rand() * 100;
    gf[j] = 0.35 + rand() * 0.9;
    thr[j] = rand() * 0.62;
    const a = rand() * Math.PI * 2;
    const m = 0.45 + rand() * 0.75;
    dd[j * 3] = Math.cos(a) * m;
    dd[j * 3 + 1] = Math.sin(a) * m * 0.85 + 0.22; // dust drifts up a little, like embers
    dd[j * 3 + 2] = (rand() - 0.5) * 0.6;
    kq[j] = rand() * 2 - 1;
  }
  const off = new Float32Array(P * 2); // scatter offset (x, y)
  const offV = new Float32Array(P * 2); // and its velocity
  const exc = new Float32Array(P); // lit up by the cursor or a click (decays)
  const stream = pool(P, 1);

  // ---------- comets: quick lights running along the hero string ----------
  const RUN = phone ? 10 : 22;
  const TRAIL = 8;
  const rs0 = new Float32Array(RUN);
  const rsp = new Float32Array(RUN);
  const rth = new Float32Array(RUN);
  const rom = new Float32Array(RUN);
  const rrr = new Float32Array(RUN);
  for (let k = 0; k < RUN; k++) {
    rs0[k] = rand() * (N - 1);
    rsp[k] = (6 + rand() * 9) * (rand() < 0.8 ? 1 : -1);
    rth[k] = rand() * Math.PI * 2;
    rom[k] = (2 + rand() * 2.5) * (rand() < 0.5 ? -1 : 1);
    rrr[k] = 0.25 + rand() * 0.55;
  }
  const comets = pool(RUN * TRAIL, 2);
  const cometSize = Math.sqrt(sizeBase);

  // ---------- the splicing machinery: one small swarm of warm lights ----------
  const SW = phone ? 120 : 260;
  const su = new Float32Array(SW * 3); // orbit plane, first axis
  const sv = new Float32Array(SW * 3); // orbit plane, second axis
  const sr = new Float32Array(SW);
  const sw = new Float32Array(SW);
  const sph = new Float32Array(SW);
  const ssp = new Float32Array(SW); // how far out it starts before gathering
  const ssz = new Float32Array(SW);
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  for (let k = 0; k < SW; k++) {
    // a random orbit plane: two perpendicular unit vectors
    vA.set(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1).normalize();
    vC.set(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1);
    vB.crossVectors(vA, vC).normalize();
    su.set([vA.x, vA.y, vA.z], k * 3);
    sv.set([vB.x, vB.y, vB.z], k * 3);
    // the first few are a soft body inside the ball, the rest orbit it
    sr[k] = k < SW * 0.14 ? 0.05 + 0.4 * rand() : 0.22 + 0.78 * Math.cbrt(rand());
    sw[k] = (0.8 + rand() * 1.6) * (rand() < 0.5 ? -1 : 1);
    sph[k] = rand() * Math.PI * 2;
    ssp[k] = 1.8 + rand() * 1.4;
    ssz[k] = k < SW * 0.14 ? 3 + rand() * 1.5 : 0.6 + rand() * rand() * 1.4;
  }
  const swarm = pool(SW, 3);

  // ---------- the join: sparks, plus a four-point sparkle ----------
  const SP = phone ? 30 : 52;
  const spA = new Float32Array(SP);
  const spV = new Float32Array(SP);
  const spD = new Float32Array(SP);
  const spZ = new Float32Array(SP);
  const spS = new Float32Array(SP);
  for (let k = 0; k < SP; k++) {
    spA[k] = (k / SP) * Math.PI * 2 + (rand() - 0.5) * 0.5;
    spV[k] = 0.35 + rand() * 0.8;
    spD[k] = rand() * 0.28;
    spZ[k] = (rand() - 0.5) * 0.6;
    spS[k] = 0.5 + rand() * 0.9;
  }
  const sparks = pool(SP, 4);
  const sparkle = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: starTexture(), color: 0xffe2a8, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false }),
  );
  sparkle.renderOrder = 5;
  scene.add(sparkle);
  const sparkGold = new THREE.Color(0xfff0cc);

  // ---------- the six letters: one bright bead per letter ----------
  const BEADS = 16;
  const beads = pool(BEADS, 4);
  const beadAt = new Int16Array(BEADS);
  const snapTo = new Int16Array(N); // the knot a point's lights gather into, or -1
  const snapW = new Float32Array(N);

  // ---------- possible loops (step 4): marching dotted lights ----------
  const EXP = EX_N * MAX_EXTRAS;
  const ghosts = pool(EXP, 0);

  // ---------- faint specks far behind ----------
  const DUST = phone ? 160 : 340;
  const dpos = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) {
    dpos[i * 3] = (rand() - 0.5) * 30;
    dpos[i * 3 + 1] = (rand() - 0.5) * 18;
    dpos[i * 3 + 2] = -2 - rand() * 10;
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
  const dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: C.dust, size: 0.04, transparent: true, opacity: 0.55, depthWrite: false }));
  scene.add(dust);

  // ---------- per frame ----------
  const T = new Float32Array(N * 2); // in-plane normal per point
  const colPt = new Float32Array(N * 3);
  const tmpC = new THREE.Color();
  const I5 = INTRON[0];
  const I3 = INTRON[1];
  let lastPluckT = -1;
  // the join, played in time once it happens: sparkle, sparks, ripple, swarm scatters
  let prevJoined = null;
  let bc = 99; // seconds since the join
  let swarmG = 0; // how gathered the swarm was when it was let go
  let swarmLast = 0;
  let flow = 0; // how far the hero lights have drifted along the string
  let runT = 0; // the comets' clock (slows to a stop as the story starts)
  // the string at material coordinate s (written into `at`)
  const at = { x: 0, y: 0, z: 0, rad: 1, i0: 0 };
  function along(frame, live, s) {
    const i0 = Math.floor(s);
    const i1 = i0 < N - 1 ? i0 + 1 : i0;
    const f = frame.cut[i0] ? 0 : s - i0;
    at.x = live[i0 * 3] + (live[i1 * 3] - live[i0 * 3]) * f;
    at.y = live[i0 * 3 + 1] + (live[i1 * 3 + 1] - live[i0 * 3 + 1]) * f;
    at.z = live[i0 * 3 + 2] + (live[i1 * 3 + 2] - live[i0 * 3 + 2]) * f;
    at.rad = frame.rad[i0] + (frame.rad[i1] - frame.rad[i0]) * f;
    at.i0 = i0;
  }
  const wrap = (s) => {
    const L = N - 1.001;
    s %= L;
    return s < 0 ? s + L : s;
  };

  function draw(frame, live, info) {
    const t = info.t;
    const dt = Math.min(info.dt, 1 / 30);
    const heroT = info.heroT;
    const story = 1 - heroT;
    mat.uniforms.uScale.value = renderer.domElement.height * 0.5 * camera.projectionMatrix.elements[5];
    // the story frame is smaller on screen than the hero: thicker stream, bigger lights
    const R = 0.235 + 0.035 * story;
    const sizeK = sizeBase * (1 + 0.4 * story);
    flow += dt * 2.2 * heroT;
    runT += dt * heroT;

    for (let i = 0; i < N; i++) {
      const a = i === 0 || frame.cut[i - 1] ? i : i - 1;
      const b = i === N - 1 || frame.cut[i] ? i : i + 1;
      const tx = live[b * 3] - live[a * 3];
      const ty = live[b * 3 + 1] - live[a * 3 + 1];
      const m = Math.hypot(tx, ty) || 1;
      T[i * 2] = -ty / m;
      T[i * 2 + 1] = tx / m;
      mixColour(tmpC, frame.w, i * 4, palette);
      const gl = 1 + frame.glow[i] * 0.6;
      colPt[i * 3] = tmpC.r * gl;
      colPt[i * 3 + 1] = tmpC.g * gl;
      colPt[i * 3 + 2] = tmpC.b * gl;
    }

    // a new click: the lights nearby burst outward and flare
    const lp = info.plucks.length ? info.plucks[info.plucks.length - 1] : null;
    let burst = null;
    if (lp && lp.t !== lastPluckT) {
      burst = lp;
      lastPluckT = lp.t;
    }
    const cur = stage.physics.state.cursor;
    // the released lariat: its lights break off as dust (drift 0..1)
    const spin = frame.lasso.spin;
    const lassoDust = spin < 0.999 ? smooth(0.12, 1, spin) : 0;
    // the join: the exons are joined and the lariat is let go at the same instant
    const jn = frame.pulses.join;
    const joined = info.phase > 1 && frame.cut[I3 - 1] === 1;
    if (prevJoined === false && joined && dt > 0) {
      bc = 0;
      swarmG = swarmLast;
    }
    prevJoined = joined;
    if (!joined) bc = 99;
    else if (dt > 0) bc += dt;
    const jVis = joined ? 1 : 0;
    // a ripple of light runs out along the joined exons
    const jA = bc < 1.6 ? jVis * (1 - smooth(0, 1.5, bc)) : 0;
    const weld = bc < 1.6 ? jVis * (1 - smooth(0.15, 1.5, bc)) : 0;
    const rippleAt = 2 + bc * 55;

    // the six letters: each bump on the string becomes a knot of light
    snapTo.fill(-1);
    let nb = 0;
    for (let i = 1; i < N - 1 && nb < BEADS; i++) {
      const rd = frame.rad[i];
      const site = frame.w[i * 4 + 2];
      if (rd < 1.04 || rd < frame.rad[i - 1] || rd <= frame.rad[i + 1] || site < 0.12) continue;
      beadAt[nb++] = i;
      const w = Math.min(1, (rd - 1) * 5) * Math.min(1, site * 1.5);
      for (let q = -1; q <= 1; q++) {
        snapTo[i + q] = i;
        snapW[i + q] = w;
      }
    }
    const decay = Math.exp(-dt * 2.2);
    const hov = info.hover >= 0 ? info.hoverAmt : 0;
    const flowWave = 0.35 * heroT;

    const pos = stream.pos;
    const col = stream.col;
    const alp = stream.alp;
    const siz = stream.siz;
    for (let j = 0; j < P; j++) {
      // drift a little along the thread; in the hero the lights flow along it
      let s = wrap(s0[j] + flow + 1.1 * Math.sin(t * 0.45 + tw[j]));
      const knot = snapTo[s | 0];
      const kw = knot >= 0 ? snapW[s | 0] : 0;
      if (kw > 0) s += (knot - s) * 0.92 * kw;
      along(frame, live, s);
      const i0 = at.i0;
      const rad = at.rad;
      // as a piece fades (the lariat, or the string growing in) its lights turn to dust
      let fade = rad < 1 ? 1 - rad : 0;
      if (lassoDust > 0 && i0 >= I5 && i0 < I3 && lassoDust > fade) fade = lassoDust;
      const sc = fade > 0 ? clamp01((fade - thr[j]) / 0.38) : 0;
      const scE = sc * (2 - sc);
      const ang = th[j] + t * om[j];
      const rm = rad > 0.6 ? rad : 0.6;
      const r = R * rr[j] * (rm + (0.2 - rm) * kw);
      const nx = T[i0 * 2];
      const ny = T[i0 * 2 + 1];
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      let x = at.x + nx * ca * r;
      let y = at.y + ny * ca * r;
      let z = at.z + sa * r;
      if (sc > 0) {
        const k3 = j * 3;
        const reach = 0.95 * (0.55 + rr[j]);
        x += dd[k3] * scE * reach + 0.06 * sc * Math.sin(t * 1.3 + tw[j]);
        y += dd[k3 + 1] * scE * reach + 0.06 * sc * Math.cos(t * 1.1 + tw[j]);
        z += dd[k3 + 2] * scE * reach;
      }

      // scatter from the cursor, then spring back home
      const k = j * 2;
      if (dt > 0) {
        let fx = -14 * off[k] - 3.2 * offV[k];
        let fy = -14 * off[k + 1] - 3.2 * offV[k + 1];
        if (cur) {
          const dx = x + off[k] - cur.x;
          const dy = y + off[k + 1] - cur.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 0.5) {
            const q = (1 - d2 / 0.5) * 40;
            const d = Math.sqrt(d2) || 1;
            fx += (dx / d) * q;
            fy += (dy / d) * q;
            const lit = 0.55 * (1 - d2 / 0.5);
            if (exc[j] < lit) exc[j] = lit;
          }
        }
        if (burst) {
          const ds = s - burst.i;
          if (ds > -16 && ds < 16) {
            const g = Math.exp(-(ds * ds) / 45);
            const kick = 7.5 * g * (0.4 + rr[j]);
            offV[k] += (nx * ca + ny * kq[j] * 0.7) * kick;
            offV[k + 1] += (ny * ca - nx * kq[j] * 0.7) * kick + sa * kick * 0.4;
            if (exc[j] < g) exc[j] = g;
          }
        }
        offV[k] += fx * dt;
        offV[k + 1] += fy * dt;
        off[k] += offV[k] * dt;
        off[k + 1] += offV[k + 1] * dt;
        exc[j] *= decay;
      }
      x += off[k];
      y += off[k + 1];
      pos[j * 3] = x;
      pos[j * 3 + 1] = y;
      pos[j * 3 + 2] = z;

      // brightness: twinkle, the odd glint, hover, the join ripple, breaking off as dust
      const twinkle = 0.72 + 0.28 * Math.sin(t * (1.6 + (j % 5) * 0.45) + tw[j]);
      const gl = glint(Math.sin(t * gf[j] + tw[j] * 1.7));
      let lift = gl * 1.7 + exc[j] * 1.2;
      if (hov > 0) {
        const dh = s - info.hover;
        if (dh > -18 && dh < 18) lift += hov * 0.85 * Math.exp(-(dh * dh) / 50);
      }
      if (flowWave > 0) {
        const wv = 0.5 + 0.5 * Math.sin(s * 0.085 - t * 1.4);
        lift += flowWave * wv * wv * wv * wv;
      }
      let white = j < CORE ? 0.14 : 0.03;
      if (weld > 0.002 && (i0 < I5 || i0 >= I3)) {
        const dj = i0 < I5 ? I5 - 1 - s : s - I3;
        const dr = dj - rippleAt;
        const rip = jA * Math.exp(-(dr * dr) / 40) * 0.8 + weld * Math.exp(-(dj * dj) / 10) * 0.2;
        lift += rip * 1.1;
        white += rip * 0.1;
      }
      white += exc[j] * 0.3;
      if (white > 0.7) white = 0.7;
      let a = twinkle * (1 + lift);
      if (sc > 0) {
        const left = 1 - sc;
        // a little flash as it breaks off, then it dims away
        a *= left * Math.sqrt(left) * (1 + 12 * sc * left * left);
      }
      if (kw > 0) a *= 1 - 0.65 * kw;
      alp[j] = a;
      siz[j] = 0.07 * sz[j] * sizeK * (1 + 0.45 * frame.glow[i0] + 0.45 * gl + 0.35 * exc[j]) * (1 - 0.55 * sc);
      const cr = colPt[i0 * 3];
      const cg = colPt[i0 * 3 + 1];
      const cb = colPt[i0 * 3 + 2];
      col[j * 3] = cr + (1 - cr) * white;
      col[j * 3 + 1] = cg + (1 - cg) * white;
      col[j * 3 + 2] = cb + (1 - cb) * white;
    }
    stream.flush(P);

    // ---------- comets (hero only) ----------
    let nc = 0;
    if (!reducedMotion && heroT > 0.01) {
      const ha = heroT * heroT;
      for (let k = 0; k < RUN; k++) {
        const head = rs0[k] + rsp[k] * runT;
        const dir = rsp[k] > 0 ? 1 : -1;
        for (let q = 0; q < TRAIL; q++, nc++) {
          const s = wrap(head - dir * q * 0.42);
          along(frame, live, s);
          const i0 = at.i0;
          const ang = rth[k] + rom[k] * (runT - q * 0.05);
          const r = R * rrr[k] * (at.rad > 0.6 ? at.rad : 0.6);
          const ca = Math.cos(ang);
          comets.pos[nc * 3] = at.x + T[i0 * 2] * ca * r;
          comets.pos[nc * 3 + 1] = at.y + T[i0 * 2 + 1] * ca * r;
          comets.pos[nc * 3 + 2] = at.z + Math.sin(ang) * r;
          const tail = 1 - q / TRAIL;
          const tail2 = tail * tail * Math.sqrt(tail);
          // fade in and out near the string's ends, where they wrap round
          const ends = smooth(0, 6, s) * smooth(N - 1, N - 7, s);
          comets.alp[nc] = ha * tail2 * ends * (at.rad < 1 ? at.rad : 1) * 1.7;
          comets.siz[nc] = 0.095 * cometSize * (0.35 + 0.65 * tail);
          const cr = colPt[i0 * 3];
          const cg = colPt[i0 * 3 + 1];
          const cb = colPt[i0 * 3 + 2];
          comets.col[nc * 3] = cr + (1 - cr) * 0.2;
          comets.col[nc * 3 + 1] = cg + (1 - cg) * 0.2;
          comets.col[nc * 3 + 2] = cb + (1 - cb) * 0.2;
        }
      }
    }
    comets.flush(nc);

    // ---------- the swarm (the splicing machinery) ----------
    // it gathers with the story (cl.a), and is let go in time when the exons join
    const cl = frame.pulses.cluster;
    let ns = 0;
    const letGo = bc < 1.2 ? clamp01(bc / 1.1) : 1;
    const g = joined ? swarmG * (1 - letGo) : cl.a;
    if (!joined) swarmLast = cl.a;
    if (g > 0.003) {
      const gs = joined ? swarmG : g; // the shape: as gathered as it was when let go
      const ge = gs * gs * (3 - 2 * gs);
      const out = joined ? 1 + 1.5 * letGo * (2 - letGo) : 1;
      const fade = joined ? (1 - letGo) * Math.sqrt(1 - letGo) : g * Math.sqrt(g);
      const scl = cl.r / 0.55;
      const ex = 0.9 * scl;
      const ey = 0.68 * scl;
      const ez = 0.55 * scl;
      const body = Math.round(SW * 0.14);
      for (let k = 0; k < SW; k++, ns++) {
        const ang = sph[k] + t * sw[k];
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        // far out and faint, then gathered into one ball; let go, it flies apart
        const m = sr[k] * (ssp[k] + (1 - ssp[k]) * ge) * out * (1 + 0.05 * Math.sin(t * 2.1 + sph[k]));
        const k3 = k * 3;
        swarm.pos[k3] = cl.x + (su[k3] * ca + sv[k3] * sa) * m * ex;
        swarm.pos[k3 + 1] = cl.y + (su[k3 + 1] * ca + sv[k3 + 1] * sa) * m * ey;
        swarm.pos[k3 + 2] = cl.z + (su[k3 + 2] * ca + sv[k3 + 2] * sa) * m * ez;
        if (k < body) {
          // a soft warm body that only shows once the ball has formed
          swarm.alp[k] = fade * ge * 0.07;
          swarm.siz[k] = 0.06 * ssz[k] * sizeK;
          swarm.col[k3] = C.cluster.r;
          swarm.col[k3 + 1] = C.cluster.g * 0.8;
          swarm.col[k3 + 2] = C.cluster.b * 0.7;
          continue;
        }
        const tw2 = 0.6 + 0.4 * Math.sin(t * 2.4 + sph[k] * 3);
        const gl = glint(Math.sin(t * 0.9 + sph[k] * 5));
        swarm.alp[k] = fade * (tw2 + 1.5 * gl) * 1.15;
        swarm.siz[k] = 0.075 * ssz[k] * sizeK * (1 + 0.4 * gl);
        const wv = 0.25 * (1 - sr[k]);
        swarm.col[k3] = C.cluster.r + (1 - C.cluster.r) * wv;
        swarm.col[k3 + 1] = C.cluster.g * 0.92 + (1 - C.cluster.g) * wv;
        swarm.col[k3 + 2] = C.cluster.b * 0.8 + (1 - C.cluster.b) * wv;
      }
    }
    swarm.flush(ns);

    // ---------- the join: a small sparkle and a ring of sparks ----------
    let np = 0;
    if (jVis > 0.003 && bc < 1.6) {
      for (let k = 0; k < SP; k++) {
        const u = clamp01((bc - spD[k] * 0.6) / 1.15);
        if (u <= 0 || u >= 1) continue;
        const e = 1 - u;
        const dist = spV[k] * 0.8 * (1 - e * e * e);
        const k3 = np * 3;
        sparks.pos[k3] = jn.x + Math.cos(spA[k]) * dist;
        sparks.pos[k3 + 1] = jn.y + Math.sin(spA[k]) * dist * 0.85 - 0.1 * u * u;
        sparks.pos[k3 + 2] = jn.z + spZ[k] * dist;
        const fl = 0.7 + 0.3 * Math.sin(t * 13 + k * 1.7);
        // they light up only once they have left the centre, so it never turns into a blob
        sparks.alp[np] = jVis * smooth(0.02, 0.2, u) * e * Math.sqrt(e) * fl * 2;
        sparks.siz[np] = 0.085 * spS[k] * sizeK * (1 - 0.45 * u);
        // warm gold at first, cooling to the exon colour
        sparks.col[k3] = sparkGold.r + (C.exon.r - sparkGold.r) * u;
        sparks.col[k3 + 1] = sparkGold.g + (C.exon.g - sparkGold.g) * u;
        sparks.col[k3 + 2] = sparkGold.b + (C.exon.b - sparkGold.b) * u;
        np++;
      }
      const env = smooth(0, 0.09, bc) * (1 - smooth(0.2, 0.85, bc)) * jVis;
      sparkle.visible = env > 0.003;
      sparkle.position.set(jn.x, jn.y, jn.z + 0.05);
      sparkle.scale.setScalar((0.28 + 0.4 * env) * (1 + 0.07 * Math.sin(t * 11)) * (1 + 0.3 * story));
      sparkle.material.rotation = 0.5 * bc;
      sparkle.material.opacity = env * 0.8;
    } else sparkle.visible = false;
    sparks.flush(np);

    // ---------- the six letters: one small bright bead in each knot ----------
    for (let b = 0; b < nb; b++) {
      const i = beadAt[b];
      const h = frame.rad[i] - 1;
      const gw = frame.glow[i];
      const site = Math.min(1, frame.w[i * 4 + 2] * 1.5);
      const b3 = b * 3;
      beads.pos[b3] = live[i * 3];
      beads.pos[b3 + 1] = live[i * 3 + 1];
      beads.pos[b3 + 2] = live[i * 3 + 2] + 0.02;
      const tw3 = 0.85 + 0.15 * Math.sin(t * 3 + i);
      const going = i >= I5 && i < I3 ? 1 - lassoDust : 1; // they leave with the intron
      beads.alp[b] = Math.min(1, h * 4) * site * (0.8 + 0.9 * gw) * tw3 * going;
      beads.siz[b] = (0.08 + 0.05 * h + 0.025 * gw) * sizeBase;
      const wh = 0.1 + 0.3 * gw;
      beads.col[b3] = C.site.r + (1 - C.site.r) * wh;
      beads.col[b3 + 1] = C.site.g + (1 - C.site.g) * wh;
      beads.col[b3 + 2] = C.site.b + (1 - C.site.b) * wh;
    }
    beads.flush(nb);

    // ---------- possible loops: faint lights marching along each arc ----------
    let o = 0;
    for (let e = 0; e < frame.nExtras; e++) {
      const ex = frame.extras[e];
      tmpC.setRGB(0, 0, 0);
      for (let q = 0; q < 4; q++) {
        tmpC.r += palette[q].r * ex.w[q];
        tmpC.g += palette[q].g * ex.w[q];
        tmpC.b += palette[q].b * ex.w[q];
      }
      for (let n = 0; n < ex.n; n++, o++) {
        ghosts.pos[o * 3] = ex.pts[n * 3];
        ghosts.pos[o * 3 + 1] = ex.pts[n * 3 + 1];
        ghosts.pos[o * 3 + 2] = ex.pts[n * 3 + 2];
        ghosts.col[o * 3] = tmpC.r * 1.4;
        ghosts.col[o * 3 + 1] = tmpC.g * 1.4;
        ghosts.col[o * 3 + 2] = tmpC.b * 1.4;
        const m = 0.5 + 0.5 * Math.sin(n * 0.9 - t * 3.2);
        ghosts.alp[o] = ex.alpha * (0.35 + 0.9 * m * m * m);
        ghosts.siz[o] = 0.075 * ex.width * sizeK;
      }
    }
    ghosts.flush(o);

    dust.rotation.y = t * 0.008;
  }

  return stage;
}
