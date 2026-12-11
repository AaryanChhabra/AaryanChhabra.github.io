// Mock L: "Ribbon". The string is a satin ribbon, a different shade on each
// side. The cursor is wind: sweeping across it twists the ribbon and sets it
// fluttering, then it slowly settles. A click sends one full spin running
// along it both ways. When the intron is cut, the ends are clean scissor cuts;
// when the exons join, a zigzag stitch is sewn across the seam; the cut-out
// loop flutters away and fades. In the last step each six-letter group is six
// small stitched (quilted) bands of the site colour.
import * as THREE from 'three';
import { createStringStage } from '../../strings/stage.js';
import { N, EX_N, MAX_EXTRAS, INTRON } from '../../strings/story.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const sm = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const TAU = Math.PI * 2;
const ATTRS = ['position', 'normal', 'aTan', 'aW', 'aAlpha', 'aQ', 'aVG'];

// ---------------------------------------------------------------- satin shader
const ribbonVert = /* glsl */ `
  attribute vec3 aTan;
  attribute vec4 aW;     // exon, intron, site, quiet
  attribute float aAlpha;
  attribute vec4 aQ;     // quilt band coordinate, quilt mask, join coordinate, join mask
  attribute vec2 aVG;    // across (-1..1), glow
  varying vec3 vN;
  varying vec3 vT;
  varying vec3 vView;
  varying vec4 vW;
  varying float vAlpha;
  varying vec4 vQ;
  varying vec2 vVG;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vView = -mv.xyz;
    vN = normalMatrix * normal;
    vT = mat3(modelViewMatrix) * aTan;
    vW = aW;
    vAlpha = aAlpha;
    vQ = aQ;
    vVG = aVG;
    gl_Position = projectionMatrix * mv;
  }`;

const ribbonFrag = /* glsl */ `
  uniform vec3 uThread;
  uniform float uSew;     // how far across the join the zigzag stitch is sewn (0..1)
  uniform vec3 uExon;
  uniform vec3 uIntron;
  uniform vec3 uSite;
  uniform vec3 uQuiet;
  varying vec3 vN;
  varying vec3 vT;
  varying vec3 vView;
  varying vec4 vW;
  varying float vAlpha;
  varying vec4 vQ;
  varying vec2 vVG;

  float lineAA(float d, float halfW, float fw) {
    return 1.0 - smoothstep(halfW, halfW + fw * 1.2, d);
  }

  void main() {
    vec3 V = normalize(vView);
    vec3 N = normalize(vN);
    bool front = gl_FrontFacing;
    if (!front) N = -N;
    vec3 T = normalize(vT - N * dot(vT, N));
    float across = vVG.x;
    float glow = vVG.y;

    // colours change crisply where two pieces meet (no pale blend between them),
    // but still fade smoothly when the story recolours a whole stretch
    vec4 w = vW;
    vec4 fw = fwidth(w);
    vec4 hard = smoothstep(0.5 - fw, 0.5 + fw, w);
    float hs = hard.x + hard.y + hard.z + hard.w;
    float k = clamp(max(max(fw.x, fw.y), max(fw.z, fw.w)) * 6.0, 0.0, 1.0) * step(0.5, hs);
    w = mix(w, hard / max(hs, 1e-3), k);
    w /= max(w.x + w.y + w.z + w.w, 1e-3);
    vec3 base = uExon * w.x + uIntron * w.y + uSite * w.z + uQuiet * w.w;
    // two-faced satin: the back is a deeper, richer shade of the same colour
    if (!front) base = pow(base, vec3(1.6)) * vec3(0.92, 0.95, 1.0);

    // quilting: six small padded bands, each one letter
    float b = vQ.x;
    float qm = vQ.y * step(0.0, b) * step(b, 6.0);
    float f = fract(b);
    float fwB = fwidth(b);
    float pillow = sin(3.14159 * f);
    N = normalize(N - T * cos(3.14159 * f) * 0.7 * qm);
    base *= 1.0 - qm * 0.2 * (1.0 - pillow);

    // light: a warm key from the upper left, a cool fill from below right
    vec3 L = normalize(vec3(-0.45, 0.75, 0.62));
    vec3 L2 = normalize(vec3(0.7, -0.45, 0.5));
    vec3 H = normalize(L + V);
    vec3 B = cross(N, T);
    float NL = dot(N, L);
    float NV = clamp(dot(N, V), 0.0, 1.0);
    float diff = clamp(NL * 0.55 + 0.45, 0.0, 1.0);
    float fill = clamp(dot(N, L2) * 0.5 + 0.5, 0.0, 1.0);
    vec3 col = base * (0.2 + 0.95 * diff * vec3(1.0, 0.97, 0.92) + 0.28 * fill * vec3(0.78, 0.86, 1.0));

    // satin sheen: a soft highlight that streams along the threads
    float hT = dot(H, T);
    float hB = dot(H, B);
    float hN = max(dot(H, N), 0.08);
    float ward = exp(-((hT * hT) / 0.09 + (hB * hB) / 0.022) / (hN * hN));
    col += ward * mix(vec3(1.0, 0.98, 0.95), base, 0.3) * 0.85 * step(0.0, NL + 0.2);
    // the second, broader sheen tinted by the colour, and the glow at glancing angles
    float wide = exp(-((hT * hT) / 0.5 + (hB * hB) / 0.08) / (hN * hN));
    col += wide * base * 0.28;
    float rim = pow(1.0 - NV, 2.6);
    col += rim * mix(base, vec3(1.0), 0.45) * 0.55;
    // a soft studio light reflected from above
    vec3 R = reflect(-V, N);
    col += smoothstep(0.2, 0.85, R.y) * mix(vec3(1.0), base, 0.5) * 0.07;

    // woven edges: a faint lighter line just inside each edge
    float ae = abs(across);
    col *= 1.0 + 0.1 * smoothstep(0.78, 0.84, ae) * (1.0 - smoothstep(0.88, 0.93, ae));

    // glow (story highlights and hover)
    col += base * glow * 0.55 + vec3(glow * 0.05);

    // quilt seams: a pressed line between letters, stitched at both ends of the group
    float seam = lineAA(min(f, 1.0 - f), 0.04, fwB) * qm;
    col = mix(col, col * 0.55, seam);
    float outer = step(b, 0.5) + step(5.5, b);
    float dash = step(0.45, fract(across * 2.5 + 0.2));
    col = mix(col, uThread * (0.55 + 0.45 * diff), seam * outer * dash);

    // the join: a zigzag stitch across the seam where the exons meet
    float j = vQ.z;
    float jm = vQ.w;
    if (jm > 0.01 && uSew > 0.0) {
      float zz = abs(fract(across * 1.25 + 0.25) * 2.0 - 1.0) * 2.0 - 1.0;
      float d = abs(j - 1.5 * zz);
      float fwJ = fwidth(j) * 0.8 + 0.01;
      float th = lineAA(d, 0.32, fwJ) * step((across + 1.0) * 0.5, uSew) * (1.0 - smoothstep(1.75, 1.95, abs(j)));
      col = mix(col, uThread * (0.6 + 0.4 * diff) + ward * 0.25, th * jm);
    }

    gl_FragColor = vec4(col, vAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// a soft additive glow on a camera-facing square
const glowVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const glowFrag = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float a = (exp(-d * d * 9.0) + 0.22 * exp(-d * d * 3.0)) * (1.0 - smoothstep(0.7, 1.0, d));
    gl_FragColor = vec4(uColor * a * uAlpha, 0.0);
    #include <colorspace_fragment>
  }`;

export function createScene(canvas, { reducedMotion, colors }) {
  const C = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, new THREE.Color(v)]));
  const phone = window.innerWidth < 760;

  const stage = createStringStage(canvas, {
    reducedMotion,
    story: { amp: 0.42, speed: 0.75 },
    physics: { tension: 2200, home: 18, damping: 2.4 },
    draw,
    // a click is mostly a spin: soften the shared hop that comes with it
    onPluck: (i) => stage.physics.pluck(i, -6.5, 0, 1),
  });
  const { renderer, scene } = stage;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;

  // ---------- the ribbon: two vertices per point ----------
  const V2 = N * 2;
  const pos = new Float32Array(V2 * 3);
  const nor = new Float32Array(V2 * 3);
  const tan = new Float32Array(V2 * 3);
  const wts = new Float32Array(V2 * 4);
  const alp = new Float32Array(V2);
  const qa = new Float32Array(V2 * 4);
  const vg = new Float32Array(V2 * 2);
  const idx = new Uint32Array((N + 8) * 6);
  const g = new THREE.BufferGeometry();
  const dyn = (arr, n) => new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', dyn(pos, 3));
  g.setAttribute('normal', dyn(nor, 3));
  g.setAttribute('aTan', dyn(tan, 3));
  g.setAttribute('aW', dyn(wts, 4));
  g.setAttribute('aAlpha', dyn(alp, 1));
  g.setAttribute('aQ', dyn(qa, 4));
  g.setAttribute('aVG', dyn(vg, 2));
  g.setIndex(dyn(idx, 1));
  const thread = new THREE.Color('#f6ecd9');
  const satin = new THREE.ShaderMaterial({
    vertexShader: ribbonVert,
    fragmentShader: ribbonFrag,
    uniforms: {
      uThread: { value: thread },
      uSew: { value: 0 },
      uExon: { value: C.exon },
      uIntron: { value: C.intron },
      uSite: { value: C.site },
      uQuiet: { value: C.quiet },
    },
    side: THREE.DoubleSide,
    transparent: true,
  });
  const ribbon = new THREE.Mesh(g, satin);
  ribbon.frustumCulled = false;
  scene.add(ribbon);

  // ---------- ghost loops: a loose tacking thread (dashed) ----------
  const GQ = EX_N * MAX_EXTRAS;
  const gPos = new Float32Array(GQ * 4 * 3);
  const gCol = new Float32Array(GQ * 4 * 4);
  const gIdx = new Uint32Array(GQ * 6);
  for (let q = 0; q < GQ; q++) {
    const v = q * 4;
    gIdx.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], q * 6);
  }
  const gg = new THREE.BufferGeometry();
  gg.setAttribute('position', dyn(gPos, 3));
  gg.setAttribute('color', dyn(gCol, 4));
  gg.setIndex(new THREE.BufferAttribute(gIdx, 1));
  const tack = new THREE.Mesh(
    gg,
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
  );
  tack.frustumCulled = false;
  scene.add(tack);
  const tackCol = new THREE.Color().lerpColors(C.quiet, new THREE.Color('#ffffff'), 0.55);

  // ---------- soft glows: the splicing machinery, and the join ----------
  const glowGeo = new THREE.PlaneGeometry(1, 1);
  const makeGlow = (color) => {
    const m = new THREE.Mesh(
      glowGeo,
      new THREE.ShaderMaterial({
        vertexShader: glowVert,
        fragmentShader: glowFrag,
        uniforms: { uColor: { value: color.clone() }, uAlpha: { value: 0 } },
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      }),
    );
    m.frustumCulled = false;
    scene.add(m);
    return m;
  };
  const clusterGlow = makeGlow(C.cluster.clone().lerp(new THREE.Color('#ffffff'), 0.2));
  const joinGlow = makeGlow(C.join);

  // ---------- per-point state (no allocations in draw) ----------
  const P = new Float32Array(N * 3); // drawn centre line
  const T = new Float32Array(N * 3); // tangents
  const prevJ = new Int16Array(N); // neighbours, joins included
  const nextJ = new Int16Array(N);
  const chain = new Int16Array(N); // which connected piece, and position along it
  const cpos = new Int16Array(N);
  const tw = new Float32Array(N); // springy twist (wind)
  const twV = new Float32Array(N);
  const E = new Float32Array(N); // flutter energy
  const Etmp = new Float32Array(N);
  const band = new Float32Array(N);
  const qmask = new Float32Array(N);
  const jc = new Float32Array(N);
  const jm = new Float32Array(N);
  const wf = new Float32Array(N);
  const Ps = new Float32Array(N * 3);
  const lim = new Float32Array(N);
  const lim2 = new Float32Array(N);
  const gStart = new Int16Array(8);
  const gEnd = new Int16Array(8);
  const [I5, I3] = INTRON;

  function topology(frame) {
    for (let i = 0; i < N; i++) {
      nextJ[i] = frame.cut[i] || i === N - 1 ? -1 : i + 1;
      prevJ[i] = i > 0 && !frame.cut[i - 1] ? i - 1 : -1;
    }
    jc.fill(99);
    jm.fill(0);
    for (let L = 0; L < frame.links.length; L++) {
      const a = frame.links[L][0];
      const b = frame.links[L][1];
      let s = -1;
      let e = -1;
      if (nextJ[a] === -1 && prevJ[b] === -1) {
        e = a;
        s = b;
      } else if (nextJ[b] === -1 && prevJ[a] === -1) {
        e = b;
        s = a;
      }
      if (s < 0) continue;
      // the join seam: a coordinate in points either side of it
      for (let k = 0, p = e; k < 5 && p >= 0; k++, p = prevJ[p]) {
        jc[p] = -k - 0.5;
        jm[p] = 1;
      }
      for (let k = 0, p = s; k < 5 && p >= 0; k++, p = nextJ[p]) {
        jc[p] = k + 0.5;
        jm[p] = 1;
      }
      nextJ[e] = s;
      prevJ[s] = e;
    }
    chain.fill(-1);
    let id = 0;
    for (let i = 0; i < N; i++) {
      if (chain[i] >= 0 || prevJ[i] !== -1) continue;
      for (let p = i, k = 0; p >= 0 && k < N; p = nextJ[p], k++) {
        chain[p] = id;
        cpos[p] = k;
      }
      id++;
    }
    for (let i = 0; i < N; i++) if (chain[i] < 0) chain[i] = id++; // closed loops (none today)
  }

  // the six-letter groups: peaks of the site colour, three points apart
  function quilting(frame) {
    let ng = 0;
    let last = -10;
    const s = (i) => frame.w[i * 4 + 2];
    for (let i = 1; i < N - 1; i++) {
      const v = s(i);
      if (v > 0.03 && v >= s(i - 1) && v > s(i + 1)) {
        if (i - last !== 3 || ng === 0) {
          if (ng >= 8) break;
          gStart[ng] = i;
          ng++;
        }
        gEnd[ng - 1] = i;
        last = i;
      }
    }
    for (let i = 0; i < N; i++) {
      band[i] = -10;
      qmask[i] = 0;
      wf[i] = frame.rad[i];
      if (!ng) continue;
      let best = 0;
      let bd = 1e9;
      for (let k = 0; k < ng; k++) {
        const d = i < gStart[k] ? gStart[k] - i : i > gEnd[k] ? i - gEnd[k] : 0;
        if (d < bd) {
          bd = d;
          best = k;
        }
      }
      const a = gStart[best];
      band[i] = (i - a + 1.5) / 3;
      if (bd <= 2) {
        const pk = a + 3 * Math.max(0, Math.min((gEnd[best] - a) / 3, Math.round((i - a) / 3)));
        qmask[i] = s(pk);
        // one even width over the group instead of six bumps
        const lo = Math.max(0, i - 1);
        const hi = Math.min(N - 1, i + 1);
        let m = frame.rad[i];
        for (let k = lo; k <= hi; k++) m = Math.max(m, frame.rad[k]);
        wf[i] = 1 + (m - 1) * 0.75;
      }
    }
  }

  function simulate(frame, info, dt) {
    const cur = stage.physics.state.cursor;
    // wind: the cursor's speed across the ribbon turns it and sets it fluttering
    if (cur) {
      const sp = Math.hypot(cur.vx, cur.vy);
      for (let i = 0; i < N; i++) {
        if (frame.rad[i] < 0.05) continue;
        const dx = P[i * 3] - cur.x;
        const dy = P[i * 3 + 1] - cur.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > 1.3) continue;
        const gg2 = (1 - d2 / 1.3) ** 2;
        const vp = cur.vy * T[i * 3] - cur.vx * T[i * 3 + 1];
        twV[i] += Math.max(-40, Math.min(40, vp)) * gg2 * 5.5 * dt;
        E[i] = Math.min(1, E[i] + Math.min(sp, 30) * gg2 * 0.22 * dt);
      }
    }
    const steps = 4;
    const h = dt / steps;
    for (let s = 0; s < steps; s++) {
      for (let i = 0; i < N; i++) {
        const l = prevJ[i] >= 0 ? tw[prevJ[i]] : tw[i];
        const r = nextJ[i] >= 0 ? tw[nextJ[i]] : tw[i];
        twV[i] += (-4.5 * tw[i] - 1.5 * twV[i] + 600 * (l + r - 2 * tw[i])) * h;
      }
      for (let i = 0; i < N; i++) tw[i] += twV[i] * h;
    }
    // never fold: the twist may only change gently from one point to the next
    for (let i = 0; i < N; i++) {
      const n = nextJ[i];
      if (n < 0) continue;
      const d = tw[n] - tw[i];
      if (Math.abs(d) > 0.22) {
        const ex = (d - Math.sign(d) * 0.22) * 0.5;
        tw[i] += ex;
        tw[n] -= ex;
      }
    }
    // flutter energy fades and spreads a little along the ribbon
    const decay = Math.exp(-dt * 0.8);
    for (let i = 0; i < N; i++) {
      const l = prevJ[i] >= 0 ? E[prevJ[i]] : E[i];
      const r = nextJ[i] >= 0 ? E[nextJ[i]] : E[i];
      Etmp[i] = (E[i] + (l + r - 2 * E[i]) * 0.12) * decay;
    }
    E.set(Etmp);
  }

  function draw(frame, live, info) {
    const t = info.t;
    const dt = Math.min(info.dt, 1 / 30);
    const hT = info.heroT;
    const W = phone ? 0.17 + 0.09 * hT : 0.15 + 0.1 * hT; // half-width

    topology(frame);
    quilting(frame);
    if (dt > 0) simulate(frame, info, dt);

    // the released lariat: how far it has flown
    const fly = frame.cut[I3 - 1] ? frame.lasso.spin : 0;

    // centre line: the story's points plus flutter
    for (let i = 0; i < N; i++) {
      const k = i * 3;
      const x = live[k];
      let y = live[k + 1];
      let z = live[k + 2];
      const e = E[i];
      if (e > 0.002) {
        const ph = t * 6 - x * 3.2;
        y += e * 0.045 * Math.sin(ph + 1.1);
        z += e * 0.1 * Math.sin(ph);
      }
      if (fly > 0 && i >= I5 && i < I3) {
        const ph = t * 3.2 - (i - I5) * 0.16;
        y += fly * 0.06 * Math.sin(ph);
        z += fly * 0.12 * Math.cos(ph * 0.8);
      }
      // a free start sits just on top of whatever it lies on (the loop closing on itself)
      if (cpos[i] < 5) z += 0.035 * (1 - cpos[i] / 5);
      P[k] = x;
      P[k + 1] = y;
      P[k + 2] = z;
    }
    // round off hard corners a little (a ribbon cannot crease in its own plane)
    for (let it = 0; it < 2; it++) {
      Ps.set(P);
      for (let i = 0; i < N; i++) {
        const a = prevJ[i];
        const b = nextJ[i];
        if (a < 0 || b < 0) continue;
        for (let c = 0; c < 3; c++) P[i * 3 + c] = Ps[i * 3 + c] + 0.25 * (Ps[a * 3 + c] + Ps[b * 3 + c] - 2 * Ps[i * 3 + c]);
      }
    }
    for (let i = 0; i < N; i++) {
      const a = prevJ[i] >= 0 ? prevJ[i] : i;
      const b = nextJ[i] >= 0 ? nextJ[i] : i;
      let tx = P[b * 3] - P[a * 3];
      let ty = P[b * 3 + 1] - P[a * 3 + 1];
      let tz = P[b * 3 + 2] - P[a * 3 + 2];
      const m = Math.hypot(tx, ty, tz) || 1;
      T[i * 3] = tx / m;
      T[i * 3 + 1] = ty / m;
      T[i * 3 + 2] = tz / m;
    }
    // where it bends tighter than its own width, the ribbon narrows instead of folding
    for (let i = 0; i < N; i++) {
      const a = prevJ[i];
      const b = nextJ[i];
      lim[i] = 1;
      if (a < 0 || b < 0) continue;
      // in-plane bending only (a step in depth bends it across its flat side, which is fine)
      const la = Math.hypot(T[a * 3], T[a * 3 + 1]) || 1;
      const lb = Math.hypot(T[b * 3], T[b * 3 + 1]) || 1;
      const d = (T[a * 3] * T[b * 3] + T[a * 3 + 1] * T[b * 3 + 1]) / (la * lb);
      const th = Math.acos(Math.max(-1, Math.min(1, d)));
      if (th < 1e-3) continue;
      const ds = Math.hypot(P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1]);
      lim[i] = Math.min(1, (0.9 * ds) / th / (W * Math.max(1, wf[i])));
    }
    for (let i = 0; i < N; i++) {
      let m = lim[i];
      for (let p = prevJ[i], k = 0; p >= 0 && k < 3; p = prevJ[p], k++) m = Math.min(m, lim[p] + 0.18 * (k + 1));
      for (let p = nextJ[i], k = 0; p >= 0 && k < 3; p = nextJ[p], k++) m = Math.min(m, lim[p] + 0.18 * (k + 1));
      lim2[i] = Math.max(0.25, m);
    }

    const P2 = frame.pulses;
    const sew = clamp01((P2.join.r - 0.42) / 0.38);
    satin.uniforms.uSew.value = sew;

    // twist: a slow travelling sway (more in the hero), the wind, flutter, clicks
    const amp = 0.7 + 1.2 * hT;
    let ii = 0;
    let a0 = 0;
    for (let i = 0; i < N; i++) {
      const k = i * 3;
      const x = P[k];
      const tx = T[k];
      const ty = T[k + 1];
      const tz = T[k + 2];
      const outer = hT + (1 - hT) * (0.8 + 0.45 * sm(1.6, 4, Math.abs(x)));
      let ang = 0.2 + amp * outer * Math.sin(x * 0.42 - t * 0.42) + (0.14 + 0.1 * hT) * Math.sin(x * 1.15 + t * 0.7) + tw[i];
      if (E[i] > 0.002) ang += E[i] * 0.6 * Math.sin(t * 6 - x * 3.2);
      for (let q = 0; q < info.plucks.length; q++) {
        const pl = info.plucks[q];
        if (chain[pl.i] !== chain[i]) continue;
        const age = t - pl.t;
        const front = 165 * age - 20 * age * age - Math.abs(cpos[i] - cpos[pl.i]);
        if (front > 0) ang += TAU * sm(0, 48, front);
      }
      if (fly > 0 && i >= I5 && i < I3) ang += fly * (0.55 + 0.5 * Math.sin(t * 2.6 - (i - I5) * 0.12));

      // the side direction: the in-plane normal turned by the twist about the tangent
      let nx = -ty;
      let ny = tx;
      const nm = Math.hypot(nx, ny) || 1;
      nx /= nm;
      ny /= nm;
      const bx = -tz * ny;
      const by = tz * nx;
      const bz = tx * ny - ty * nx;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const sx = nx * ca + bx * sa;
      const sy = ny * ca + by * sa;
      const sz = bz * sa;
      const w = W * Math.min(1.9, wf[i]) * (1 + (lim2[i] - 1) * Math.abs(ca));
      // surface normal = tangent x side; the ribbon is very slightly domed across
      const ox = ty * sz - tz * sy;
      const oy = tz * sx - tx * sz;
      const oz = tx * sy - ty * sx;
      const free = prevJ[i] === -1 || nextJ[i] === -1;
      const cut = free ? w * 0.6 : 0; // a slanted scissor cut at free ends
      const v = i * 2;
      const p0 = v * 3;
      pos[p0] = P[k] + sx * w - tx * cut;
      pos[p0 + 1] = P[k + 1] + sy * w - ty * cut;
      pos[p0 + 2] = P[k + 2] + sz * w - tz * cut;
      pos[p0 + 3] = P[k] - sx * w + tx * cut;
      pos[p0 + 4] = P[k + 1] - sy * w + ty * cut;
      pos[p0 + 5] = P[k + 2] - sz * w + tz * cut;
      const dome = 0.6;
      nor[p0] = ox + sx * dome;
      nor[p0 + 1] = oy + sy * dome;
      nor[p0 + 2] = oz + sz * dome;
      nor[p0 + 3] = ox - sx * dome;
      nor[p0 + 4] = oy - sy * dome;
      nor[p0 + 5] = oz - sz * dome;
      tan[p0] = tan[p0 + 3] = tx;
      tan[p0 + 1] = tan[p0 + 4] = ty;
      tan[p0 + 2] = tan[p0 + 5] = tz;

      // colour: exon / intron / quiet, then the site colour by group
      const wk = i * 4;
      const we = frame.w[wk];
      const wn = frame.w[wk + 1];
      const wq = frame.w[wk + 3];
      const sum = we + wn + wq;
      let site = band[i] > -9 && Math.abs(band[i] - 3) < 3.7 ? (band[i] >= 0 && band[i] <= 6 ? qmask[i] : 0) : frame.w[wk + 2];
      if (sum < 1e-3) site = 1;
      site = Math.min(1, site);
      const rest = sum > 1e-3 ? (1 - site) / sum : 0;
      const c0 = v * 4;
      wts[c0] = wts[c0 + 4] = we * rest;
      wts[c0 + 1] = wts[c0 + 5] = wn * rest;
      wts[c0 + 2] = wts[c0 + 6] = site;
      wts[c0 + 3] = wts[c0 + 7] = wq * rest;
      alp[v] = alp[v + 1] = fly > 0 && i >= I5 && i < I3 ? 1 - sm(0.45, 1, fly) : 1;
      qa[c0] = qa[c0 + 4] = band[i];
      qa[c0 + 1] = qa[c0 + 5] = qmask[i];
      qa[c0 + 2] = qa[c0 + 6] = jc[i];
      qa[c0 + 3] = qa[c0 + 7] = jm[i];
      const hov = info.hover >= 0 ? info.hoverAmt * 0.32 * Math.exp(-((i - info.hover) ** 2) / 60) : 0;
      const gl = frame.glow[i] * 0.75 + hov;
      vg[v * 2] = 1;
      vg[v * 2 + 2] = -1;
      vg[v * 2 + 1] = vg[v * 2 + 3] = gl;

      // triangles along each connected run
      if (frame.cut[i] || i === N - 1) {
        for (let q = a0; q < i; q++) {
          const v0 = q * 2;
          idx[ii++] = v0;
          idx[ii++] = v0 + 1;
          idx[ii++] = v0 + 2;
          idx[ii++] = v0 + 1;
          idx[ii++] = v0 + 3;
          idx[ii++] = v0 + 2;
        }
        // a joined end: bridge the last gap to the next run, once they are close
        const n = nextJ[i];
        if (n >= 0 && n !== i + 1) {
          const d = Math.hypot(P[n * 3] - P[k], P[n * 3 + 1] - P[k + 1], P[n * 3 + 2] - P[k + 2]);
          if (d < 0.12) {
            const v0 = i * 2;
            const v1 = n * 2;
            idx[ii++] = v0;
            idx[ii++] = v0 + 1;
            idx[ii++] = v1;
            idx[ii++] = v0 + 1;
            idx[ii++] = v1 + 1;
            idx[ii++] = v1;
          }
        }
        a0 = i + 1;
      }
    }
    g.setDrawRange(0, ii);
    for (let n = 0; n < ATTRS.length; n++) g.getAttribute(ATTRS[n]).needsUpdate = true;
    g.index.needsUpdate = true;

    // ghost loops: dashed tacking thread
    let q = 0;
    const tw2 = phone ? 0.02 : 0.014;
    for (let e = 0; e < frame.nExtras; e++) {
      const ex = frame.extras[e];
      const hw = tw2 * (ex.width || 1);
      for (let n = 0; n < ex.n - 1; n++) {
        if (n % 3 === 2) continue;
        const s0 = n * 3;
        const s1 = s0 + 3;
        let dx = ex.pts[s1] - ex.pts[s0];
        let dy = ex.pts[s1 + 1] - ex.pts[s0 + 1];
        const m = Math.hypot(dx, dy) || 1;
        const ox = (-dy / m) * hw;
        const oy = (dx / m) * hw;
        const o = q * 12;
        gPos[o] = ex.pts[s0] + ox;
        gPos[o + 1] = ex.pts[s0 + 1] + oy;
        gPos[o + 2] = ex.pts[s0 + 2];
        gPos[o + 3] = ex.pts[s0] - ox;
        gPos[o + 4] = ex.pts[s0 + 1] - oy;
        gPos[o + 5] = ex.pts[s0 + 2];
        gPos[o + 6] = ex.pts[s1] + ox;
        gPos[o + 7] = ex.pts[s1 + 1] + oy;
        gPos[o + 8] = ex.pts[s1 + 2];
        gPos[o + 9] = ex.pts[s1] - ox;
        gPos[o + 10] = ex.pts[s1 + 1] - oy;
        gPos[o + 11] = ex.pts[s1 + 2];
        for (let c = 0; c < 4; c++) {
          const cc = q * 16 + c * 4;
          gCol[cc] = tackCol.r;
          gCol[cc + 1] = tackCol.g;
          gCol[cc + 2] = tackCol.b;
          gCol[cc + 3] = Math.min(1, ex.alpha * 1.1);
        }
        q++;
      }
    }
    gg.setDrawRange(0, q * 6);
    gg.getAttribute('position').needsUpdate = true;
    gg.getAttribute('color').needsUpdate = true;

    const cl = P2.cluster;
    clusterGlow.position.set(cl.x, cl.y, cl.z - 0.35);
    clusterGlow.scale.setScalar(cl.r * 3.2);
    clusterGlow.material.uniforms.uAlpha.value = cl.a * 0.9;
    const jn = P2.join;
    joinGlow.position.set(jn.x, jn.y, jn.z - 0.3);
    joinGlow.scale.setScalar(jn.r * 1.7);
    joinGlow.material.uniforms.uAlpha.value = jn.a * 0.5;
  }

  return stage;
}
