// Figure 1: splicing, step by step. The shared gene-model renderer, driven by
// a 1–5 stepper instead of scroll. The model (src/hero/model.js) decides what
// happens; this file only chooses which moment to show and tweens between them.
import { getState, STAGES, STAGE_FRAMES } from '../../../hero/model.js';
import { create as createGeneModel } from '../../../hero/variants/genemodel.js';
import { WORLD } from '../../../hero/view.js';

const PALETTE = {
  bg: '#FBFBF9',
  ink: '#1C1C1A',
  muted: '#66655F',
  exon: '#1C1C1A',
  intron: '#8F8E87',
  splice: '#1F5D4C',
  fontDisplay: "'Literata', serif",
  fontBody: "'Literata', serif",
  dark: false,
};

const CLICK_RADIUS = 22; // px around exon 2 that counts as a click on it
const ZOOM_MAX = 1.8; // how far the figure may magnify the part that matters
const FRAME_PAD = 0.09; // world units of breathing room around it

// Plain-words legend for each step (adapted from STAGES captions), for the
// usual splicing and for the middle exon skipped.
const LEGEND = [
  {
    include: 'A gene’s raw RNA copy. The thick exons are kept; the thin introns between them will be removed.',
    skip: 'The raw RNA is the same either way; the difference appears at the next step.',
  },
  {
    include: 'The splicing machinery (dashed circle) gathers on each intron, over its two splice sites and its branch point.',
    skip: 'One splicing machinery pairs the splice site at the start of the first intron with the branch point and splice site of the second, enclosing the middle exon.',
  },
  {
    include: 'Each intron is cut from the exon before it, and its free end joins the branch point, curling the intron into a loop: the lariat.',
    skip: 'One large lariat forms, holding both introns and the middle exon between them.',
  },
  {
    include: 'The exons are joined and the lariats are let go.',
    skip: 'Exon 1 is joined to exon 3; the lariat takes the middle exon with it.',
  },
  {
    include: 'The finished RNA: three exons joined end to end. Click the middle exon to skip it.',
    skip: 'A different finished RNA from the same gene: exon 1 joined straight to exon 3.',
  },
];

export function createFigure1(slot, { reducedMotion = false } = {}) {
  const fig = document.createElement('figure');
  fig.className = 'row fig fig-1';
  fig.id = 'figure-1';
  fig.setAttribute('aria-labelledby', 'figure-1-caption');
  fig.innerHTML = `
    <div class="fig-body">
      <div class="fig-frame">
        <div class="fig-canvas" role="img"></div>
        <div class="fig-controls">
          <p class="fig-status" aria-live="polite"></p>
          <div class="stepper" role="group" aria-label="Steps of splicing">
            <button type="button" class="step-move" data-move="-1">Previous</button>
            <ol class="step-numbers">
              ${STAGES.map((s, k) => `<li><button type="button" class="step-n" data-step="${k}" aria-label="Step ${k + 1}: ${s.name}">${k + 1}</button></li>`).join('')}
            </ol>
            <button type="button" class="step-move" data-move="1">Next</button>
          </div>
        </div>
      </div>
      <button type="button" class="toggle skip-toggle" aria-pressed="false">Skip the middle exon</button>
    </div>
    <figcaption class="note fig-legend" id="figure-1-caption">
      <p><span class="fig-label">Figure 1.</span> Splicing, step by step. <span class="legend-step"></span></p>
      <ul class="key" aria-label="Key">
        <li><svg width="28" height="10" aria-hidden="true"><rect x="0" y="1.5" width="28" height="7" fill="${PALETTE.exon}"/></svg>exon</li>
        <li><svg width="28" height="10" aria-hidden="true"><line x1="0" y1="5" x2="28" y2="5" stroke="${PALETTE.intron}" stroke-width="1.5"/><path d="M11 2.5 L14 5 L11 7.5 M19 2.5 L22 5 L19 7.5" fill="none" stroke="${PALETTE.intron}" stroke-width="1.2"/></svg>intron</li>
        <li><svg width="28" height="14" aria-hidden="true"><circle cx="14" cy="7" r="5.5" fill="${PALETTE.splice}" fill-opacity="0.1" stroke="${PALETTE.splice}" stroke-width="1.2" stroke-dasharray="3 2"/></svg>splicing machinery</li>
      </ul>
    </figcaption>`;
  slot.replaceWith(fig);

  const canvas = fig.querySelector('.fig-canvas');
  // stage: a larger virtual drawing, moved and magnified to frame each step
  const stage = document.createElement('div');
  stage.className = 'fig-stage';
  const mount = document.createElement('div');
  mount.className = 'fig-mount';
  const labelLayer = document.createElement('div');
  labelLayer.className = 'fig-labels';
  labelLayer.setAttribute('aria-hidden', 'true'); // the legend carries the meaning
  stage.append(mount, labelLayer);
  canvas.append(stage);
  const renderer = createGeneModel(mount, { palette: PALETTE });
  let cw = 0;
  let ch = 0;
  let cams = null; // camera per step, for { include, skip }
  let camKey = '';

  const status = fig.querySelector('.fig-status');
  const legendStep = fig.querySelector('.legend-step');
  const stepButtons = [...fig.querySelectorAll('.step-n')];
  const [prevBtn, nextBtn] = fig.querySelectorAll('.step-move');
  const skipBtn = fig.querySelector('.skip-toggle');

  let step = 0;
  let skip = false;
  let p = STAGE_FRAMES[0];
  let last = null;
  let raf = 0;

  // -------------------------------------------------------------------------
  // Camera: for each step, the box (in model units) holding everything visible,
  // so the figure can magnify the small folded stages. Between steps the camera
  // is interpolated by progress, so it moves with the tween.
  function bbox(state) {
    const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    const add = (x, y, rx = 0, ry = rx) => {
      b.x0 = Math.min(b.x0, x - rx);
      b.x1 = Math.max(b.x1, x + rx);
      b.y0 = Math.min(b.y0, y - ry);
      b.y1 = Math.max(b.y1, y + ry);
    };
    const P = state.positions;
    for (let i = 0; i < state.alpha.length; i++) if (state.alpha[i] > 0.1) add(P[i * 3], P[i * 3 + 1]);
    for (const bl of state.blobs) add(bl.x, bl.y, bl.r);
    for (const l of state.labels) if (l.a > 0.5) add(l.x, l.y, 0.08, 0.04);
    return b;
  }
  function cameraFor(state) {
    const b = bbox(state);
    const bw = b.x1 - b.x0 + 2 * FRAME_PAD;
    const bh = b.y1 - b.y0 + 2 * FRAME_PAD;
    // base framing: the whole of BOUNDS fits the canvas (as makeView does)
    const s0 = Math.min(cw / WORLD.width, ch / WORLD.height);
    const z = Math.max(1, Math.min(ZOOM_MAX, cw / (bw * s0), ch / (bh * s0)));
    return { z, x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
  }
  function computeCams() {
    cams = {};
    for (const mode of [false, true]) cams[mode] = STAGE_FRAMES.map((fp) => cameraFor(getState(fp, { skip: mode, time: 0 })));
  }
  function cameraAt(progress) {
    const list = cams[skip];
    if (progress <= STAGE_FRAMES[0]) return list[0];
    for (let k = 1; k < STAGE_FRAMES.length; k++) {
      if (progress <= STAGE_FRAMES[k]) {
        const t = (progress - STAGE_FRAMES[k - 1]) / (STAGE_FRAMES[k] - STAGE_FRAMES[k - 1]);
        const a = list[k - 1];
        const b = list[k];
        return { z: a.z + (b.z - a.z) * t, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      }
    }
    return list[list.length - 1];
  }
  function applyCamera(cam) {
    const w = Math.round(cw * cam.z);
    const h = Math.round(ch * cam.z);
    const key = `${w}x${h}`;
    if (key !== camKey) {
      camKey = key;
      stage.style.width = `${w}px`;
      stage.style.height = `${h}px`;
      renderer.resize(w, h, Math.min(window.devicePixelRatio || 1, 2));
    }
    // put the camera's centre in the middle of the canvas
    const s = Math.min(w / WORLD.width, h / WORLD.height);
    const left = cw / 2 - (w / 2 + cam.x * s);
    const top = ch / 2 - (h / 2 + (WORLD.centerY - cam.y) * s);
    stage.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
  }

  // -------------------------------------------------------------------------
  // Labels (exon, intron, splice site, branch point, lariat), nudged apart
  // when they would overlap.
  const labelEls = new Map();
  function updateLabels(state) {
    const items = [];
    for (const l of state.labels) {
      const xy = renderer.project(l.x, l.y);
      let el = labelEls.get(l.key);
      if (!el) {
        el = document.createElement('span');
        el.className = 'fig-label-text';
        labelLayer.append(el);
        labelEls.set(l.key, el);
      }
      if (el.textContent !== l.text) {
        el.textContent = l.text;
        el.dataset.w = '';
      }
      if (!el.dataset.w) el.dataset.w = String(el.offsetWidth || l.text.length * 7);
      items.push({ el, a: l.a, x: xy.x, y: xy.y, w: Number(el.dataset.w) });
    }
    items.sort((m, n) => m.x - n.x);
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 1; i < items.length; i++) {
        const m = items[i - 1];
        const n = items[i];
        if (Math.abs(n.y - m.y) > 18) continue;
        const need = (m.w + n.w) / 2 + 10;
        const gap = n.x - m.x;
        if (gap < need) {
          m.x -= (need - gap) / 2;
          n.x += (need - gap) / 2;
        }
      }
    }
    const shown = new Set();
    for (const it of items) {
      it.el.style.transform = `translate(${it.x.toFixed(1)}px, ${it.y.toFixed(1)}px) translate(-50%, -50%)`;
      it.el.style.opacity = it.a.toFixed(3);
      shown.add(it.el);
    }
    for (const el of labelEls.values()) if (!shown.has(el)) el.style.opacity = '0';
  }

  function draw() {
    if (!cw || !ch) return;
    last = getState(p, { skip, time: 0 }); // time 0: no idle wobble, a still figure
    applyCamera(cameraAt(p));
    renderer.render(last);
    updateLabels(last);
  }

  function describe() {
    const s = STAGES[step];
    status.innerHTML = `Step ${step + 1} of ${STAGES.length}: <i>${s.name}</i>`;
    legendStep.textContent = LEGEND[step][skip ? 'skip' : 'include'];
    canvas.setAttribute('aria-label', `Diagram of RNA splicing, step ${step + 1} of 5, ${s.name}${skip ? ', middle exon skipped' : ''}: ${LEGEND[step][skip ? 'skip' : 'include']}`);
    stepButtons.forEach((b, k) => (k === step ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')));
    prevBtn.disabled = step === 0;
    nextBtn.disabled = step === STAGES.length - 1;
    skipBtn.setAttribute('aria-pressed', String(skip));
    skipBtn.textContent = skip ? 'Include the middle exon' : 'Skip the middle exon';
  }

  const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
  function tweenTo(target, { from = p, duration } = {}) {
    cancelAnimationFrame(raf);
    if (reducedMotion) {
      p = target;
      draw();
      return;
    }
    const dur = duration ?? Math.min(1300, 450 + 900 * Math.abs(target - from));
    const t0 = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - t0) / dur);
      p = from + (target - from) * easeInOut(t);
      draw();
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  function goTo(k) {
    step = Math.max(0, Math.min(STAGES.length - 1, k));
    describe();
    tweenTo(STAGE_FRAMES[step]);
  }

  function setSkip(next) {
    if (next === skip) return;
    skip = next;
    describe();
    // On the last step, splice again from the start so the new RNA visibly forms.
    if (step === STAGES.length - 1 && !reducedMotion) tweenTo(STAGE_FRAMES[step], { from: STAGE_FRAMES[1] - 0.18, duration: 2600 });
    else {
      cancelAnimationFrame(raf);
      p = STAGE_FRAMES[step];
      draw();
    }
  }

  prevBtn.addEventListener('click', () => goTo(step - 1));
  nextBtn.addEventListener('click', () => goTo(step + 1));
  stepButtons.forEach((b, k) => b.addEventListener('click', () => goTo(k)));
  skipBtn.addEventListener('click', () => setSkip(!skip));

  // Exon 2 is clickable on the finished RNA.
  function exon2Hit(ev) {
    if (!last?.clickable) return false;
    const r = mount.getBoundingClientRect();
    const mx = ev.clientX - r.left;
    const my = ev.clientY - r.top;
    const P = last.positions;
    return last.clickBeads.some((i) => {
      const xy = renderer.project(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      return xy && Math.hypot(xy.x - mx, xy.y - my) < CLICK_RADIUS;
    });
  }
  canvas.addEventListener('click', (ev) => exon2Hit(ev) && setSkip(true));
  canvas.addEventListener('pointermove', (ev) => canvas.classList.toggle('is-pointing', exon2Hit(ev)));

  new ResizeObserver(([entry]) => {
    cw = Math.round(entry.contentRect.width);
    ch = Math.round(entry.contentRect.height);
    camKey = '';
    computeCams();
    draw();
  }).observe(canvas);

  describe();
  draw();
  return { goTo, setSkip };
}
