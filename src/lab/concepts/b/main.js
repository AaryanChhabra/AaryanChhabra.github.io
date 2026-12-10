// Concept B, "Spliced": the page itself is a pre-mRNA.
// CV sections are exons (capitals); the grey bands of lowercase sequence
// between them are introns, spliced out as the reader passes them. A sticky
// strip at the top runs the real splicing model, driven by reading progress.
import './style.css';
import { content, forestPhoto } from '../../content.js';
import { mountSwitcher } from '../../switcher.js';
import { getState, STAGES, STAGE_FRAMES } from '../../../hero/model.js';
import { createTrace } from './trace.js';
import { intronSequence, sequenceHTML, spliceAnimated } from './introns.js';

const params = new URLSearchParams(location.search);
const RM = params.get('rm') === '1' || matchMedia('(prefers-reduced-motion: reduce)').matches;
document.documentElement.classList.toggle('rm', RM);
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n) => n.toLocaleString('en-AU');

// ---------------------------------------------------------------------------
// Content -> markup

const { phd } = content;

const EXONS = [
  {
    id: 'about',
    title: 'About',
    body: `<div class="exon-body"><p class="lede">${content.about}</p></div>`,
  },
  {
    id: 'phd',
    title: 'PhD research',
    body: `<div class="exon-body">
      <div class="side mono">
        <p><time>${esc(phd.dates)}</time></p>
        <p>${esc(phd.role)}<br />${esc(phd.lab)}<br />${esc(phd.org)}</p>
      </div>
      <p class="main prose">${phd.description}</p>
    </div>`,
  },
  {
    id: 'earlier',
    title: 'Earlier research',
    body: `<ol class="rows">${content.positions
      .map(
        (p) => `<li class="row">
          <p class="row-dates mono"><time>${esc(p.dates)}</time></p>
          <div class="row-main">
            <h3 class="row-title">${p.description}</h3>
            <p class="row-meta mono">${esc(p.role)}, ${esc(p.lab)}, ${esc(p.org)}</p>
          </div>
        </li>`,
      )
      .join('')}</ol>`,
  },
  {
    id: 'publications',
    title: 'Publications',
    body: `<ol class="fasta">${content.publications
      .map(
        (p) => `<li>
          <p class="fasta-h mono"><span class="gt" aria-hidden="true">&gt;</span>${esc(p.year)} | ${esc(p.journal)}</p>
          <p class="fasta-cite">${p.html}</p>
        </li>`,
      )
      .join('')}</ol>`,
  },
  {
    id: 'education',
    title: 'Education',
    body: `<ol class="rows">${content.education
      .map(
        (e) => `<li class="row">
          <p class="row-dates mono"><time>${esc(e.dates)}</time></p>
          <div class="row-main">
            <h3 class="row-title">${esc(e.title)}</h3>
            <p class="row-meta mono">${esc(e.place)}</p>
          </div>
        </li>`,
      )
      .join('')}</ol>`,
  },
  {
    id: 'photography',
    title: content.gallery.label,
    photo: true,
  },
  {
    id: 'contact',
    title: 'Contact',
    body: `<ul class="contacts">${content.contact
      .map((c) => {
        const mail = c.href.startsWith('mailto:');
        const host = mail ? 'email' : new URL(c.href).hostname.replace(/^www\./, '');
        const ext = mail ? '' : ' rel="noreferrer"';
        return `<li><a href="${esc(c.href)}"${ext}>
          <span class="c-label mono">${esc(mail ? c.label : host)}</span>
          <span class="c-value">${esc(mail ? c.display : c.label)}</span>
        </a></li>`;
      })
      .join('')}</ul>`,
  },
];

function exonHTML(e, n) {
  const meta = `<p class="exon-meta mono" aria-hidden="true"><span>exon ${n}</span><span class="exon-pos"></span></p>`;
  if (e.photo) {
    return `<section class="exon exon-photo" id="${e.id}" aria-labelledby="${e.id}-h">
      <div class="wrap">${meta}</div>
      <div class="photo">
        ${forestPhoto.picture({ sizes: '100vw', className: 'photo-pic' })}
        <div class="photo-tone"></div>
        <div class="photo-veil"></div>
        <div class="wrap photo-wrap">
          <h2 class="photo-h" id="${e.id}-h"><a href="${esc(content.gallery.href)}">${esc(e.title)}</a></h2>
          <p class="photo-sub mono" aria-hidden="true">${esc(content.gallery.href)}</p>
        </div>
      </div>
    </section>`;
  }
  return `<section class="exon" id="${e.id}" aria-labelledby="${e.id}-h">
    <div class="wrap">
      ${meta}
      <h2 class="exon-h" id="${e.id}-h">${esc(e.title)}</h2>
      ${e.body}
    </div>
  </section>`;
}

function intronHTML(k) {
  return `<div class="intron" data-k="${k}" aria-hidden="true">
    <div class="intron-inner"><div class="wrap">
      <p class="intron-meta mono">intron ${k + 1}<span class="intron-len"></span></p>
      <p class="intron-seq mono"></p>
    </div></div>
    <p class="junction mono"><span class="wrap"><span class="j-tick"></span><span class="j-text">intron ${k + 1} spliced out<span class="j-len"></span></span></span></p>
  </div>`;
}

const nameLines = content.name.split(/\s+/);
const nameHTML = nameLines
  .map((w) => `<span class="line">${[...w].map((ch) => `<span class="ch"><span class="fin">${esc(ch)}</span><span class="scr"></span></span>`).join('')}</span>`)
  .join('');

const stageTicks = STAGES.map(
  (s, i) => `<li><button type="button" class="tick" data-i="${i}" ${RM ? '' : 'tabindex="-1" disabled'} aria-label="Stage ${s.id}: ${esc(s.name)}"><span>${s.id}</span></button></li>`,
).join('');

const app = document.getElementById('app');
app.innerHTML = `
  <header class="top">
    <div class="bar">
      <a class="bar-name" href="#top">${esc(content.name)}</a>
      <p class="bar-dir" aria-hidden="true">5′ → 3′, read to splice</p>
      <nav class="bar-nav" aria-label="Site">
        <a href="${esc(content.gallery.href)}">${esc(content.gallery.label)}</a>
        <a href="#contact">Contact</a>
      </nav>
    </div>
    <nav class="mm" aria-label="Sections"></nav>
    <figure class="strip">
      <figcaption class="strip-text">
        <p class="strip-count mono"><span class="sr-only">Splicing, </span>stage <span class="js-n">1</span> of ${STAGES.length}</p>
        <p class="strip-name mono js-name">${esc(STAGES[0].name)}</p>
        <p class="strip-cap mono js-cap">${esc(STAGES[0].caption)}</p>
      </figcaption>
      <div class="strip-canvas"></div>
      <div class="strip-ctrl">
        <ol class="ticks" aria-label="Splicing stages">${stageTicks}</ol>
        <button type="button" class="btn js-skip">Skip the middle exon</button>
      </div>
    </figure>
  </header>
  <main id="main">
    <section class="hero" id="top" aria-labelledby="name">
      <div class="wrap hero-wrap">
        <p class="hero-end mono" aria-hidden="true">5′</p>
        <h1 class="hero-name" id="name"><span class="sr-only">${esc(content.name)}</span><span class="scramble" aria-hidden="true">${nameHTML}</span></h1>
        <div class="hero-foot">
          <p class="hero-tag mono">${esc(content.tagline)}</p>
          <p class="hero-note">This page is a pre-mRNA. Its sections are exons; the grey sequence between them is intron, and it is spliced out as you read.</p>
          <p class="hero-cue mono" aria-hidden="true">scroll ↓</p>
        </div>
      </div>
    </section>
    ${EXONS.map((e, i) => exonHTML(e, i + 1) + (i < EXONS.length - 1 ? intronHTML(i) : '')).join('')}
  </main>
  <footer class="foot">
    <div class="wrap foot-wrap mono">
      <p>3′</p>
      <p>© ${new Date().getFullYear()} ${esc(content.name)}</p>
      <a href="#top">Back to the 5′ end</a>
    </div>
  </footer>`;

mountSwitcher('b');

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const top = $('.top');
const hero = $('.hero');
const exons = $$('.exon');
const introns = $$('.intron');
const root = document.documentElement;

// ---------------------------------------------------------------------------
// Hero: the name resolves out of a scramble of A/C/G/U (once, on load).

function scrambleName() {
  const chars = $$('.hero-name .ch');
  if (RM) {
    chars.forEach((c) => c.classList.add('locked'));
    return;
  }
  const BASES = 'ACGU';
  const t0 = performance.now();
  chars.forEach((c, i) => {
    c.lockAt = 220 + i * 62 + Math.random() * 140;
    c.scr = c.querySelector('.scr');
  });
  let last = 0;
  const tick = (now) => {
    const t = now - t0;
    const swap = now - last > 55; // stepped flicker, not a blur
    if (swap) last = now;
    let busy = false;
    for (const c of chars) {
      if (c.classList.contains('locked')) continue;
      if (t >= c.lockAt) {
        c.classList.add('locked');
        c.scr.textContent = '';
        continue;
      }
      busy = true;
      if (swap) {
        const b = BASES[(Math.random() * 4) | 0];
        c.scr.textContent = b;
        c.scr.dataset.b = b;
      }
    }
    if (busy) requestAnimationFrame(tick);
  };
  chars.forEach((c) => {
    const b = BASES[(Math.random() * 4) | 0];
    c.scr.textContent = b;
    c.scr.dataset.b = b;
  });
  requestAnimationFrame(tick);
}

// ---------------------------------------------------------------------------
// Introns: fill each band with sequence (a set number of lines at this width).

const INTRON_LINES = [3, 5, 2, 4, 3, 3];
let lastFillWidth = 0;
function fillIntrons() {
  const width = $('.hero .wrap').clientWidth;
  if (Math.abs(width - lastFillWidth) < 2) return;
  lastFillWidth = width;
  const fs = parseFloat(getComputedStyle($('.intron-seq')).fontSize) || 13;
  const cpl = Math.max(20, Math.floor(width / (fs * 0.6) - 0.5));
  introns.forEach((el, k) => {
    if (el.dataset.seq && el.classList.contains('is-spliced')) return; // keep a spliced intron's length
    const { seq, bp } = intronSequence(k, INTRON_LINES[k % INTRON_LINES.length] * cpl);
    el.dataset.seq = seq;
    $('.intron-seq', el).innerHTML = sequenceHTML(seq, bp);
    $('.intron-len', el).textContent = `, ${fmt(seq.length)} nt`;
    $('.j-len', el).textContent = `, ${fmt(seq.length)} nt`;
  });
  numberPositions();
}

// Exon headers carry their place in this "pre-mRNA": character positions,
// counting the page's own text (introns count their nucleotides).
function textLength(el) {
  const clone = el.cloneNode(true);
  for (const n of clone.querySelectorAll('[aria-hidden="true"]')) n.replaceWith('');
  return clone.textContent.replace(/\s+/g, ' ').trim().length;
}
function numberPositions() {
  let pos = textLength(hero);
  for (const el of $$('main > .exon, main > .intron')) {
    if (el.classList.contains('intron')) {
      pos += (el.dataset.seq || '').length;
      continue;
    }
    const len = textLength(el);
    $('.exon-pos', el).textContent = `${fmt(pos + 1)}–${fmt(pos + len)}`;
    pos += len;
  }
}

// ---------------------------------------------------------------------------
// Splicing the page's introns as the reader passes them.

const junctionH = () => parseFloat(getComputedStyle(root).getPropertyValue('--junction-h')) || 40;
let topH = 0;
let animating = 0;

function spliceNow(el) {
  // out of view (above the reader): remove it at once and keep the view still
  const h0 = el.offsetHeight;
  el.classList.add('is-spliced');
  const dh = h0 - el.offsetHeight;
  if (dh) window.scrollBy(0, -dh);
}

function checkIntrons() {
  if (RM) return;
  const vh = innerHeight;
  const line = topH + (vh - topH) * 0.34;
  for (const el of introns) {
    if (el.dataset.state) continue;
    const r = el.getBoundingClientRect();
    if (r.top > line) continue;
    el.dataset.state = 'spliced';
    if (r.bottom <= topH + 2) {
      spliceNow(el);
    } else {
      animating++;
      spliceAnimated(el, {
        junctionHeight: junctionH(),
        onDone: () => {
          animating--;
          schedule();
        },
      });
    }
  }
}

// ---------------------------------------------------------------------------
// The splicing strip.

const stripMount = $('.strip-canvas');
const trace = createTrace(stripMount);
const ui = {
  n: $('.js-n'),
  name: $('.js-name'),
  cap: $('.js-cap'),
  skip: $('.js-skip'),
  ticks: $$('.tick'),
};
const strip = { p: 0, target: 0, skip: false, stage: null, state: null, intro: RM ? 1 : 0, dirty: true };

function setStageText(stage) {
  const key = `${stage.id}${strip.skip}`;
  if (strip.stage === key) return;
  strip.stage = key;
  ui.n.textContent = stage.id;
  ui.name.textContent = stage.name;
  ui.cap.textContent =
    strip.skip && stage.id === STAGES.length ? 'The finished RNA, without the middle exon. The button puts it back.' : stage.caption;
  ui.ticks.forEach((t, i) => t.classList.toggle('is-on', i === stage.id - 1));
  ui.ticks.forEach((t, i) => (i === stage.id - 1 ? t.setAttribute('aria-current', 'step') : t.removeAttribute('aria-current')));
  if (!RM) {
    for (const el of [ui.name, ui.cap]) {
      el.classList.remove('type');
      void el.offsetWidth;
      el.classList.add('type');
    }
  }
}

function drawStrip(snap = false) {
  const state = getState(strip.p, { skip: strip.skip, time: 0 });
  strip.state = state;
  strip.settled = trace.render(state, { snap });
  setStageText(state.stage);
  stripMount.classList.toggle('is-clickable', state.clickable);
}

function sizeStrip() {
  const r = stripMount.getBoundingClientRect();
  trace.resize(Math.max(1, Math.round(r.width)), Math.max(1, Math.round(r.height)), Math.min(2, devicePixelRatio || 1));
  drawStrip(true);
}

ui.skip.addEventListener('click', () => {
  strip.skip = !strip.skip;
  ui.skip.textContent = strip.skip ? 'Include the middle exon' : 'Skip the middle exon';
  drawStrip(RM); // reduced motion: jump straight to the new framing
  schedule();
});

function hitExon2(ev) {
  const s = strip.state;
  if (!s?.clickable) return false;
  const r = stripMount.getBoundingClientRect();
  const x = ev.clientX - r.left;
  const y = ev.clientY - r.top;
  const reach = Math.max(10, trace.gap() * 1.1);
  return s.clickBeads.some((i) => {
    const q = trace.beadScreen(i);
    return Math.abs(q.x - x) < reach && Math.abs(q.y - y) < reach * 1.6;
  });
}
stripMount.addEventListener('click', (ev) => {
  if (hitExon2(ev)) ui.skip.click();
});
stripMount.addEventListener('mousemove', (ev) => {
  stripMount.style.cursor = hitExon2(ev) ? 'pointer' : '';
});

// Reduced motion: still frames, stepped with the stage buttons.
if (RM) {
  strip.p = STAGE_FRAMES[0];
  ui.ticks.forEach((t, i) =>
    t.addEventListener('click', () => {
      strip.p = STAGE_FRAMES[i];
      drawStrip(true);
    }),
  );
}

// Reading progress: how far the reader is through the exons' own text
// (introns count for nothing, so removing them never moves the strip).
function readingProgress() {
  const vh = innerHeight;
  const max = Math.max(1, document.documentElement.scrollHeight - vh);
  const s = Math.min(1, scrollY / max);
  const eye = topH + (vh - topH) * (0.3 + 0.7 * s * s); // slides to the bottom at the end
  let acc = 0;
  let total = 0;
  for (const el of exons) {
    const r = el.getBoundingClientRect();
    total += r.height;
    acc += Math.min(r.height, Math.max(0, eye - r.top));
  }
  return total ? acc / total : 0;
}

// ---------------------------------------------------------------------------
// Minimap: one block per exon, a thin line per intron, a window for the view.

const mm = $('.mm');
const mmItems = [{ el: hero, kind: 'start', label: 'top', href: '#top' }];
exons.forEach((el, i) => {
  mmItems.push({ el, kind: 'exon', label: EXONS[i].id === 'phd' ? 'PhD' : EXONS[i].title.toLowerCase(), name: EXONS[i].title, href: `#${el.id}` });
  if (introns[i]) mmItems.push({ el: introns[i], kind: 'intron' });
});
mm.innerHTML =
  mmItems
    .map((it) =>
      it.kind === 'intron'
        ? `<span class="mm-intron" aria-hidden="true"></span>`
        : `<a class="mm-block mm-${it.kind}" href="${it.href}" aria-label="${esc(it.kind === 'start' ? 'Top of the page' : it.name)}"><span class="mm-label mono" aria-hidden="true">${esc(it.label)}</span></a>`,
    )
    .join('') + `<span class="mm-cursor" aria-hidden="true"></span>`;
const mmEls = [...mm.children].filter((c) => !c.classList.contains('mm-cursor'));
const mmCursor = $('.mm-cursor', mm);
mmItems.forEach((it, i) => (it.node = mmEls[i]));

function updateMinimap() {
  const vertical = getComputedStyle(mm).flexDirection === 'column';
  const geo = mmItems.map((it) => {
    const r = it.el.getBoundingClientRect();
    return { top: r.top + scrollY, h: r.height };
  });
  geo.forEach((g, i) => mmItems[i].node.style.setProperty('--g', Math.max(0.0001, g.h).toFixed(1)));
  // map document y -> track position, piece by piece
  const mr = mm.getBoundingClientRect();
  const toTrack = (y) => {
    for (let i = 0; i < geo.length; i++) {
      const g = geo[i];
      if (y <= g.top + g.h || i === geo.length - 1) {
        const nr = mmItems[i].node.getBoundingClientRect();
        const f = Math.min(1, Math.max(0, (y - g.top) / (g.h || 1)));
        return vertical ? nr.top - mr.top + f * nr.height : nr.left - mr.left + f * nr.width;
      }
    }
    return 0;
  };
  const a = toTrack(scrollY + topH);
  const b = toTrack(scrollY + innerHeight);
  mmCursor.style.setProperty('--c0', `${a.toFixed(1)}px`);
  mmCursor.style.setProperty('--c1', `${Math.max(3, b - a).toFixed(1)}px`);
  // the section under the reader's eye
  const eye = scrollY + topH + (innerHeight - topH) * 0.3;
  let cur = 0;
  geo.forEach((g, i) => {
    if (mmItems[i].kind !== 'intron' && eye >= g.top) cur = i;
  });
  mmItems.forEach((it, i) => {
    if (it.kind === 'intron') return;
    if (i === cur) it.node.setAttribute('aria-current', 'location');
    else it.node.removeAttribute('aria-current');
  });
}

// ---------------------------------------------------------------------------
// One frame loop, run only while something is changing.

let queued = false;
function schedule() {
  if (!queued) {
    queued = true;
    requestAnimationFrame(frame);
  }
}
let introStart = 0;
function frame(now) {
  queued = false;
  checkIntrons();
  let more = animating > 0;
  if (!RM) {
    if (!introStart) introStart = now;
    const intro = Math.min(1, (now - introStart) / 1500);
    const eased = 1 - Math.pow(1 - intro, 3);
    strip.target = (0.13 + 0.87 * readingProgress()) * eased;
    const d = strip.target - strip.p;
    strip.p = Math.abs(d) < 0.0006 ? strip.target : strip.p + d * 0.28;
    if (strip.p !== strip.target || intro < 1) more = true;
    drawStrip();
    if (!strip.settled) more = true;
  }
  updateMinimap();
  if (more) schedule();
}

function measureTop() {
  topH = RM ? 0 : top.offsetHeight;
  root.style.setProperty('--top-h', `${topH}px`);
  root.style.setProperty('--head-h', `${top.offsetHeight}px`);
}

addEventListener('scroll', schedule, { passive: true });
addEventListener('resize', () => {
  measureTop();
  fillIntrons();
  schedule();
});
new ResizeObserver(() => {
  measureTop();
  sizeStrip();
  schedule();
}).observe(stripMount);
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && schedule());

// Start once the fonts are in (letters are measured and drawn in them).
const fontsReady = Promise.race([
  Promise.all([
    document.fonts.load('900 100px "Archivo"'),
    document.fonts.load('400 13px "IBM Plex Mono"'),
    document.fonts.load('600 13px "IBM Plex Mono"'),
  ]),
  new Promise((r) => setTimeout(r, 1800)),
]);
measureTop();
fillIntrons();
if (RM) introns.forEach((el) => el.classList.add('is-spliced'));
fontsReady.then(() => {
  document.documentElement.classList.add('fonts-in');
  measureTop();
  lastFillWidth = 0;
  fillIntrons();
  sizeStrip();
  scrambleName();
  schedule();
});
