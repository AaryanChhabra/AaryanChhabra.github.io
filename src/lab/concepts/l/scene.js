// Mock L: "Ribbon". The string is a satin ribbon, a different shade on each
// side. Moving the cursor across it is like a breath of wind: it twists and
// flutters, then slowly settles. A click sends a spinning twist along it; the
// cut-out loop flutters away.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createStringStage, mixColour } from '../../strings/stage.js';
import { N, EX_N, MAX_EXTRAS, runsOf } from '../../strings/story.js';

export function createScene(canvas, { reducedMotion, colors }) {
  const C = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, new THREE.Color(v)]));
  const palette = [C.exon, C.intron, C.site, C.quiet];

  const stage = createStringStage(canvas, {
    reducedMotion,
    story: { amp: 0.4, speed: 0.8 },
    physics: { tension: 2200, home: 20, damping: 2.6 },
    draw,
  });
  const { renderer, scene } = stage;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.5;
  const key = new THREE.DirectionalLight(0xffffff, 1.5);
  key.position.set(-2, 5, 6);
  const fill = new THREE.DirectionalLight(0xffe2d4, 0.5);
  fill.position.set(3, -3, 4);
  scene.add(key, fill);

  // ---------- the ribbon: two vertices per point ----------
  const pos = new Float32Array(N * 2 * 3);
  const nor = new Float32Array(N * 2 * 3);
  const col = new Float32Array(N * 2 * 3);
  const idx = new Uint32Array((N - 1) * 6);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(new THREE.BufferAttribute(idx, 1).setUsage(THREE.DynamicDrawUsage));
  const satin = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.42,
    metalness: 0.05,
    sheen: 0.8,
    sheenRoughness: 0.35,
    sheenColor: new THREE.Color('#ffffff'),
    envMapIntensity: 0.8,
  });
  // the back of the ribbon is a deeper shade of the same colour
  satin.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
       if (!gl_FrontFacing) diffuseColor.rgb *= vec3(0.5, 0.55, 0.62);`,
    );
  };
  const ribbon = new THREE.Mesh(g, satin);
  ribbon.frustumCulled = false;
  scene.add(ribbon);

  // ghost loops: fine threads
  const EXP = EX_N * MAX_EXTRAS;
  const lPos = new Float32Array(EXP * 2 * 3);
  const lCol = new Float32Array(EXP * 2 * 4);
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.BufferAttribute(lPos, 3).setUsage(THREE.DynamicDrawUsage));
  lg.setAttribute('color', new THREE.BufferAttribute(lCol, 4).setUsage(THREE.DynamicDrawUsage));
  const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  lines.frustumCulled = false;
  scene.add(lines);

  const glow = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    const grd = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.3, 'rgba(255,255,255,0.35)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = grd;
    x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const sprite = (color) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    scene.add(s);
    return s;
  };
  const clusterGlow = sprite(C.cluster);
  const joinGlow = sprite(C.join);

  // ---------- twist: a springy angle along the ribbon ----------
  const tw = new Float32Array(N);
  const twV = new Float32Array(N);
  let lastPlucks = 0;
  const runs = [];
  const tmpC = new THREE.Color();

  function draw(frame, live, info) {
    const t = info.t;
    const dt = Math.min(info.dt, 1 / 30);
    const W = 0.13 + 0.07 * info.heroT; // half-width

    // a click: a spin that runs both ways
    if (info.plucks.length > lastPlucks) {
      const p = info.plucks[info.plucks.length - 1];
      for (let i = Math.max(0, p.i - 6); i <= Math.min(N - 1, p.i + 6); i++) twV[i] += 26 * Math.exp(-((i - p.i) ** 2) / 10);
    }
    lastPlucks = info.plucks.length;
    const cur = stage.physics.state.cursor;
    if (dt > 0) {
      const steps = 4;
      const h = dt / steps;
      for (let s = 0; s < steps; s++) {
        for (let i = 0; i < N; i++) {
          const l = i > 0 && !frame.cut[i - 1] ? tw[i - 1] : tw[i];
          const r = i < N - 1 && !frame.cut[i] ? tw[i + 1] : tw[i];
          let a = -5 * tw[i] - 1.6 * twV[i] + 700 * (l + r - 2 * tw[i]);
          // the cursor is wind: its speed across the ribbon turns it
          if (cur && s === 0) {
            const dx = live[i * 3] - cur.x;
            const dy = live[i * 3 + 1] - cur.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < 1.2) a += (cur.vx * 0.6 - cur.vy * 1.4) * (1 - d2 / 1.2) * 14;
          }
          twV[i] += a * h;
        }
        for (let i = 0; i < N; i++) tw[i] += twV[i] * h;
      }
    }

    // build the strip
    let ii = 0;
    runsOf(frame, runs);
    for (const run of runs) {
      for (let i = run.a; i <= run.b; i++) {
        const a = i === run.a ? i : i - 1;
        const b = i === run.b ? i : i + 1;
        let tx = live[b * 3] - live[a * 3];
        let ty = live[b * 3 + 1] - live[a * 3 + 1];
        let tz = live[b * 3 + 2] - live[a * 3 + 2];
        const m = Math.hypot(tx, ty, tz) || 1;
        tx /= m;
        ty /= m;
        tz /= m;
        // in-plane normal, then turn it by the twist around the tangent
        let nx = -ty;
        let ny = tx;
        const nm = Math.hypot(nx, ny) || 1;
        nx /= nm;
        ny /= nm;
        const u = i / (N - 1);
        const ang = tw[i] + 1.15 * Math.sin(u * 7 - t * 0.9) + 0.25 * Math.sin(u * 23 + t * 1.7) + 0.4;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        // side = n*cos + (t x n)*sin; t x n for n in-plane is +z-ish
        const bx = ty * 0 - tz * ny;
        const by = tz * nx - tx * 0;
        const bz = tx * ny - ty * nx;
        const sx = nx * ca + bx * sa;
        const sy = ny * ca + by * sa;
        const sz = bz * sa;
        const w = W * Math.min(1.9, frame.rad[i]);
        const k = i * 6;
        pos[k] = live[i * 3] + sx * w;
        pos[k + 1] = live[i * 3 + 1] + sy * w;
        pos[k + 2] = live[i * 3 + 2] + sz * w;
        pos[k + 3] = live[i * 3] - sx * w;
        pos[k + 4] = live[i * 3 + 1] - sy * w;
        pos[k + 5] = live[i * 3 + 2] - sz * w;
        // surface normal = tangent x side
        const ox = ty * sz - tz * sy;
        const oy = tz * sx - tx * sz;
        const oz = tx * sy - ty * sx;
        nor[k] = nor[k + 3] = ox;
        nor[k + 1] = nor[k + 4] = oy;
        nor[k + 2] = nor[k + 5] = oz;
        mixColour(tmpC, frame.w, i * 4, palette);
        const gl = 1 + frame.glow[i] * 0.5 + (info.hover >= 0 ? info.hoverAmt * 0.35 * Math.exp(-((i - info.hover) ** 2) / 50) : 0);
        col[k] = col[k + 3] = tmpC.r * gl;
        col[k + 1] = col[k + 4] = tmpC.g * gl;
        col[k + 2] = col[k + 5] = tmpC.b * gl;
        if (i < run.b) {
          const v0 = i * 2;
          idx[ii++] = v0;
          idx[ii++] = v0 + 1;
          idx[ii++] = v0 + 2;
          idx[ii++] = v0 + 1;
          idx[ii++] = v0 + 3;
          idx[ii++] = v0 + 2;
        }
      }
    }
    g.setDrawRange(0, ii);
    g.getAttribute('position').needsUpdate = true;
    g.getAttribute('normal').needsUpdate = true;
    g.getAttribute('color').needsUpdate = true;
    g.index.needsUpdate = true;

    // ghost loops
    let o = 0;
    for (let e = 0; e < frame.nExtras; e++) {
      const ex = frame.extras[e];
      tmpC.setRGB(0, 0, 0);
      for (let q = 0; q < 4; q++) {
        tmpC.r += palette[q].r * ex.w[q];
        tmpC.g += palette[q].g * ex.w[q];
        tmpC.b += palette[q].b * ex.w[q];
      }
      for (let n = 0; n < ex.n - 1; n++, o++) {
        for (let v = 0; v < 2; v++) {
          const src = (n + v) * 3;
          const dst = (o * 2 + v) * 3;
          lPos[dst] = ex.pts[src];
          lPos[dst + 1] = ex.pts[src + 1];
          lPos[dst + 2] = ex.pts[src + 2];
          const c = (o * 2 + v) * 4;
          lCol[c] = tmpC.r;
          lCol[c + 1] = tmpC.g;
          lCol[c + 2] = tmpC.b;
          lCol[c + 3] = ex.alpha * 0.8;
        }
      }
    }
    lg.setDrawRange(0, o * 2);
    lg.getAttribute('position').needsUpdate = true;
    lg.getAttribute('color').needsUpdate = true;

    const P = frame.pulses;
    clusterGlow.position.set(P.cluster.x, P.cluster.y, P.cluster.z);
    clusterGlow.scale.setScalar(P.cluster.r * 3);
    clusterGlow.material.opacity = P.cluster.a * 0.55;
    joinGlow.position.set(P.join.x, P.join.y, P.join.z);
    joinGlow.scale.setScalar(P.join.r * 2.2);
    joinGlow.material.opacity = P.join.a * 0.45;
  }

  return stage;
}
