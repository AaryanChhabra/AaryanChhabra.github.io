// Round 3: the page shell shared by the helix-first mocks.
//
// Builds the page from the real content (index.html via content.js) in the
// round-3 order:
//   hero (helix) -> the splice-site framework paper as a scroll story ->
//   current PhD work -> other publications (as they are) -> research
//   experience (compact, at the end) -> photography -> contact
// and drives the mock's 3D scene from the scroll position.
//
// A mock calls mountShell({ id, createScene, layout }) where createScene(canvas,
// { reducedMotion }) returns { update(phase, timeSec, dt), render(),
// resize(w, h, dpr, region), drag(dx, dy), pointer(px, py, w, h), leave(), dispose() }.
// layout: 'left' (text column left, scene right), 'right' (text right, scene
// left) or 'bottom' (scene on top, text in a band below).
import Lenis from 'lenis';
import { content, forestPhoto } from '../content.js';
import { mountSwitcher } from '../switcher.js';
import { CHAPTERS, PAPER } from './copy.js';
import { STORY_STILLS } from './story.js';

export function mountShell({ id, createScene, layout = 'left', hint = 'Drag the helix to turn it, then scroll for the story.' }) {
  const params = new URLSearchParams(location.search);
  const reducedMotion = params.get('rm') === '1' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;
  root.classList.add(`layout-${layout}`);
  root.classList.toggle('is-reduced-motion', reducedMotion);

  const others = content.publications.filter((p) => p.html !== PAPER.citation);
  const ext = (href) => (href.startsWith('http') ? ' rel="noreferrer"' : '');

  document.body.innerHTML = `
  <a class="skip-link" href="#main">Skip to content</a>
  <div class="stage" id="stage" aria-hidden="true"><canvas></canvas></div>
  <nav class="progress" aria-label="Story chapters">
    <ol>
      <li><a href="#top"><span class="dot"></span><span class="progress-label">Top</span></a></li>
      ${CHAPTERS.map((c, k) => `<li><a href="#ch-${c.id}"><span class="dot"></span><span class="progress-label">${k + 1}. ${c.title}</span></a></li>`).join('')}
      <li><a href="#now"><span class="dot"></span><span class="progress-label">Now</span></a></li>
    </ol>
  </nav>
  <main id="main">
    <header class="hero" id="top" data-phase="0">
      <div class="hero-text">
        <h1>${content.name}</h1>
        <p class="tagline">${content.tagline}</p>
        <p class="about">${content.about}</p>
        <p class="hint">${hint}</p>
      </div>
    </header>

    <section class="story" id="paper" aria-labelledby="paper-title">
      <header class="story-head col">
        <p class="kicker">Featured paper · ${PAPER.journal}, ${PAPER.year}</p>
        <h2 id="paper-title">${PAPER.title}</h2>
        <p class="citation">${PAPER.citation}</p>
        <p><a class="paper-link" href="${PAPER.doi}" rel="noreferrer">Read the paper</a></p>
      </header>
      ${CHAPTERS.map(
        (c, k) => `<article class="chapter" id="ch-${c.id}" data-phase="${k + 1}" aria-labelledby="ch-${c.id}-t">
          <div class="col">
            <p class="chapter-n">${String(k + 1).padStart(2, '0')}</p>
            <h3 id="ch-${c.id}-t">${c.title}</h3>
            <p>${c.body}</p>
          </div>
        </article>`,
      ).join('')}
    </section>

    <section class="now" id="now" data-phase="8" aria-labelledby="now-title">
      <div class="col">
        <h2 id="now-title">What I work on now</h2>
        <p class="meta">${content.phd.role} · ${content.phd.lab}, ${content.phd.org} <span class="dates">${content.phd.dates}</span></p>
        <p class="now-text">${content.phd.description}</p>
      </div>
    </section>

    <section class="pubs" id="publications" aria-labelledby="pubs-title">
      <div class="col">
        <h2 id="pubs-title">Other publications</h2>
        <ol>${others.map((p) => `<li><span class="pub-year">${p.year}</span><p>${p.html}</p></li>`).join('')}</ol>
      </div>
    </section>

    <section class="experience" id="experience" aria-labelledby="exp-title">
      <div class="col">
        <h2 id="exp-title">Research experience</h2>
        <ol>${content.positions
          .map((p) => `<li><span class="dates">${p.dates}</span><div><p class="exp-head"><strong>${p.role}</strong>, ${p.lab}, ${p.org}</p><p class="exp-desc">${p.description}</p></div></li>`)
          .join('')}</ol>
      </div>
    </section>

    <section class="photo" id="photography" aria-label="Photography">
      ${forestPhoto.picture({ sizes: '100vw', className: 'photo-img' })}
      <div class="photo-text">
        <a class="photo-link" href="${content.gallery.href}">Photography</a>
        <p>A small selection of photos I've taken.</p>
      </div>
    </section>

    <section class="contact" id="contact" aria-labelledby="contact-title">
      <div class="col">
        <h2 id="contact-title">Contact</h2>
        <ul>${content.contact.map((c) => `<li><a href="${c.href}"${ext(c.href)}>${c.display}</a></li>`).join('')}</ul>
      </div>
    </section>
  </main>
  <footer class="footer"><p>© ${new Date().getFullYear()} ${content.name}</p></footer>`;

  mountSwitcher(id);

  const stage = document.getElementById('stage');
  const canvas = stage.querySelector('canvas');
  const scene = createScene(canvas, { reducedMotion });
  const isPhone = () => window.innerWidth < 760;

  // ---------- layout: where the scene may draw ----------
  function region() {
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    if (isPhone() || layout === 'bottom') return { centerX: 0.5, centerY: isPhone() ? 0.5 : 0.36, regionW: 0.94, regionH: isPhone() ? 0.86 : 0.56 };
    const col = document.querySelector('.chapter .col')?.getBoundingClientRect();
    if (!col) return { centerX: 0.5, centerY: 0.5, regionW: 0.9, regionH: 0.8 };
    if (layout === 'right') {
      const free = col.left / W;
      return { centerX: free / 2, centerY: 0.5, regionW: free * 0.9, regionH: 0.8 };
    }
    const free = (W - col.right) / W;
    return { centerX: (col.right / W + 1) / 2, centerY: 0.5, regionW: free * 0.9, regionH: 0.8 };
  }
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, isPhone() ? 1.5 : 2);
    scene.resize(stage.clientWidth, stage.clientHeight, dpr, region());
    measure();
    dirty = true;
  }

  // ---------- scroll -> phase ----------
  const sections = [...document.querySelectorAll('[data-phase]')];
  let marks = [];
  function measure() {
    marks = sections.map((el) => {
      const r = el.getBoundingClientRect();
      return { k: Number(el.dataset.phase), top: r.top + window.scrollY, h: Math.max(1, r.height) };
    });
  }
  function computePhase() {
    const refFrac = isPhone() ? 0.72 : layout === 'bottom' ? 0.8 : 0.55;
    const ref = window.scrollY + window.innerHeight * refFrac;
    let phase;
    const first = marks.find((m) => m.k === 1);
    if (ref < first.top) phase = Math.min(1, window.scrollY / Math.max(1, first.top - window.innerHeight * refFrac));
    else {
      const m = [...marks].reverse().find((mk) => ref >= mk.top) ?? first;
      phase = m.k + Math.min(1, (ref - m.top) / m.h);
    }
    if (reducedMotion) phase = phase < 1 ? 0 : phase >= 8 ? 8.6 : STORY_STILLS[Math.floor(phase) - 1];
    return phase;
  }

  // ---------- progress nav ----------
  const dots = [...document.querySelectorAll('.progress a')];
  function updateNav(phase) {
    const idx = phase < 1 ? 0 : Math.min(dots.length - 1, Math.floor(phase));
    dots.forEach((a, k) => (k === idx ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current')));
    root.classList.toggle('past-story', phase >= 8.3);
  }

  // ---------- interaction (drag to turn, cursor lean / highlight) ----------
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    scene.dragStart?.();
  });
  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    scene.pointer?.(e.clientX - r.left, e.clientY - r.top, r.width, r.height);
    if (drag) {
      scene.drag?.(e.clientX - drag.x, e.clientY - drag.y);
      drag.x = e.clientX;
      drag.y = e.clientY;
    }
    canvas.style.cursor = drag ? 'grabbing' : lastPhase < 0.9 ? 'grab' : '';
    dirty = true;
  });
  const endDrag = () => {
    drag = null;
    scene.dragEnd?.();
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', () => {
    scene.leave?.();
    dirty = true;
  });

  // ---------- smooth scroll (not under reduced motion) ----------
  let lenis = null;
  if (!reducedMotion) {
    lenis = new Lenis({ lerp: 0.1 });
    document.querySelectorAll('a[href^="#"]').forEach((a) =>
      a.addEventListener('click', (e) => {
        const target = document.querySelector(a.getAttribute('href'));
        if (!target) return;
        e.preventDefault();
        lenis.scrollTo(target);
        target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
      }),
    );
  }

  // ---------- loop ----------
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
    stage.style.opacity = String(1 - smoothstep(8.05, 8.4, phase));
    if (phase !== lastPhase) updateNav(phase);
    const visible = phase < 8.45;
    if (visible && (!reducedMotion || dirty || phase !== lastPhase)) {
      scene.update(phase, reducedMotion ? 0 : now / 1000, reducedMotion ? 0 : dt);
      scene.render();
      dirty = false;
    }
    lastPhase = phase;
  }

  window.addEventListener('resize', resize);
  new ResizeObserver(resize).observe(document.body);
  document.fonts?.ready.then(resize);
  resize();
  requestAnimationFrame(loop);
  return { scene, reducedMotion };
}

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
