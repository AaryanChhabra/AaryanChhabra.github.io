// Mock H: "Molecular model". The helix as a space-filling (CPK-style) museum
// model: every nucleotide is a few overlapping matte spheres (a phosphate with
// two oxygens on the backbone, a sugar, and the base as a flat slab of three
// flattened spheres reaching toward its partner). Soft hemisphere + key light
// and a blurred contact shadow on an invisible table, so it reads as a
// physical object. The story is drawn in the same exhibition-model language:
// bead chains on a cord, turned pegs, blocks, bent rods, wooden-toy hexamer
// blocks, a plinth of relief tiles, boards on a turntable and a lamp that
// glows red from within. No text anywhere in the scene.
import * as THREE from 'three';
import { NBP, PAIR_CLASS, pairPoints, createPose, fitCamera } from '../../framework/helix.js';
import { storyFrame } from '../../framework/story.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
function hash(i, s = 0) {
  const x = Math.sin(i * 91.7 + s * 47.3) * 43758.5453;
  return x - Math.floor(x);
}

// hero composition: the model lies on the table at three-quarter view
const FLOOR_Y = -0.5; // the invisible table top (story box bottom is -0.45)
const TT_Y = -0.3; // the turntable platter in chapter 6

export function createScene(canvas, { reducedMotion, colors }) {
  const lite = window.innerWidth < 760 || window.matchMedia('(pointer: coarse)').matches;
  // hero: the model lies on the table (no roll), turned a little toward you
  const HERO = lite ? { scale: 1.5, roll: 0, yaw: -0.3, dx: 0.1, dy: -0.08 } : { scale: 2.15, roll: 0, yaw: -0.26, dx: 1.3, dy: -0.12 };
  const HERO_FLOOR = 0.2 + HERO.dy - 0.136 * HERO.scale; // the table top just under the model

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);

  const C = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, new THREE.Color(v)]));
  const BGC = C.bg;

  // ---------- light: soft sky/ground hemisphere, a warm key from the upper left ----------
  const hemi = new THREE.HemisphereLight(0xf3f6fa, 0x8d8576, 1.25);
  const key = new THREE.DirectionalLight(0xfff3e4, 2.6);
  key.position.set(-2.4, 4, 3.2);
  const fill = new THREE.DirectionalLight(0xdfe8ef, 0.55);
  fill.position.set(3, 0.6, 2);
  const lamp = new THREE.PointLight(C.reporter, 0, 1.6, 2); // the reporter's glow (always present: no shader recompiles)
  scene.add(hemi, key, fill, lamp);

  // ---------- geometry ----------
  const sph = new THREE.SphereGeometry(1, lite ? 12 : 22, lite ? 9 : 16);
  const sphLo = new THREE.SphereGeometry(1, lite ? 6 : 9, lite ? 5 : 7);
  const cyl = new THREE.CylinderGeometry(1, 1, 1, lite ? 8 : 12, 1);
  const disc = new THREE.CylinderGeometry(1, 1, 1, lite ? 24 : 48, 1);
  const rbox = roundedBox(0.16);
  const rslab = roundedBox(0.035); // boards and plinths: crisper edges
  const matte = (roughness) => new THREE.MeshStandardMaterial({ roughness, metalness: 0 });
  const mats = {
    backbone: matte(0.84),
    base: matte(0.62),
    bead: matte(0.74),
    grain: matte(0.8),
    rod: matte(0.55),
    block: matte(0.5),
    disc: matte(0.66),
  };

  // ---------- the helix: space-filling nucleotides ----------
  const helixRoot = new THREE.Group(); // hero yaw and placement on the table
  const helix = new THREE.Group(); // createPose drives this one
  helixRoot.add(helix);
  scene.add(helixRoot);
  const PER_BB = lite ? 2 : 3; // sugar + phosphate (+ the phosphate's free oxygen)
  const backbone = new THREE.InstancedMesh(sph, mats.backbone, NBP * 2 * PER_BB);
  const bases = new THREE.InstancedMesh(sph, mats.base, NBP * 2 * 3);
  helix.add(backbone, bases);

  const pa = [0, 0, 0];
  const pb = [0, 0, 0];
  const ha = [0, 0, 0];
  const hb = [0, 0, 0];
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const vt = new THREE.Vector3();
  const vs = new THREE.Vector3();
  const rv = new THREE.Vector3();
  const rh = new THREE.Vector3();
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const QI = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  const jc = new THREE.Color();
  const WHITE = new THREE.Color(0xffffff);
  const glow = new Float32Array(NBP);
  const glowT = new Float32Array(NBP);
  const mids = new Float32Array(NBP * 3);
  // tiny per-piece tone differences, like hand-finished parts
  const JIT = Float32Array.from({ length: 256 }, (_, k) => 0.955 + 0.09 * hash(k, 3));

  function radial(p, out, s) {
    out.set(0, p[1], p[2]);
    const l = out.length();
    if (l < 1e-4) out.set(0, s ? -1 : 1, 0);
    else out.divideScalar(l);
  }
  function putSphere(mesh, idx, x, y, z, sx, sy, sz, color) {
    v1.set(x, y, z);
    vs.set(sx, sy, sz);
    m4.compose(v1, QI, vs);
    mesh.setMatrixAt(idx, m4);
    mesh.setColorAt(idx, color);
  }

  function updateHelix(unwind, fade) {
    const u = unwind * unwind * (3 - 2 * unwind);
    const keepBase = (1 - smooth(0, 0.55, unwind)) * fade;
    const away = (1 - fade) * 0.5;
    let nb = 0;
    let ns = 0;
    for (let i = 0; i < NBP; i++) {
      const alphaB = pairPoints(i, unwind, pa, pb);
      pairPoints(i + 0.5, unwind, ha, hb);
      const mx = (pa[0] + pb[0]) / 2;
      const my = (pa[1] + pb[1]) / 2;
      const mz = (pa[2] + pb[2]) / 2;
      mids[i * 3] = mx;
      mids[i * 3 + 1] = my;
      mids[i * 3 + 2] = mz;
      glow[i] += (glowT[i] - glow[i]) * (reducedMotion ? 1 : 0.16);
      const g = glow[i];
      const lift = g * 0.024 * (1 - u);
      const baseCol = PAIR_CLASS[i] ? C.plum : C.slate;
      for (let s = 0; s < 2; s++) {
        const p = s ? pb : pa;
        const h = s ? hb : ha;
        const k = (s ? alphaB : 1) * fade;
        radial(p, rv, s);
        radial(h, rh, s);
        const jit = JIT[(i * 2 + s) & 255];
        // sugar, a little inside the backbone line
        jc.copy(C.boxwood).multiplyScalar(jit).lerp(WHITE, g * 0.32).lerp(BGC, away);
        const rS = lerp(0.0235, 0.0145, u) * k;
        putSphere(backbone, ns++, p[0] + (mx - p[0]) * 0.12 * (1 - u) + rv.x * lift, p[1] + (my - p[1]) * 0.12 * (1 - u) + rv.y * lift, p[2] + (mz - p[2]) * 0.12 * (1 - u) + rv.z * lift, rS, rS, rS, jc);
        // phosphate, between this sugar and the next, on the outside
        const out = 0.009 * (1 - u) + lift;
        const px = h[0] + rh.x * out;
        const py = h[1] + rh.y * out;
        const pz = h[2] + rh.z * out;
        const rP = lerp(0.0262, 0.0155, u) * k;
        jc.copy(C.boxwoodDark).multiplyScalar(jit).lerp(WHITE, g * 0.32).lerp(BGC, away);
        putSphere(backbone, ns++, px, py, pz, rP, rP, rP, jc);
        if (PER_BB === 3) {
          // the free oxygen: a smaller knob on the phosphate, pointing out
          const rO = 0.0138 * (1 - u) * k;
          const o = 0.0175 * (1 - u);
          putSphere(backbone, ns++, px + rh.x * o, py + rh.y * o, pz + rh.z * o, rO, rO, rO, jc);
        }
        // the base: a flat slab of three flattened spheres reaching to its partner
        jc.copy(baseCol).multiplyScalar(jit * (s ? 1.1 : 1)).lerp(WHITE, g * 0.38).lerp(BGC, away);
        for (let j = 0; j < 3; j++) {
          const f = 0.36 + j * 0.24;
          const rIn = (0.028 - j * 0.0016) * keepBase * k;
          const rAx = 0.0112 * keepBase * k;
          putSphere(bases, nb++, p[0] + (mx - p[0]) * f + rv.x * lift, p[1] + (my - p[1]) * f + rv.y * lift, p[2] + (mz - p[2]) * f + rv.z * lift, rAx, rIn, rIn, jc);
        }
      }
    }
    backbone.count = ns;
    bases.count = nb;
    for (const m of [backbone, bases]) {
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
    }
  }

  // ---------- story pieces (instanced pools) ----------
  function pool(geo, mat, cap) {
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.frustumCulled = false; // counts change every frame
    mesh.setColorAt(0, col.set(0xffffff));
    mesh.count = 0;
    scene.add(mesh);
    return { mesh, cap, n: 0 };
  }
  const beads = pool(sph, mats.bead, 2600);
  const grains = pool(sphLo, mats.grain, 1500);
  const rods = pool(cyl, mats.rod, 1800);
  const blocks = pool(rbox, mats.block, 900);
  const slabs = pool(rslab, mats.disc, 80);
  const discs = pool(disc, mats.disc, 80);
  const POOLS = [beads, grains, rods, blocks, slabs, discs];
  for (const m of [backbone, bases]) {
    m.setColorAt(0, col.set(0xffffff));
    m.frustumCulled = false;
  }

  // the reporter: a frosted globe lit red from inside, with a soft halo
  const globeMat = new THREE.MeshStandardMaterial({ color: C.frost, roughness: 0.92, metalness: 0, emissive: C.reporter, emissiveIntensity: 0 });
  globeMat.onBeforeCompile = (sh) => {
    // brighter where the surface faces you: reads as light coming from within
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance *= 0.35 + 0.95 * pow( max( dot( normal, vec3( 0.0, 0.0, 1.0 ) ), 0.0 ), 1.4 );',
    );
  };
  const globe = new THREE.Mesh(sph, globeMat);
  const haloMat = new THREE.SpriteMaterial({ map: radialTexture(), color: C.reporter, transparent: true, depthWrite: false, opacity: 0 });
  const halo = new THREE.Sprite(haloMat);
  globe.visible = halo.visible = false;
  scene.add(globe, halo);

  const ROLE = {
    strand: C.boxwood,
    candidate: C.plum,
    site: C.slateDeep,
    siteFaint: C.stone,
    bar: C.stone,
    barUsed: C.slate,
    arcCis: C.slate,
    arcTrans: C.stone,
    drop: C.stone,
    link: C.stone,
    linkWin: C.slateDeep,
    splice: C.slateDeep,
    corr: C.boxwoodDark,
  };
  const ARC_R = { arcCis: 0.0058, arcTrans: 0.0042, drop: 0.0026, link: 0.0042, linkWin: 0.0058, splice: 0.0068, corr: 0.0036 };
  const NUC = [C.slate, C.plum, C.moss, C.ochre];
  const tileCol = new THREE.Color();
  const fadeOf = (a) => (1 - a) * 0.85;

  function put(P, x, y, z, sx, sy, sz, quat, color, fadeK) {
    if (P.n >= P.cap) return;
    v1.set(x, y, z);
    vs.set(sx, sy, sz);
    m4.compose(v1, quat, vs);
    P.mesh.setMatrixAt(P.n, m4);
    col.copy(color).lerp(BGC, fadeK);
    P.mesh.setColorAt(P.n++, col);
  }
  // alpha shows as size (pieces grow in and shrink away) and as fading colour
  const bead = (x, y, z, r, color, a, P = beads) => {
    if (a <= 0.015) return;
    const s = r * smooth(0.015, 0.3, a);
    put(P, x, y, z, s, s, s, QI, color, fadeOf(a));
  };
  const rod = (ax, ay, az, bx, by, bz, r, color, a) => {
    if (a <= 0.015) return;
    vt.set(bx - ax, by - ay, bz - az);
    const len = vt.length();
    if (len < 1e-5) return;
    q.setFromUnitVectors(UP, vt.divideScalar(len));
    const rr = r * smooth(0.015, 0.3, a);
    put(rods, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, rr, len, rr, q, color, fadeOf(a));
  };
  const block = (x, y, z, sx, sy, sz, color, a, yaw = 0, P = blocks) => {
    if (a <= 0.015) return;
    const s = smooth(0.015, 0.3, a);
    if (yaw) q.setFromAxisAngle(UP, yaw);
    put(P, x, y, z, sx * s, sy * s, sz * s, yaw ? q : QI, color, fadeOf(a));
  };
  const slab = (x, y, z, sx, sy, sz, color, a) => block(x, y, z, sx, sy, sz, color, a, 0, slabs);
  const plate = (x, y, z, rx, h, rz, color, a) => {
    if (a <= 0.015) return;
    const s = smooth(0.015, 0.3, a);
    put(discs, x, y, z, rx * s, h, rz * s, QI, color, fadeOf(a));
  };
  // a turned peg: stem, a collar and a round knob. Its colour carries the
  // flicker (alpha); its size only follows the height it is given.
  const peg = (x, y, z, h, color, a) => {
    if (a <= 0.02) return;
    const fk = (1 - a) * 0.75;
    const s = smooth(0.0, 0.08, a);
    const hh = Math.max(h * 1.3, 0.002);
    vs.set(0.0052 * s, hh, 0.0052 * s);
    put(rods, x, y + hh / 2, z, vs.x, vs.y, vs.z, QI, color, fk);
    put(discs, x, y + hh * 0.58, z, 0.0105 * s, 0.0045, 0.0105 * s, QI, color, fk);
    const r = 0.0172 * s;
    put(beads, x, y + hh + 0.007, z, r, r, r, QI, color, fk);
  };

  function drawStory(f) {
    for (const P of POOLS) P.n = 0;

    // strands: beads on a cord
    for (const st of f.strands) {
      const P = st.pts;
      const n = P.length / 3;
      const ranges = st.exonRanges;
      for (let i = 0; i < n; i++) {
        let exon = true;
        if (ranges) {
          exon = false;
          for (let r = 0; r < ranges.length; r++) if (i >= ranges[r][0] && i <= ranges[r][1]) exon = true;
        }
        const base = ranges && exon ? C.slateDeep : ROLE[st.role] ?? C.boxwood;
        jc.copy(base).multiplyScalar(JIT[i & 255]);
        bead(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], ranges && !exon ? 0.014 : 0.0182, jc, st.alpha);
        if (i > 0) rod(P[i * 3 - 3], P[i * 3 - 2], P[i * 3 - 1], P[i * 3], P[i * 3 + 1], P[i * 3 + 2], 0.0055, C.boxwoodDark, st.alpha);
      }
    }

    // pins: turned pegs
    for (const p of f.pins) peg(p.x, p.y, p.z, p.h, ROLE[p.role] ?? C.plum, p.alpha);

    // bars: solid blocks standing on the beads
    for (const b of f.bars) {
      const h = Math.max(0.003, b.h);
      block(b.x, b.y + 0.014 + h / 2, b.z, 0.032, h, 0.032, ROLE[b.role], b.alpha);
    }

    // the Manhattan plot: small beads
    if (f.points) {
      const { pos, alpha, role, count } = f.points;
      for (let j = 0; j < count; j++) {
        const r = role[j];
        jc.copy(r === 2 ? C.plum : r ? C.boxwoodDark : C.stone).multiplyScalar(JIT[j & 255]);
        bead(pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2], r === 2 ? 0.0104 : 0.0068, jc, alpha[j], grains);
      }
    }

    // the genome track: a dowel with rounded ends
    if (f.track && f.track.alpha > 0.015) {
      const t = f.track;
      rod(t.x0, t.y, 0, t.x1, t.y, 0, 0.0062, C.boxwoodDark, t.alpha);
      bead(t.x0, t.y, 0, 0.0085, C.boxwoodDark, t.alpha);
      bead(t.x1, t.y, 0, 0.0085, C.boxwoodDark, t.alpha);
    }

    // arcs: thin bent rods, grown from one end, with a knob at each end
    for (const a of f.arcs) {
      if (a.progress <= 0.01 || a.alpha <= 0.015) continue;
      const N = a.h === 0 ? 8 : 22;
      const r = ARC_R[a.role] ?? 0.003;
      const c = ROLE[a.role] ?? C.stone;
      const prog = a.progress * N;
      let px = a.a[0];
      let py = a.a[1];
      let pz = a.a[2];
      if (a.role !== 'drop') bead(px, py, pz, r * 1.6, c, a.alpha);
      const steps = Math.ceil(prog - 1e-6);
      for (let j = 1; j <= steps; j++) {
        const uu = Math.min(j, prog) / N;
        const x = a.a[0] + (a.b[0] - a.a[0]) * uu;
        const y = a.a[1] + (a.b[1] - a.a[1]) * uu + Math.sin(Math.PI * uu) * a.h;
        const z = a.a[2] + (a.b[2] - a.a[2]) * uu;
        rod(px, py, pz, x, y, z, r, c, a.alpha);
        if (a.h !== 0) bead(x, y, z, r, c, a.alpha);
        px = x;
        py = y;
        pz = z;
      }
      if (a.role !== 'drop') bead(px, py, pz, r * 1.6, c, a.alpha);
    }

    // hexamers: wooden-toy blocks in four muted colours, placed by hand
    f.cubes.forEach((c, k) => block(c.x, c.y, c.z, c.size * 0.94, c.size * 0.94, c.size * 0.94, NUC[c.colorIdx], c.alpha, (hash(k, 9) - 0.5) * 0.16));

    // tiles: relief tiles (higher rank stands further out) on plinths
    if (f.tiles.length) {
      let x0 = 9;
      let x1 = -9;
      let y0 = 9;
      let y1 = -9;
      for (const t of f.tiles) {
        tileCol.copy(C.slateDeep).lerp(C.tilePale, Math.pow(t.rank, 0.75));
        let depth = 0.006 + 0.02 * (1 - t.rank);
        if (t.highlight === 1) {
          tileCol.copy(C.ink);
          depth += 0.032;
        } else if (t.highlight === 2) {
          tileCol.copy(C.plum);
          depth += 0.032;
        }
        block(t.x, t.y, t.z + depth / 2, t.w, t.h, depth, tileCol, t.alpha);
        x0 = Math.min(x0, t.x - t.w / 2);
        x1 = Math.max(x1, t.x + t.w / 2);
        y0 = Math.min(y0, t.y - t.h / 2);
        y1 = Math.max(y1, t.y + t.h / 2);
      }
      const a = f.tiles[0].alpha;
      if (f.chapter === 5) {
        // one ranking: a backing board standing on a plinth
        const cx = (x0 + x1) / 2;
        const w = x1 - x0 + 0.03;
        slab(cx, (y0 + y1) / 2, -0.008, w, y1 - y0 + 0.03, 0.014, C.boxwood, a);
        slab(cx, y0 - 0.015 - 0.026, 0.0, w + 0.05, 0.052, 0.11, C.boxwoodDark, a);
      } else if (f.chapter === 6) {
        // 25 small boards, each on its own turned post, on a turntable
        plate(0, (FLOOR_Y + TT_Y - 0.02) / 2, 0, 0.13, TT_Y - 0.02 - FLOOR_Y, 0.13, C.boxwoodDark, a);
        plate(0, TT_Y - 0.007, 0, 1.03, 0.014, 0.73, C.stone, a);
        for (let s = 0; s + 15 < f.tiles.length; s += 16) {
          let cx = 0;
          let cy = 0;
          let cz = 0;
          for (let r = 0; r < 16; r++) {
            cx += f.tiles[s + r].x;
            cy += f.tiles[s + r].y;
            cz += f.tiles[s + r].z;
          }
          cx /= 16;
          cy /= 16;
          cz /= 16;
          const half = 2 * Math.abs(f.tiles[s].y - f.tiles[s + 4].y) + 0.008;
          slab(cx, cy, cz - 0.005, half + 0.012, half + 0.012, 0.009, C.boxwood, a);
          rod(cx, TT_Y, cz, cx, cy - half / 2 - 0.004, cz, 0.0062, C.boxwoodDark, a);
          plate(cx, TT_Y + 0.004, cz, 0.016, 0.008, 0.016, C.boxwoodDark, a);
        }
      }
    }

    // the reporter lamp (chapter 7): a frosted globe beneath the gene
    if (f.chapter === 7 && f.glow && f.strands[0]) {
      const a = f.strands[0].alpha;
      const g = f.glow.alpha;
      const gx = f.glow.x;
      const gy = f.glow.y - 0.21;
      const gz = f.glow.z;
      const r = 0.082 * smooth(0.015, 0.3, a);
      globe.visible = r > 0.001;
      globe.position.set(gx, gy, gz);
      globe.scale.setScalar(r);
      globeMat.color.copy(C.frost).lerp(C.reporter, Math.min(1, g * 1.1)).lerp(BGC, fadeOf(a));
      globeMat.emissiveIntensity = g * 2.4;
      lamp.position.set(gx, gy + 0.02, gz + 0.06);
      lamp.intensity = g * 0.16;
      halo.visible = g > 0.01;
      halo.position.set(gx, gy, gz - 0.05);
      halo.scale.setScalar(0.62);
      haloMat.opacity = g * 0.62;
      plate(gx, gy - 0.082 - 0.008, gz, 0.045, 0.014, 0.045, C.boxwoodDark, a);
    } else {
      globe.visible = halo.visible = false;
      lamp.intensity = 0;
    }

    for (const P of POOLS) {
      P.mesh.count = P.n;
      P.mesh.instanceMatrix.needsUpdate = true;
      P.mesh.instanceColor.needsUpdate = true;
    }
  }

  // ---------- contact shadow: render the pieces from below, blur, lay on the table ----------
  const SH = { w: 5.4, d: 3.2, h: 0.95, res: lite ? 256 : 512 };
  const rtW = SH.res;
  const rtH = Math.round((SH.res * SH.d) / SH.w);
  const rtA = new THREE.WebGLRenderTarget(rtW, rtH);
  const rtB = new THREE.WebGLRenderTarget(rtW, rtH, { depthBuffer: false });
  rtA.texture.generateMipmaps = rtB.texture.generateMipmaps = false;
  const shadowGroup = new THREE.Group();
  shadowGroup.position.y = FLOOR_Y;
  scene.add(shadowGroup);
  const shGeo = new THREE.PlaneGeometry(SH.w, SH.d).rotateX(Math.PI / 2); // u -> +x, v -> +z
  const shMat = new THREE.MeshBasicMaterial({ color: C.shadow, alphaMap: rtA.texture, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.62 });
  const shPlane = new THREE.Mesh(shGeo, shMat);
  shPlane.renderOrder = -1;
  shadowGroup.add(shPlane);
  const shCam = new THREE.OrthographicCamera(-SH.w / 2, SH.w / 2, SH.d / 2, -SH.d / 2, 0, SH.h);
  shCam.rotation.x = Math.PI / 2; // look up from the table
  shadowGroup.add(shCam);
  const depthMat = new THREE.MeshDepthMaterial();
  depthMat.onBeforeCompile = (sh) => {
    // darkness falls off with height above the table; rgb = alpha for the alphaMap
    sh.fragmentShader = sh.fragmentShader.replace(
      'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
      'float dk = pow( 1.0 - fragCoordZ, 1.6 ); gl_FragColor = vec4( vec3( dk ), dk );',
    );
  };
  const blurMat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, dir: { value: new THREE.Vector2() } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 dir; varying vec2 vUv;
      void main() {
        vec4 s = texture2D( tDiffuse, vUv ) * 0.1633;
        s += ( texture2D( tDiffuse, vUv + dir ) + texture2D( tDiffuse, vUv - dir ) ) * 0.1531;
        s += ( texture2D( tDiffuse, vUv + 2.0 * dir ) + texture2D( tDiffuse, vUv - 2.0 * dir ) ) * 0.12245;
        s += ( texture2D( tDiffuse, vUv + 3.0 * dir ) + texture2D( tDiffuse, vUv - 3.0 * dir ) ) * 0.0918;
        s += ( texture2D( tDiffuse, vUv + 4.0 * dir ) + texture2D( tDiffuse, vUv - 4.0 * dir ) ) * 0.051;
        gl_FragColor = s;
      }`,
    depthTest: false,
    depthWrite: false,
  });
  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const quad = new THREE.Mesh(quadGeo, blurMat);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  function blur(px) {
    blurMat.uniforms.tDiffuse.value = rtA.texture;
    blurMat.uniforms.dir.value.set(px / rtW, 0);
    renderer.setRenderTarget(rtB);
    renderer.render(quadScene, shCam);
    blurMat.uniforms.tDiffuse.value = rtB.texture;
    blurMat.uniforms.dir.value.set(0, px / rtH);
    renderer.setRenderTarget(rtA);
    renderer.render(quadScene, shCam);
  }
  function renderShadow() {
    const haloVis = halo.visible;
    shPlane.visible = halo.visible = false;
    scene.overrideMaterial = depthMat;
    renderer.setRenderTarget(rtA);
    renderer.clear();
    renderer.render(scene, shCam);
    scene.overrideMaterial = null;
    const k = SH.res / 512;
    blur(3.6 * k);
    if (!lite) blur(1.6 * k);
    renderer.setRenderTarget(null);
    shPlane.visible = true;
    halo.visible = haloVis;
  }

  // ---------- frame ----------
  const pose = createPose();
  let width = 1;
  let height = 1;
  let region = { centerX: 0.5, centerY: 0.5, regionW: 0.9, regionH: 0.8 };
  let hoverPx = null;

  function update(phase, time, dt) {
    const heroT = 1 - smooth(0.15, 0.95, phase);
    pose.apply(helix, heroT, dt, { autoSpin: !reducedMotion, heroScale: HERO.scale, roll: HERO.roll });
    helixRoot.rotation.y = HERO.yaw * heroT;
    helixRoot.position.set(HERO.dx * heroT, HERO.dy * heroT, 0);
    const unwind = smooth(0.55, 1.2, phase);
    const fade = 1 - smooth(1.15, 1.35, phase);
    helixRoot.visible = fade > 0.01;
    if (helixRoot.visible) {
      updateHover();
      updateHelix(unwind, fade);
    }
    drawStory(storyFrame(phase, time));
    // the table top sits just under the hero model, then drops below the story
    shadowGroup.position.y = lerp(FLOOR_Y, HERO_FLOOR, heroT);
    shMat.opacity = lerp(0.42, 0.7, heroT);
  }

  // hover: nucleotides near the cursor lift a little and brighten (no labels)
  function updateHover() {
    if (!hoverPx) {
      glowT.fill(0);
      return;
    }
    helixRoot.updateMatrixWorld(true);
    const R = lite ? 34 : 46;
    for (let i = 0; i < NBP; i++) {
      v2.set(mids[i * 3], mids[i * 3 + 1], mids[i * 3 + 2]).applyMatrix4(helix.matrixWorld).project(camera);
      const sx = (v2.x * 0.5 + 0.5) * width;
      const sy = (-v2.y * 0.5 + 0.5) * height;
      const d = Math.hypot(sx - hoverPx[0], sy - hoverPx[1]);
      glowT[i] = Math.exp(-(d * d) / (2 * R * R));
    }
  }

  return {
    update,
    render() {
      renderShadow();
      renderer.render(scene, camera);
    },
    resize(w, h, dpr, reg) {
      width = w;
      height = h;
      region = reg;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      fitCamera(camera, w, h, region, { elevation: 0.17 });
    },
    drag: (dx, dy) => pose.drag(dx, dy),
    dragStart: () => (pose.dragging = true),
    dragEnd: () => (pose.dragging = false),
    pointer(px, py, w, h) {
      hoverPx = [px, py];
      // a gentle lean: the model's far end must never swing over the text
      pose.lean((px / w - 0.5) * 1.1, (py / h - 0.5) * 1.6);
    },
    leave() {
      hoverPx = null;
      pose.lean(0, 0);
    },
    dispose() {
      [sph, sphLo, cyl, disc, rbox, rslab, shGeo, quadGeo].forEach((g) => g.dispose());
      [...Object.values(mats), globeMat, haloMat, shMat, depthMat, blurMat].forEach((m) => m.dispose());
      haloMat.map.dispose();
      rtA.dispose();
      rtB.dispose();
      for (const m of [backbone, bases, ...POOLS.map((P) => P.mesh)]) m.dispose();
      renderer.dispose();
    },
  };
}

// A unit box with rounded edges and corners (radius r), for the blocks.
// Grid lines are pulled toward the edges so the rounding gets enough vertices.
function roundedBox(r = 0.16) {
  const S = 6;
  const T = [-0.5, -0.5 + 0.4 * r, -0.5 + r, 0, 0.5 - r, 0.5 - 0.4 * r, 0.5];
  const g = new THREE.BoxGeometry(1, 1, 1, S, S, S);
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const v = new THREE.Vector3();
  const inner = new THREE.Vector3();
  const d = new THREE.Vector3();
  const lim = 0.5 - r;
  const snap = (c) => T[Math.round((c + 0.5) * S)];
  for (let i = 0; i < p.count; i++) {
    v.set(snap(p.getX(i)), snap(p.getY(i)), snap(p.getZ(i)));
    inner.set(Math.max(-lim, Math.min(lim, v.x)), Math.max(-lim, Math.min(lim, v.y)), Math.max(-lim, Math.min(lim, v.z)));
    d.subVectors(v, inner);
    if (d.lengthSq() > 1e-10) {
      d.normalize();
      v.copy(inner).addScaledVector(d, r);
      n.setXYZ(i, d.x, d.y, d.z);
    }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeBoundingSphere();
  return g;
}

function radialTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.5)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
