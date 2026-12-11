// String mocks: a tube rebuilt every frame from a run of points, with round
// end caps, per-point radius and colour (and optional glow). Used for the
// string itself (rope) and for the thin arcs.
import * as THREE from 'three';

// rope: true adds aRope = (distance along, cos, sin of the angle around) for a twisted pattern
export function createTube({ maxPoints, radial = 14, cap = 5, maxRuns = 12, alpha = false, glow = false, rope = false }) {
  const maxRings = maxPoints + maxRuns * 2 * cap;
  const maxVerts = maxRings * radial;
  const pos = new Float32Array(maxVerts * 3);
  const nor = new Float32Array(maxVerts * 3);
  const csz = alpha ? 4 : 3;
  const col = new Float32Array(maxVerts * csz);
  const glw = glow ? new Float32Array(maxVerts) : null;
  const rp = rope ? new Float32Array(maxVerts * 3) : null;
  const idx = new Uint32Array(maxRings * radial * 6);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(col, csz).setUsage(THREE.DynamicDrawUsage));
  if (glw) g.setAttribute('glow', new THREE.BufferAttribute(glw, 1).setUsage(THREE.DynamicDrawUsage));
  if (rp) g.setAttribute('aRope', new THREE.BufferAttribute(rp, 3).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(new THREE.BufferAttribute(idx, 1).setUsage(THREE.DynamicDrawUsage));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);

  const cosA = new Float32Array(radial);
  const sinA = new Float32Array(radial);
  for (let r = 0; r < radial; r++) {
    cosA[r] = Math.cos((r / radial) * Math.PI * 2);
    sinA[r] = Math.sin((r / radial) * Math.PI * 2);
  }
  // per-point frames (sized for the longest run)
  const T = new Float32Array(maxPoints * 3);
  const Nn = new Float32Array(maxPoints * 3);
  const B = new Float32Array(maxPoints * 3);

  let ring = 0;
  let ii = 0;
  let along = 0;

  function emitRing(cx, cy, cz, k, rad, tilt, src, ci, gv) {
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    const tx = T[k * 3];
    const ty = T[k * 3 + 1];
    const tz = T[k * 3 + 2];
    const nx = Nn[k * 3];
    const ny = Nn[k * 3 + 1];
    const nz = Nn[k * 3 + 2];
    const bx = B[k * 3];
    const by = B[k * 3 + 1];
    const bz = B[k * 3 + 2];
    for (let r = 0; r < radial; r++) {
      const ox = cosA[r] * nx + sinA[r] * bx;
      const oy = cosA[r] * ny + sinA[r] * by;
      const oz = cosA[r] * nz + sinA[r] * bz;
      const v = ring * radial + r;
      pos[v * 3] = cx + ox * rad;
      pos[v * 3 + 1] = cy + oy * rad;
      pos[v * 3 + 2] = cz + oz * rad;
      nor[v * 3] = ox * c + tx * s;
      nor[v * 3 + 1] = oy * c + ty * s;
      nor[v * 3 + 2] = oz * c + tz * s;
      for (let q = 0; q < csz; q++) col[v * csz + q] = src[ci * csz + q];
      if (glw) glw[v] = gv;
      if (rp) {
        rp[v * 3] = along;
        rp[v * 3 + 1] = cosA[r];
        rp[v * 3 + 2] = sinA[r];
      }
    }
    ring++;
  }
  function joinRings(r0, r1) {
    for (let r = 0; r < radial; r++) {
      const a = r0 * radial + r;
      const b = r0 * radial + ((r + 1) % radial);
      const c = r1 * radial + r;
      const d = r1 * radial + ((r + 1) % radial);
      idx[ii++] = a;
      idx[ii++] = b;
      idx[ii++] = c;
      idx[ii++] = b;
      idx[ii++] = d;
      idx[ii++] = c;
    }
  }

  // points: Float32Array (xyz); runs: [{ a, b, closed }]; radius: per point;
  // colour: per point (rgb or rgba); glowArr: per point (optional)
  function update(points, runs, radius, colour, glowArr = null) {
    ring = 0;
    ii = 0;
    for (const run of runs) {
      const n = run.b - run.a + 1;
      if (n < 2) continue;
      if (ring + n + cap * 2 > maxRings) break;
      const P = (k) => (run.a + k) * 3;
      // tangents
      for (let k = 0; k < n; k++) {
        let kp = k - 1;
        let kn = k + 1;
        if (run.closed) {
          kp = (kp + n) % n;
          kn %= n;
        } else {
          kp = Math.max(0, kp);
          kn = Math.min(n - 1, kn);
        }
        let x = points[P(kn)] - points[P(kp)];
        let y = points[P(kn) + 1] - points[P(kp) + 1];
        let z = points[P(kn) + 2] - points[P(kp) + 2];
        const m = Math.hypot(x, y, z) || 1;
        T[k * 3] = x / m;
        T[k * 3 + 1] = y / m;
        T[k * 3 + 2] = z / m;
      }
      // normals by parallel transport (projection), starting from the view axis
      for (let k = 0; k < n; k++) {
        const tx = T[k * 3];
        const ty = T[k * 3 + 1];
        const tz = T[k * 3 + 2];
        let nx;
        let ny;
        let nz;
        if (k === 0) {
          // perpendicular to t, as close to +z as possible
          nx = -tx * tz;
          ny = -ty * tz;
          nz = 1 - tz * tz;
          if (Math.hypot(nx, ny, nz) < 1e-3) {
            nx = 1;
            ny = 0;
            nz = 0;
          }
        } else {
          nx = Nn[(k - 1) * 3];
          ny = Nn[(k - 1) * 3 + 1];
          nz = Nn[(k - 1) * 3 + 2];
          const dd = nx * tx + ny * ty + nz * tz;
          nx -= tx * dd;
          ny -= ty * dd;
          nz -= tz * dd;
        }
        const m = Math.hypot(nx, ny, nz) || 1;
        nx /= m;
        ny /= m;
        nz /= m;
        Nn[k * 3] = nx;
        Nn[k * 3 + 1] = ny;
        Nn[k * 3 + 2] = nz;
        B[k * 3] = ty * nz - tz * ny;
        B[k * 3 + 1] = tz * nx - tx * nz;
        B[k * 3 + 2] = tx * ny - ty * nx;
      }
      const first = ring;
      const gv = (i) => (glowArr ? glowArr[i] : 0);
      along = 0;
      // start cap (tip first)
      if (!run.closed) {
        const i = run.a;
        const r0 = radius[i];
        for (let c = cap; c >= 1; c--) {
          const th = (c / cap) * (Math.PI / 2);
          emitRing(points[P(0)] - T[0] * r0 * Math.sin(th), points[P(0) + 1] - T[1] * r0 * Math.sin(th), points[P(0) + 2] - T[2] * r0 * Math.sin(th), 0, r0 * Math.cos(th), -th, colour, i, gv(i));
        }
      }
      along = 0;
      for (let k = 0; k < n; k++) {
        const i = run.a + k;
        if (k > 0) along += Math.hypot(points[P(k)] - points[P(k - 1)], points[P(k) + 1] - points[P(k - 1) + 1], points[P(k) + 2] - points[P(k - 1) + 2]);
        emitRing(points[P(k)], points[P(k) + 1], points[P(k) + 2], k, radius[i], 0, colour, i, gv(i));
      }
      if (!run.closed) {
        const k = n - 1;
        const i = run.b;
        const r1 = radius[i];
        for (let c = 1; c <= cap; c++) {
          const th = (c / cap) * (Math.PI / 2);
          emitRing(points[P(k)] + T[k * 3] * r1 * Math.sin(th), points[P(k) + 1] + T[k * 3 + 1] * r1 * Math.sin(th), points[P(k) + 2] + T[k * 3 + 2] * r1 * Math.sin(th), k, r1 * Math.cos(th), th, colour, i, gv(i));
        }
      }
      for (let r = first; r < ring - 1; r++) joinRings(r, r + 1);
      if (run.closed) joinRings(ring - 1, first);
    }
    g.setDrawRange(0, ii);
    for (const name of ['position', 'normal', 'color']) {
      const a = g.getAttribute(name);
      a.clearUpdateRanges();
      a.addUpdateRange(0, ring * radial * a.itemSize);
      a.needsUpdate = true;
    }
    if (rp) {
      const a = g.getAttribute('aRope');
      a.clearUpdateRanges();
      a.addUpdateRange(0, ring * radial * 3);
      a.needsUpdate = true;
    }
    if (glw) {
      const a = g.getAttribute('glow');
      a.clearUpdateRanges();
      a.addUpdateRange(0, ring * radial);
      a.needsUpdate = true;
    }
    g.index.clearUpdateRanges();
    g.index.addUpdateRange(0, ii);
    g.index.needsUpdate = true;
  }

  return { geometry: g, update };
}
