// Variant: Glossy ribbon (three.js).
// Look: the RNA is a smooth, glossy tube (clear-coated plastic, reflecting a
// soft studio room). Exons are thick tubes in the exon colour, introns thinner
// tubes in the intron colour; the thickness and colour blend at each exon–intron
// boundary. Tubes follow state.bonds exactly: every run of bonded nucleotides
// becomes one tube, a missing bond ends the tube. The 2'-5' branch bond closes
// the intron into a real closed 3D loop with its tail hanging off it; the two
// nucleotides joined by that bond (the 5' splice site and branch point) are
// tinted in the spliceosome colour. The spliceosome is a translucent soft sphere.
// The tube mesh is rebuilt every frame (about 500 rings, cheap enough).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BEADS, N } from '../model.js';
import { makeView, WORLD } from '../view.js';

const FOV = 28;
const SUB = 5; // tube rings per nucleotide
const RAD = 12; // vertices around each ring
const R_EXON = 0.024;
const R_INTRON = 0.009;
const MAX_RINGS = (N + 40) * SUB;
const MAX_BLOBS = 8;

export function create(mount, { palette }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  mount.append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 50);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envMap = pmrem.fromScene(room, 0.04).texture;
  scene.environment = envMap;
  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(-1, 2, 3);
  scene.add(sun);

  // One dynamic mesh holds every tube (one draw call).
  const pos = new Float32Array(MAX_RINGS * RAD * 3);
  const nrm = new Float32Array(MAX_RINGS * RAD * 3);
  const col = new Float32Array(MAX_RINGS * RAD * 4);
  const idx = new Uint32Array(MAX_RINGS * RAD * 6);
  const geometry = new THREE.BufferGeometry();
  const dyn = (a, n) => new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', dyn(pos, 3));
  geometry.setAttribute('normal', dyn(nrm, 3));
  geometry.setAttribute('color', dyn(col, 4));
  geometry.setIndex(dyn(idx, 1));
  const tubeMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, transparent: true, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 });
  const tubes = new THREE.Mesh(geometry, tubeMat);
  tubes.frustumCulled = false;
  scene.add(tubes);

  // Round caps on tube ends (and the branch-point knot): instanced spheres.
  const capGeo = new THREE.SphereGeometry(1, 16, 12);
  const capMat = new THREE.MeshPhysicalMaterial({ roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 });
  const caps = new THREE.InstancedMesh(capGeo, capMat, 64);
  caps.frustumCulled = false;
  scene.add(caps);

  // Spliceosome: translucent soft spheres (own material each, for opacity).
  const blobGeo = new THREE.SphereGeometry(1, 40, 28);
  const blobs = [];
  for (let k = 0; k < MAX_BLOBS; k++) {
    const m = new THREE.Mesh(blobGeo, new THREE.MeshPhysicalMaterial({ transparent: true, depthWrite: false, roughness: 0.55, clearcoat: 0.4, sheen: 1 }));
    m.renderOrder = 2;
    scene.add(m);
    blobs.push(m);
  }

  const C = { exon: new THREE.Color(), intron: new THREE.Color(), splice: new THREE.Color() };
  let dark = false;
  function setPalette(p) {
    C.exon.setStyle(p.exon);
    C.intron.setStyle(p.intron);
    C.splice.setStyle(p.splice);
    dark = p.dark;
    scene.environmentIntensity = dark ? 0.8 : 0.65; // keep the palette colours, add gloss
    for (const b of blobs) {
      b.material.color.copy(C.splice);
      b.material.sheenColor.copy(C.splice);
      b.material.emissive.copy(C.splice).multiplyScalar(dark ? 0.25 : 0);
    }
  }
  setPalette(palette);

  let w = 0;
  let h = 0;
  function frameCamera(time) {
    const view = makeView(w, h);
    const dist = h / view.scale / 2 / Math.tan((FOV * Math.PI) / 360);
    const yaw = 0.14 * Math.sin(time * 0.13);
    const pitch = 0.08 + 0.04 * Math.sin(time * 0.1);
    camera.aspect = w / h;
    camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, WORLD.centerY + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
    camera.lookAt(0, WORLD.centerY, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(); // keeps project() exact even before the first draw
  }

  // --- tube building -------------------------------------------------------
  const V = (i, P) => new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
  let nv = 0; // vertices written
  let ni = 0; // indices written
  let nc = 0; // caps written
  const m4 = new THREE.Matrix4();
  const tmpC = new THREE.Color();
  const T = new THREE.Vector3();
  const Nn = new THREE.Vector3();
  const B = new THREE.Vector3();
  const Q = new THREE.Vector3();

  function cap(p, r, c) {
    if (nc >= caps.count || r < 1e-4) return;
    caps.setMatrixAt(nc, m4.makeScale(r, r, r).setPosition(p));
    caps.setColorAt(nc++, c);
  }

  // chain: bead indices; closed: true for the lariat loop.
  function tube(chain, closed, state, tint) {
    const { positions: P, alpha } = state;
    const n = chain.length;
    if (n < 2) return;
    const pts = chain.map((i) => V(i, P));
    const curve = new THREE.CatmullRomCurve3(pts, closed, 'centripetal');
    const span = closed ? n : n - 1;
    const rings = closed ? n * SUB : span * SUB + 1;
    if (nv / RAD + rings > MAX_RINGS) return;
    const samples = [];
    for (let s = 0; s < rings; s++) {
      const t = s / (closed ? rings : rings - 1);
      const f = t * span;
      const i0 = Math.min(Math.floor(f), n - 1);
      const i1 = closed ? (i0 + 1) % n : Math.min(i0 + 1, n - 1);
      const u = f - i0;
      const attr = (k) => {
        const b = chain[k];
        const ex = BEADS[b].kind === 'exon';
        const c = tint.has(b) ? C.splice : ex ? C.exon : C.intron;
        return { r: (ex ? R_EXON : R_INTRON) * (0.35 + 0.65 * alpha[b]), c, a: alpha[b] };
      };
      const A0 = attr(i0);
      const A1 = attr(i1);
      samples.push({ p: curve.getPoint(t), r: A0.r + (A1.r - A0.r) * u, c: A0.c.clone().lerp(A1.c, u), a: A0.a + (A1.a - A0.a) * u });
    }
    // Parallel-transport frames, then rings of vertices.
    const base = nv;
    Nn.set(0, 0, 1);
    for (let s = 0; s < rings; s++) {
      const prev = samples[closed ? (s - 1 + rings) % rings : Math.max(0, s - 1)].p;
      const next = samples[closed ? (s + 1) % rings : Math.min(rings - 1, s + 1)].p;
      T.subVectors(next, prev).normalize();
      Nn.addScaledVector(T, -Nn.dot(T));
      if (Nn.lengthSq() < 1e-8) Nn.set(T.y, -T.x, 0);
      Nn.normalize();
      B.crossVectors(T, Nn);
      const { p, r, c, a } = samples[s];
      for (let k = 0; k < RAD; k++) {
        const th = (k / RAD) * Math.PI * 2;
        Q.copy(Nn).multiplyScalar(Math.cos(th)).addScaledVector(B, Math.sin(th));
        nrm.set([Q.x, Q.y, Q.z], nv * 3);
        pos.set([p.x + Q.x * r, p.y + Q.y * r, p.z + Q.z * r], nv * 3);
        col.set([c.r, c.g, c.b, a], nv * 4);
        nv++;
      }
    }
    const segs = closed ? rings : rings - 1;
    for (let s = 0; s < segs; s++) {
      const r0 = base + s * RAD;
      const r1 = base + ((s + 1) % rings) * RAD;
      for (let k = 0; k < RAD; k++) {
        const k1 = (k + 1) % RAD;
        idx.set([r0 + k, r0 + k1, r1 + k, r0 + k1, r1 + k1, r1 + k], ni); // outward-facing
        ni += 6;
      }
    }
    if (!closed) {
      cap(samples[0].p, samples[0].r, samples[0].c);
      cap(samples[rings - 1].p, samples[rings - 1].r, samples[rings - 1].c);
    }
  }

  function render(state) {
    if (!w || !h) return;
    frameCamera(state.time);
    nv = ni = nc = 0;

    // Linked list of bonds (sequential bonds and exon–exon junctions).
    const next = new Int16Array(N).fill(-1);
    const prev = new Int16Array(N).fill(-1);
    const branch = new Map(); // ss5 bead -> branch-point bead
    for (const [i, j, , kind] of state.bonds) {
      if (kind === 'branch') branch.set(i, j);
      else {
        next[i] = j;
        prev[j] = i;
      }
    }
    const looped = new Set();
    const tint = new Set();
    for (const [i, j] of branch) tint.add(i).add(j);

    for (let s = 0; s < N; s++) {
      if (prev[s] !== -1 || next[s] === -1) continue;
      const chain = [s];
      for (let k = s; next[k] !== -1; ) chain.push((k = next[k]));
      const bp = branch.get(s);
      const at = bp == null ? -1 : chain.indexOf(bp);
      if (at > 0) {
        // Lariat: closed loop ss5 … branch point, then the tail on from there.
        looped.add(s);
        tube(chain.slice(0, at + 1), true, state, tint);
        tube(chain.slice(at), false, state, tint);
        cap(V(bp, state.positions), R_INTRON * 1.9 * state.alpha[bp], C.splice);
      } else tube(chain, false, state, tint);
    }
    for (const [i, j] of branch) if (!looped.has(i)) tube([i, j], false, state, tint); // safety: draw the link anyway

    for (const name of ['position', 'normal', 'color']) {
      const at = geometry.attributes[name];
      at.clearUpdateRanges();
      at.addUpdateRange(0, nv * at.itemSize);
      at.needsUpdate = true;
    }
    geometry.index.clearUpdateRanges();
    geometry.index.addUpdateRange(0, ni);
    geometry.index.needsUpdate = true;
    geometry.setDrawRange(0, ni);
    caps.count = nc;
    caps.instanceMatrix.needsUpdate = true;
    if (caps.instanceColor) caps.instanceColor.needsUpdate = true;

    blobs.forEach((m, k) => {
      const b = state.blobs[k];
      m.visible = !!b;
      if (!b) return;
      m.position.set(b.x, b.y, b.z);
      m.scale.setScalar(b.r);
      m.material.opacity = (dark ? 0.32 : 0.26) * b.a;
    });
    renderer.render(scene, camera);
    caps.count = 64; // keep capacity for next frame's setMatrixAt
  }

  const v3 = new THREE.Vector3();
  return {
    render,
    resize(width, height, ratio) {
      w = width;
      h = height;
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
      tubeMat.dispose();
      capGeo.dispose();
      capMat.dispose();
      caps.dispose();
      blobGeo.dispose();
      blobs.forEach((b) => b.material.dispose());
      envMap.dispose();
      room.dispose?.();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
