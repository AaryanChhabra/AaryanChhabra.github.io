// The 3D flight (three.js, loaded only in the 3D view).
//
// One full-screen canvas behind the page. The splicing model's strand is scaled
// up (K) so the camera can travel alongside it; scrolling moves the camera along
// a spline and advances the model's progress p, so the five stages happen
// around you. Each CV panel is HTML anchored to a 3D point: every frame the
// point is projected to the screen, and the panel is moved, scaled, faded and
// (out of focus) blurred by its distance. Anchors are chosen per stop so a panel
// never sits on the strand while it can be read.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { getState, BEADS, N, SEGMENT_RANGES } from '../../../hero/model.js';
import { COLORS } from './colors.js';
import { caption } from './captions.js';

gsap.registerPlugin(ScrollTrigger);

const K = 10; // model units -> world units
const D_PANEL = 7; // camera depth of a panel when it is read (scale 1)
const D_HERO = 9;
const E2 = SEGMENT_RANGES.E2;

// Camera path, keyed by splicing progress p: [p, camera position, look target].
// World: the strand runs along x (5' on the left), loops rise in +y, the camera
// stays on the +z side, a little above, looking slightly ahead (+x).
const CAM_KEYS = [
  [0.0, [-36, 11, 36], [-2, 1.5, 0]],
  [0.125, [-21, 7, 20], [-3, 1.5, 0]], // hero: the pre-mRNA from its 5' end, receding into the fog
  [0.145, [-20.5, 6.5, 18], [-4, 1.4, 0]],
  [0.2, [-21, 6, 16.5], [-5, 1.3, 0]], // closing in on the first intron
  [0.3, [-16, 5.2, 12.5], [-4.5, 1.3, 0]],
  [0.4, [-12.5, 4.7, 10.5], [-3.2, 1.3, 0]], // the loop closes beside you
  [0.5, [-9.5, 4.5, 9.8], [-2.2, 1.3, 0]],
  [0.6, [-7, 4.8, 11.5], [-0.8, 1.3, 0]],
  [0.7, [-1.5, 5.2, 12], [0.4, 1.5, 0]], // ligation: the lariat is let go and drifts off behind you
  [0.8, [2.5, 5, 12], [0.6, 1.1, 0]],
  [0.9, [2, 5.2, 12.5], [1, 0.9, 0]], // the finished mRNA, close enough to click
  [0.965, [1.5, 5.5, 13], [1.4, 0.8, 0]],
  [1.0, [4, 15, 10], [8, 13, -20]], // rise into the fog
];
// Fog density along the path (thin at the start so the far strand shows, thick at the end).
const FOG_KEYS = [
  [0, 0.017],
  [0.1, 0.019],
  [0.2, 0.026],
  [0.9, 0.028],
  [0.965, 0.03],
  [1, 0.085],
];

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const lerpKeys = (keys, p) => {
  if (p <= keys[0][0]) return keys[0][1];
  for (let k = 0; k < keys.length - 1; k++) {
    const [a, va] = keys[k];
    const [b, vb] = keys[k + 1];
    if (p <= b) return va + (vb - va) * ((p - a) / (b - a));
  }
  return keys[keys.length - 1][1];
};

export function startFlight({ stations, heroEl, flightEl, yearsEl, readoutEl, tagsEl, reduced, light }) {
  const root = document.documentElement;
  const n = stations.length;
  const P = stations.map((s) => s.p);

  // --- renderer, scene ---------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: !light, powerPreference: 'high-performance' });
  const canvas = renderer.domElement;
  canvas.className = 'scene';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  const fogColor = new THREE.Color(COLORS.fog);
  renderer.setClearColor(fogColor, 1);
  const scene = new THREE.Scene();
  scene.background = fogColor;
  scene.fog = new THREE.FogExp2(fogColor, 0.02);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 400);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envMap = pmrem.fromScene(room, 0.04).texture;
  scene.environment = envMap;
  scene.environmentIntensity = 0.55;
  scene.add(new THREE.HemisphereLight(0xffffff, 0xa9bfc4, 1.3));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(-6, 12, 10);
  scene.add(sun);

  // Fade each instance into the fog (per-instance "aFade", 0 = gone).
  function addFade(mat) {
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aFade;\nvarying float vFade;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = aFade;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vFade;')
        .replace('#include <fog_fragment>', '#include <fog_fragment>\n#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 1.0 - vFade);\n#endif');
    };
    return mat;
  }
  function instanced(geo, mat, count) {
    const fade = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
    fade.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aFade', fade);
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.setColorAt(0, new THREE.Color());
    scene.add(mesh);
    return { mesh, fade };
  }

  const seg = light ? [14, 10] : [24, 16];
  // Nucleotides: glossy beads (exons amber and larger, introns slate and smaller)
  const beads = instanced(
    new THREE.SphereGeometry(1, ...seg),
    addFade(new THREE.MeshPhysicalMaterial({ roughness: 0.3, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.12 })),
    N,
  );
  // Bonds: thin open cylinders between bonded nucleotides
  const MAX_BONDS = N + 8;
  const bonds = instanced(new THREE.CylinderGeometry(1, 1, 1, light ? 8 : 12, 1, true), addFade(new THREE.MeshStandardMaterial({ roughness: 0.4 })), MAX_BONDS);
  // Spliceosome: one cluster of soft plum spheres per splicing event
  const SWARM = light ? 70 : 130;
  const cluster = instanced(new THREE.SphereGeometry(1, light ? 10 : 14, light ? 8 : 10), addFade(new THREE.MeshStandardMaterial({ roughness: 0.65 })), SWARM * 2);

  const C = {
    exon: new THREE.Color(COLORS.exon),
    exonHot: new THREE.Color('#F6C57A'),
    intron: new THREE.Color(COLORS.intron),
    splice: new THREE.Color(COLORS.splice),
    seam: new THREE.Color(COLORS.ink), // exon-exon junction: a thin dark seam, so the exons stay countable
  };
  for (let k = 0; k < SWARM * 2; k++) cluster.mesh.setColorAt(k, C.splice);
  // Per-point randoms for the cluster (fixed, so the swarm is stable)
  const rnd = (i, s) => {
    const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const swarm = Array.from({ length: SWARM }, (_, k) => ({
    u: rnd(k, 1) * 2 - 1,
    th: rnd(k, 2) * Math.PI * 2,
    spin: (rnd(k, 3) - 0.5) * 0.5,
    rr: Math.cbrt(rnd(k, 4)) * 0.95,
    size: 0.035 + rnd(k, 5) * 0.06,
  }));

  // Dust in the fog: fine motes plus a few big out-of-focus discs (bokeh).
  function dotTexture(soft) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(soft ? 0.2 : 0.55, 'rgba(255,255,255,0.9)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  function makeMotes(count, size, opacity, soft, seed) {
    const pos = new Float32Array(count * 3);
    for (let k = 0; k < count; k++) {
      pos[k * 3] = -40 + rnd(k, seed) * 75;
      pos[k * 3 + 1] = -8 + rnd(k, seed + 1) * 34;
      pos[k * 3 + 2] = -25 + rnd(k, seed + 2) * 80;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const tex = dotTexture(soft);
    const mat = new THREE.PointsMaterial({ color: COLORS.mote, size, map: tex, transparent: true, opacity, depthWrite: false, sizeAttenuation: true });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    scene.add(pts);
    return { pts, geo, mat, tex };
  }
  const dust = makeMotes(light ? 350 : 900, 0.11, 0.7, false, 11);
  const bokeh = makeMotes(light ? 25 : 60, 1.6, 0.13, true, 21);

  // --- camera path -----------------------------------------------------------
  const camCurve = new THREE.CatmullRomCurve3(CAM_KEYS.map((k) => new THREE.Vector3(...k[1])), false, 'centripetal');
  const lookCurve = new THREE.CatmullRomCurve3(CAM_KEYS.map((k) => new THREE.Vector3(...k[2])), false, 'centripetal');
  function keyParam(p) {
    const m = CAM_KEYS.length - 1;
    for (let k = 0; k < m; k++) {
      const a = CAM_KEYS[k][0];
      const b = CAM_KEYS[k + 1][0];
      if (p <= b || k === m - 1) return (k + clamp((p - a) / (b - a), 0, 1)) / m;
    }
    return 1;
  }
  // Scroll position t (0..n-1, one unit per stop) -> splicing progress.
  const pAt = (x) => {
    x = clamp(x, 0, n - 1);
    const i = Math.min(n - 2, Math.floor(x));
    return P[i] + (P[i + 1] - P[i]) * (x - i);
  };
  // The camera slows down (never stops) at each stop, so a panel holds still to be read.
  const dwell = (t) => {
    const i = Math.floor(t);
    const f = t - i;
    return i + f - (Math.sin(2 * Math.PI * f) / (2 * Math.PI)) * 0.85;
  };

  let W = 1;
  let H = 1;
  let portrait = false;
  let distScale = 1;
  const camPos = new THREE.Vector3();
  const look = new THREE.Vector3();
  // zoom: 0..1, pull back while the (larger) skipping lariat forms; env: 0..1, pull back during a replay
  function placeCamera(pc, time = 0, zoom = 0, env = 0) {
    const kp = keyParam(pc);
    camCurve.getPoint(kp, camPos);
    lookCurve.getPoint(kp, look);
    const back = (1 + 0.7 * zoom * smooth(0.12, 0.2, pc) * (1 - smooth(0.72, 0.82, pc))) * (1 + 0.7 * env);
    camera.position.copy(look).addScaledVector(camPos.sub(look), distScale * back);
    if (time) {
      camera.position.x += Math.sin(time * 0.21) * 0.08;
      camera.position.y += Math.sin(time * 0.17) * 0.06;
    }
    camera.lookAt(look);
    camera.updateMatrixWorld();
    scene.fog.density = lerpKeys(FOG_KEYS, pc) / distScale;
  }

  // --- panels anchored in space ----------------------------------------------
  const anchors = stations.map(() => new THREE.Vector3());
  const sizes = stations.map(() => ({ w: 0, h: 0 }));
  const v = new THREE.Vector3();
  const fwd = new THREE.Vector3();

  function worldAt(sx, sy, depth, out) {
    v.set((sx / W) * 2 - 1, -(sy / H) * 2 + 1, 0.5).unproject(camera);
    const dir = v.sub(camera.position).normalize();
    camera.getWorldDirection(fwd);
    return out.copy(camera.position).addScaledVector(dir, depth / dir.dot(fwd));
  }
  const v2 = new THREE.Vector3();
  function toScreen(x, y, z, out) {
    v.set(x, y, z);
    const depth = -v2.copy(v).applyMatrix4(camera.matrixWorldInverse).z;
    v.project(camera);
    out.x = ((v.x + 1) / 2) * W;
    out.y = ((1 - v.y) / 2) * H;
    out.depth = depth;
    return out;
  }
  const scr = { x: 0, y: 0, depth: 0 };

  // How much of the strand would sit under a panel placed at `anchor`, over the
  // time the panel is readable (lower is better).
  function overlapScore(i, anchor, size, depthRef) {
    let score = 0;
    for (const ds of [-0.3, -0.15, 0, 0.15, 0.3]) {
      const t = i + ds;
      placeCamera(pAt(dwell(t)), 0, skip ? 1 : 0);
      toScreen(anchor.x, anchor.y, anchor.z, scr);
      const s = clamp(depthRef / scr.depth, 0.45, 1.8);
      const pad = 22;
      const x0 = scr.x - (size.w * s) / 2 - pad;
      const x1 = scr.x + (size.w * s) / 2 + pad;
      const y0 = scr.y - (size.h * s) / 2 - pad;
      const y1 = scr.y + (size.h * s) / 2 + pad;
      const st = getState(pAt(t), { skip, time: 0 });
      const q = { x: 0, y: 0, depth: 0 };
      for (let b = 0; b < N; b++) {
        if (st.alpha[b] < 0.15) continue;
        toScreen(st.positions[b * 3] * K, st.positions[b * 3 + 1] * K, st.positions[b * 3 + 2] * K, q);
        if (q.x > x0 && q.x < x1 && q.y > y0 && q.y < y1) score += 1;
      }
      for (const bl of st.blobs) {
        toScreen(bl.x * K, bl.y * K, bl.z * K, q);
        const r = (bl.r * K * camera.projectionMatrix.elements[5] * H) / 2 / q.depth;
        const cx = clamp(q.x, x0, x1);
        const cy = clamp(q.y, y0, y1);
        if (Math.hypot(cx - q.x, cy - q.y) < r) score += 25;
      }
      for (const l of st.labels) {
        toScreen(l.x * K, l.y * K, (l.z ?? 0) * K, q);
        if (q.x > x0 - 30 && q.x < x1 + 30 && q.y > y0 && q.y < y1) score += 5;
      }
    }
    return score;
  }

  function layoutPanels() {
    const topBar = 72;
    stations.forEach((st, i) => {
      if (!st.el) return;
      const el = st.el;
      const size = { w: el.offsetWidth, h: el.offsetHeight };
      sizes[i] = size;
      const isHero = st.id === 'hero';
      const depth = isHero ? D_HERO : D_PANEL;
      let candidates;
      if (isHero) candidates = portrait ? [{ x: 20, y: topBar + 24 }] : [{ x: Math.max(28, W * 0.06), y: Math.max(topBar + 20, H * 0.15) }];
      else if (portrait) candidates = [{ x: (W - size.w) / 2, y: topBar + 8 }];
      else {
        const y = Math.max(topBar + 8, Math.min(H * 0.33 - size.h / 2, H * 0.58 - size.h));
        candidates = [
          { x: Math.min(W * 0.55, W - 28 - size.w), y },
          { x: Math.max(28, W * 0.06), y },
          { x: (W - size.w) / 2, y },
        ];
      }
      let best = null;
      for (const c of candidates) {
        placeCamera(pAt(i), 0, skip ? 1 : 0);
        const a = worldAt(c.x + size.w / 2, c.y + size.h / 2, depth, new THREE.Vector3());
        const score = candidates.length > 1 ? overlapScore(i, a, size, depth) : 0;
        if (!best || score < best.score - 2) best = { a, score };
      }
      anchors[i].copy(best.a);
    });
  }

  // --- labels on the strand (exon, intron, splice site, branch point, lariat) ---
  const tagPool = new Map();
  function tag(key) {
    let el = tagPool.get(key);
    if (!el) {
      el = document.createElement('span');
      el.className = 'tag';
      tagsEl.append(el);
      tagPool.set(key, el);
    }
    return el;
  }

  // --- readout (stage, caption, skip button) -----------------------------------
  const stepEls = [...readoutEl.querySelectorAll('.readout-steps li')];
  const nameEl = readoutEl.querySelector('.readout-name');
  const capEl = readoutEl.querySelector('.readout-caption');
  const skipBtn = readoutEl.querySelector('.readout-skip');
  let shownStage = '';
  function updateReadout(state) {
    const key = `${state.stage.id}|${skip}`;
    if (key === shownStage) return;
    shownStage = key;
    const s = state.stage;
    stepEls.forEach((li, k) => {
      li.classList.toggle('is-done', k < s.id - 1);
      li.classList.toggle('is-now', k === s.id - 1);
    });
    nameEl.innerHTML = `<span class="readout-n">${s.id}/5</span> ${s.name}`;
    capEl.textContent = caption(s.id, skip);
    skipBtn.hidden = s.id !== 5 && !skip; // once skipped, it can be undone from any stage
    skipBtn.textContent = skip ? 'Include the middle exon' : 'Skip the middle exon';
  }

  // --- skipping ---------------------------------------------------------------
  let skip = false;
  let replayFrom = -1; // when skip changes, the splicing replays (not under reduced motion)
  let replayEnv = 0; // 0..1 while replaying: the camera pulls back and the panels step aside
  let skipZoom = 0;
  const REPLAY = 4.2;
  function toggleSkip() {
    skip = !skip;
    shownStage = '';
    if (reduced) {
      skipZoom = skip ? 1 : 0;
      layoutPanels();
    } else replayFrom = performance.now() / 1000;
    request();
  }
  skipBtn.addEventListener('click', toggleSkip);

  // Pointer: hovering the middle exon (when clickable) highlights it; click skips.
  let pointer = null;
  let hoverE2 = false;
  const onMove = (e) => {
    pointer = { x: e.clientX, y: e.clientY };
    if (reduced) request();
  };
  const onClick = (e) => {
    if (!hoverE2 || e.target.closest('a, button, .panel.is-live')) return;
    toggleSkip();
  };
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('click', onClick);

  // --- year scrubber ---------------------------------------------------------
  const yearBtns = [...yearsEl.querySelectorAll('[data-year]')];
  const bead = yearsEl.querySelector('.years-bead');
  let yearPos = new Map();
  function measureYears() {
    const box = yearsEl.getBoundingClientRect();
    yearPos = new Map(yearBtns.map((b) => {
      const r = b.getBoundingClientRect();
      return [b.dataset.year, { x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top, w: r.width, h: r.height }];
    }));
  }
  const firstYear = yearBtns[0]?.dataset.year;
  const stationYearPos = (i) => {
    const y = stations[i].year ?? firstYear;
    const pos = yearPos.get(y) ?? { x: 0, y: 0 };
    return stations[i].year ? pos : { x: pos.x - 18, y: pos.y };
  };
  let shownYear = undefined;
  function updateYears(t) {
    const i = Math.min(n - 2, Math.floor(t));
    const f = t - i;
    const a = stationYearPos(i);
    const b = stationYearPos(i + 1);
    const vertical = yearsEl.classList.contains('is-vertical');
    bead.style.transform = vertical ? `translate(0, ${(a.y + (b.y - a.y) * f).toFixed(1)}px)` : `translate(${(a.x + (b.x - a.x) * f).toFixed(1)}px, 0)`;
    const cur = stations[Math.round(t)]?.year ?? null;
    if (cur !== shownYear) {
      shownYear = cur;
      yearBtns.forEach((btn) => (btn.dataset.year === cur ? btn.setAttribute('aria-current', 'true') : btn.removeAttribute('aria-current')));
    }
  }
  const onYear = (e) => {
    const b = e.target.closest('[data-year]');
    if (!b) return;
    const i = stations.findIndex((s) => s.year === b.dataset.year);
    if (i >= 0) flyTo(i);
  };
  yearsEl.addEventListener('click', onYear);

  // --- scrolling ---------------------------------------------------------------
  let tTarget = 0;
  let tNow = 0;
  let lenis = null;
  let lenisRaf = null;
  if (!reduced) {
    lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9 });
    lenis.on('scroll', ScrollTrigger.update);
    lenisRaf = (time) => lenis.raf(time * 1000);
    gsap.ticker.add(lenisRaf);
    gsap.ticker.lagSmoothing(0);
  }
  const trigger = ScrollTrigger.create({
    trigger: flightEl,
    start: 'top top',
    // the photography section starts rising into view during the last stop
    end: () => `+=${Math.max(1, flightEl.offsetHeight - window.innerHeight * 0.45)}`,
    invalidateOnRefresh: true,
    onUpdate: (self) => {
      tTarget = self.progress * (n - 1);
      request();
    },
  });
  function flyTo(i) {
    const y = trigger.start + (i / (n - 1)) * (trigger.end - trigger.start) + 2;
    if (lenis) lenis.scrollTo(y, { duration: clamp(0.9 + Math.abs(i - tNow) * 0.22, 1, 3.2), easing: (x) => 1 - Math.pow(1 - x, 3) });
    else window.scrollTo(0, y);
  }
  // Keyboard: focusing a link inside a panel flies to that panel.
  const onFocus = (e) => {
    const panel = e.target.closest('[data-station]');
    if (!panel) return;
    const i = Number(panel.dataset.station);
    if (Math.abs(i - tTarget) > 0.2) flyTo(i);
  };
  flightEl.addEventListener('focusin', onFocus);

  // --- per-frame update --------------------------------------------------------
  const m4 = new THREE.Matrix4();
  const q4 = new THREE.Quaternion();
  const s3 = new THREE.Vector3();
  const p3 = new THREE.Vector3();
  const a3 = new THREE.Vector3();
  const b3 = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const tmpC = new THREE.Color();
  const t0 = performance.now() / 1000;
  const INTRO = 3.2; // seconds for the strand to drift in on load

  function drawStrand(state, time) {
    const { positions: Pz, alpha, bonds: bl } = state;
    // a slow glow on the middle exon while it can be clicked
    const invite = state.clickable && !reduced ? 0.35 * (0.5 + 0.5 * Math.sin(time * 2.4)) : 0;
    const tint = new Set();
    for (const b of bl) if (b[3] === 'branch') tint.add(b[0]).add(b[1]);
    for (let i = 0; i < N; i++) {
      const a = alpha[i];
      if (a < 0.01) {
        beads.mesh.setMatrixAt(i, zero);
        beads.fade.array[i] = 0;
        continue;
      }
      const ex = BEADS[i].kind === 'exon';
      const r = (ex ? 0.1 : 0.062) * (0.5 + 0.5 * a);
      p3.set(Pz[i * 3] * K, Pz[i * 3 + 1] * K, Pz[i * 3 + 2] * K);
      m4.makeScale(r, r, r).setPosition(p3);
      beads.mesh.setMatrixAt(i, m4);
      beads.fade.array[i] = a;
      const hot = hoverE2 && i >= E2.start && i <= E2.end;
      if (tint.has(i)) tmpC.copy(C.splice);
      else if (!ex) tmpC.copy(C.intron);
      else if (hot) tmpC.copy(C.exonHot);
      else if (invite && i >= E2.start && i <= E2.end) tmpC.copy(C.exon).lerp(C.exonHot, invite);
      else tmpC.copy(C.exon);
      beads.mesh.setColorAt(i, tmpC);
    }
    let nb = 0;
    for (const [i, j, a, kind] of bl) {
      if (nb >= MAX_BONDS) break;
      a3.set(Pz[i * 3] * K, Pz[i * 3 + 1] * K, Pz[i * 3 + 2] * K);
      b3.set(Pz[j * 3] * K, Pz[j * 3 + 1] * K, Pz[j * 3 + 2] * K);
      const len = a3.distanceTo(b3);
      if (len < 1e-4) continue;
      const ex = BEADS[i].kind === 'exon' && BEADS[j].kind === 'exon';
      const r = kind === 'branch' ? 0.034 : kind === 'junction' ? 0.062 : ex ? 0.05 : 0.026;
      p3.copy(a3).add(b3).multiplyScalar(0.5);
      q4.setFromUnitVectors(UP, b3.sub(a3).normalize());
      m4.compose(p3, q4, s3.set(r, len, r));
      bonds.mesh.setMatrixAt(nb, m4);
      bonds.mesh.setColorAt(nb, kind === 'branch' ? C.splice : kind === 'junction' ? C.seam : ex ? C.exon : C.intron);
      bonds.fade.array[nb] = a;
      nb++;
    }
    bonds.mesh.count = nb;
    // Spliceosome clusters
    let nc = 0;
    for (const b of state.blobs) {
      const R = b.r * K;
      for (const s of swarm) {
        const th = s.th + time * s.spin;
        const sq = Math.sqrt(1 - s.u * s.u);
        p3.set(b.x * K + s.rr * R * sq * Math.cos(th), b.y * K + s.rr * R * sq * Math.sin(th), b.z * K + s.rr * R * s.u);
        const r = s.size * (0.4 + 0.6 * b.a);
        m4.makeScale(r, r, r).setPosition(p3);
        cluster.mesh.setMatrixAt(nc, m4);
        cluster.fade.array[nc] = b.a * 0.85;
        nc++;
      }
    }
    cluster.mesh.count = nc;
    for (const o of [beads, bonds, cluster]) {
      o.mesh.instanceMatrix.needsUpdate = true;
      if (o.mesh.instanceColor) o.mesh.instanceColor.needsUpdate = true;
      o.fade.needsUpdate = true;
    }
  }

  function drawTags(state) {
    const seen = new Set();
    const placed = [];
    const put = (key, text, x, y, z, a, cls = '') => {
      toScreen(x * K, y * K, z * K, scr);
      if (scr.depth < 0.5) return;
      // nudge a label down if it would overlap one already placed
      const half = text.length * 3.4 + 4;
      for (let k = 0; k < 3 && placed.some((b) => Math.abs(b.x - scr.x) < b.half + half && Math.abs(b.y - scr.y) < 15); k++) scr.y += 15;
      if (a > 0.05) placed.push({ x: scr.x, y: scr.y, half });
      const el = tag(key);
      el.textContent = text;
      el.className = `tag ${cls}`;
      el.style.transform = `translate(${scr.x.toFixed(1)}px, ${scr.y.toFixed(1)}px) translate(-50%, -50%)`;
      el.style.opacity = a.toFixed(3);
      seen.add(key);
    };
    for (const l of state.labels) put(l.key, l.text, l.x, l.y, l.z ?? 0, Math.min(1, l.a * 1.2));
    if (state.clickable) {
      const m = Math.round((E2.start + E2.end) / 2);
      const Pz = state.positions;
      const a = smooth(0.8, 0.84, state.p);
      put('e2', 'exon', Pz[m * 3], Pz[m * 3 + 1] - 0.07, Pz[m * 3 + 2], a);
      put('e2hint', 'click to skip it', Pz[m * 3], Pz[m * 3 + 1] - 0.115, Pz[m * 3 + 2], a * (hoverE2 ? 1 : 0.85), 'tag--hint');
    }
    for (const [key, el] of tagPool) if (!seen.has(key)) el.style.opacity = '0';
  }

  function drawPanels(t, density) {
    stations.forEach((st, i) => {
      const el = st.el;
      if (!el) return;
      const d = t - i;
      let o = st.id === 'hero' ? 1 - smooth(0.1, 0.5, d) : smooth(-0.55, -0.22, d) * (1 - smooth(0.22, 0.5, d));
      o *= 1 - replayEnv;
      if (o > 0.001) {
        toScreen(anchors[i].x, anchors[i].y, anchors[i].z, scr);
        if (scr.depth < 0.6) o = 0;
      }
      if (o <= 0.001) {
        if (el.style.opacity !== '0') {
          el.style.opacity = '0';
          el.classList.remove('is-live');
        }
        return;
      }
      const ref = st.id === 'hero' ? D_HERO : D_PANEL;
      let s = clamp(ref / scr.depth, 0.45, 1.8);
      if (Math.abs(s - 1) < 0.012) s = 1;
      const focus = 1 - smooth(0.05, 0.42, Math.abs(d));
      o *= Math.exp(-((density * scr.depth) ** 2)); // panels sit in the same fog
      const { w, h } = sizes[i];
      el.style.transform = `translate3d(${Math.round(scr.x - w / 2)}px, ${Math.round(scr.y - h / 2)}px, 0) scale(${s.toFixed(3)})`;
      el.style.opacity = o.toFixed(3);
      const blur = reduced ? 0 : (1 - focus) * 4;
      el.style.filter = blur > 0.25 ? `blur(${blur.toFixed(1)}px)` : '';
      el.style.setProperty('--focus', focus.toFixed(3));
      el.classList.toggle('is-live', o > 0.6);
    });
  }

  let lastTime = performance.now() / 1000;
  function frame() {
    if (paused) return;
    const now = performance.now() / 1000;
    const dt = Math.min(0.1, now - lastTime);
    lastTime = now;
    tNow = reduced ? tTarget : tNow + (tTarget - tNow) * (1 - Math.exp(-dt * 6));
    if (Math.abs(tTarget - tNow) < 1e-4) tNow = tTarget;
    const time = reduced ? 0 : now - t0;

    // splicing progress: scroll, plus the drift-in on load and the replay after a skip toggle
    let p = pAt(tNow);
    if (!reduced) p = Math.max(0, p - P[0] * (1 - smooth(0, 1, time / INTRO)));
    replayEnv = 0;
    if (replayFrom >= 0) {
      const e = now - replayFrom;
      replayEnv = smooth(0, 0.6, e) * (1 - smooth(REPLAY, REPLAY + 1, e));
      if (e < REPLAY) p = Math.min(p, 0.16 + (p - 0.16) * smooth(0, 1, e / REPLAY));
      if (e > REPLAY + 1) {
        replayFrom = -1;
        replayEnv = 0;
        layoutPanels(); // the panels come back placed for the new splicing pattern
      }
    }
    if (!reduced) skipZoom += ((skip ? 1 : 0) - skipZoom) * (1 - Math.exp(-dt * 1.5));
    placeCamera(pAt(dwell(tNow)), time, skipZoom, replayEnv);
    const state = getState(p, { skip, time });

    // hover test on the middle exon (screen space, forgiving)
    hoverE2 = false;
    if (state.clickable && pointer) {
      for (let i = E2.start; i <= E2.end; i++) {
        toScreen(state.positions[i * 3] * K, state.positions[i * 3 + 1] * K, state.positions[i * 3 + 2] * K, scr);
        if (Math.hypot(scr.x - pointer.x, scr.y - pointer.y) < 20) hoverE2 = true;
      }
    }
    document.body.style.cursor = hoverE2 ? 'pointer' : '';

    drawStrand(state, time);
    if (!reduced) {
      dust.pts.position.set(Math.sin(time * 0.05) * 0.6, Math.sin(time * 0.07) * 0.8, 0);
      bokeh.pts.position.set(Math.cos(time * 0.04) * 0.9, Math.sin(time * 0.05 + 1) * 0.9, 0);
    }
    renderer.render(scene, camera);
    drawTags(state);
    drawPanels(tNow, scene.fog.density);
    updateReadout(state);
    updateYears(tNow);
    root.classList.toggle('past-hero', tNow > 0.45);
    root.classList.toggle('near-end', tNow > n - 1.55);

    if (reduced && Math.abs(tTarget - tNow) > 1e-4) request();
  }

  // Rendering: every tick normally; on demand under reduced motion.
  let paused = false;
  let rafId = 0;
  function request() {
    if (!reduced || rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      frame();
    });
  }
  if (!reduced) gsap.ticker.add(frame);

  const io = new IntersectionObserver(([e]) => {
    const off = !e.isIntersecting;
    root.classList.toggle('flight-off', off);
    setPaused(off || document.hidden);
  });
  io.observe(flightEl);
  const onVis = () => setPaused(document.hidden || root.classList.contains('flight-off'));
  document.addEventListener('visibilitychange', onVis);
  function setPaused(v) {
    if (v === paused) return;
    paused = v;
    lastTime = performance.now() / 1000;
    if (!paused) request();
  }

  // --- sizing ----------------------------------------------------------------
  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    portrait = W / H < 0.9;
    const dpr = Math.min(window.devicePixelRatio || 1, light ? 1.5 : 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    camera.fov = portrait ? 54 : 48;
    distScale = portrait ? clamp(1.25 / (W / H), 1, 2.4) : 1;
    // Lens shift: the strand sits low in the frame, the panels above it.
    camera.setViewOffset(W, H, 0, -(portrait ? 0.07 : 0.1) * H, W, H);
    camera.updateProjectionMatrix();
    yearsEl.classList.toggle('is-vertical', W < 980);
    measureYears();
    layoutPanels();
    request();
    if (!reduced) frame();
  }
  const onResize = () => resize();
  window.addEventListener('resize', onResize);
  resize();
  document.fonts?.ready.then(() => {
    if (!destroyed) resize();
  });
  frame();

  let destroyed = false;
  return {
    flyTo,
    destroy() {
      destroyed = true;
      paused = true;
      gsap.ticker.remove(frame);
      if (lenisRaf) gsap.ticker.remove(lenisRaf);
      lenis?.destroy();
      trigger.kill();
      cancelAnimationFrame(rafId);
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('click', onClick);
      yearsEl.removeEventListener('click', onYear);
      flightEl.removeEventListener('focusin', onFocus);
      skipBtn.removeEventListener('click', toggleSkip);
      document.body.style.cursor = '';
      root.classList.remove('flight-off', 'past-hero', 'near-end');
      for (const st of stations) {
        if (!st.el) continue;
        st.el.style.transform = st.el.style.opacity = st.el.style.filter = '';
        st.el.style.removeProperty('--focus');
        st.el.classList.remove('is-live');
      }
      tagsEl.replaceChildren();
      for (const o of [beads, bonds, cluster]) {
        o.mesh.geometry.dispose();
        o.mesh.material.dispose();
        o.mesh.dispose();
      }
      for (const o of [dust, bokeh]) {
        o.geo.dispose();
        o.mat.dispose();
        o.tex.dispose();
      }
      envMap.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
