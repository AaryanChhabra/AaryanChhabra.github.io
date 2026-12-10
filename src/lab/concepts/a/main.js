// Concept A: "Helix". A fixed 3D scene on the right tells the story (helix ->
// transcription -> splicing) while the CV chapters scroll on the left, one per
// stage. Text and animation never share space: the scene is framed into the
// area right of the text column (on phones: a band at the top).
import './style.css';
import Lenis from 'lenis';
import { content, forestPhoto } from '../../content.js';
import { mountSwitcher } from '../../switcher.js';
import { STAGES } from '../../../hero/model.js';
import { createScene } from './scene.js';

const params = new URLSearchParams(location.search);
const reducedMotion = params.get('rm') === '1' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
document.documentElement.classList.toggle('is-reduced-motion', reducedMotion);

// ---------- content ----------
const chapters = [
  {
    id: 'about',
    step: 'Unwinding',
    caption: 'The double helix opens where the gene begins.',
    title: 'About',
    body: `<p class="lead">${content.about}</p>`,
  },
  {
    id: 'education',
    step: 'Transcription',
    caption: 'An RNA copy of the gene is made, one letter at a time, while the helix closes again behind it.',
    title: 'Education',
    body: list(content.education.map((e) => ({ dates: e.dates, head: e.title, sub: e.place }))),
  },
  {
    id: 'research',
    step: 'Recognition',
    caption: `The copy is released: a pre-mRNA with exons to keep and introns to remove. ${STAGES[1].caption}`,
    title: 'Earlier research',
    body: list(content.positions.map((p) => ({ dates: p.dates, head: `${p.role} · ${p.lab}`, sub: p.org, text: p.description }))),
  },
  {
    id: 'phd',
    step: 'Branching',
    caption: STAGES[2].caption,
    title: 'Current PhD work',
    body: `<p class="meta">${content.phd.role} · ${content.phd.lab}, ${content.phd.org} <span class="dates">${content.phd.dates}</span></p>
           <p class="lead lead-small">${content.phd.description}</p>`,
  },
  {
    id: 'publications',
    step: 'Exon ligation',
    caption: STAGES[3].caption,
    title: 'Publications',
    body: `<ol class="pubs">${content.publications.map((p) => `<li><span class="pub-year">${p.year}</span><p>${p.html}</p></li>`).join('')}</ol>`,
  },
  {
    id: 'contact',
    step: 'Mature mRNA',
    caption: 'The finished RNA moves on. Click the middle exon to skip it, and a different RNA forms.',
    title: 'Contact',
    body: `<p><button type="button" class="skip-btn" aria-pressed="false">Skip the middle exon</button></p>
           <ul class="contact">${content.contact.map((c) => `<li><a href="${c.href}"${c.href.startsWith('http') ? ' rel="noreferrer"' : ''}>${c.display}</a></li>`).join('')}</ul>`,
  },
];

function list(items) {
  return `<ol class="entries">${items
    .map(
      (e) => `<li><span class="dates">${e.dates}</span><div><h3>${e.head}</h3>${e.sub ? `<p class="sub">${e.sub}</p>` : ''}${e.text ? `<p>${e.text}</p>` : ''}</div></li>`,
    )
    .join('')}</ol>`;
}

document.body.innerHTML = `
  <a class="skip-link" href="#main">Skip to content</a>
  <div class="stage" id="stage" role="img" aria-label="A DNA double helix that can be turned by dragging">
    <canvas></canvas>
    <div class="labels" aria-hidden="true"></div>
    <div class="bp-tip" aria-hidden="true" hidden></div>
  </div>
  <nav class="strand" aria-label="Chapters">
    <ol>
      <li><a href="#top"><span class="bead"></span><span class="bead-label">Helix</span></a></li>
      ${chapters.map((c) => `<li><a href="#${c.id}"><span class="bead"></span><span class="bead-label">${c.title}</span></a></li>`).join('')}
      <li><a href="#photography"><span class="bead"></span><span class="bead-label">Photography</span></a></li>
    </ol>
  </nav>
  <main id="main">
    <header class="hero" id="top">
      <h1>${content.name}</h1>
      <p class="tagline">${content.tagline}</p>
      <p class="hint">Drag the helix to turn it, hover to read a base pair, and scroll to follow the gene from DNA to RNA.</p>
    </header>
    ${chapters
      .map(
        (c, k) => `<section class="chapter" id="${c.id}" data-phase="${k + 1}" aria-labelledby="${c.id}-title">
          <div class="col">
            <p class="step"><span class="step-n">${k + 1}</span> ${c.step}</p>
            <p class="caption">${c.caption}</p>
            <h2 id="${c.id}-title">${c.title}</h2>
            ${c.body}
          </div>
        </section>`,
      )
      .join('')}
    <section class="forest" id="photography" data-phase="7" aria-label="Photography">
      ${forestPhoto.picture({ sizes: '100vw', className: 'forest-img' })}
      <div class="forest-text">
        <a class="forest-link" href="${content.gallery.href}">Photography</a>
        <p>A small selection of photos I've taken.</p>
      </div>
    </section>
  </main>
  <footer class="footer"><p>© ${new Date().getFullYear()} ${content.name}</p></footer>`;

mountSwitcher('a');

// ---------- scene ----------
const css = getComputedStyle(document.documentElement);
const v = (n) => css.getPropertyValue(n).trim();
const colors = { ink: v('--ink'), at: v('--at'), gc: v('--gc'), exon: v('--exon'), intron: v('--intron'), splice: v('--splice'), backbone: v('--backbone') };
const stage = document.getElementById('stage');
const canvas = stage.querySelector('canvas');
const labelsLayer = stage.querySelector('.labels');
const tip = stage.querySelector('.bp-tip');
const scene = createScene(canvas, { colors, reducedMotion });

const isPhone = () => window.innerWidth < 760;
function resize() {
  const r = stage.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, isPhone() ? 1.5 : 2);
  // Desktop: the scene sits right of the text column; phones: centred in the top band.
  const colRight = document.querySelector('.chapter .col')?.getBoundingClientRect().right ?? r.width * 0.4;
  const layout = isPhone()
    ? { centerX: 0.5, regionW: 0.94, regionH: 0.86 }
    : { centerX: (colRight + r.width) / 2 / r.width, regionW: ((r.width - colRight) / r.width) * 0.9, regionH: 0.8 };
  scene.resize(r.width, r.height, dpr, layout);
  measure();
  dirty = true;
}

// ---------- scroll -> story phase ----------
const sections = [...document.querySelectorAll('[data-phase]')];
let marks = [];
function measure() {
  marks = sections.map((el) => {
    const r = el.getBoundingClientRect();
    return { k: Number(el.dataset.phase), top: r.top + window.scrollY, h: r.height };
  });
}
// still frames for reduced motion, one per chapter
const STILL = [0, 1.9, 2.5, 3.95, 4.85, 5.6, 6.6, 7.2];
function computePhase() {
  const ref = window.scrollY + window.innerHeight * (isPhone() ? 0.72 : 0.55);
  let phase;
  if (ref < marks[0].top) phase = Math.min(1, window.scrollY / Math.max(1, marks[0].top - window.innerHeight * 0.55));
  else {
    const m = [...marks].reverse().find((mk) => ref >= mk.top) ?? marks[0];
    phase = m.k + Math.min(1, (ref - m.top) / m.h);
  }
  if (reducedMotion) phase = STILL[Math.min(STILL.length - 1, Math.floor(phase))];
  return phase;
}

// ---------- nav strand ----------
const beads = [...document.querySelectorAll('.strand a')];
function updateNav(phase) {
  const idx = Math.min(beads.length - 1, Math.floor(phase));
  beads.forEach((a, k) => (k === idx ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current')));
}

// ---------- interaction: drag, hover, click ----------
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  drag = { x: e.clientX, y: e.clientY, moved: 0 };
  scene.pose.dragging = true;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  const px = e.clientX - r.left;
  const py = e.clientY - r.top;
  scene.pose.leanTX = (px / r.width - 0.5) * 2;
  scene.pose.leanTY = (py / r.height - 0.5) * 2;
  if (drag) {
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    scene.pose.spinVel = dx * 0.012;
    scene.pose.tilt = Math.max(-0.6, Math.min(0.6, scene.pose.tilt + dy * 0.004));
    drag.x = e.clientX;
    drag.y = e.clientY;
  }
  const hit = scene.hoverAt(px, py);
  if (hit && !drag) {
    tip.hidden = false;
    tip.innerHTML = `<b class="${/[AT]/.test(hit.coding) ? 'at' : 'gc'}">${hit.coding}–${hit.template}</b> base pair`;
    tip.style.transform = `translate(${Math.round(hit.x + 14)}px, ${Math.round(hit.y - 30)}px)`;
  } else tip.hidden = true;
  canvas.style.cursor = drag ? 'grabbing' : scene.hitsMiddleExon(px, py) ? 'pointer' : scene.frame.phase < 1.2 ? 'grab' : '';
  dirty = true;
});
canvas.addEventListener('pointerleave', () => {
  scene.clearHover();
  scene.pose.leanTX = scene.pose.leanTY = 0;
  tip.hidden = true;
  dirty = true;
});
// a touch swipe that becomes a page scroll cancels the gesture without a pointerup
canvas.addEventListener('pointercancel', () => {
  scene.pose.dragging = false;
  drag = null;
});
canvas.addEventListener('pointerup', (e) => {
  scene.pose.dragging = false;
  const wasClick = drag && drag.moved < 6;
  drag = null;
  if (!wasClick) return;
  const r = canvas.getBoundingClientRect();
  if (scene.hitsMiddleExon(e.clientX - r.left, e.clientY - r.top)) setSkip(true);
});

// Skip the middle exon (button for keyboard users, or click on the exon)
const skipBtn = document.querySelector('.skip-btn');
let replay = null;
function setSkip(on) {
  scene.frame.skip = on;
  skipBtn.textContent = on ? 'Include the middle exon' : 'Skip the middle exon';
  skipBtn.setAttribute('aria-pressed', String(on));
  // replay the splicing so the different RNA visibly forms
  if (!reducedMotion && scene.frame.phase >= 5.9) replay = { start: performance.now(), dur: 4500 };
  dirty = true;
}
skipBtn.addEventListener('click', () => setSkip(!scene.frame.skip));

// ---------- labels (plain words, from the model) ----------
const pool = new Map();
function updateLabels(phase) {
  const st = scene.state;
  const seen = new Set();
  if (st && phase >= 3.1 && phase < 6.7) {
    for (const l of st.labels) {
      const p = scene.project(l.x, l.y, l.z ?? 0);
      let el = pool.get(l.key);
      if (!el) {
        el = document.createElement('span');
        el.className = 'label';
        labelsLayer.append(el);
        pool.set(l.key, el);
      }
      el.textContent = l.text;
      el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -50%)`;
      el.style.opacity = l.a.toFixed(2);
      seen.add(l.key);
    }
  }
  for (const [k, el] of pool) if (!seen.has(k)) el.style.opacity = '0';
  // nudge overlapping labels apart (they can crowd when the scene is small)
  const shown = [...pool.values()].filter((el) => el.style.opacity !== '0');
  const boxes = shown.map((el) => ({ el, r: el.getBoundingClientRect(), dy: 0 })).sort((a, b) => a.r.left - b.r.left);
  for (let i = 1; i < boxes.length; i++) {
    const a = boxes[i - 1];
    const b = boxes[i];
    const overlapX = b.r.left < a.r.right + 4;
    const overlapY = Math.abs(b.r.top + b.dy - (a.r.top + a.dy)) < a.r.height + 2;
    if (overlapX && overlapY) {
      b.dy = a.dy + a.r.height + 4;
      b.el.style.transform += ` translateY(${b.dy}px)`;
    }
  }
}

// ---------- loop ----------
let lenis = null;
if (!reducedMotion) {
  lenis = new Lenis({ lerp: 0.1 });
  document.querySelectorAll('a[href^="#"]').forEach((a) =>
    a.addEventListener('click', (e) => {
      const target = document.querySelector(a.getAttribute('href'));
      if (!target) return;
      e.preventDefault();
      lenis.scrollTo(target, { offset: 0 });
      target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    }),
  );
}

let dirty = true;
let last = performance.now();
let lastPhase = -1;
function loop(now) {
  requestAnimationFrame(loop);
  lenis?.raf(now);
  if (document.hidden) return;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const phase = computePhase();
  scene.frame.phase = phase;
  stage.style.opacity = String(1 - smoothstep(6.75, 7.15, phase));
  if (phase !== lastPhase) {
    updateNav(phase);
    stage.setAttribute('aria-label', phase < 1 ? 'A DNA double helix that can be turned by dragging' : `Story step: ${chapters[Math.min(5, Math.floor(phase) - 1)]?.step ?? 'Photography'}`);
  }
  if (replay) {
    const t = (now - replay.start) / replay.dur;
    scene.frame.pOverride = t >= 1 ? null : 0.15 + 0.85 * t;
    if (t >= 1) replay = null;
    dirty = true;
  }
  const visible = phase < 7.2;
  // Reduced motion: render only when something changed. Otherwise render continuously while visible.
  if (visible && (!reducedMotion || dirty || phase !== lastPhase)) {
    scene.update(now / 1000, dt);
    scene.render();
    updateLabels(phase);
    dirty = false;
  }
  lastPhase = phase;
}
function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

window.addEventListener('resize', resize);
new ResizeObserver(resize).observe(document.body);
document.fonts?.ready.then(resize);
resize();
requestAnimationFrame(loop);
