// Mock M: "Rope". The string is a dyed, three-strand rope with some weight to
// it: it sways behind the cursor, can be grabbed and swung, and a click cracks
// a wave along it like a whip. The cut-out loop leaves like a lasso, spinning
// as it flies off (a lariat is a lasso, after all).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createStringStage, mixColour } from '../../strings/stage.js';
import { N, EX_N, MAX_EXTRAS, INTRON, runsOf } from '../../strings/story.js';
import { createTube } from '../../strings/tube.js';

// twisted strands and fibres, drawn on the tube from aRope = (along, cos, sin)
function ropeMaterial(extra = {}) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.78, metalness: 0, sheen: 0.6, sheenRoughness: 0.6, sheenColor: new THREE.Color('#fff1e6'), envMapIntensity: 0.6, ...extra });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aRope;\nvarying vec3 vRope;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRope = aRope;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRope;\nfloat ropeH() { float a = atan(vRope.z, vRope.y); float ph = a * 3.0 + vRope.x * 22.0; return pow(0.5 + 0.5 * cos(ph), 0.7); }')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float rh = ropeH();
         float a2 = atan(vRope.z, vRope.y);
         float fib = 0.5 + 0.5 * sin(a2 * 3.0 * 9.0 + vRope.x * 22.0 * 9.0 + 2.0 * sin(vRope.x * 40.0));
         diffuseColor.rgb *= mix(0.42, 1.06, rh) * (0.88 + 0.12 * fib);`,
      )
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
         float hb = ropeH();
         normal = normalize(normal - vec3(dFdx(hb), dFdy(hb), 0.0) * 1.6);`,
      );
  };
  return m;
}

export function createScene(canvas, { reducedMotion, colors }) {
  const C = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, new THREE.Color(v)]));
  const palette = [C.exon, C.intron, C.site, C.quiet];

  const stage = createStringStage(canvas, {
    reducedMotion,
    story: { amp: 0.38, speed: 0.7 },
    // a heavier string: slower waves, more swing
    physics: { tension: 1500, home: 13, damping: 1.9, maxD: 1.7 },
    draw,
    // a click cracks like a whip: an extra kick on top of the usual pluck
    onPluck: (i) => stage.physics.pluck(i, 9, 0, 1),
  });
  const { renderer, scene } = stage;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  const key = new THREE.DirectionalLight(0xffffff, 1.7);
  key.position.set(-3, 5, 6);
  const rim = new THREE.DirectionalLight(0xffd4c0, 0.8);
  rim.position.set(4, -1, -2);
  scene.add(key, rim);

  const rope = createTube({ maxPoints: N, radial: 14, cap: 4, rope: true });
  const ropeMesh = new THREE.Mesh(rope.geometry, ropeMaterial());
  ropeMesh.frustumCulled = false;
  scene.add(ropeMesh);

  // ghost loops: thin twine
  const twine = createTube({ maxPoints: EX_N * MAX_EXTRAS, radial: 6, cap: 2, maxRuns: MAX_EXTRAS, alpha: true, rope: true });
  const twineMesh = new THREE.Mesh(twine.geometry, ropeMaterial({ transparent: true, depthWrite: false }));
  twineMesh.frustumCulled = false;
  scene.add(twineMesh);

  const glow = (() => {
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
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    scene.add(s);
    return s;
  };
  const clusterGlow = sprite(C.cluster);
  const joinGlow = sprite(C.join);

  const runs = [];
  const radius = new Float32Array(N);
  const colour = new Float32Array(N * 3);
  const tmpC = new THREE.Color();
  const exPts = new Float32Array(EX_N * MAX_EXTRAS * 3);
  const exRad = new Float32Array(EX_N * MAX_EXTRAS);
  const exCol = new Float32Array(EX_N * MAX_EXTRAS * 4);
  const exRuns = [];

  function draw(frame, live, info) {
    const R = 0.1 + 0.035 * info.heroT;

    // the released lariat twirls like a lasso as it flies off
    const L = frame.lasso;
    if (L.spin > 0) {
      const a = L.spin * Math.PI * 5;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      for (let i = INTRON[0]; i < INTRON[1]; i++) {
        const x = live[i * 3] - L.x;
        const z = live[i * 3 + 2];
        live[i * 3] = L.x + x * ca - z * sa;
        live[i * 3 + 2] = x * sa + z * ca;
      }
    }

    for (let i = 0; i < N; i++) {
      const sway = info.hover >= 0 ? info.hoverAmt * 0.12 * Math.exp(-((i - info.hover) ** 2) / 60) : 0;
      radius[i] = R * frame.rad[i] * (1 + sway);
      mixColour(tmpC, frame.w, i * 4, palette);
      const g = 1 + frame.glow[i] * 0.45;
      colour[i * 3] = tmpC.r * g;
      colour[i * 3 + 1] = tmpC.g * g;
      colour[i * 3 + 2] = tmpC.b * g;
    }
    runsOf(frame, runs);
    rope.update(live, runs, radius, colour);

    exRuns.length = 0;
    let base = 0;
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
        exPts.set(e.pts.subarray(j * 3, j * 3 + 3), o * 3);
        exRad[o] = 0.022 * e.width;
        exCol[o * 4] = tmpC.r;
        exCol[o * 4 + 1] = tmpC.g;
        exCol[o * 4 + 2] = tmpC.b;
        exCol[o * 4 + 3] = e.alpha;
      }
      exRuns.push({ a: base, b: base + e.n - 1, closed: false });
      base += e.n;
    }
    twine.update(exPts, exRuns, exRad, exCol);

    const P = frame.pulses;
    clusterGlow.position.set(P.cluster.x, P.cluster.y, P.cluster.z);
    clusterGlow.scale.setScalar(P.cluster.r * 3);
    clusterGlow.material.opacity = P.cluster.a * 0.5;
    joinGlow.position.set(P.join.x, P.join.y, P.join.z);
    joinGlow.scale.setScalar(P.join.r * 2.2);
    joinGlow.material.opacity = P.join.a * 0.45;
  }

  return stage;
}
