// Mock I: "Line engraving". A small pen for drawing with real line widths.
//
// Every stroke is a segment of three.js's LineSegments2 (screen-space quads
// with round caps). The stock LineMaterial has one width and one opacity per
// material; the shader is extended so each segment end carries its own width
// (in CSS px) and ink density, which lets a stroke swell and taper like an
// engraver's line. Lines thinner than one device pixel are drawn one pixel
// wide and lighter instead, so hairlines stay crisp rather than shimmering.
//
// A "halo" pen draws the same strokes into the depth buffer only, slightly
// wider and pushed back: any line passing behind a haloed stroke is broken
// where they cross, the illustrator's convention for showing what is in front.
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

function inkMaterial(halo) {
  const m = new LineMaterial({
    linewidth: 1,
    worldUnits: false,
    vertexColors: !halo,
    transparent: !halo,
    depthTest: true,
    depthWrite: halo,
  });
  if (halo) m.colorWrite = false;
  m.uniforms.uMinPx = { value: 0.5 };
  m.uniforms.uHaloExtra = { value: 3.5 };
  m.uniforms.uHaloPush = { value: 0.06 };
  const perVertex = halo
    ? `start.z -= uHaloPush;
       end.z -= uHaloPush;
       wPx = ( wPx + uHaloExtra ) * smoothstep( 0.3, 0.7, aSel );
       vInk = 1.0;`
    : `vInk = aSel * clamp( wPx / uMinPx, 0.0, 1.0 );
       wPx = max( wPx, uMinPx );`;
  m.vertexShader = m.vertexShader
    .replace(
      'uniform float linewidth;',
      `uniform float linewidth;
       uniform float uMinPx;
       uniform float uHaloExtra;
       uniform float uHaloPush;
       attribute vec4 instanceWA;
       varying float vInk;`,
    )
    .replace(
      'vec4 end = modelViewMatrix * vec4( instanceEnd, 1.0 );',
      `vec4 end = modelViewMatrix * vec4( instanceEnd, 1.0 );
       float wSel = ( position.y < 0.5 ) ? instanceWA.x : instanceWA.y;
       float aSel = ( position.y < 0.5 ) ? instanceWA.z : instanceWA.w;
       float wPx = linewidth * wSel;
       ${perVertex}`,
    )
    .replace('offset *= linewidth;', 'offset *= wPx;');
  m.fragmentShader = m.fragmentShader
    .replace('uniform float linewidth;', 'uniform float linewidth;\nvarying float vInk;')
    .replace('gl_FragColor = vec4( diffuseColor.rgb, alpha );', 'gl_FragColor = vec4( diffuseColor.rgb, alpha * vInk );');
  return m;
}

function makeGeometry(cap, withColor) {
  const geo = new LineSegmentsGeometry();
  const pos = new Float32Array(cap * 6);
  const pb = new THREE.InstancedInterleavedBuffer(pos, 6, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('instanceStart', new THREE.InterleavedBufferAttribute(pb, 3, 0));
  geo.setAttribute('instanceEnd', new THREE.InterleavedBufferAttribute(pb, 3, 3));
  let col = null;
  let cb = null;
  if (withColor) {
    col = new Float32Array(cap * 6);
    cb = new THREE.InstancedInterleavedBuffer(col, 6, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('instanceColorStart', new THREE.InterleavedBufferAttribute(cb, 3, 0));
    geo.setAttribute('instanceColorEnd', new THREE.InterleavedBufferAttribute(cb, 3, 3));
  }
  const wa = new Float32Array(cap * 4);
  const wb = new THREE.InstancedBufferAttribute(wa, 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('instanceWA', wb);
  geo.instanceCount = 0;
  return { geo, pos, pb, col, cb, wa, wb, n: 0, cap };
}

function flush(g) {
  g.geo.instanceCount = g.n;
  for (const [buf, stride] of [
    [g.pb, 6],
    [g.cb, 6],
    [g.wb, 4],
  ]) {
    if (!buf) continue;
    buf.clearUpdateRanges();
    buf.addUpdateRange(0, Math.max(1, g.n) * stride);
    buf.needsUpdate = true;
  }
}

/**
 * A pen: one ink layer and one halo layer, added to `parent`.
 * seg(ax, ay, az, bx, by, bz, w0, w1, c0, c1, a0, a1, halo)
 *   w = width in CSS px at each end, c = THREE.Color at each end,
 *   a = ink density (0..1) at each end; halo = also break lines behind it.
 */
export function createPen(parent, { cap = 8000, haloCap = 1500, order = 0 } = {}) {
  const ink = makeGeometry(cap, true);
  const halo = makeGeometry(haloCap, false);
  const inkMat = inkMaterial(false);
  const haloMat = inkMaterial(true);
  const inkObj = new LineSegments2(ink.geo, inkMat);
  const haloObj = new LineSegments2(halo.geo, haloMat);
  for (const o of [inkObj, haloObj]) o.frustumCulled = false;
  haloObj.renderOrder = order;
  inkObj.renderOrder = order + 1;
  parent.add(haloObj, inkObj);
  let scale = 1;

  const pen = {
    ink: inkObj,
    begin() {
      ink.n = 0;
      halo.n = 0;
    },
    end() {
      flush(ink);
      flush(halo);
    },
    get count() {
      return ink.n;
    },
    seg(ax, ay, az, bx, by, bz, w0, w1, c0, c1, a0, a1, withHalo = false) {
      if ((a0 <= 0.01 && a1 <= 0.01) || (w0 <= 0.001 && w1 <= 0.001)) return;
      if (ink.n < ink.cap) {
        const i = ink.n++;
        const p = ink.pos;
        const k = i * 6;
        p[k] = ax;
        p[k + 1] = ay;
        p[k + 2] = az;
        p[k + 3] = bx;
        p[k + 4] = by;
        p[k + 5] = bz;
        const c = ink.col;
        c[k] = c0.r;
        c[k + 1] = c0.g;
        c[k + 2] = c0.b;
        c[k + 3] = c1.r;
        c[k + 4] = c1.g;
        c[k + 5] = c1.b;
        const w = ink.wa;
        const j = i * 4;
        w[j] = w0 * scale;
        w[j + 1] = w1 * scale;
        w[j + 2] = a0;
        w[j + 3] = a1;
      }
      if (withHalo && halo.n < halo.cap) {
        const i = halo.n++;
        const p = halo.pos;
        const k = i * 6;
        p[k] = ax;
        p[k + 1] = ay;
        p[k + 2] = az;
        p[k + 3] = bx;
        p[k + 4] = by;
        p[k + 5] = bz;
        const w = halo.wa;
        const j = i * 4;
        w[j] = w0 * scale;
        w[j + 1] = w1 * scale;
        w[j + 2] = a0;
        w[j + 3] = a1;
      }
    },
    // a straight stroke of one colour, width and density
    line(ax, ay, az, bx, by, bz, w, c, a, withHalo = false) {
      pen.seg(ax, ay, az, bx, by, bz, w, w, c, c, a, a, withHalo);
    },
    // a round dot (a very short stroke with round caps)
    dot(x, y, z, w, c, a) {
      pen.seg(x, y, z, x + 1e-4, y, z, w, w, c, c, a, a);
    },
    // an open circle in the x/y plane
    circle(x, y, z, r, w, c, a, n = 14) {
      let px = x + r;
      let py = y;
      for (let s = 1; s <= n; s++) {
        const t = (s / n) * Math.PI * 2;
        const qx = x + Math.cos(t) * r;
        const qy = y + Math.sin(t) * r;
        pen.line(px, py, z, qx, qy, z, w, c, a);
        px = qx;
        py = qy;
      }
    },
    resize(w, h, dpr, widthScale) {
      scale = widthScale;
      for (const m of [inkMat, haloMat]) {
        m.resolution.set(w, h);
        m.uniforms.uMinPx.value = 1 / dpr;
      }
    },
    setHalo(extraPx, push) {
      haloMat.uniforms.uHaloExtra.value = extraPx;
      haloMat.uniforms.uHaloPush.value = push;
    },
    dispose() {
      ink.geo.dispose();
      halo.geo.dispose();
      inkMat.dispose();
      haloMat.dispose();
    },
  };
  return pen;
}
