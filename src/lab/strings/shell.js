// String mocks (J-M): the page, laid out like the Claude Design "Lariat" page
// in Noodle website/. A big name under a playful string; a sticky story where
// the string acts out splicing in four steps (plain words); then education,
// other work, publications, and a big photography link over the forest photo.
//
// mountStringShell({ id, createScene, hint }) where createScene(canvas, { reducedMotion })
// returns the scene contract from stage.js.
import Lenis from 'lenis';
import { forestPhoto } from '../content.js';
import { mountSwitcher } from '../switcher.js';
import { PAPER, STATS, STEPS, content, shortYears, splitPublication } from './copy.js';

const STILLS = [0.55, 0.95, 0.78, 0.44]; // the frame shown per step when motion is reduced
const BOUNDS = [0, 0.22, 0.46, 0.72, 1]; // where each step starts in the story's scroll

export function mountStringShell({ id, createScene, hint }) {
  const params = new URLSearchParams(location.search);
  const reducedMotion = params.get('rm') === '1' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;
  root.classList.toggle('is-reduced-motion', reducedMotion);

  const ext = (href) => (href.startsWith('http') ? ' rel="noreferrer"' : '');
  const [first, ...rest] = content.name.split(' ');
  const heroLinks = content.contact.filter((c) => /linkedin|mailto:/i.test(c.href)).sort((a) => (/linkedin/i.test(a.href) ? -1 : 1));
  const n = STEPS.length;

  document.body.innerHTML = `
  <a class="skip-link" href="#main">Skip to content</a>
  <div class="stage" id="stage" aria-hidden="true"><canvas></canvas></div>

  <header class="hero" id="top">
    <p class="hint">${reducedMotion ? 'Scroll to see how a gene is spliced' : hint}</p>
    <div class="hero-foot">
      <h1 class="name"><span>${first}</span><span>${rest.join(' ')}</span></h1>
      <div class="hero-side">
        <p class="tagline">${content.tagline}</p>
        <p class="about">${content.about}</p>
        <p class="hero-links">${heroLinks.map((c) => `<a href="${c.href}"${ext(c.href)}>${c.label} ↗</a>`).join('')}</p>
      </div>
    </div>
  </header>

  <section class="story" id="story" aria-label="How splicing works">
    <div class="story-sticky">
      <div class="steps">
        ${STEPS.map(
          (s, k) => `<article class="step" data-step="${k}" aria-labelledby="step-${k}">
            <p class="step-n">${String(k + 1).padStart(2, '0')} — ${String(n).padStart(2, '0')}</p>
            <h2 id="step-${k}">${s.title}</h2>
            <p class="step-body">${s.body}</p>
          </article>`,
        ).join('')}
      </div>
      <div class="stats">
        ${STATS.map((s) => `<div class="stat${s.accent ? ' is-accent' : ''}"><p class="stat-value">${s.value}</p><p class="stat-label">${s.label}</p></div>`).join('')}
        <a class="stat-link" href="${PAPER.doi}" rel="noreferrer">${PAPER.journal}, ${PAPER.year} ↗</a>
      </div>
    </div>
  </section>

  <main id="main">
    <div class="main-inner">
      <section class="row" aria-labelledby="edu-title">
        <h2 class="row-label" id="edu-title">Education</h2>
        ${content.education
          .map((e) => `<div class="edu"><p class="mono">${e.dates}</p><h3>${e.title}</h3><p class="edu-place">${e.place}</p></div>`)
          .join('')}
      </section>

      <section class="row" aria-labelledby="work-title">
        <h2 class="row-label" id="work-title">Also worked on</h2>
        <ul class="work span-2">${content.positions
          .map((p) => `<li><span class="work-what">${p.description}</span><span class="work-lab">${p.lab}, ${p.org}</span><span class="mono work-year">${shortYears(p.dates)}</span></li>`)
          .join('')}</ul>
      </section>

      <section class="row" aria-labelledby="pubs-title">
        <h2 class="row-label" id="pubs-title">Publications</h2>
        <ol class="pubs span-2">${content.publications
          .map((p) => {
            const s = splitPublication(p);
            return `<li><p class="pub-title">${s.title}</p><p class="pub-meta">${s.authors} <em>${s.journal}</em></p></li>`;
          })
          .join('')}</ol>
      </section>
    </div>

    <footer class="footer" id="photography">
      ${forestPhoto.picture({ sizes: '100vw', className: 'footer-photo' })}
      <div class="footer-inner">
        <a class="photo-link" href="${content.gallery.href}">Photography ↗</a>
        <div class="footer-side">
          <ul class="contact">${content.contact.map((c) => `<li><a href="${c.href}"${ext(c.href)}>${c.label}</a></li>`).join('')}</ul>
          <p class="mono">© ${content.name}</p>
        </div>
      </div>
    </footer>
  </main>`;

  mountSwitcher(id);

  const stage = document.getElementById('stage');
  const canvas = stage.querySelector('canvas');
  const scene = createScene(canvas, { reducedMotion });
  window.__strand = scene; // lab only: lets the screenshot checks poke at the scene
  const story = document.getElementById('story');
  const stepsEl = story.querySelector('.steps');
  const statsEl = story.querySelector('.stats');
  const steps = [...story.querySelectorAll('.step')];
  const isPhone = () => window.innerWidth < 760;

  // ---------- where the string may draw (fractions of the screen) ----------
  function regions() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const hint = document.querySelector('.hint');
    const foot = document.querySelector('.hero-foot');
    const top = (hint.offsetTop + hint.offsetHeight) / H + 0.03;
    const bottom = Math.max(top + 0.22, foot.offsetTop / H - 0.04);
    const hero = { centerX: 0.5, centerY: (top + bottom) / 2, regionW: 1, regionH: bottom - top };
    // the story panel is one screen tall; its text and numbers sit at fixed places in it
    const sTop = stepsEl.offsetTop / H;
    const sBottom = (stepsEl.offsetTop + stepsEl.offsetHeight) / H;
    const sRight = (stepsEl.offsetLeft + stepsEl.offsetWidth) / W;
    const statsTop = statsEl.offsetTop / H;
    const heroScroll = story.offsetTop / H;
    if (isPhone()) {
      const t = sBottom + 0.02;
      return {
        heroScroll,
        hero,
        story: { centerX: 0.5, centerY: (t + 0.95) / 2, regionW: 0.96, regionH: 0.95 - t },
        story2: { centerX: 0.5, centerY: (t + statsTop - 0.02) / 2, regionW: 0.96, regionH: Math.max(0.12, statsTop - 0.02 - t) },
      };
    }
    const l = sRight + 0.04;
    return {
      heroScroll,
      hero,
      story: { centerX: (l + 0.98) / 2, centerY: 0.5, regionW: 0.98 - l, regionH: 0.84 },
      story2: { centerX: (l + 0.98) / 2, centerY: (Math.max(0.06, sTop - 0.04) + statsTop - 0.04) / 2, regionW: 0.98 - l, regionH: statsTop - 0.04 - Math.max(0.06, sTop - 0.04) },
    };
  }
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, isPhone() ? 1.5 : 2);
    scene.resize(stage.clientWidth, stage.clientHeight, dpr, regions(), isPhone());
    dirty = true;
  }

  // ---------- scroll -> phase (0 hero, 1..5 the four steps) ----------
  function computePhase() {
    const H = window.innerHeight;
    const top = story.offsetTop;
    const y = window.scrollY;
    if (y < top) return reducedMotion ? 0 : Math.min(1, y / Math.max(1, top));
    const p = Math.min(1, (y - top) / Math.max(1, story.offsetHeight - H));
    let k = 0;
    while (k < n - 1 && p >= BOUNDS[k + 1]) k++;
    const local = Math.min(1, (p - BOUNDS[k]) / (BOUNDS[k + 1] - BOUNDS[k]));
    return 1 + k + (reducedMotion ? STILLS[k] : local);
  }
  let shownStep = -1;
  function updateText(phase) {
    const k = phase < 1 ? 0 : Math.min(n - 1, Math.floor(phase) - 1);
    if (k !== shownStep) {
      steps.forEach((el, i) => {
        el.classList.toggle('is-current', i === k);
        el.classList.toggle('is-before', i < k);
      });
      root.classList.toggle('show-stats', k === n - 1);
      shownStep = k;
    }
  }
  function updateMask() {
    const r = scene.info.region;
    if (!r) return;
    const set = (name, v) => root.style.setProperty(name, `${(v * 100).toFixed(2)}%`);
    set('--ml', r.cx - r.w / 2 - 0.02);
    set('--mr', r.cx + r.w / 2 + 0.02);
    set('--mt', r.cy - r.h / 2 - 0.035);
    set('--mb', r.cy + r.h / 2 + 0.035);
  }

  // ---------- the string under the pointer: hover, grab, fling, pluck ----------
  let pressing = false;
  let lastPhase = -1;
  const rel = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const live = () => window.scrollY < story.offsetTop + story.offsetHeight - window.innerHeight * 0.5;
  window.addEventListener('pointermove', (e) => {
    const [x, y] = rel(e);
    const over = scene.pointer(x, y);
    root.classList.toggle('string-hover', !!over && live());
    dirty = true;
  });
  window.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || !live()) return;
    if (e.target.closest('a, button, input, textarea, select, label, .hero-side, .name, .steps, .stats, main, .lab-switcher')) return;
    const [x, y] = rel(e);
    if (scene.down(x, y, e.pointerType === 'touch')) {
      pressing = true;
      root.classList.add('string-grabbing');
      if (e.pointerType !== 'touch') e.preventDefault();
    }
  });
  const release = () => {
    if (!pressing) return;
    pressing = false;
    root.classList.remove('string-grabbing');
    scene.up();
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  document.addEventListener('pointerleave', () => scene.leave());
  window.addEventListener('blur', () => {
    release();
    scene.leave();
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
  function loop(now) {
    requestAnimationFrame(loop);
    lenis?.raf(now);
    if (document.hidden) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const phase = computePhase();
    if (phase !== lastPhase) updateText(phase);
    // between the hero and the story the string leaves with the hero and comes
    // back in the story's area; it is hidden while it crosses the hero's words
    stage.style.opacity = phase < 1 ? String(Math.min(1, 1 - smooth(0.3, 0.48, phase) + smooth(0.74, 0.96, phase))) : '1';
    const visible = window.scrollY < story.offsetTop + story.offsetHeight;
    if (visible && (!reducedMotion || dirty || phase !== lastPhase)) {
      scene.update(phase, reducedMotion ? 0 : now / 1000, reducedMotion ? 0 : dt);
      scene.render();
      updateMask();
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

function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
