// The 3D film strip: the RNA copy of a gene, drawn as a reel of film. Exons are
// the picture frames, introns the grey filler frames. In the hero it runs and
// waves under the cursor (click to flick it); in the story it flattens, the
// copier light sweeps along it, the filler is marked, cut out (it tumbles away)
// and the scenes are taped together; finally the six-letter tags appear.
// From Claude Design's "Idea 14 · Reel · Primer". Loaded lazily by main.js.
//
// startReel(el, { state, storyEl, statsEl, reducedMotion, lite })
//   state: { p, inHero, visible }, kept up to date by main.js from the scroll.
import * as T from 'three';

export function startReel(el, { state, storyEl, statsEl, reducedMotion, lite }) {
  const BG = 0x15110e;
  const renderer = new T.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(lite ? 1.5 : 2, window.devicePixelRatio)); // phones: lighter
  renderer.setClearColor(BG, 1);
  el.appendChild(renderer.domElement);
  const scene = new T.Scene();
  scene.fog = new T.Fog(BG, 15, 30);
  const camera = new T.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 0, 16);

  // ---- frame pictures, painted on canvases ----
  const SCENES = [
    { s1: '#f7d08a', s2: '#ef9a5b', sun: '#fff1d0', hill: '#5b3a29' },
    { s1: '#a9dacd', s2: '#5aa39a', sun: '#fdf6e3', hill: '#23423d' },
    { s1: '#f6c0b0', s2: '#d9776a', sun: '#fff0e8', hill: '#4a2530' },
  ];
  const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const painters = [];
  const paint = (g, kind, v, label, marked) => {
    g.clearRect(0, 0, 320, 240);
    g.fillStyle = '#0b0907'; g.fillRect(0, 0, 320, 240);
    g.fillStyle = '#4a3f35';
    for (let x = 10; x < 320; x += 40) { rr(g, x, 8, 20, 16, 3); g.fill(); rr(g, x, 216, 20, 16, 3); g.fill(); }
    const ix = 8, iy = 32, iw = 304, ih = 176;
    g.save(); rr(g, ix, iy, iw, ih, 6); g.clip();
    if (kind === 'e') {
      const sc = SCENES[v], gr = g.createLinearGradient(0, iy, 0, iy + ih);
      gr.addColorStop(0, sc.s1); gr.addColorStop(1, sc.s2);
      g.fillStyle = gr; g.fillRect(ix, iy, iw, ih);
      g.fillStyle = sc.sun; g.beginPath(); g.arc(ix + iw - 54, iy + 50, 24, 0, Math.PI * 2); g.fill();
      g.fillStyle = sc.hill; g.beginPath(); g.ellipse(ix + iw / 2, iy + ih + 36, iw * 0.78, 86, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#15110e'; g.font = '20px "Courier Prime", monospace'; g.textAlign = 'left';
      g.fillText(label, ix + 12, iy + 28);
    } else {
      for (let y = iy; y < iy + ih; y += 4) { g.fillStyle = (y / 4) % 2 ? '#2a231e' : '#352c25'; g.fillRect(ix, y, iw, 2); }
      for (let i = 0; i < 260; i++) { g.fillStyle = 'rgba(203,191,169,' + (Math.random() * 0.25).toFixed(2) + ')'; g.fillRect(ix + Math.random() * iw, iy + Math.random() * ih, 2, 2); }
      g.textAlign = 'center'; g.font = '24px "Courier Prime", monospace';
      g.fillStyle = marked ? '#ef6a4c' : '#9a8f7d';
      g.fillText(marked ? '✂ CUT' : 'INTRON', ix + iw / 2, iy + ih / 2 + 8);
      if (marked) { g.strokeStyle = '#ef6a4c'; g.lineWidth = 6; g.setLineDash([16, 10]); g.strokeRect(ix + 4, iy + 4, iw - 8, ih - 8); }
    }
    g.restore();
  };
  const canvasTex = (c) => {
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace; // the original (three r149) showed canvas colours as painted
    tex.anisotropy = 4;
    return tex;
  };
  const mkTex = (kind, v, label, marked) => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 240;
    const g = c.getContext('2d');
    const tex = canvasTex(c);
    const draw = () => { paint(g, kind, v, label, marked); tex.needsUpdate = true; };
    draw(); painters.push(draw);
    return tex;
  };
  document.fonts?.ready.then(() => painters.forEach((d) => d()));

  // ---- the strip: one bendable mesh per frame ----
  const FW = 1.6, FH = 1.2, SEG = 8;
  const pattern = ['A', 'F', 'F', 'B', 'F', 'C', 'A', 'F', 'F', 'B', 'C', 'F', 'A', 'F', 'B', 'C'];
  const NF = pattern.length, L = NF * FW;
  const texF = mkTex('i', 0, '', false), texCut = mkTex('i', 0, '', true);
  const fillerMat = new T.MeshBasicMaterial({ map: texF, side: T.DoubleSide, transparent: true });
  const grp = new T.Group(); scene.add(grp);
  let ne = 0;
  const frames = pattern.map((k, i) => {
    const g = new T.BufferGeometry();
    const nv = (SEG + 1) * 2;
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(nv * 3), 3));
    const uv = new Float32Array(nv * 2), idx = [];
    for (let s = 0; s <= SEG; s++) { uv[s * 4] = s / SEG; uv[s * 4 + 1] = 0; uv[s * 4 + 2] = s / SEG; uv[s * 4 + 3] = 1; }
    for (let s = 0; s < SEG; s++) { const a = 2 * s; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setIndex(idx);
    const filler = k === 'F';
    const mat = filler ? fillerMat : new T.MeshBasicMaterial({ map: mkTex('e', 'ABC'.indexOf(k), 'EXON ' + (ne + 1), false), side: T.DoubleSide });
    const mesh = new T.Mesh(g, mat); mesh.frustumCulled = false; grp.add(mesh);
    return { mesh, filler, ei: filler ? -1 : ne++, i };
  });
  const NEX = ne;
  frames.forEach((f) => { f.sC = f.filler ? 0 : (f.ei - (NEX - 1) / 2) * FW; });

  // "cut here" labels at each join
  const tagTex = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const g = c.getContext('2d'), tex = canvasTex(c);
    const draw = () => { g.clearRect(0, 0, 256, 64); g.fillStyle = '#f2b134'; rr(g, 4, 6, 248, 52, 10); g.fill(); g.fillStyle = '#15110e'; g.font = '30px "Courier Prime", monospace'; g.textAlign = 'center'; g.fillText('✂ GUAAGU', 128, 42); tex.needsUpdate = true; };
    draw(); painters.push(draw); return tex;
  })();
  const tags = frames.filter((f) => !f.filler && pattern[f.i + 1] === 'F').map((f) => {
    const sp = new T.Sprite(new T.SpriteMaterial({ map: tagTex, transparent: true, opacity: 0, depthTest: false }));
    sp.scale.set(1.3, 0.325, 1); sp.position.set(f.sC + FW / 2, FH / 2 + 0.4, 0.2); grp.add(sp); return sp;
  });

  // the copier light used in the "making a copy" step
  const head = new T.Mesh(new T.PlaneGeometry(0.12, FH * 1.6), new T.MeshBasicMaterial({ color: 0xf2b134, transparent: true, opacity: 0.7, blending: T.AdditiveBlending, depthWrite: false }));
  head.position.z = 0.3; head.visible = false; grp.add(head);

  // dust motes
  const n = lite ? 250 : 500, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 34; pos[i * 3 + 1] = (Math.random() - 0.5) * 20; pos[i * 3 + 2] = (Math.random() - 0.5) * 16 - 2; }
  const dg = new T.BufferGeometry(); dg.setAttribute('position', new T.BufferAttribute(pos, 3));
  const dust = new T.Points(dg, new T.PointsMaterial({ color: 0x9a8f7d, size: 0.05, transparent: true, opacity: 0.6 }));
  scene.add(dust);

  // in the story the strip sits in the gap between the step text and the numbers
  const storyFit = { y: -0.7, s: 1 };
  const fitStory = () => {
    const H = window.innerHeight;
    const textBox = storyEl.firstElementChild.firstElementChild; // all steps stack in one grid cell
    const top = textBox.offsetTop + textBox.offsetHeight + 18;
    const bottom = statsEl.offsetTop - 18;
    const perUnit = H / (2 * camera.position.z * Math.tan((camera.fov * Math.PI) / 360));
    const below = FH / 2 + 0.15, above = FH / 2 + 0.4 + 0.17 + 0.15; // the frames, and the tags above them
    storyFit.s = Math.max(0.4, Math.min(1, (bottom - top) / ((below + above) * perUnit)));
    storyFit.y = (H / 2 - (top + bottom) / 2) / perUnit - (storyFit.s * (above - below)) / 2;
  };
  const resize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h); camera.aspect = w / h;
    camera.position.z = w / h < 1 ? 24 : 16;
    camera.updateProjectionMatrix();
    fitStory();
  };
  window.addEventListener('resize', resize); resize();
  document.fonts?.ready.then(fitStory);

  const ray = new T.Raycaster(), plane = new T.Plane(new T.Vector3(0, 0, 1), 0);
  const ndc = new T.Vector2(), mouseW = new T.Vector3(0, 50, 0), sm = new T.Vector3(0, 50, 0);
  const ripples = [];
  let tv = 0.02, vel = 0.02, offset = 0;
  const onMove = (e) => {
    ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera); ray.ray.intersectPlane(plane, mouseW);
    if (state.inHero) tv = ndc.x * 0.14;
  };
  const onDown = (e) => {
    if (!state.inHero || e.target.closest('a')) return;
    onMove(e); ripples.push({ x: mouseW.x, t: performance.now() / 1000 });
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerdown', onDown);

  const cl = (x) => Math.max(0, Math.min(1, x));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const P = new T.Vector3(), Q = new T.Vector3(), tg = new T.Vector3(), nr = new T.Vector3(), up = new T.Vector3(), D = new T.Vector3(), Z = new T.Vector3(0, 0, 1);
  let infl = 1, lastMarked = false;
  const SCAN_DELAY = 0.35, SCAN_TIME = 2.6; // seconds: let the words fade in, then sweep
  let scanStart = -1;
  const frame = () => {
    // reduced motion: time stands still, so the film does not run or wave on its own
    const t = reducedMotion ? 0 : performance.now() / 1000, p = state.p;
    const seg = (a, b) => cl((p - a) / (b - a));
    infl += ((state.inHero ? 1 : 0) - infl) * 0.05;
    const flat = Math.max(1 - infl, ease(seg(0, 0.12)));
    const mark = ease(seg(0.33, 0.45)), cut = ease(seg(0.51, 0.68)), tagO = cl((p - 0.73) / 0.06);
    // step 2: a "copier" light sweeps along the strip as the RNA copy is made
    // it plays once by itself (not tied to the scroll) each time step 2 comes up
    const now = performance.now() / 1000;
    const inCopy = p >= 0.14 && p < 0.32 && !state.inHero;
    if (!inCopy) scanStart = -1;
    else if (scanStart < 0) scanStart = now;
    const scan = reducedMotion || scanStart < 0 ? 0 : cl((now - scanStart - SCAN_DELAY) / SCAN_TIME);
    const scanOn = scan > 0 && scan < 1, sweepX = -L / 2 + scan * L;
    head.visible = scanOn; head.position.x = sweepX; head.material.opacity = 0.55 + 0.25 * Math.sin(t * 20);
    sm.lerp(mouseW, 0.12);
    while (ripples.length && (reducedMotion || t - ripples[0].t > 3)) ripples.shift();

    // film runs in the hero, then stops and lines up for the story
    if (!reducedMotion) {
      tv += (0.02 - tv) * 0.004;
      vel += (tv - vel) * 0.05;
      offset += vel * (1 - flat);
    }
    const snap = offset < L / 2 ? 0 : L;
    offset += (snap - offset) * 0.08 * flat;
    offset = ((offset % L) + L) % L;

    const amp = 1 - flat;
    const py = (s) => {
      let y = 0.9 * Math.sin(s * 0.32 + t * 0.5) * amp;
      const g = Math.exp(-((s - sm.x) ** 2) / 4);
      if (Math.abs(sm.y) < 5) y += (sm.y - y) * 0.5 * g * infl;
      for (const r of ripples) {
        const age = t - r.t, d = Math.abs(s - r.x);
        y += 0.8 * Math.sin(d * 1.4 - age * 9) * Math.exp(-((d - age * 6) ** 2) / 3) * Math.exp(-age * 1.1);
      }
      return y;
    };
    const pz = (s) => (1.4 * Math.cos(s * 0.26 + t * 0.4) - 0.4) * amp;
    const tw = (s) => 0.55 * Math.sin(s * 0.22 + t * 0.45) * amp;

    const marked = mark > 0.5;
    if (marked !== lastMarked) { fillerMat.map = marked ? texCut : texF; fillerMat.needsUpdate = true; lastMarked = marked; }
    fillerMat.opacity = 1 - cut;

    for (const f of frames) {
      const s0 = (((f.i * FW + offset) % L) + L) % L - L / 2 + FW / 2;
      const sc = f.filler ? s0 : s0 + (f.sC - s0) * cut;
      const arr = f.mesh.geometry.attributes.position.array;
      for (let k = 0; k <= SEG; k++) {
        const s = sc - FW / 2 + (FW * k) / SEG;
        P.set(s, py(s), pz(s));
        Q.set(s + 0.05, py(s + 0.05), pz(s + 0.05));
        tg.subVectors(Q, P).normalize();
        nr.copy(Z).addScaledVector(tg, -Z.dot(tg)); if (nr.lengthSq() < 1e-6) nr.set(0, 0, 1); else nr.normalize();
        up.crossVectors(nr, tg);
        const ang = Math.PI / 2 + tw(s);
        D.copy(nr).multiplyScalar(Math.cos(ang)).addScaledVector(up, Math.sin(ang)).multiplyScalar(FH / 2);
        const o = k * 6;
        arr[o] = P.x - D.x; arr[o + 1] = P.y - D.y; arr[o + 2] = P.z - D.z;
        arr[o + 3] = P.x + D.x; arr[o + 4] = P.y + D.y; arr[o + 5] = P.z + D.z;
      }
      if (scanOn) { const bump = Math.exp(-((sc - sweepX) ** 2) / 0.8) * 0.9; for (let o = 2; o < arr.length; o += 3) arr[o] += bump; }
      if (f.filler && (mark > 0 || cut > 0)) {
        // marked frames lift forward; cut frames tumble down and away
        const lift = mark * (1 - cut) * (0.35 + 0.1 * Math.sin(t * 5 + f.i));
        const rz = cut * (f.i % 2 ? 1.1 : -1.1), rx = cut * 1.6;
        const cz = Math.cos(rz), sz = Math.sin(rz), cx = Math.cos(rx), sx = Math.sin(rx);
        const dy = -cut * cut * 7 - cut, dz = lift + cut * 2.5;
        for (let o = 0; o < arr.length; o += 3) {
          const x = arr[o] - sc, y = arr[o + 1], z = arr[o + 2];
          const y1 = y * cx - z * sx, z1 = y * sx + z * cx;
          const x2 = x * cz - y1 * sz, y2 = x * sz + y1 * cz;
          arr[o] = sc + x2; arr[o + 1] = y2 + dy; arr[o + 2] = z1 + dz;
        }
      }
      f.mesh.geometry.attributes.position.needsUpdate = true;
      if (f.filler) f.mesh.visible = cut < 0.99;
    }
    tags.forEach((sp, i) => { sp.material.opacity = tagO; sp.position.y = FH / 2 + 0.4 + 0.06 * Math.sin(t * 3 + i); });
    dust.rotation.y = t * 0.01;
    grp.position.y += ((state.inHero ? 0.3 : storyFit.y) - grp.position.y) * 0.05;
    grp.scale.setScalar(grp.scale.x + ((state.inHero ? 1 : storyFit.s) - grp.scale.x) * 0.05);
    camera.position.x += (ndc.x * 0.8 - camera.position.x) * 0.03;
    camera.position.y += (ndc.y * 0.5 - camera.position.y) * 0.03;
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  };
  const tick = () => { requestAnimationFrame(tick); if (state.visible && !document.hidden) frame(); };
  tick();
}
