// Variant: Particles (three.js point cloud).
// Look: the RNA is a strand of glowing points. Exon nucleotides are big, bright
// and wrapped in a small shimmer of extra points, so exons read dense; intron
// nucleotides are smaller and dimmer. Extra points are interpolated along every
// bond in state.bonds, so the strand reads as one continuous thread of particles
// and a cut bond visibly leaves a gap. The 2'-5' branch link is drawn in the
// spliceosome colour. Each spliceosome blob is a swarm of small points
// (blobPoints). On the dark page style points glow additively; on light styles
// they are soft opaque dots (additive glow would wash out on paper).
import * as THREE from 'three';
import { BEADS, N, blobPoints } from '../model.js';
import { makeView, WORLD } from '../view.js';

const FOV = 28;
const CAP = 4000; // max points per frame
const SWARM = 90; // points per spliceosome blob

// Deterministic jitter (same idea as the model's rand)
const rnd = (i, s) => {
  const x = Math.sin(i * 91.7 + s * 47.3) * 43758.5453;
  return x - Math.floor(x);
};

const vertexShader = /* glsl */ `
  attribute float aSize;
  attribute vec4 aColor;
  uniform float uScale;
  varying vec4 vColor;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = max(1.0, aSize * uScale / -mv.z);
    vColor = aColor;
  }`;
const fragmentShader = /* glsl */ `
  uniform float uDark;
  varying vec4 vColor;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    if (r > 1.0) discard;
    vec3 rgb = vColor.rgb;
    float a;
    if (uDark > 0.5) {
      a = exp(-r * r * 4.0);                       // soft glow
      rgb = mix(rgb, vec3(1.0), exp(-r * r * 22.0) * 0.45 * vColor.a); // hot core
    } else {
      a = 1.0 - smoothstep(0.6, 1.0, r);           // soft-edged dot
    }
    gl_FragColor = vec4(rgb, vColor.a * a);
    #include <colorspace_fragment>
  }`;

export function create(mount, { palette }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  mount.append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 50);

  const pos = new Float32Array(CAP * 3);
  const col = new Float32Array(CAP * 4);
  const size = new Float32Array(CAP);
  const geometry = new THREE.BufferGeometry();
  const attr = (arr, n) => new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', attr(pos, 3));
  geometry.setAttribute('aColor', attr(col, 4));
  geometry.setAttribute('aSize', attr(size, 1));
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { uScale: { value: 1 }, uDark: { value: 0 } },
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);

  const C = { exon: new THREE.Color(), intron: new THREE.Color(), splice: new THREE.Color() };
  let dark = false;
  function setPalette(p) {
    C.exon.setStyle(p.exon);
    C.intron.setStyle(p.intron);
    C.splice.setStyle(p.splice);
    dark = p.dark;
    material.uniforms.uDark.value = dark ? 1 : 0;
    material.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
    material.needsUpdate = true;
  }
  setPalette(palette);

  let w = 0;
  let h = 0;
  let dpr = 1;
  const tmp = new THREE.Color();

  function frameCamera(time) {
    const view = makeView(w, h);
    const dist = h / view.scale / 2 / Math.tan((FOV * Math.PI) / 360);
    const yaw = 0.12 * Math.sin(time * 0.13);
    const pitch = 0.06 + 0.03 * Math.sin(time * 0.1);
    camera.aspect = w / h;
    camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, WORLD.centerY + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
    camera.lookAt(0, WORLD.centerY, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(); // keeps project() exact even before the first draw
    // Glow sprites fade towards their rim, so they are drawn larger on dark.
    material.uniforms.uScale.value = ((camera.projectionMatrix.elements[5] * h * dpr) / 2) * (dark ? 1.9 : 1);
  }

  function render(state) {
    if (!w || !h) return;
    frameCamera(state.time);
    const { positions: P, alpha, brightness, bonds, blobs, time } = state;
    let n = 0;
    const push = (x, y, z, c, a, s) => {
      if (n >= CAP || a <= 0.003) return;
      pos.set([x, y, z], n * 3);
      col.set([c.r, c.g, c.b, Math.min(1, a)], n * 4);
      size[n++] = s;
    };
    const isExon = (i) => BEADS[i].kind === 'exon';
    const base = (i) => (isExon(i) ? 1 : dark ? 0.75 : 0.6) * (0.55 + 0.45 * brightness[i]);

    // Bonds: interpolated points, so the strand is continuous.
    for (const [i, j, a, kind] of bonds) {
      const ex = isExon(i) && isExon(j);
      const count = kind ? 6 : ex ? 3 : 2;
      for (let k = 1; k <= count; k++) {
        const t = k / (count + 1);
        const x = P[i * 3] + (P[j * 3] - P[i * 3]) * t;
        const y = P[i * 3 + 1] + (P[j * 3 + 1] - P[i * 3 + 1]) * t;
        const z = P[i * 3 + 2] + (P[j * 3 + 2] - P[i * 3 + 2]) * t;
        if (kind === 'branch') tmp.copy(C.splice);
        else tmp.copy(isExon(i) ? C.exon : C.intron).lerp(isExon(j) ? C.exon : C.intron, t);
        push(x, y, z, tmp, a * (kind === 'branch' ? 1 : Math.min(base(i), base(j))), kind === 'branch' ? 0.018 : ex ? 0.02 : 0.013);
      }
    }
    // Nucleotides, plus a shimmer of extra points around each exon nucleotide.
    for (let i = 0; i < N; i++) {
      const a = alpha[i] * base(i);
      if (a <= 0) continue;
      const x = P[i * 3];
      const y = P[i * 3 + 1];
      const z = P[i * 3 + 2];
      push(x, y, z, isExon(i) ? C.exon : C.intron, a, isExon(i) ? 0.032 : 0.02);
      if (!isExon(i)) continue;
      for (let k = 0; k < 3; k++) {
        const th = rnd(i, k) * 6.283 + time * (0.4 + rnd(i, k + 5));
        const ph = rnd(i, k + 9) * 3.14;
        const r = 0.008 + 0.01 * rnd(i, k + 13);
        push(x + r * Math.cos(th) * Math.sin(ph), y + r * Math.sin(th) * Math.sin(ph), z + r * Math.cos(ph), C.exon, a * 0.7, 0.014);
      }
    }
    // Spliceosome: a swarm of small points per blob.
    for (const b of blobs) {
      for (const q of blobPoints(b, SWARM, time)) push(q.x, q.y, q.z, C.splice, b.a * (dark ? 0.6 : 0.5), 0.015);
    }

    geometry.setDrawRange(0, n);
    for (const name of ['position', 'aColor', 'aSize']) {
      const at = geometry.attributes[name];
      at.clearUpdateRanges();
      at.addUpdateRange(0, n * at.itemSize);
      at.needsUpdate = true;
    }
    renderer.render(scene, camera);
  }

  const v3 = new THREE.Vector3();
  return {
    render,
    resize(width, height, ratio) {
      w = width;
      h = height;
      dpr = ratio;
      renderer.setPixelRatio(ratio);
      renderer.setSize(Math.max(1, w), Math.max(1, h));
      if (w && h) frameCamera(0);
    },
    project(x, y, z) {
      if (!w || !h) return null;
      v3.set(x, y, z).project(camera);
      if (v3.z > 1) return null;
      return { x: ((v3.x + 1) / 2) * w, y: ((1 - v3.y) / 2) * h };
    },
    setPalette,
    destroy() {
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
