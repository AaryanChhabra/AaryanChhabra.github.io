// Concept E: "Gene track". A Swiss poster that scrolls sideways.
//
// Modes
//   horizontal  desktop with motion: the page is pinned (ScrollTrigger) and vertical
//               scrolling (smoothed by Lenis) moves the panels sideways; arrow keys and
//               Page Up/Down step panel by panel with a bold ease.
//   stacked     phones (≤ 700px), short windows and reduced motion (or ?rm=1): the panels
//               simply stack with normal scrolling; no pinning, no smoothing.
import './style.css';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { content, forestPhoto } from '../../content.js';
import { mountSwitcher } from '../../switcher.js';
import { getState, STAGES, STAGE_FRAMES } from '../../../hero/model.js';
import { createPosterSplice } from './poster-splice.js';
import { buildTrack } from './track.js';

gsap.registerPlugin(ScrollTrigger);

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clamp01 = (v) => clamp(v, 0, 1);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const expoInOut = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? 2 ** (20 * t - 10) / 2 : (2 - 2 ** (-20 * t + 10)) / 2);

const root = document.documentElement;
const RM = new URLSearchParams(location.search).get('rm') === '1' || matchMedia('(prefers-reduced-motion: reduce)').matches;
const H_QUERY = '(min-width: 701px) and (min-height: 500px)';
const HORIZONTAL = !RM && matchMedia(H_QUERY).matches;
root.classList.add(HORIZONTAL ? 'is-h' : 'is-v');
if (RM) root.classList.add('is-rm');

mountSwitcher('e');

// ---------------------------------------------------------------------------
// Content (all text from content.js)

$('.index-brand').textContent = content.name;
$('#name').textContent = content.name;
$('#tagline').textContent = content.tagline;
$('#about-text').innerHTML = content.about;
$('#footer-name').textContent = content.name;
$('#year').textContent = String(new Date().getFullYear());

$('#phd-role').textContent = content.phd.role;
$('#phd-meta').innerHTML = `${esc(content.phd.lab)}<br />${esc(content.phd.org)}<b>${esc(content.phd.dates)}</b>`;
$('#phd-text').innerHTML = content.phd.description;

$('#pubs-list').innerHTML = content.publications
  .map(
    (p) => `<li class="pub">
      <span class="pub-year" aria-hidden="true">${esc(p.year)}</span>
      <span class="pub-journal" aria-hidden="true">${esc(p.journal)}</span>
      <p class="pub-cite">${p.html}</p>
    </li>`,
  )
  .join('');

$('#photo-field').innerHTML = forestPhoto.picture({ sizes: HORIZONTAL ? '150vw' : '100vw', className: 'photo-pic' });
$('#photo-link').textContent = content.gallery.label;
$('#photo-link').href = content.gallery.href;

$('#contact-list').innerHTML = content.contact
  .map((c) => {
    const external = !c.href.startsWith('mailto:');
    const label = c.display !== c.label ? `<span class="c-label">${esc(c.label)}</span>` : '';
    return `<li><a href="${esc(c.href)}"${external ? ' rel="noreferrer"' : ''}>${label}${esc(c.display)}</a></li>`;
  })
  .join('');

// ---------------------------------------------------------------------------
// Hero: the splicing as a flat motion graphic, driven by the sideways scroll
// across the first two panels (or by the stage buttons).

const P0 = STAGE_FRAMES[0]; // the strand has drifted in and settled
const HERO_END = 0.86; // the RNA is finished a little before the spread ends
const SKIP_CAPTIONS = [
  STAGES[0].caption,
  'This time the machinery gathers once, around the middle exon and both introns.',
  'The cut is made at one end and the whole stretch curls into one loop.',
  'The outer exons are joined; the loop, middle exon and all, is let go.',
  'A shorter RNA, made without the middle exon.',
];

const band = $('#band');
const figure = $('#figure');
const art = createPosterSplice(figure, {
  bg: '#1f3fbf',
  exon: '#ffffff',
  exonLit: '#f4c430',
  exonHover: '#f4c430',
  intron: 'rgba(255, 255, 255, 0.55)',
  splice: '#e5322d',
  mark: '#f4c430',
  ink: '#111111',
  font: "'Familjen Grotesk', sans-serif",
});

const hero = { scrollP: P0, intro: RM ? 1 : 0, replay: null, skip: false };
let drawQueued = false;
let lastDrawn = { p: -1, skip: null, stage: -1, hidden: null };

function heroP() {
  if (hero.replay) return hero.replay.p;
  return Math.max(0, hero.scrollP - (1 - hero.intro) * P0);
}
function requestDraw() {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(draw);
}
function draw() {
  drawQueued = false;
  const p = heroP();
  if (Math.abs(p - lastDrawn.p) < 1e-5 && hero.skip === lastDrawn.skip) return;
  const state = getState(p, { skip: hero.skip, time: 0 });
  art.render(state);
  updateStageUI(state);
  lastDrawn.p = p;
  lastDrawn.skip = hero.skip;
}

// Stage buttons (1–5)
const steps = $('#steps');
steps.innerHTML = STAGES.map(
  (s, k) => `<li><button type="button" data-stage="${k}" aria-label="Stage ${s.id}: ${esc(s.name)}">${s.id}</button></li>`,
).join('');
const stepButtons = $$('button', steps);
const stageName = $('#stage-name');
const stageCaption = $('#stage-caption');
const figureLabel = $('#figure-label');
const skipBtn = $('#skip-btn');

function updateStageUI(state) {
  const k = state.stage.id - 1;
  const showSkip = state.p >= 0.8 || !!hero.replay;
  if (k !== lastDrawn.stage || hero.skip !== lastDrawn.skipUI) {
    stageName.textContent = state.stage.name;
    const caption = hero.skip ? SKIP_CAPTIONS[k] : STAGES[k].caption;
    stageCaption.textContent = caption;
    figureLabel.textContent = `Diagram of RNA splicing, stage ${k + 1} of 5, ${state.stage.name}: ${caption}`;
    stepButtons.forEach((b, i) => (i === k ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')));
    skipBtn.textContent = hero.skip ? 'Include the middle exon' : 'Skip the middle exon';
    lastDrawn.stage = k;
    lastDrawn.skipUI = hero.skip;
  }
  if (showSkip !== lastDrawn.hidden) {
    skipBtn.hidden = !showSkip;
    lastDrawn.hidden = showSkip;
  }
}

function toggleSkip() {
  hero.skip = !hero.skip;
  hero.replay?.tween.kill();
  hero.replay = null;
  if (!RM) {
    // replay the splicing so the change can be seen happening
    const r = { p: 0.17 };
    const target = Math.max(0.8, hero.scrollP);
    hero.replay = {
      p: r.p,
      tween: gsap.to(r, {
        p: target,
        duration: 4.2,
        ease: 'power2.inOut',
        onUpdate: () => {
          if (hero.replay) hero.replay.p = r.p;
          requestDraw();
        },
        onComplete: () => {
          hero.replay = null;
          lastDrawn.p = -1;
          requestDraw();
        },
      }),
    };
  }
  lastDrawn.p = -1;
  requestDraw();
}
skipBtn.addEventListener('click', toggleSkip);
art.hit.addEventListener('click', () => {
  if (!hero.skip && heroP() >= 0.8) toggleSkip();
});

new ResizeObserver(() => {
  art.resize(figure.clientWidth, figure.clientHeight);
  lastDrawn.p = -1;
  draw();
}).observe(figure);

steps.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-stage]');
  if (b) goStage(Number(b.dataset.stage));
});

// ---------------------------------------------------------------------------
// Career track

const careerSection = $('#career');
const canvas = $('#ct-canvas');
const scroller = $('#ct-scroller');
const detail = $('#ct-detail');
let track = null;

function detailHtml(ft) {
  const d = ft.data;
  if (ft.kind === 'position') {
    const isPhd = ft.id === 'phd';
    return `<p class="d-kind">${isPhd ? 'Current research' : 'Research position'}</p>
      <h3 class="d-title">${esc(d.role)}</h3>
      <p class="d-where">${esc(d.lab)}<br />${esc(d.org)}</p>
      <p class="d-dates">${esc(d.dates)}</p>
      ${isPhd ? '<a class="d-more" href="#phd" data-jump="phd">Read the project summary</a>' : `<p class="d-desc">${d.description}</p>`}`;
  }
  if (ft.kind === 'education') {
    return `<p class="d-kind">Education</p>
      <h3 class="d-title">${esc(d.title)}</h3>
      <p class="d-where">${esc(d.place)}</p>
      <p class="d-dates">${esc(d.dates)}</p>`;
  }
  return `<p class="d-kind">Publication, ${esc(d.year)}</p>
    <h3 class="d-title">${esc(d.journal)}</h3>
    <p class="d-desc d-cite">${d.html}</p>`;
}

function buildCareer() {
  const vw = innerWidth;
  const vh = innerHeight;
  const keep = track?.selected ?? 'phd';
  let opts;
  if (HORIZONTAL) {
    const gutter = Math.round(clamp(vw * 0.3, 330, 470));
    root.style.setProperty('--gutter', `${gutter}px`);
    const labelSize = vh >= 950 && vw >= 1500 ? 16 : vw >= 1500 ? 15 : 14;
    opts = {
      left: gutter + 40,
      pxPerYear: Math.round(Math.max(200, vw * 0.19)),
      barH: Math.round(clamp(vh * 0.042, 22, 46)),
      labelH: labelSize + 6,
      labelSize,
      trackGap: Math.round(clamp(vh * 0.055, 16, 72)),
      axisH: Math.round(clamp(vh * 0.042, 30, 46)),
    };
  } else {
    const phone = vw <= 700;
    const avail = scroller.clientWidth || vw;
    opts = {
      left: 0,
      pxPerYear: phone ? 132 : Math.max(110, Math.floor((avail - 40) / 8)),
      barH: 26,
      labelH: 20,
      labelSize: 14,
      trackGap: 24,
      axisH: 32,
    };
  }
  track = buildTrack(canvas, content, {
    ...opts,
    font: "'Familjen Grotesk', sans-serif",
    onSelect: (ft) => (detail.innerHTML = detailHtml(ft)),
  });
  track.select(keep);
  if (!HORIZONTAL && scroller.scrollWidth > scroller.clientWidth + 4) {
    // narrow screens: open the track where the research begins (it can be panned back to 2019)
    const first = Math.min(...track.features.filter((f) => f.track === 'research').map((f) => f.x0));
    scroller.scrollLeft = Math.max(0, first - 24);
  }
  if (HORIZONTAL) {
    root.style.setProperty('--career-w', `${Math.ceil(track.width + 48)}px`);
    root.style.setProperty('--title-h', `${$('#ct-head').offsetHeight + 36}px`);
  }
}

// ---------------------------------------------------------------------------
// Navigation helpers shared by both modes

const NAV_IDS = ['splicing', 'about', 'career', 'phd', 'publications', 'photography', 'contact'];
const FOCUS_TARGET = {
  splicing: '#name',
  about: '#about',
  career: '#career-title',
  phd: '#phd-title',
  publications: '#pubs-title',
  photography: '#photo-link',
  contact: '#contact-title',
};
const navLinks = $$('.index-nav a');
const fill = $('.index-fill');
const ticks = $('.index-ticks');
let activeId = null;

const navScroller = $('.index-nav');
function setActive(id) {
  if (id === activeId) return;
  activeId = id;
  navLinks.forEach((a) => {
    if (a.dataset.jump !== id) return a.removeAttribute('aria-current');
    a.setAttribute('aria-current', 'location');
    // on phones the index scrolls sideways: keep the current panel's name in view
    if (navScroller.scrollWidth > navScroller.clientWidth) {
      const li = a.parentElement;
      const left = li.offsetLeft - navScroller.offsetLeft;
      if (left < navScroller.scrollLeft || left + li.offsetWidth > navScroller.scrollLeft + navScroller.clientWidth) {
        navScroller.scrollTo({ left: Math.max(0, left - 24), behavior: RM ? 'auto' : 'smooth' });
      }
    }
  });
}
function setTicks(fractions) {
  ticks.innerHTML = fractions.map((f) => `<span style="left:${(f * 100).toFixed(3)}%"></span>`).join('');
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-jump]');
  if (!a) return;
  e.preventDefault();
  jumpTo(a.dataset.jump);
});

let jumpTo = () => {};
let goStage = () => {};

// ---------------------------------------------------------------------------
// Horizontal mode

function setupHorizontal() {
  const viewport = $('#viewport');
  const trackEl = $('#track');
  const name = $('#name');
  const tagline = $('#tagline');
  const panels = Object.fromEntries(NAV_IDS.filter((id) => id !== 'about').map((id) => [id, $(`#${id}`)]));
  const footer = $('.colophon');
  const geo = { x: 0, vw: 0, vh: 0, travel: 0, spreadT: 0, careerLeft: 0, careerT: 0, anchors: {}, stops: [] };
  let stickies = [];

  function layoutHero() {
    const { vw, vh } = geo;
    const cs = getComputedStyle(root);
    const hdr = parseFloat(cs.getPropertyValue('--hdr')) || 52;
    const foot = parseFloat(cs.getPropertyValue('--foot')) || 64;
    const pad = parseFloat(getComputedStyle($('.index')).paddingLeft) || 32;
    const avail = vh - hdr - foot;
    const topH = Math.round(clamp(avail * 0.42, 180, 460));
    const aboutW = Math.round(clamp(vw * 0.4, 380, 620));
    const aboutLeft = Math.round(2 * vw - aboutW - pad * 1.5);
    root.style.setProperty('--top-h', `${topH}px`);
    root.style.setProperty('--about-w', `${aboutW}px`);
    root.style.setProperty('--about-left', `${aboutLeft}px`);
    // Fit the name: as large as the top field allows, never running into About.
    name.style.fontSize = '100px';
    const w100 = name.getBoundingClientRect().width;
    const tagH = tagline.offsetHeight + tagline.offsetHeight * 0.2;
    const byH = (topH - 18 - tagH - 10) / 0.97;
    const byW = ((aboutLeft - pad - 80) / w100) * 100;
    name.style.fontSize = `${Math.floor(Math.min(byH, byW))}px`;
  }

  function measure() {
    geo.vw = innerWidth;
    geo.vh = innerHeight;
    trackEl.style.transform = 'none';
    layoutHero();
    buildCareer();
    stickies = $$('.ct-sticky', careerSection);
    const left = (el) => el.offsetLeft;
    const vw = geo.vw;
    geo.travel = Math.max(0, left(footer) + footer.offsetWidth - vw);
    geo.spreadT = panels.splicing.offsetWidth - vw;
    geo.careerLeft = left(panels.career);
    geo.careerT = Math.max(0, panels.career.offsetWidth - vw);
    const centre = (el) => left(el) + (el.offsetWidth - vw) / 2;
    const A = {
      splicing: 0,
      about: geo.spreadT,
      career: geo.careerLeft,
      phd: left(panels.phd),
      publications: left(panels.publications),
      photography: centre(panels.photography),
      contact: left(panels.contact),
    };
    for (const k in A) A[k] = clamp(Math.round(A[k]), 0, geo.travel);
    geo.anchors = A;
    const stops = [
      ...STAGE_FRAMES.map((p) => xForP(p)),
      A.about,
      A.career,
      geo.careerLeft + geo.careerT,
      A.phd,
      A.publications,
      A.photography,
      A.contact,
      geo.travel,
    ]
      .map((v) => clamp(Math.round(v), 0, geo.travel))
      .sort((a, b) => a - b);
    geo.stops = stops.filter((v, i) => i === 0 || v - stops[i - 1] > 4);
    setTicks(NAV_IDS.map((id) => (geo.travel ? A[id] / geo.travel : 0)));
  }

  function xForP(p) {
    return ((p - P0) / (1 - P0)) * HERO_END * geo.spreadT;
  }

  function apply(x) {
    x = Math.round(x); // whole pixels: crisp type, no hairline seams between panels
    geo.x = x;
    trackEl.style.transform = `translate3d(${-x}px,0,0)`;
    band.style.transform = `translate3d(${Math.min(x, geo.spreadT)}px,0,0)`;
    const off = clamp(x - geo.careerLeft, 0, geo.careerT);
    for (const el of stickies) el.style.transform = `translate3d(${off}px,0,0)`;
    const p = P0 + (1 - P0) * clamp01(x / (HERO_END * geo.spreadT || 1));
    if (hero.replay && Math.abs(p - hero.scrollP) > 0.004) {
      hero.replay.tween.kill();
      hero.replay = null;
    }
    if (hero.intro < 1 && x > 2) {
      gsap.killTweensOf(hero);
      hero.intro = 1;
    }
    hero.scrollP = p;
    requestDraw();
    fill.style.transform = `scaleX(${geo.travel ? x / geo.travel : 0})`;
    // active panel: the one under the middle of the screen
    const mid = x + geo.vw / 2;
    let id = mid < geo.vw * 1.25 ? 'splicing' : 'about';
    for (const k of ['career', 'phd', 'publications', 'photography', 'contact']) {
      if (mid >= panels[k].offsetLeft) id = k;
    }
    setActive(id);
  }

  measure();

  // gestureOrientation 'both': a sideways trackpad swipe moves the page sideways too
  const lenis = new Lenis({ autoRaf: false, lerp: 0.11, smoothWheel: true, gestureOrientation: 'both' });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);

  const st = ScrollTrigger.create({
    trigger: viewport,
    pin: true,
    start: 'top top',
    end: () => `+=${geo.travel}`,
    invalidateOnRefresh: true,
    onUpdate: (self) => apply(self.progress * geo.travel),
    onRefresh: (self) => apply(self.progress * geo.travel),
  });
  ScrollTrigger.addEventListener('refreshInit', measure);

  let pending = null;
  function scrollToX(x, { duration = 1.15, onComplete } = {}) {
    pending = x;
    lenis.scrollTo(st.start + x, {
      duration,
      easing: expoInOut,
      force: true,
      onComplete: () => {
        pending = null;
        onComplete?.();
      },
    });
  }

  jumpTo = (id) => {
    const x = geo.anchors[id];
    if (x == null) return;
    history.replaceState(null, '', `#${id}`);
    scrollToX(x, { onComplete: () => $(FOCUS_TARGET[id])?.focus({ preventScroll: true }) });
  };
  goStage = (k) => scrollToX(xForP(STAGE_FRAMES[k]), { duration: 1.0 });

  // Arrow keys / Page Up / Page Down move panel by panel (and stage by stage in the hero).
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    const fwd = ['ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key);
    const back = ['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key);
    let target = null;
    const from = pending ?? geo.x;
    if (fwd) target = geo.stops.find((s) => s > from + 4) ?? geo.travel;
    else if (back) target = [...geo.stops].reverse().find((s) => s < from - 4) ?? 0;
    else if (e.key === 'Home') target = 0;
    else if (e.key === 'End') target = geo.travel;
    if (target == null) return;
    e.preventDefault();
    scrollToX(target);
  });

  // Keep the focused element on screen when tabbing through the sideways page.
  document.addEventListener('focusin', (e) => {
    const el = e.target;
    if (!trackEl.contains(el) || el === $('#main')) return;
    const r = el.getBoundingClientRect();
    const inTrack = !!el.closest('.ct-rows');
    const minX = inTrack ? (parseFloat(getComputedStyle(root).getPropertyValue('--gutter')) || 0) + 8 : 0;
    if (r.left >= minX && r.right <= geo.vw - 8 && r.width > 0) return;
    let target;
    if (inTrack) {
      target = clamp(geo.x + r.left - (minX + (geo.vw - minX) * 0.3), geo.careerLeft, geo.careerLeft + geo.careerT);
    } else {
      const panel = el.closest('.panel, .colophon');
      const id = panel?.id;
      target = id && geo.anchors[id] != null ? geo.anchors[id] : clamp(geo.x + r.left - geo.vw * 0.3, 0, geo.travel);
    }
    scrollToX(target, { duration: 0.7 });
  });

  // Start where the URL points (once the pin has its full scroll length)
  ScrollTrigger.refresh();
  apply(st.progress * geo.travel);
  const hashId = location.hash.slice(1);
  if (NAV_IDS.includes(hashId)) {
    hero.intro = 1;
    requestAnimationFrame(() => {
      lenis.resize();
      lenis.scrollTo(st.start + geo.anchors[hashId], { immediate: true, force: true });
    });
  }
}

// ---------------------------------------------------------------------------
// Stacked mode (phones, reduced motion)

function setupStacked() {
  buildCareer();
  const sections = NAV_IDS.map((id) => $(`#${id}`));
  const phoneScroll = !RM; // on phones the splicing follows the scroll; reduced motion: buttons only

  function heroRange() {
    const r = figure.getBoundingClientRect();
    const hdr = $('.index').offsetHeight;
    const end = Math.max(200, r.top + scrollY - hdr - 16);
    const start = Math.max(0, end - innerHeight * 0.9);
    return { start, end };
  }

  let queued = false;
  function onScroll() {
    queued = false;
    const y = scrollY;
    const max = document.documentElement.scrollHeight - innerHeight;
    fill.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
    const line = y + $('.index').offsetHeight + innerHeight * 0.3;
    let id = 'splicing';
    sections.forEach((s, k) => {
      if (s.getBoundingClientRect().top + y <= line) id = NAV_IDS[k];
    });
    setActive(id);
    if (phoneScroll) {
      const { start, end } = heroRange();
      const p = P0 + (1 - P0) * clamp01((y - start) / (end - start));
      if (hero.replay && Math.abs(p - hero.scrollP) > 0.004) {
        hero.replay.tween.kill();
        hero.replay = null;
      }
      if (hero.intro < 1 && y > 2) {
        gsap.killTweensOf(hero);
        hero.intro = 1;
      }
      hero.scrollP = p;
      requestDraw();
    }
  }
  addEventListener('scroll', () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(onScroll);
    }
  }, { passive: true });

  function updateTicks() {
    const max = document.documentElement.scrollHeight - innerHeight;
    setTicks(sections.map((s) => (max > 0 ? clamp01((s.getBoundingClientRect().top + scrollY - $('.index').offsetHeight) / max) : 0)));
  }

  let lastW = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth !== lastW) {
      lastW = innerWidth;
      buildCareer();
    }
    updateTicks();
    onScroll();
  });

  jumpTo = (id) => {
    const el = $(`#${id}`);
    history.replaceState(null, '', `#${id}`);
    el.scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'start' });
    $(FOCUS_TARGET[id])?.focus({ preventScroll: true });
  };
  goStage = (k) => {
    if (phoneScroll) {
      const { start, end } = heroRange();
      const t = (STAGE_FRAMES[k] - P0) / (1 - P0);
      scrollTo({ top: start + t * (end - start) + (k === 0 ? 0 : 1), behavior: 'smooth' });
    } else {
      hero.scrollP = STAGE_FRAMES[k];
      requestDraw();
    }
  };

  updateTicks();
  onScroll();
}

// ---------------------------------------------------------------------------
// Photography: drift only while the panel is on screen

const photo = $('#photography');
if (!RM) {
  new IntersectionObserver((entries) => {
    for (const en of entries) photo.classList.toggle('is-visible', en.isIntersecting);
  }).observe(photo);
}
document.addEventListener('visibilitychange', () => {
  photo.classList.toggle('is-hidden-tab', document.hidden);
});

// ---------------------------------------------------------------------------
// Start (after the font has loaded, so measurements are right)

let started = false;
async function start() {
  if (started) return;
  started = true;
  try {
    await Promise.race([document.fonts.load('700 100px "Familjen Grotesk"'), new Promise((r) => setTimeout(r, 1500))]);
    await document.fonts.ready;
  } catch {
    /* fonts unavailable: fall back */
  }
  if (HORIZONTAL) setupHorizontal();
  else setupStacked();
  if (!RM && scrollY < 4 && !location.hash) {
    gsap.to(hero, { intro: 1, duration: 1.8, ease: 'power3.out', delay: 0.15, onUpdate: requestDraw });
  } else hero.intro = 1;
  requestDraw();
}
start();

// A change of mode (e.g. rotating a tablet across 700px) rebuilds the page.
const mq = matchMedia(H_QUERY);
mq.addEventListener('change', () => {
  if (!RM && mq.matches !== HORIZONTAL) location.reload();
});
