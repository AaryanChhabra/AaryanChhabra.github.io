// Variant: Space-filling (three.js).
// Look: a CPK / space-filling molecule model. Every nucleotide is one matte
// sphere (InstancedMesh), big enough that neighbours overlap, so the strand
// reads as a bumpy molecular chain. Exons in the exon colour, introns in the
// intron colour; within each, purines (A, G) are slightly larger than
// pyrimidines (C, U) and every letter has its own shade, which gives the
// speckled look of a real molecular model. A fading nucleotide shrinks away.
// The 2'-5' branch link is a small sphere in the spliceosome colour between the
// two linked nucleotides. The spliceosome is a lumpy, slightly translucent
// cluster of larger "protein" spheres (blobPoints). Soft hemisphere light plus
// one directional light.
// Bonds: in a space-filling model a bond is two atoms touching. Bonded
// neighbours sit 0.026 apart and spheres are about 0.045 wide, so they touch;
// cut ends move apart. Nothing else is drawn between nucleotides.
import * as THREE from 'three';
import { BEADS, N, blobPoints } from '../model.js';
import { makeView, WORLD } from '../view.js';

const FOV = 28;
const R_NT = 0.0215; // nucleotide radius
const LUMPS = 14; // protein spheres per spliceosome blob
const MAX_BLOBS = 8;
const SIZE = { A: 1.08, G: 1.1, C: 0.94, U: 0.92 }; // purines bigger
const SHADE = { A: 0.07, G: -0.05, C: 0.03, U: -0.09 }; // lightness offsets

export function create(mount, { palette }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  mount.append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 50);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.6);
  const sun = new THREE.DirectionalLight(0xffffff, 1.9);
  sun.position.set(-1.2, 2, 2.5);
  scene.add(hemi, sun);

  const sphere = new THREE.SphereGeometry(1, 24, 16);
  const ntMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0 });
  const nts = new THREE.InstancedMesh(sphere, ntMat, N + 8);
  nts.frustumCulled = false;
  const protMat = new THREE.MeshStandardMaterial({ roughness: 0.7, transparent: true, opacity: 0.82, depthWrite: false });
  const prot = new THREE.InstancedMesh(sphere, protMat, MAX_BLOBS * LUMPS);
  prot.frustumCulled = false;
  prot.renderOrder = 2;
  scene.add(nts, prot);

  const C = { exon: new THREE.Color(), intron: new THREE.Color(), splice: new THREE.Color() };
  const ntColors = []; // per-nucleotide colour (depends on palette)
  let dark = false;
  function setPalette(p) {
    C.exon.setStyle(p.exon);
    C.intron.setStyle(p.intron);
    C.splice.setStyle(p.splice);
    dark = p.dark;
    hemi.groundColor.set(dark ? 0x111111 : 0x777777);
    hemi.intensity = dark ? 1.3 : 1.6;
    const hsl = {};
    for (let i = 0; i < N; i++) {
      const c = (BEADS[i].kind === 'exon' ? C.exon : C.intron).clone();
      c.getHSL(hsl);
      c.setHSL(hsl.h, hsl.s, Math.min(0.92, Math.max(0.05, hsl.l + (SHADE[BEADS[i].letter.toUpperCase()] ?? 0))));
      ntColors[i] = c;
    }
  }
  setPalette(palette);

  let w = 0;
  let h = 0;
  function frameCamera(time) {
    const view = makeView(w, h);
    const dist = h / view.scale / 2 / Math.tan((FOV * Math.PI) / 360);
    const yaw = 0.14 * Math.sin(time * 0.13);
    const pitch = 0.1 + 0.04 * Math.sin(time * 0.1);
    camera.aspect = w / h;
    camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, WORLD.centerY + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
    camera.lookAt(0, WORLD.centerY, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(); // keeps project() exact even before the first draw
  }

  const m4 = new THREE.Matrix4();
  const tmp = new THREE.Color();
  function render(state) {
    if (!w || !h) return;
    frameCamera(state.time);
    const { positions: P, alpha, brightness, bonds, blobs, time } = state;

    // Nucleotides: scale by alpha so fading ones shrink away.
    let n = 0;
    for (let i = 0; i < N; i++) {
      const a = alpha[i];
      if (a <= 0.01) continue;
      const exon = BEADS[i].kind === 'exon';
      const r = R_NT * (SIZE[BEADS[i].letter.toUpperCase()] ?? 1) * (exon ? 1 : 0.88) * Math.sqrt(a);
      nts.setMatrixAt(n, m4.makeScale(r, r, r).setPosition(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]));
      // Introns a touch dimmer via state.brightness.
      nts.setColorAt(n++, tmp.copy(ntColors[i]).multiplyScalar(0.75 + 0.25 * brightness[i]));
    }
    // The 2'-5' branch link: a small sphere bridging the two linked nucleotides
    // (nudged towards the viewer so it is not buried inside them).
    for (const [i, j, a, kind] of bonds) {
      if (kind !== 'branch' || n >= nts.instanceMatrix.count) continue;
      const r = R_NT * 0.75 * a;
      nts.setMatrixAt(n, m4.makeScale(r, r, r).setPosition((P[i * 3] + P[j * 3]) / 2, (P[i * 3 + 1] + P[j * 3 + 1]) / 2, (P[i * 3 + 2] + P[j * 3 + 2]) / 2 + R_NT * 0.6));
      nts.setColorAt(n++, C.splice);
    }
    nts.count = n;
    nts.instanceMatrix.needsUpdate = true;
    if (nts.instanceColor) nts.instanceColor.needsUpdate = true;

    // Spliceosome: lumpy clusters of protein spheres.
    let k = 0;
    for (const b of blobs) {
      const lumps = blobPoints(b, LUMPS, time * 0.3);
      lumps.forEach((q, li) => {
        if (k >= MAX_BLOBS * LUMPS) return;
        const r = b.r * (0.32 + 0.16 * ((li * 7) % 5) / 4) * b.a;
        prot.setMatrixAt(k, m4.makeScale(r, r, r).setPosition(q.x, q.y, q.z));
        prot.setColorAt(k++, C.splice);
      });
    }
    prot.count = k;
    prot.instanceMatrix.needsUpdate = true;
    if (prot.instanceColor) prot.instanceColor.needsUpdate = true;
    protMat.opacity = dark ? 0.78 : 0.82;

    renderer.render(scene, camera);
    nts.count = N + 8; // restore capacity for next frame
    prot.count = MAX_BLOBS * LUMPS;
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
      sphere.dispose();
      ntMat.dispose();
      protMat.dispose();
      nts.dispose();
      prot.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
