// Mock J: "Light". The string is a stream of tiny lights swirling around an
// invisible thread, like a ribbon of fireflies. The cursor scatters them and
// they drift back; a click bursts them outward. When the intron is let go,
// its lights scatter into dust and fade.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createStringStage, mixColour } from '../../strings/stage.js';
import { N, EX_N, MAX_EXTRAS } from '../../strings/story.js';

const vert = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aAlpha;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = max(1.0, aSize * uScale / -mv.z);
    gl_Position = projectionMatrix * mv;
    vColor = aColor;
    vAlpha = aAlpha;
  }`;
const frag = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    a *= a;
    gl_FragColor = vec4(vColor * a * vAlpha, 1.0);
    #include <colorspace_fragment>
  }`;

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.4)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// a seeded random, so the swarm looks the same on every visit
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createScene(canvas, { reducedMotion, colors }) {
  const C = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, new THREE.Color(v)]));
  const palette = [C.exon, C.intron, C.site, C.quiet];
  const phone = window.innerWidth < 760;

  const stage = createStringStage(canvas, {
    reducedMotion,
    alpha: false,
    story: { amp: 0.45, speed: 1 },
    physics: { tension: 2400, home: 22, damping: 2.8 },
    draw,
  });
  const { renderer, scene, camera } = stage;
  // the bloom chain encodes the clear colour once more: hand it a pre-linearised one
  renderer.setClearColor(C.bg.clone().convertSRGBToLinear(), 1);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.9, 0, 0.2);
  bloom.compositeMaterial.uniforms.bloomFactors.value = [1.0, 0.55, 0.22, 0.06, 0.01];
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  stage.render = () => composer.render();
  stage.onResize = (w, h, dpr) => {
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);
  };

  // ---------- the swarm ----------
  const P = phone ? 1500 : 3000;
  const rand = rng(7);
  const s0 = new Float32Array(P); // home along the string (material coordinate)
  const rr = new Float32Array(P); // distance from the thread
  const th = new Float32Array(P); // angle around the thread
  const om = new Float32Array(P); // swirl speed
  const sz = new Float32Array(P);
  const tw = new Float32Array(P); // twinkle phase
  for (let j = 0; j < P; j++) {
    s0[j] = rand() * (N - 1);
    rr[j] = Math.pow(rand(), 1.6);
    th[j] = rand() * Math.PI * 2;
    om[j] = (0.6 + rand() * 1.6) * (rand() < 0.5 ? -1 : 1);
    sz[j] = 0.5 + rand() * rand() * 1.6;
    tw[j] = rand() * 100;
  }
  const off = new Float32Array(P * 2); // scatter offset (x, y)
  const offV = new Float32Array(P * 2); // and its velocity
  const pos = new Float32Array(P * 3);
  const col = new Float32Array(P * 3);
  const alp = new Float32Array(P);
  const siz = new Float32Array(P);
  const points = (n, p, c, a, s) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(c, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(a, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(s, 1).setUsage(THREE.DynamicDrawUsage));
    const obj = new THREE.Points(geo, mat);
    obj.frustumCulled = false;
    scene.add(obj);
    return geo;
  };
  const mat = new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: { uScale: { value: 400 } },
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const g = points(P, pos, col, alp, siz);

  // ghost loops: dotted lights
  const EXP = EX_N * MAX_EXTRAS;
  const ePos = new Float32Array(EXP * 3);
  const eCol = new Float32Array(EXP * 3);
  const eAlp = new Float32Array(EXP);
  const eSiz = new Float32Array(EXP);
  const eg = points(EXP, ePos, eCol, eAlp, eSiz);

  const soft = glowTexture();
  const sprite = (color) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false }));
    scene.add(s);
    return s;
  };
  const clusterGlow = sprite(C.cluster);
  const joinGlow = sprite(C.join);

  // faint background specks
  const DUST = 380;
  const dpos = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) {
    dpos[i * 3] = (rand() - 0.5) * 30;
    dpos[i * 3 + 1] = (rand() - 0.5) * 18;
    dpos[i * 3 + 2] = -2 - rand() * 10;
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
  const dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: C.dust, size: 0.04, transparent: true, opacity: 0.7, depthWrite: false }));
  scene.add(dust);

  // ---------- per frame ----------
  const T = new Float32Array(N * 2); // in-plane normal per point
  const colPt = new Float32Array(N * 3);
  const tmpC = new THREE.Color();
  let lastPlucks = 0;

  function draw(frame, live, info) {
    const t = info.t;
    const dt = Math.min(info.dt, 1 / 30);
    const R = 0.16 + 0.06 * info.heroT; // swarm radius
    mat.uniforms.uScale.value = renderer.domElement.height * 0.5 * camera.projectionMatrix.elements[5];

    for (let i = 0; i < N; i++) {
      const a = i === 0 || frame.cut[i - 1] ? i : i - 1;
      const b = i === N - 1 || frame.cut[i] ? i : i + 1;
      const tx = live[b * 3] - live[a * 3];
      const ty = live[b * 3 + 1] - live[a * 3 + 1];
      const m = Math.hypot(tx, ty) || 1;
      T[i * 2] = -ty / m;
      T[i * 2 + 1] = tx / m;
      mixColour(tmpC, frame.w, i * 4, palette);
      const gl = 1 + frame.glow[i] * 0.9;
      colPt[i * 3] = tmpC.r * gl;
      colPt[i * 3 + 1] = tmpC.g * gl;
      colPt[i * 3 + 2] = tmpC.b * gl;
    }

    // a new click: the lights nearby burst outward
    const burst = info.plucks.length > lastPlucks ? info.plucks[info.plucks.length - 1] : null;
    lastPlucks = info.plucks.length;
    const cur = stage.physics.state.cursor;

    for (let j = 0; j < P; j++) {
      // drift a little along the thread, around a fixed home
      let s = s0[j] + 1.2 * Math.sin(t * 0.5 + tw[j]);
      s = Math.min(N - 1.001, Math.max(0, s));
      const i0 = Math.floor(s);
      const f = frame.cut[i0] ? 0 : s - i0;
      const i1 = Math.min(N - 1, i0 + 1);
      const px = live[i0 * 3] + (live[i1 * 3] - live[i0 * 3]) * f;
      const py = live[i0 * 3 + 1] + (live[i1 * 3 + 1] - live[i0 * 3 + 1]) * f;
      const pz = live[i0 * 3 + 2] + (live[i1 * 3 + 2] - live[i0 * 3 + 2]) * f;
      const rad = frame.rad[i0] + (frame.rad[i1] - frame.rad[i0]) * f;
      // as a piece fades, its lights spread out into dust
      const spread = 1 + Math.max(0, 1 - rad) * 7;
      const ang = th[j] + t * om[j];
      const r = R * rr[j] * Math.max(0.6, rad) * spread;
      const nx = T[i0 * 2];
      const ny = T[i0 * 2 + 1];
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      let x = px + nx * ca * r;
      let y = py + ny * ca * r;
      const z = pz + sa * r;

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
          }
        }
        if (burst && Math.abs(s - burst.i) < 14) {
          const kick = 7 * Math.exp(-((s - burst.i) ** 2) / 40) * (0.4 + rr[j]);
          offV[k] += (nx * ca + 0.5 * ca) * kick;
          offV[k + 1] += (ny * ca + sa) * kick;
        }
        offV[k] += fx * dt;
        offV[k + 1] += fy * dt;
        off[k] += offV[k] * dt;
        off[k + 1] += offV[k + 1] * dt;
      }
      x += off[k];
      y += off[k + 1];

      pos[j * 3] = x;
      pos[j * 3 + 1] = y;
      pos[j * 3 + 2] = z;
      const twinkle = 0.65 + 0.35 * Math.sin(t * (2 + (j % 7)) + tw[j]);
      const hover = info.hover >= 0 ? info.hoverAmt * 0.8 * Math.exp(-((s - info.hover) ** 2) / 50) : 0;
      alp[j] = Math.sqrt(Math.max(0, Math.min(1, rad))) * twinkle * (1 + hover);
      siz[j] = 0.075 * sz[j] * (1 + 0.5 * frame.glow[i0] + hover * 0.6) * (0.9 + 0.2 * info.heroT);
      col[j * 3] = colPt[i0 * 3];
      col[j * 3 + 1] = colPt[i0 * 3 + 1];
      col[j * 3 + 2] = colPt[i0 * 3 + 2];
    }
    for (const name of ['position', 'aColor', 'aAlpha', 'aSize']) g.getAttribute(name).needsUpdate = true;

    // ghost loops as dotted lights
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
        ePos[o * 3] = ex.pts[n * 3];
        ePos[o * 3 + 1] = ex.pts[n * 3 + 1];
        ePos[o * 3 + 2] = ex.pts[n * 3 + 2];
        eCol[o * 3] = tmpC.r;
        eCol[o * 3 + 1] = tmpC.g;
        eCol[o * 3 + 2] = tmpC.b;
        eAlp[o] = ex.alpha * (0.6 + 0.4 * Math.sin(t * 3 + n * 0.7));
        eSiz[o] = 0.07 * ex.width;
      }
    }
    for (; o < EXP; o++) eAlp[o] = 0;
    for (const name of ['position', 'aColor', 'aAlpha', 'aSize']) eg.getAttribute(name).needsUpdate = true;

    const Pp = frame.pulses;
    clusterGlow.position.set(Pp.cluster.x, Pp.cluster.y, Pp.cluster.z);
    clusterGlow.scale.setScalar(Pp.cluster.r * 3);
    clusterGlow.material.opacity = Pp.cluster.a * 0.7;
    joinGlow.position.set(Pp.join.x, Pp.join.y, Pp.join.z);
    joinGlow.scale.setScalar(Pp.join.r * 2.2);
    joinGlow.material.opacity = Pp.join.a * 0.4;

    dust.rotation.y = t * 0.008;
  }

  return stage;
}
