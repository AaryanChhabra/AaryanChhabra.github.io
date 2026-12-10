// Concept A scene: one three.js scene that tells the whole story.
//
//   phase 0–1  hero: an interactive DNA double helix (drag to turn, leans toward
//              the cursor, hovered base pairs light up); it then settles
//              horizontally and pulls back to show the whole gene
//   phase 1–2  unwinding: a transcription bubble (~14 bp) opens where the gene begins
//   phase 2–3  transcription: the bubble travels 5'->3'; RNA grows off the template
//              strand (briefly paired with it, then peeling away); the helix closes
//              again behind the bubble
//   phase 3–7  the released pre-mRNA is spliced by the shared model (src/hero/model.js)
//
// Biology notes: the helix carries the same gene as the pre-mRNA: the coding
// strand has the RNA's letters with T for U, the template strand is its
// complement. Right-handed, 10.5 bp per turn, the second backbone offset to
// give a minor and a major groove.
import * as THREE from 'three';
import { BEADS, N, SPACING, getState } from '../../../hero/model.js';

const S = SPACING;
const X0 = -((N - 1) * S) / 2;
const AXIS_Y = -0.15; // DNA axis height (the RNA settles at y ≈ 0 above it)
const R = 0.075; // helix radius
const TWIST = (2 * Math.PI) / 10.5; // 10.5 bp per turn
const GROOVE = 2.35; // angular offset of the second backbone (minor groove side)
const BUBBLE = 7; // half-width of the transcription bubble, in bp
const HYBRID = 8; // RNA–DNA hybrid length inside the bubble, in bp
const WORLD_CENTER = new THREE.Vector3(0, 0.25, 0);
const COMP = { A: 'T', T: 'A', G: 'C', C: 'G' };

export const DNA = BEADS.map((b) => {
  const coding = b.letter.toUpperCase().replace('U', 'T');
  return { coding, template: COMP[coding] };
});

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

// Map story phase (3..7) to splicing progress p.
export function phaseToP(phase) {
  if (phase < 3.1) return 0.13;
  if (phase < 4) return lerp(0.13, 0.35, (phase - 3.1) / 0.9);
  if (phase < 5) return lerp(0.35, 0.6, phase - 4);
  if (phase < 6) return lerp(0.6, 0.8, phase - 5);
  return lerp(0.8, 1, clamp01((phase - 6) / 0.6));
}

export function createScene(canvas, { colors, reducedMotion }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);

  scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x1a2240, 1.4));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(1.5, 2.5, 3);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x8fb4ff, 1.0);
  rim.position.set(-2, -1, -2);
  scene.add(rim);

  // ---------- DNA ----------
  const sphereGeo = new THREE.SphereGeometry(1, 14, 10);
  const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1);
  const dnaMat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.05, transparent: true });
  const backbone = new THREE.InstancedMesh(sphereGeo, dnaMat, 2 * N);
  const rungs = new THREE.InstancedMesh(cylGeo, dnaMat, 2 * N);
  const dnaGroup = new THREE.Group();
  dnaGroup.add(backbone, rungs);
  scene.add(dnaGroup);

  const polyMat = new THREE.MeshStandardMaterial({ color: colors.ink, transparent: true, opacity: 0.12, roughness: 1, depthWrite: false });
  const polymerase = new THREE.Mesh(sphereGeo, polyMat);
  polymerase.scale.setScalar(0.1);
  scene.add(polymerase);

  // ---------- RNA (transcript, then the splicing model) ----------
  const rnaMat = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.05 });
  const rnaBeads = new THREE.InstancedMesh(sphereGeo, rnaMat, N);
  const rnaBonds = new THREE.InstancedMesh(cylGeo, rnaMat, N + 8);
  scene.add(rnaBeads, rnaBonds);
  const clusterMat = new THREE.MeshStandardMaterial({ color: colors.splice, emissive: colors.splice, emissiveIntensity: 0.35, transparent: true, opacity: 0.3, roughness: 0.9, depthWrite: false });
  const clusters = [0, 1].map(() => {
    const m = new THREE.Mesh(sphereGeo, clusterMat);
    m.visible = false;
    scene.add(m);
    return m;
  });

  // Colours
  const C = {};
  function setColors(c) {
    for (const k of ['ink', 'at', 'gc', 'exon', 'intron', 'splice', 'backbone']) C[k] = new THREE.Color(c[k]);
    C.atDark = C.at.clone().multiplyScalar(0.7);
    C.gcDark = C.gc.clone().multiplyScalar(0.7);
    C.white = new THREE.Color(0xffffff);
    clusterMat.color.copy(C.splice);
    clusterMat.emissive.copy(C.splice);
  }
  setColors(colors);

  // Scratch objects (no per-frame allocation in the hot loops)
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vd = new THREE.Vector3();
  const vm = new THREE.Vector3();
  const vs = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const col = new THREE.Color();
  const rungMid = new Float32Array(N * 3);
  const glow = new Float32Array(N);
  const glowTarget = new Float32Array(N);

  function setCylinder(mesh, i, a, b, radius) {
    vd.subVectors(b, a);
    const len = vd.length();
    if (len < 1e-6 || radius <= 0) {
      m4.makeScale(0, 0, 0);
      mesh.setMatrixAt(i, m4);
      return;
    }
    vm.addVectors(a, b).multiplyScalar(0.5);
    q.setFromUnitVectors(up, vd.divideScalar(len));
    vs.set(radius, len, radius);
    m4.compose(vm, q, vs);
    mesh.setMatrixAt(i, m4);
  }
  function setSphere(mesh, i, p, radius) {
    vs.setScalar(radius);
    q.identity();
    m4.compose(p, q, vs);
    mesh.setMatrixAt(i, m4);
  }

  // Bubble: c = centre in bp, amp = how open (0..1)
  function updateDNA(c, amp, hovered) {
    for (let i = 0; i < N; i++) {
      const x = X0 + i * S;
      const th = i * TWIST;
      const s = amp * (1 - smooth(BUBBLE - 2, BUBBLE + 2, Math.abs(i - c)));
      // closed helix -> open single strands
      va.set(x, lerp(AXIS_Y + R * Math.cos(th), AXIS_Y + 0.11, s), lerp(R * Math.sin(th), -0.05, s));
      vb.set(x, lerp(AXIS_Y + R * Math.cos(th + GROOVE), AXIS_Y - 0.1, s), lerp(R * Math.sin(th + GROOVE), 0.04, s));
      setSphere(backbone, i, va, 0.014);
      setSphere(backbone, N + i, vb, 0.014);
      // base halves meet in the middle when paired, stick out a little when open
      vm.addVectors(va, vb).multiplyScalar(0.5);
      rungMid[i * 3] = vm.x;
      rungMid[i * 3 + 1] = vm.y;
      rungMid[i * 3 + 2] = vm.z;
      vd.subVectors(vb, va).normalize();
      const halfLen = 0.045;
      e1.copy(va).addScaledVector(vd, halfLen).lerp(vm, 1 - s);
      e2.copy(vb).addScaledVector(vd, -halfLen).lerp(vm, 1 - s);
      setCylinder(rungs, i, va, e1, 0.008);
      setCylinder(rungs, N + i, vb, e2, 0.008);
      // colours: A–T one hue, G–C another; glow near the cursor; hovered pair bright
      glow[i] += (glowTarget[i] - glow[i]) * 0.2;
      const g = Math.max(glow[i], i === hovered ? 1 : 0);
      const isAT = DNA[i].coding === 'A' || DNA[i].coding === 'T';
      col.copy(isAT ? C.at : C.gc).lerp(C.white, g * 0.55);
      rungs.setColorAt(i, col);
      col.copy(isAT ? C.atDark : C.gcDark).lerp(C.white, g * 0.45);
      rungs.setColorAt(N + i, col);
      col.copy(C.backbone).lerp(C.white, g * 0.3);
      backbone.setColorAt(i, col);
      backbone.setColorAt(N + i, col);
    }
    backbone.instanceMatrix.needsUpdate = true;
    rungs.instanceMatrix.needsUpdate = true;
    backbone.instanceColor.needsUpdate = true;
    rungs.instanceColor.needsUpdate = true;
  }

  // ---------- pose (hero -> story) ----------
  const pose = { spin: 0, spinVel: 0, tilt: 0, leanX: 0, leanY: 0, leanTX: 0, leanTY: 0, dragging: false };
  const qHero = new THREE.Quaternion();
  const qTmp = new THREE.Quaternion();
  const eTmp = new THREE.Euler();
  const ID = new THREE.Quaternion();

  function updatePose(heroT, dt) {
    if (!pose.dragging && !reducedMotion) pose.spin += dt * 0.28;
    pose.spin += pose.spinVel;
    pose.spinVel *= 0.92; // inertia after a drag
    pose.leanX += (pose.leanTX - pose.leanX) * 0.08;
    pose.leanY += (pose.leanTY - pose.leanY) * 0.08;
    // hero: axis nearly vertical, leaning toward the cursor, spun by drag
    eTmp.set(pose.tilt + pose.leanY * 0.25, pose.leanX * 0.35, -1.2);
    qHero.setFromEuler(eTmp);
    qTmp.setFromAxisAngle(new THREE.Vector3(1, 0, 0), pose.spin);
    qHero.multiply(qTmp);
    dnaGroup.quaternion.slerpQuaternions(ID, qHero, heroT);
    const scale = lerp(1, 2.3, heroT);
    dnaGroup.scale.setScalar(scale);
    // keep the helix centre on WORLD_CENTER in the hero, on its axis in the story
    vd.set(0, AXIS_Y * scale, 0).applyQuaternion(dnaGroup.quaternion);
    dnaGroup.position.set(0, lerp(0, WORLD_CENTER.y - vd.y, heroT), lerp(0, -vd.z, heroT));
    dnaGroup.position.x = lerp(0, -vd.x, heroT);
  }

  // ---------- RNA ----------
  const state0 = getState(0.13); // the settled pre-mRNA, start of the splicing part
  const trail = new Float32Array(N * 3);
  const trailAlpha = new Float32Array(N);
  let lastState = null;

  function transcriptTrail(c) {
    for (let i = 0; i < N; i++) {
      const k = c - i; // how far the polymerase has moved past this nucleotide
      if (k < 0) {
        trailAlpha[i] = 0;
        continue;
      }
      trailAlpha[i] = Math.min(1, k * 0.8);
      const x = X0 + i * S;
      const u = smooth(HYBRID, HYBRID + 14, k); // 0 = paired with template, 1 = peeled away
      trail[i * 3] = x;
      trail[i * 3 + 1] = lerp(AXIS_Y - 0.045, state0.positions[i * 3 + 1], u);
      trail[i * 3 + 2] = lerp(0.06, state0.positions[i * 3 + 2], u);
    }
  }

  function drawRNA(positions, alpha, bonds, blobs) {
    let b = 0;
    for (let i = 0; i < N; i++) {
      const a = alpha[i];
      va.set(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
      const exon = BEADS[i].kind === 'exon';
      setSphere(rnaBeads, i, va, a > 0.02 ? (exon ? 0.016 : 0.011) * (0.5 + 0.5 * a) : 0);
      rnaBeads.setColorAt(i, exon ? C.exon : C.intron);
    }
    for (const [i, j, a, kind] of bonds) {
      if (b >= N + 8) break;
      va.set(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
      vb.set(positions[j * 3], positions[j * 3 + 1], positions[j * 3 + 2]);
      const both = BEADS[i].kind === 'exon' && BEADS[j].kind === 'exon';
      setCylinder(rnaBonds, b, va, vb, (kind === 'branch' ? 0.006 : both ? 0.009 : 0.0055) * a);
      rnaBonds.setColorAt(b, kind === 'branch' ? C.splice : both || kind === 'junction' ? C.exon : C.intron);
      b++;
    }
    for (; b < N + 8; b++) setCylinder(rnaBonds, b, va, va, 0);
    rnaBeads.instanceMatrix.needsUpdate = true;
    rnaBonds.instanceMatrix.needsUpdate = true;
    rnaBeads.instanceColor.needsUpdate = true;
    rnaBonds.instanceColor.needsUpdate = true;
    clusters.forEach((m, k) => {
      const bl = blobs?.[k];
      m.visible = !!bl && bl.a > 0.02;
      if (m.visible) {
        m.position.set(bl.x, bl.y, bl.z);
        m.scale.setScalar(bl.r);
        m.material.opacity = 0.3 * bl.a;
      }
    });
  }

  const trailBonds = [];
  function trailBondList() {
    trailBonds.length = 0;
    for (let i = 0; i < N - 1; i++) if (trailAlpha[i] > 0 && trailAlpha[i + 1] > 0) trailBonds.push([i, i + 1, Math.min(trailAlpha[i], trailAlpha[i + 1])]);
    return trailBonds;
  }

  // ---------- frame ----------
  let width = 1;
  let height = 1;
  let layout = { centerX: 0.66, regionW: 0.56, regionH: 0.8 };
  let hovered = -1;
  const frame = { phase: 0, skip: false, pOverride: null };

  function fitCamera() {
    const aspect = width / height;
    camera.aspect = aspect;
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const visW = 2.82 / layout.regionW; // world width across the whole canvas
    const visH = 1.25 / layout.regionH;
    const d = Math.max(visW / (2 * tan * aspect), visH / (2 * tan));
    camera.position.set(0, WORLD_CENTER.y + d * 0.1, d);
    camera.lookAt(WORLD_CENTER);
    // shift the picture so the scene sits in its region, clear of the text column
    camera.setViewOffset(width, height, -(layout.centerX - 0.5) * width, 0, width, height);
    camera.updateProjectionMatrix();
  }

  function update(time, dt) {
    const phase = frame.phase;
    const heroT = 1 - smooth(0.15, 0.95, phase);
    updatePose(heroT, dt);

    // DNA: bubble opens (1–2), travels (2–2.8); fades away (3–3.5)
    const amp = smooth(1.0, 1.8, phase);
    const c = phase < 2 ? 6 : lerp(6, N + 14, clamp01((phase - 2) / 0.8));
    const dnaFade = 1 - smooth(3.0, 3.5, phase);
    dnaGroup.visible = dnaFade > 0.01;
    dnaMat.opacity = dnaFade;
    if (dnaGroup.visible) {
      updateDNA(c, amp, hovered);
      if (heroT === 0) dnaGroup.position.y = -0.12 * (1 - dnaFade);
    }
    polymerase.visible = amp > 0.01 && c < N + 4 && dnaFade > 0.5;
    polymerase.position.set(X0 + Math.min(c, N - 1) * S, AXIS_Y, 0.02);
    polyMat.opacity = 0.14 * amp * smooth(N + 4, N - 4, c);

    // RNA
    if (phase < 2) {
      rnaBeads.visible = rnaBonds.visible = false;
      clusters.forEach((m) => (m.visible = false));
      lastState = null;
    } else if (phase < 3.1) {
      rnaBeads.visible = rnaBonds.visible = true;
      transcriptTrail(c);
      drawRNA(trail, trailAlpha, trailBondList(), null);
      lastState = null;
    } else {
      rnaBeads.visible = rnaBonds.visible = true;
      const p = frame.pOverride ?? phaseToP(phase);
      const st = getState(p, { skip: frame.skip, time: reducedMotion ? 0 : time });
      // after the story ends, the mRNA glides on and fades into the mist
      const away = smooth(6.6, 7.2, phase);
      if (away > 0) {
        for (let i = 0; i < N; i++) {
          st.positions[i * 3] += away * 1.2;
          st.alpha[i] *= 1 - away;
        }
      }
      drawRNA(st.positions, st.alpha, st.bonds, st.blobs);
      lastState = st;
    }
    return { heroT };
  }

  function render() {
    renderer.render(scene, camera);
  }

  // ---------- projection, hover, picking ----------
  function project(x, y, z) {
    vs.set(x, y, z).project(camera);
    return { x: (vs.x * 0.5 + 0.5) * width, y: (-vs.y * 0.5 + 0.5) * height, z: vs.z };
  }

  // nearest base pair to a canvas point (within radius px), or -1; also sets the glow
  function hoverAt(px, py, radius = 22) {
    if (!dnaGroup.visible) {
      glowTarget.fill(0);
      hovered = -1;
      return null;
    }
    dnaGroup.updateMatrixWorld();
    let best = -1;
    let bestD = radius;
    for (let i = 0; i < N; i++) {
      va.set(rungMid[i * 3], rungMid[i * 3 + 1], rungMid[i * 3 + 2]).applyMatrix4(dnaGroup.matrixWorld).project(camera);
      if (va.z > 1) continue;
      const sx = (va.x * 0.5 + 0.5) * width;
      const sy = (-va.y * 0.5 + 0.5) * height;
      const d = Math.hypot(sx - px, sy - py);
      glowTarget[i] = Math.exp(-(d * d) / (2 * 70 * 70)) * 0.6; // soft light around the cursor
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    hovered = best;
    if (best < 0) return null;
    const p = project(...new THREE.Vector3(rungMid[best * 3], rungMid[best * 3 + 1], rungMid[best * 3 + 2]).applyMatrix4(dnaGroup.matrixWorld).toArray());
    return { index: best, ...DNA[best], x: p.x, y: p.y };
  }
  function clearHover() {
    glowTarget.fill(0);
    hovered = -1;
  }

  function hitsMiddleExon(px, py) {
    const st = lastState;
    if (!st?.clickable) return false;
    return st.clickBeads.some((i) => {
      const p = project(st.positions[i * 3], st.positions[i * 3 + 1], st.positions[i * 3 + 2]);
      return Math.hypot(p.x - px, p.y - py) < 22;
    });
  }

  return {
    frame,
    pose,
    update,
    render,
    project,
    hoverAt,
    clearHover,
    hitsMiddleExon,
    get state() {
      return lastState;
    },
    setColors,
    resize(w, h, dpr, lay) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      layout = lay;
      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height, false);
      fitCamera();
    },
    dispose() {
      [sphereGeo, cylGeo].forEach((g) => g.dispose());
      [dnaMat, polyMat, rnaMat, clusterMat].forEach((m) => m.dispose());
      [backbone, rungs, rnaBeads, rnaBonds].forEach((m) => m.dispose());
      renderer.dispose();
    },
  };
}
