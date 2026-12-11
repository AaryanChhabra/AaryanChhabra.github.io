// Mock M: the whip crack. A click sends a kink racing out both ways along the
// rope; it speeds up, tightens and grows as it goes (like a whip's taper), and
// where it runs out of rope (an end, a cut, or the edge of the picture) it
// cracks: a quick flash, a thin ring and a few snap lines, right on the rope,
// and the rope recoils. Purely visual: it bends the drawn positions (live) for
// that frame only; the story underneath is untouched.
import * as THREE from 'three';
import { N } from '../../strings/story.js';

const V0 = 110; // starting speed, points per second
const ACC = 520; // it speeds up as it runs (points per second squared)
const A0 = 0.2; // starting height of the kink, world units
const SIG0 = 7; // starting width of the kink, points
const CRACK_LIFE = 0.45;
const SPARKS = 8;

function ringTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 48, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.6, 'rgba(255,255,255,1)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.3)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createWhip({ scene, camera, physics, glowTex, colour = '#fff3d6' }) {
  const ringTex = ringTexture();
  const tint = new THREE.Color(colour);
  const whips = Array.from({ length: 4 }, () => ({ on: false, i0: 0, t0: 0, dir: [-1, 1], alive: [false, false] }));
  const cracks = Array.from({ length: 4 }, () => {
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: tint, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
    const ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTex, color: tint, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: tint, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    flash.visible = ring.visible = lines.visible = false;
    flash.frustumCulled = ring.frustumCulled = lines.frustumCulled = false;
    scene.add(flash, ring, lines);
    const ang = new Float32Array(SPARKS);
    return { on: false, t0: 0, x: 0, y: 0, z: 0, flash, ring, lines, ang };
  });

  const amp = new Float32Array(N); // sideways push per point
  const lift = new Float32Array(N); // towards the viewer
  const heat = new Float32Array(N); // how much of the kink is here (for a brief brightening)
  const nx = new Float32Array(N);
  const ny = new Float32Array(N);
  const v = new THREE.Vector3();

  function add(i, t) {
    let w = whips.find((q) => !q.on);
    if (!w) w = whips.reduce((a, b) => (a.t0 < b.t0 ? a : b));
    w.on = true;
    w.i0 = i;
    w.t0 = t;
    w.alive[0] = w.alive[1] = true;
  }

  function crack(i, live, t, sign) {
    let c = cracks.find((q) => !q.on);
    if (!c) c = cracks.reduce((a, b) => (a.t0 < b.t0 ? a : b));
    c.on = true;
    c.t0 = t;
    c.x = live[i * 3];
    c.y = live[i * 3 + 1];
    c.z = live[i * 3 + 2] + 0.05;
    for (let k = 0; k < SPARKS; k++) c.ang[k] = (k / SPARKS) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
    physics.pluck(i, 7, 0, sign);
  }

  const runOf = (runs, i) => {
    for (let k = 0; k < runs.length; k++) if (i >= runs[k].a && i <= runs[k].b) return runs[k];
    return null;
  };

  // is point i inside the part of the screen the string is drawn in?
  function onScreen(i, live, region) {
    if (!region) return true;
    v.set(live[i * 3], live[i * 3 + 1], live[i * 3 + 2]).project(camera);
    const fx = (v.x + 1) / 2;
    const m = region.w * 0.1;
    return fx > region.cx - region.w / 2 + m && fx < region.cx + region.w / 2 - m;
  }

  // bends live in place; returns true when any kink is running
  function apply(live, runs, frame, info) {
    const t = info.t;
    let any = false;
    for (const w of whips) {
      if (!w.on) continue;
      const age = t - w.t0;
      const run = runOf(runs, w.i0);
      if (!run || age > 1.4 || (!w.alive[0] && !w.alive[1])) {
        w.on = false;
        continue;
      }
      if (!any) {
        amp.fill(0);
        lift.fill(0);
        heat.fill(0);
        any = true;
      }
      const trav = V0 * age + 0.5 * ACC * age * age;
      const fadeIn = Math.min(1, age / 0.05);
      const weight = 0.55 + 0.45 * frame.physics;
      for (let f = 0; f < 2; f++) {
        if (!w.alive[f]) continue;
        const dir = w.dir[f];
        const end = dir > 0 ? run.b : run.a;
        const dist = Math.max(1, Math.abs(end - w.i0));
        const s = w.i0 + dir * trav;
        const si = Math.round(s);
        if (dir * (s - end) >= 0 || !onScreen(si, live, info.region)) {
          w.alive[f] = false;
          // crack only if the kink travelled far enough to build up
          if (trav > 6) crack(dir * (s - end) >= 0 ? end : si, live, t, f ? 1 : -1);
          continue;
        }
        const prog = Math.min(1, trav / dist);
        const A = A0 * (0.6 + 1.1 * prog) * fadeIn * weight;
        const sig = SIG0 * (1 - 0.6 * prog);
        const lo = Math.max(run.a, Math.floor(s - sig * 4));
        const hi = Math.min(run.b, Math.ceil(s + sig * 4));
        for (let i = lo; i <= hi; i++) {
          const u = ((i - s) * dir) / sig;
          const g = Math.exp(-0.5 * u * u);
          // an S-shaped kink: up in front, down behind (the travelling loop of a whip)
          amp[i] += A * -u * g * 1.6487 * (f ? 1 : -1);
          lift[i] += A * 0.7 * g;
          heat[i] = Math.max(heat[i], g * (0.4 + 0.6 * prog));
        }
      }
    }
    if (!any) return false;
    // push sideways, across the rope as drawn on screen
    for (let i = 0; i < N; i++) {
      if (amp[i] === 0 && lift[i] === 0) continue;
      const a = Math.max(0, i - 1);
      const b = Math.min(N - 1, i + 1);
      const tx = live[b * 3] - live[a * 3];
      const ty = live[b * 3 + 1] - live[a * 3 + 1];
      const m = Math.hypot(tx, ty) || 1;
      nx[i] = -ty / m;
      ny[i] = tx / m;
    }
    for (let i = 0; i < N; i++) {
      if (amp[i] === 0 && lift[i] === 0) continue;
      live[i * 3] += nx[i] * amp[i];
      live[i * 3 + 1] += ny[i] * amp[i];
      live[i * 3 + 2] += lift[i];
    }
    return true;
  }

  // the crack effects
  function update(info) {
    const t = info.t;
    for (const c of cracks) {
      const e = c.on ? (t - c.t0) / CRACK_LIFE : 2;
      if (e >= 1 || e < 0) {
        c.on = false;
        c.flash.visible = c.ring.visible = c.lines.visible = false;
        continue;
      }
      const out = 1 - (1 - e) ** 3;
      c.flash.visible = c.ring.visible = c.lines.visible = true;
      c.flash.position.set(c.x, c.y, c.z);
      c.flash.scale.setScalar(0.35 + 0.4 * out);
      c.flash.material.opacity = Math.max(0, 1 - e * 2.2);
      c.ring.position.set(c.x, c.y, c.z);
      c.ring.scale.setScalar(0.15 + 1.05 * out);
      c.ring.material.opacity = (1 - e) ** 1.6;
      const p = c.lines.geometry.getAttribute('position');
      const arr = p.array;
      for (let k = 0; k < SPARKS; k++) {
        const ca = Math.cos(c.ang[k]);
        const sa = Math.sin(c.ang[k]);
        const r0 = 0.1 + 0.42 * out;
        const r1 = r0 + 0.2 * (1 - e) * (k % 2 ? 0.7 : 1);
        arr[k * 6] = c.x + ca * r0;
        arr[k * 6 + 1] = c.y + sa * r0;
        arr[k * 6 + 2] = c.z;
        arr[k * 6 + 3] = c.x + ca * r1;
        arr[k * 6 + 4] = c.y + sa * r1;
        arr[k * 6 + 5] = c.z;
      }
      p.needsUpdate = true;
      c.lines.material.opacity = 0.9 * (1 - e) ** 1.2;
    }
  }

  return { add, apply, update, heat };
}
