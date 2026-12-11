// Mock F: "Porcelain ribbon". The helix's two backbones are glossy twisted
// ribbons (like a protein cartoon) joined by glossy rungs; the story is drawn
// in the same porcelain-gloss language: beads, pins, blocks, tiles.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { NBP, PAIR_CLASS, pairPoints, createPose, fitCamera } from '../../framework/helix.js';
import { storyFrame } from '../../framework/story.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function createScene(canvas, { reducedMotion, colors }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NoToneMapping;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
  const key = new THREE.DirectionalLight(0xffffff, 1.2);
  key.position.set(2, 3, 4);
  scene.add(key, new THREE.AmbientLight(0xffffff, 0.35));

  const C = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, new THREE.Color(v)]));
  const BG = C.bg;
  const gloss = (color, extra = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 1.1, ...extra });

  // ---------- helix: two ribbons + rungs ----------
  const helix = new THREE.Group();
  scene.add(helix);
  const SAMPLES = (NBP - 1) * 4 + 1;
  const ribbonMats = [gloss(C.backboneA, { side: THREE.DoubleSide }), gloss(C.backboneB, { side: THREE.DoubleSide, transparent: true })];
  const ribbons = ribbonMats.map((m) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SAMPLES * 2 * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(SAMPLES * 2 * 3), 3));
    const idx = [];
    for (let s = 0; s < SAMPLES - 1; s++) {
      const a = s * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, m);
    helix.add(mesh);
    return mesh;
  });
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 10, 1);
  const rungMat = gloss(0xffffff);
  const rungs = new THREE.InstancedMesh(cyl, rungMat, NBP * 2);
  helix.add(rungs);

  const pa = [0, 0, 0];
  const pb = [0, 0, 0];
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const vt = new THREE.Vector3();
  const vn = new THREE.Vector3();
  const vw = new THREE.Vector3();
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const vs = new THREE.Vector3();
  const vm = new THREE.Vector3();
  const col = new THREE.Color();
  const glow = new Float32Array(NBP);
  const glowT = new Float32Array(NBP);
  const mids = new Float32Array(NBP * 3);
  let builtUnwind = -1;

  function setCyl(mesh, i, a, b, r) {
    vt.subVectors(b, a);
    const len = vt.length();
    if (len < 1e-6 || r <= 0) {
      m4.makeScale(0, 0, 0);
      mesh.setMatrixAt(i, m4);
      return;
    }
    v1.addVectors(a, b).multiplyScalar(0.5);
    q.setFromUnitVectors(up, vt.divideScalar(len));
    vs.set(r, len, r);
    m4.compose(v1, q, vs);
    mesh.setMatrixAt(i, m4);
  }

  function buildHelix(unwind) {
    // ribbons (positions + normals), rebuilt only when the unwinding changes
    for (let strand = 0; strand < 2; strand++) {
      const pos = ribbons[strand].geometry.attributes.position.array;
      const nor = ribbons[strand].geometry.attributes.normal.array;
      const width = 0.05 * (1 - 0.6 * unwind);
      for (let s = 0; s < SAMPLES; s++) {
        const fi = s / 4;
        pairPoints(fi, unwind, pa, pb);
        const p = strand === 0 ? pa : pb;
        pairPoints(Math.min(NBP - 1, fi + 0.25), unwind, pa, pb);
        const pn = strand === 0 ? pa : pb;
        v1.set(p[0], p[1], p[2]);
        vt.set(pn[0] - p[0], pn[1] - p[1], pn[2] - p[2]).normalize();
        // ribbon width runs along the radial direction (axis -> backbone)
        vw.set(0, p[1], p[2]);
        if (vw.lengthSq() < 1e-6) vw.set(0, 1, 0);
        vw.normalize();
        vn.crossVectors(vt, vw).normalize();
        const k = s * 6;
        pos[k] = v1.x - vw.x * width;
        pos[k + 1] = v1.y - vw.y * width;
        pos[k + 2] = v1.z - vw.z * width;
        pos[k + 3] = v1.x + vw.x * width;
        pos[k + 4] = v1.y + vw.y * width;
        pos[k + 5] = v1.z + vw.z * width;
        nor[k] = nor[k + 3] = vn.x;
        nor[k + 1] = nor[k + 4] = vn.y;
        nor[k + 2] = nor[k + 5] = vn.z;
      }
      ribbons[strand].geometry.attributes.position.needsUpdate = true;
      ribbons[strand].geometry.attributes.normal.needsUpdate = true;
      ribbons[strand].geometry.computeBoundingSphere();
    }
    builtUnwind = unwind;
  }

  function updateRungs(unwind, alphaB) {
    for (let i = 0; i < NBP; i++) {
      pairPoints(i, unwind, pa, pb);
      v1.set(pa[0], pa[1], pa[2]);
      v2.set(pb[0], pb[1], pb[2]);
      vm.addVectors(v1, v2).multiplyScalar(0.5);
      mids[i * 3] = vm.x;
      mids[i * 3 + 1] = vm.y;
      mids[i * 3 + 2] = vm.z;
      const r = 0.011 * alphaB;
      setCyl(rungs, NBP + i, v2, vm, r); // (setCyl reuses v1 as scratch, so do strand B first)
      v1.set(pa[0], pa[1], pa[2]);
      setCyl(rungs, i, v1, vm, r);
      glow[i] += (glowT[i] - glow[i]) * 0.15;
      const base = PAIR_CLASS[i] ? C.gc : C.at;
      col.copy(base).lerp(C.highlight, glow[i]);
      rungs.setColorAt(i, col);
      col.copy(base).multiplyScalar(0.82).lerp(C.highlight, glow[i]);
      rungs.setColorAt(NBP + i, col);
    }
    rungs.instanceMatrix.needsUpdate = true;
    rungs.instanceColor.needsUpdate = true;
  }

  // ---------- story primitives (glossy) ----------
  const sphere = new THREE.SphereGeometry(1, 14, 10);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const beadMat = gloss(0xffffff);
  const beads = new THREE.InstancedMesh(sphere, beadMat, 3 * 120 + 1400 + 64 * 40);
  const blocks = new THREE.InstancedMesh(box, gloss(0xffffff), 600);
  const sticks = new THREE.InstancedMesh(cyl, gloss(0xffffff), 400);
  const CAP = { beads: beads.count, blocks: blocks.count, sticks: sticks.count };
  const glowMat = new THREE.SpriteMaterial({ map: radialTexture(), color: C.reporter, transparent: true, depthWrite: false });
  const glowSprite = new THREE.Sprite(glowMat);
  scene.add(beads, blocks, sticks, glowSprite);
  // instance counts change every frame, so skip the (stale) bounding-sphere culling
  for (const m of [beads, blocks, sticks, rungs]) m.frustumCulled = false;
  const ROLE = {
    strand: C.strand,
    candidate: C.candidate,
    site: C.site,
    siteFaint: C.muted,
    bar: C.muted,
    barUsed: C.strand,
    arcCis: C.strand,
    arcTrans: C.muted,
    drop: C.muted,
    link: C.muted,
    linkWin: C.site,
    splice: C.site,
    corr: C.muted,
  };
  const NUC = [C.nuc0, C.nuc1, C.nuc2, C.nuc3];
  const tileCol = new THREE.Color();

  function drawStory(f) {
    let b = 0;
    let k = 0;
    let s = 0;
    const bead = (x, y, z, r, color, a) => {
      if (a <= 0.02 || b >= CAP.beads) return;
      v1.set(x, y, z);
      vs.setScalar(r * (0.4 + 0.6 * a));
      q.identity();
      m4.compose(v1, q, vs);
      beads.setMatrixAt(b, m4);
      col.copy(color).lerp(BG, 1 - a);
      beads.setColorAt(b++, col);
    };
    const block = (x, y, z, sx, sy, sz, color, a) => {
      if (a <= 0.02 || k >= CAP.blocks) return;
      v1.set(x, y, z);
      vs.set(sx, sy, sz);
      q.identity();
      m4.compose(v1, q, vs);
      blocks.setMatrixAt(k, m4);
      col.copy(color).lerp(BG, 1 - a);
      blocks.setColorAt(k++, col);
    };
    const stick = (ax, ay, az, bx, by, bz, r, color, a) => {
      if (a <= 0.02 || s >= CAP.sticks) return;
      v1.set(ax, ay, az);
      v2.set(bx, by, bz);
      setCyl(sticks, s, v1, v2, r);
      col.copy(color).lerp(BG, 1 - a);
      sticks.setColorAt(s++, col);
    };

    for (const st of f.strands) {
      const n = st.pts.length / 3;
      for (let i = 0; i < n; i++) {
        const exon = !st.exonRanges || st.exonRanges.some(([a, z]) => i >= a && i <= z);
        bead(st.pts[i * 3], st.pts[i * 3 + 1], st.pts[i * 3 + 2], exon ? 0.016 : 0.011, exon ? ROLE[st.role] : C.muted, st.alpha);
      }
    }
    for (const p of f.pins) {
      stick(p.x, p.y, p.z, p.x, p.y + p.h, p.z, 0.004, ROLE[p.role] ?? C.candidate, p.alpha);
      bead(p.x, p.y + p.h, p.z, 0.016, ROLE[p.role] ?? C.candidate, p.alpha);
    }
    for (const bar of f.bars) block(bar.x, bar.y + bar.h / 2 + 0.012, bar.z, 0.034, Math.max(0.002, bar.h), 0.034, ROLE[bar.role], bar.alpha);
    if (f.points) {
      const { pos, alpha, role, count } = f.points;
      for (let j = 0; j < count; j++) bead(pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2], role[j] === 2 ? 0.011 : 0.007, role[j] === 2 ? C.candidate : role[j] ? C.strand : C.muted, alpha[j]);
    }
    if (f.track) stick(f.track.x0, f.track.y, 0, f.track.x1, f.track.y, 0, 0.004, C.strand, f.track.alpha);
    for (const a of f.arcs) {
      const N = a.h === 0 ? 10 : 22;
      const upto = Math.round(N * a.progress);
      for (let j = 0; j <= upto; j++) {
        const u = j / N;
        const x = a.a[0] + (a.b[0] - a.a[0]) * u;
        const y = a.a[1] + (a.b[1] - a.a[1]) * u + Math.sin(Math.PI * u) * a.h;
        const z = a.a[2] + (a.b[2] - a.a[2]) * u;
        bead(x, y, z, a.role === 'splice' || a.role === 'linkWin' ? 0.008 : 0.005, ROLE[a.role] ?? C.muted, a.alpha);
      }
    }
    for (const c of f.cubes) block(c.x, c.y, c.z, c.size, c.size, c.size, NUC[c.colorIdx], c.alpha);
    for (const t of f.tiles) {
      tileCol.copy(C.tileHi).lerp(C.tileLo, t.rank);
      if (t.highlight === 1) tileCol.copy(C.site);
      if (t.highlight === 2) tileCol.copy(C.candidate);
      block(t.x, t.y, t.z, t.w, t.h, 0.012, tileCol, t.alpha);
    }
    for (const m of [beads, blocks, sticks]) {
      m.count = m === beads ? b : m === blocks ? k : s;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    if (f.glow) {
      glowSprite.visible = f.glow.alpha > 0.01;
      glowSprite.position.set(f.glow.x, f.glow.y, f.glow.z);
      glowSprite.scale.setScalar(f.glow.r * 2.2);
      glowMat.opacity = f.glow.alpha;
    } else glowSprite.visible = false;
  }
  // allocate colour buffers once
  for (const m of [beads, blocks, sticks]) {
    m.setColorAt(0, col.set(0xffffff));
    m.count = 0;
  }
  rungs.setColorAt(0, col.set(0xffffff));

  // ---------- frame ----------
  const pose = createPose();
  let width = 1;
  let height = 1;
  let region = { centerX: 0.5, centerY: 0.5, regionW: 0.9, regionH: 0.8 };
  let hoverPx = null;

  function update(phase, time, dt) {
    const heroT = 1 - smooth(0.15, 0.95, phase);
    pose.apply(helix, heroT, dt, { autoSpin: !reducedMotion, heroScale: 1.85, roll: -1.32 });
    const unwind = smooth(0.55, 1.2, phase);
    const helixAlpha = 1 - smooth(1.15, 1.35, phase);
    helix.visible = helixAlpha > 0.01;
    if (helix.visible) {
      if (Math.abs(unwind - builtUnwind) > 0.002 || builtUnwind < 0) buildHelix(unwind);
      ribbonMats[1].opacity = 1 - unwind;
      ribbons[1].visible = unwind < 0.98;
      updateHover();
      updateRungs(unwind, 1 - unwind);
    }
    drawStory(storyFrame(phase, time));
  }

  // hover: rungs near the cursor light up (no labels)
  function updateHover() {
    if (!hoverPx) {
      glowT.fill(0);
      return;
    }
    helix.updateMatrixWorld();
    for (let i = 0; i < NBP; i++) {
      v1.set(mids[i * 3], mids[i * 3 + 1], mids[i * 3 + 2]).applyMatrix4(helix.matrixWorld).project(camera);
      const sx = (v1.x * 0.5 + 0.5) * width;
      const sy = (-v1.y * 0.5 + 0.5) * height;
      const d = Math.hypot(sx - hoverPx[0], sy - hoverPx[1]);
      glowT[i] = Math.exp(-(d * d) / (2 * 45 * 45));
    }
  }

  return {
    update,
    render: () => renderer.render(scene, camera),
    resize(w, h, dpr, reg) {
      width = w;
      height = h;
      region = reg;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      fitCamera(camera, w, h, region, { elevation: 0.12 });
    },
    drag: (dx, dy) => pose.drag(dx, dy),
    dragStart: () => (pose.dragging = true),
    dragEnd: () => (pose.dragging = false),
    pointer(px, py, w, h) {
      hoverPx = [px, py];
      pose.lean((px / w - 0.5) * 2, (py / h - 0.5) * 2);
    },
    leave() {
      hoverPx = null;
      pose.lean(0, 0);
    },
    dispose() {
      [cyl, sphere, box, ...ribbons.map((r) => r.geometry)].forEach((g) => g.dispose());
      [...ribbonMats, rungMat, beadMat, blocks.material, sticks.material, glowMat].forEach((m) => m.dispose());
      glowMat.map.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}

function radialTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
