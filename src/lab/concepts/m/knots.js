// Mock M: the rope's hardware, all placed on the drawn rope every frame.
//   - wraps: in step 4, each of the six letters is a short whipping of bright
//     twine (two tight turns) around the rope; the winning six glow, the losing
//     six thin out and go grey
//   - whippings: the two outer ends of the rope are whipped with dark waxed twine
//   - frays: an end the cell has just cut (before it is joined again) comes apart
//     into its three strands and a brush of loose fibres
import * as THREE from 'three';
import { N } from '../../strings/story.js';
import { twineMaterial } from './material.js';

const WRAP_TURNS = 2;
const MAX_WRAPS = 14; // two donors of six, and a little spare
const WHIP_TURNS = 7;
const MAX_FRAYS = 3;
const KW = 0.22; // tube / ring radius of the wrap torus
const KE = 0.13; // ... of the whipping torus

export function createKnots({ scene, glowTex, phone, colors }) {
  const C = colors;
  const FIBRES = phone ? 10 : 22;

  const instanced = (geo, mat, n) => {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.setColorAt(0, new THREE.Color());
    m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.count = 0;
    scene.add(m);
    return m;
  };
  const wraps = instanced(new THREE.TorusGeometry(1, KW, 10, phone ? 28 : 40), twineMaterial(), MAX_WRAPS * WRAP_TURNS);
  const whips = instanced(new THREE.TorusGeometry(1, KE, 6, phone ? 24 : 36), twineMaterial({ roughness: 0.55 }), 2 * WHIP_TURNS);
  const stubMat = new THREE.MeshPhysicalMaterial({ roughness: 0.85, metalness: 0, sheen: 0.8, sheenRoughness: 0.45, sheenColor: new THREE.Color('#fff4ea'), envMapIntensity: 0.7 });
  const stubs = instanced(new THREE.CapsuleGeometry(1, 1, 4, 10), stubMat, MAX_FRAYS * 3);

  // loose fibres (hairlines)
  const fibreGeo = new THREE.BufferGeometry();
  const fPos = new Float32Array(MAX_FRAYS * FIBRES * 4 * 3);
  const fCol = new Float32Array(MAX_FRAYS * FIBRES * 4 * 3);
  fibreGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3).setUsage(THREE.DynamicDrawUsage));
  fibreGeo.setAttribute('color', new THREE.BufferAttribute(fCol, 3).setUsage(THREE.DynamicDrawUsage));
  const fibres = new THREE.LineSegments(fibreGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 }));
  fibres.frustumCulled = false;
  fibres.visible = false;
  scene.add(fibres);
  const fr = new Float32Array(MAX_FRAYS * FIBRES * 5); // a fixed random look per fibre
  for (let k = 0; k < fr.length; k++) fr[k] = Math.random();

  // small halos on the winning wraps
  const halos = [];
  for (let k = 0; k < 6; k++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: C.site, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
    s.visible = false;
    s.frustumCulled = false;
    scene.add(s);
    halos.push(s);
  }

  const frays = Array.from({ length: MAX_FRAYS }, () => ({ i: -1, amt: 0, seen: false, out: 1 }));
  const wrapC = Array.from({ length: MAX_WRAPS }, () => ({ c: 0, s: 0, h: 0, g: 0 }));

  // scratch
  const m4 = new THREE.Matrix4();
  const P = new THREE.Vector3();
  const T = new THREE.Vector3();
  const Nn = new THREE.Vector3();
  const B = new THREE.Vector3();
  const D = new THREE.Vector3();
  const X = new THREE.Vector3();
  const Z = new THREE.Vector3();
  const Q = new THREE.Vector3();
  const tmpC = new THREE.Color();
  const dark = new THREE.Color('#15181d');

  const runAt = (runs, i) => {
    for (let k = 0; k < runs.length; k++) if (i >= runs[k].a && i <= runs[k].b) return runs[k];
    return null;
  };
  const isLinked = (frame, i) => {
    for (let k = 0; k < frame.links.length; k++) if (frame.links[k][0] === i || frame.links[k][1] === i) return true;
    return false;
  };
  // tangent at point i (inside [a, b]) and a perpendicular frame, close to the view axis
  function frameAt(live, i, a, b) {
    const i0 = Math.max(a, i - 1);
    const i1 = Math.min(b, i + 1);
    T.set(live[i1 * 3] - live[i0 * 3], live[i1 * 3 + 1] - live[i0 * 3 + 1], live[i1 * 3 + 2] - live[i0 * 3 + 2]);
    if (T.lengthSq() < 1e-10) T.set(1, 0, 0);
    T.normalize();
    Nn.set(-T.x * T.z, -T.y * T.z, 1 - T.z * T.z);
    if (Nn.lengthSq() < 1e-6) Nn.set(1, 0, 0);
    Nn.normalize();
    B.crossVectors(T, Nn);
  }
  // P = the point at arc distance d from end e, walking inwards by step; returns the nearest index
  function along(live, e, step, d, a, b) {
    let i = e;
    let left = d;
    for (;;) {
      const j = i + step;
      if (j < a || j > b) break;
      const sx = live[j * 3] - live[i * 3];
      const sy = live[j * 3 + 1] - live[i * 3 + 1];
      const sz = live[j * 3 + 2] - live[i * 3 + 2];
      const l = Math.hypot(sx, sy, sz);
      if (l >= left && l > 0) {
        const f = left / l;
        P.set(live[i * 3] + sx * f, live[i * 3 + 1] + sy * f, live[i * 3 + 2] + sz * f);
        return f < 0.5 ? i : j;
      }
      left -= l;
      i = j;
    }
    P.set(live[i * 3], live[i * 3 + 1], live[i * 3 + 2]);
    return i;
  }
  // a torus at P around axis T: ring scale S (inner (1-k)S, outer (1+k)S), axial half-thickness tw, a small tilt
  function setTorus(mesh, k, idx, S, tw, tilt, colour) {
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    X.copy(Nn).multiplyScalar(c).addScaledVector(T, s);
    Z.copy(T).multiplyScalar(c).addScaledVector(Nn, -s);
    m4.makeBasis(X.multiplyScalar(S), Q.copy(B).multiplyScalar(S), Z.multiplyScalar(tw / k));
    m4.setPosition(P);
    mesh.setMatrixAt(idx, m4);
    mesh.setColorAt(idx, colour);
  }

  function noteFray(frame, e, radius, skip, out) {
    if (e === 0 || e === N - 1 || e === skip || radius[e] < 0.02 || isLinked(frame, e)) return;
    let f = null;
    for (const q of frays) if (q.i === e) f = q;
    if (!f) for (const q of frays) if (!f && (q.i < 0 || (!q.seen && q.amt < 0.02))) f = q;
    if (!f) return;
    if (f.i !== e) {
      f.i = e;
      f.amt = 0;
    }
    f.seen = true;
    f.out = out;
  }

  // before the rope is built: find freshly cut ends and taper them a little so the strands can splay
  function prepare(frame, runs, radius, info, skip) {
    for (const f of frays) f.seen = false;
    for (const run of runs) {
      if (run.closed) continue;
      noteFray(frame, run.a, radius, skip, -1);
      noteFray(frame, run.b, radius, skip, 1);
    }
    for (const f of frays) {
      const target = f.seen ? 1 : 0;
      f.amt = info.dt > 0 ? f.amt + (target - f.amt) * Math.min(1, info.dt * 9) : target;
      if (!f.seen) {
        f.i = -1;
        f.amt = 0;
        continue;
      }
      for (let k = 0; k < 4; k++) {
        const i = f.i - f.out * k;
        if (i < 0 || i >= N) break;
        radius[i] *= 1 - f.amt * 0.3 * (1 - k / 4);
      }
    }
  }

  // after the rope is built
  function update(frame, live, runs, radius, colour, R) {
    // ---- the six-letter wraps: one per bump the story puts on the string ----
    let nw = 0;
    const r = frame.rad;
    for (let i = 1; i < N - 1 && nw < MAX_WRAPS; i++) {
      const s = frame.w[i * 4 + 2];
      if (s < 0.02 || !(r[i] > r[i - 1] && r[i] >= r[i + 1])) continue;
      const h = (r[i] - 0.5 * (r[i - 1] + r[i + 1])) / 0.54;
      if (h < 0.01) continue;
      const w = wrapC[nw++];
      w.c = i;
      w.s = s;
      w.h = h;
      w.g = frame.glow[i];
    }
    let nt = 0;
    let nh = 0;
    for (let k = 0; k < nw; k++) {
      const w = wrapC[k];
      const run = runAt(runs, w.c);
      if (!run) continue;
      frameAt(live, w.c, run.a, run.b);
      const base = radius[w.c];
      const hh = Math.min(1, w.h);
      const S = base * (0.98 / (1 - KW)) * (0.82 + 0.4 * hh);
      const tw = R * (0.12 + 0.2 * hh);
      tmpC.copy(C.quiet).lerp(C.site, Math.min(1, Math.max(0, (w.s - 0.15) / 0.75)));
      tmpC.multiplyScalar(1 + w.g * 0.8);
      for (let q = 0; q < WRAP_TURNS; q++) {
        const off = (q - (WRAP_TURNS - 1) / 2) * tw * 1.9;
        P.set(live[w.c * 3] + T.x * off, live[w.c * 3 + 1] + T.y * off, live[w.c * 3 + 2] + T.z * off);
        setTorus(wraps, KW, nt++, S, tw, 0.12, tmpC);
      }
      if (w.g > 0.02 && nh < halos.length) {
        const s = halos[nh++];
        s.visible = true;
        s.position.set(live[w.c * 3], live[w.c * 3 + 1], live[w.c * 3 + 2] + 0.05);
        s.scale.setScalar(R * 4.5);
        s.material.opacity = Math.min(1, w.g) * 0.3;
      }
    }
    for (let k = nh; k < halos.length; k++) halos[k].visible = false;
    wraps.count = nt;
    if (nt) {
      wraps.instanceMatrix.needsUpdate = true;
      wraps.instanceColor.needsUpdate = true;
    }

    // ---- whipped outer ends ----
    let ne = 0;
    for (let side = 0; side < 2; side++) {
      const e = side ? N - 1 : 0;
      const run = runAt(runs, e);
      if (!run || run.closed || radius[e] < 0.03) continue;
      const step = side ? -1 : 1;
      const re = radius[e];
      const tw = re * 0.13;
      tmpC.setRGB(colour[e * 3], colour[e * 3 + 1], colour[e * 3 + 2]).multiplyScalar(0.16).add(dark);
      for (let q = 0; q < WHIP_TURNS; q++) {
        const idx = along(live, e, step, re * 0.5 + q * tw * 1.95, run.a, run.b);
        frameAt(live, idx, run.a, run.b);
        setTorus(whips, KE, ne++, radius[idx] * 1.03, tw, 0.09, tmpC);
      }
    }
    whips.count = ne;
    if (ne) {
      whips.instanceMatrix.needsUpdate = true;
      whips.instanceColor.needsUpdate = true;
    }

    // ---- frays ----
    let ns = 0;
    let nf = 0;
    for (let fi = 0; fi < frays.length; fi++) {
      const f = frays[fi];
      if (f.i < 0 || f.amt < 0.02) continue;
      const run = runAt(runs, f.i);
      if (!run) continue;
      const e = f.i;
      frameAt(live, e, run.a, run.b);
      if (f.out < 0) T.negate();
      B.crossVectors(T, Nn);
      const re = Math.max(radius[e], R * 0.5);
      const a = f.amt;
      tmpC.setRGB(colour[e * 3], colour[e * 3 + 1], colour[e * 3 + 2]);
      const ex = live[e * 3];
      const ey = live[e * 3 + 1];
      const ez = live[e * 3 + 2];
      // three strands leave the end, bending outwards
      for (let k = 0; k < 3; k++) {
        const th = (k / 3) * Math.PI * 2 + 0.6;
        const ox = Math.cos(th) * Nn.x + Math.sin(th) * B.x;
        const oy = Math.cos(th) * Nn.y + Math.sin(th) * B.y;
        const oz = Math.cos(th) * Nn.z + Math.sin(th) * B.z;
        D.set(T.x + ox * 0.6 * a, T.y + oy * 0.6 * a, T.z + oz * 0.6 * a).normalize();
        const len = re * (0.3 + 0.85 * a);
        const rs = re * 0.47;
        P.set(ex + ox * re * 0.42 + D.x * len * 0.5, ey + oy * re * 0.42 + D.y * len * 0.5, ez + oz * re * 0.42 + D.z * len * 0.5);
        X.set(ox, oy, oz).addScaledVector(D, -(ox * D.x + oy * D.y + oz * D.z)).normalize();
        Z.crossVectors(X, D);
        m4.makeBasis(X.multiplyScalar(rs), Q.copy(D).multiplyScalar(len), Z.multiplyScalar(rs));
        m4.setPosition(P);
        stubs.setMatrixAt(ns, m4);
        stubs.setColorAt(ns, tmpC);
        ns++;
      }
      // loose fibres from the strand tips
      for (let k = 0; k < FIBRES; k++) {
        const o = (fi * FIBRES + k) * 5;
        const th = fr[o] * Math.PI * 2;
        const rr = (0.3 + 0.7 * Math.sqrt(fr[o + 1])) * re * 0.85;
        const ox = Math.cos(th) * Nn.x + Math.sin(th) * B.x;
        const oy = Math.cos(th) * Nn.y + Math.sin(th) * B.y;
        const oz = Math.cos(th) * Nn.z + Math.sin(th) * B.z;
        const len = re * (0.6 + 1.3 * fr[o + 2]) * a;
        const spread = (0.35 + 0.9 * fr[o + 3]) * a;
        const sx = ex + T.x * re * 0.6 * a + ox * rr;
        const sy = ey + T.y * re * 0.6 * a + oy * rr;
        const sz = ez + T.z * re * 0.6 * a + oz * rr;
        const mx = sx + (T.x + ox * spread * 0.6) * len * 0.5;
        const my = sy + (T.y + oy * spread * 0.6) * len * 0.5;
        const mz = sz + (T.z + oz * spread * 0.6) * len * 0.5;
        const curl = (fr[o + 4] - 0.5) * 0.8;
        const v = nf * 12;
        fPos[v] = sx;
        fPos[v + 1] = sy;
        fPos[v + 2] = sz;
        fPos[v + 3] = fPos[v + 6] = mx;
        fPos[v + 4] = fPos[v + 7] = my;
        fPos[v + 5] = fPos[v + 8] = mz;
        fPos[v + 9] = mx + (T.x + ox * spread + B.x * curl) * len * 0.5;
        fPos[v + 10] = my + (T.y + oy * spread + B.y * curl) * len * 0.5;
        fPos[v + 11] = mz + (T.z + oz * spread + B.z * curl) * len * 0.5;
        const lb = 0.75 + 0.5 * fr[o + 2];
        for (let q = 0; q < 4; q++) {
          const tip = q >= 2 ? 1.15 : 0.9;
          fCol[v + q * 3] = Math.min(1, tmpC.r * lb * tip);
          fCol[v + q * 3 + 1] = Math.min(1, tmpC.g * lb * tip);
          fCol[v + q * 3 + 2] = Math.min(1, tmpC.b * lb * tip);
        }
        nf++;
      }
    }
    stubs.count = ns;
    if (ns) {
      stubs.instanceMatrix.needsUpdate = true;
      stubs.instanceColor.needsUpdate = true;
    }
    fibreGeo.setDrawRange(0, nf * 4);
    if (nf) {
      fibreGeo.attributes.position.needsUpdate = true;
      fibreGeo.attributes.color.needsUpdate = true;
    }
    fibres.visible = nf > 0;
  }

  return { prepare, update };
}
