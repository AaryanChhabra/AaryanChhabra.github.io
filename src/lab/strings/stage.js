// String mocks: the part every string scene shares. Renderer, camera framing
// (the hero band, then the free side of the story), the story frame, the
// physics, and the pointer (hover, grab, fling, pluck). A mock adds its own
// meshes and turns { frame, live, info } into pixels in draw().
import * as THREE from 'three';
import { N, createFrame, stringFrame } from './story.js';
import { createPhysics } from './physics.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const sm = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function createStringStage(canvas, opts) {
  const {
    reducedMotion,
    alpha = true,
    fov = 30,
    heroBox = { w: 12, h: 3.8 },
    heroBoxPhone = { w: 9.5, h: 5.2 },
    storyBox = { w: 9.2, h: 5.0 },
    story = {},
    physics: physicsOpts = {},
    draw,
    onPluck,
  } = opts;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 100);

  const frame = createFrame();
  const live = new Float32Array(N * 3);
  const physics = createPhysics(physicsOpts);
  const info = {
    phase: 0,
    heroT: 1,
    t: 0,
    dt: 0,
    reveal: reducedMotion ? 1 : 0,
    hover: -1,
    hoverAmt: 0,
    grabbing: false,
    plucks: [], // { i, t } recent plucks, for mocks that draw them
    region: null, // the part of the screen the string is framed into
    phone: false,
  };

  let W = 1;
  let H = 1;
  let regions = null;
  const ndc = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const hit = new THREE.Vector3();
  const vtmp = new THREE.Vector3();
  let pointer = null; // { x, y } in px
  let lastWorld = null;
  let down = null;
  const cursor = { x: 0, y: 0, vx: 0, vy: 0 };
  let started = 0;

  // ---------- camera framing ----------
  function fit(heroT) {
    if (!regions) return;
    // in the hero the string scrolls up with the page, like the words under it
    const lift = info.phase < 1 ? info.phase * (regions.heroScroll ?? 1) : 0;
    const rh = { ...regions.hero, centerY: regions.hero.centerY - lift };
    // the story region narrows for the last step, when the numbers appear below
    const k2 = sm(3.8, 4.1, info.phase);
    const r1 = regions.story;
    const r2 = regions.story2 ?? r1;
    const rs = {
      centerX: r1.centerX + (r2.centerX - r1.centerX) * k2,
      centerY: r1.centerY + (r2.centerY - r1.centerY) * k2,
      regionW: r1.regionW + (r2.regionW - r1.regionW) * k2,
      regionH: r1.regionH + (r2.regionH - r1.regionH) * k2,
    };
    const k = heroT;
    const reg = {
      cx: rs.centerX + (rh.centerX - rs.centerX) * k,
      cy: rs.centerY + (rh.centerY - rs.centerY) * k,
      w: rs.regionW + (rh.regionW - rs.regionW) * k,
      h: rs.regionH + (rh.regionH - rs.regionH) * k,
    };
    info.region = reg;
    const hb = info.phone ? heroBoxPhone : heroBox;
    const bw = storyBox.w + (hb.w - storyBox.w) * k;
    const bh = storyBox.h + (hb.h - storyBox.h) * k;
    const aspect = W / H;
    camera.aspect = aspect;
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dist = Math.max(bw / reg.w / (2 * tan * aspect), bh / reg.h / (2 * tan));
    camera.position.set(lean.x * 0.25, lean.y * 0.18, dist);
    camera.lookAt(0, 0, 0);
    camera.setViewOffset(W, H, -(reg.cx - 0.5) * W, -(reg.cy - 0.5) * H, W, H);
    camera.updateProjectionMatrix();
  }
  const lean = { x: 0, y: 0, tx: 0, ty: 0 };

  function toWorld(px, py) {
    ndc.set((px / W) * 2 - 1, -(py / H) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.ray.intersectPlane(plane, hit) ? hit : null;
  }
  function project(i) {
    vtmp.set(live[i * 3], live[i * 3 + 1], live[i * 3 + 2]).project(camera);
    return { x: (vtmp.x * 0.5 + 0.5) * W, y: (-vtmp.y * 0.5 + 0.5) * H };
  }
  // the nearest visible string point to a pixel, within maxPx
  function nearest(px, py, maxPx) {
    let best = -1;
    let bd = maxPx * maxPx;
    for (let i = 0; i < N; i += 1) {
      if (frame.rad[i] < 0.2) continue;
      const p = project(i);
      const dd = (p.x - px) ** 2 + (p.y - py) ** 2;
      if (dd < bd) {
        bd = dd;
        best = i;
      }
    }
    return best;
  }

  // ---------- the scene contract (see shell.js) ----------
  const api = {
    renderer,
    scene,
    camera,
    frame,
    live,
    info,
    physics,
    project,
    update(phase, t, dt) {
      info.phase = phase;
      info.t = t;
      info.dt = dt;
      info.heroT = 1 - sm(0.5, 0.82, phase);
      if (!reducedMotion) {
        if (!started) started = t;
        info.reveal = clamp01((t - started) / 1.8);
        lean.x += (lean.tx - lean.x) * 0.05;
        lean.y += (lean.ty - lean.y) * 0.05;
      }
      stringFrame(phase, t, frame, story);
      fit(info.heroT);
      // cursor velocity in world units per second
      if (pointer && !reducedMotion) {
        const w = toWorld(pointer.x, pointer.y);
        if (w) {
          if (lastWorld && dt > 0) {
            cursor.vx += ((w.x - lastWorld.x) / dt - cursor.vx) * 0.5;
            cursor.vy += ((w.y - lastWorld.y) / dt - cursor.vy) * 0.5;
          }
          cursor.x = w.x;
          cursor.y = w.y;
          lastWorld = { x: w.x, y: w.y };
          physics.state.cursor = cursor;
          if (physics.state.grab >= 0) {
            physics.state.grabX = w.x;
            physics.state.grabY = w.y;
          }
        }
      } else {
        physics.state.cursor = null;
      }
      if (reducedMotion) {
        for (let i = 0; i < N * 3; i++) live[i] = frame.pos[i];
      } else {
        physics.step(Math.max(dt, 1e-4), frame, live);
      }
      // hover: the nearest point under the cursor
      if (pointer && !info.phone) {
        const h = nearest(pointer.x, pointer.y, 46);
        info.hover = h >= 0 ? h : info.hover;
        info.hoverAmt += ((h >= 0 ? 1 : 0) - info.hoverAmt) * 0.15;
      } else info.hoverAmt *= 0.85;
      info.grabbing = physics.state.grab >= 0;
      info.plucks = info.plucks.filter((p) => t - p.t < 3);
      // on load the string grows in from the left, once
      if (info.reveal < 1) {
        for (let i = 0; i < N; i++) {
          const g = clamp01((info.reveal * 1.35 - i / (N - 1)) / 0.35);
          frame.rad[i] *= g * g * (3 - 2 * g);
        }
      }
      draw(frame, live, info);
    },
    render() {
      renderer.render(scene, camera);
    },
    resize(w, h, dpr, regs, phone) {
      W = w;
      H = h;
      regions = regs;
      info.phone = phone;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      fit(info.heroT);
      api.onResize?.(w, h, dpr);
    },
    pointer(px, py) {
      pointer = { x: px, y: py };
      lean.tx = (px / W - 0.5) * 2;
      lean.ty = -(py / H - 0.5) * 2;
      if (down && Math.hypot(px - down.x, py - down.y) > 6) down.moved = true;
      return info.grabbing || nearest(px, py, 40) >= 0;
    },
    // returns true when the press landed on the string (the shell then keeps the gesture)
    down(px, py, touch) {
      if (reducedMotion) return false;
      pointer = { x: px, y: py };
      const i = nearest(px, py, touch ? 34 : 40);
      if (i < 0) return false;
      down = { x: px, y: py, i, at: performance.now(), moved: false };
      physics.state.grab = i;
      const w = toWorld(px, py);
      if (w) {
        physics.state.grabX = w.x;
        physics.state.grabY = w.y;
      }
      return true;
    },
    up() {
      if (down && !down.moved && performance.now() - down.at < 350) {
        physics.state.grab = -1;
        physics.pluck(down.i, 10, 0, 1);
        info.plucks.push({ i: down.i, t: info.t });
        onPluck?.(down.i);
      }
      physics.state.grab = -1;
      down = null;
    },
    leave() {
      pointer = null;
      lastWorld = null;
      physics.state.cursor = null;
      lean.tx = 0;
      lean.ty = 0;
    },
    dispose() {
      renderer.dispose();
    },
  };
  return api;
}

// colour helper: mix the four story colours by a point's weights
export function mixColour(out, w, k, palette) {
  const e = w[k];
  const n = w[k + 1];
  const s = w[k + 2];
  const q = w[k + 3];
  out.r = palette[0].r * e + palette[1].r * n + palette[2].r * s + palette[3].r * q;
  out.g = palette[0].g * e + palette[1].g * n + palette[2].g * s + palette[3].g * q;
  out.b = palette[0].b * e + palette[1].b * n + palette[2].b * s + palette[3].b * q;
  return out;
}

export { sm, clamp01 };
