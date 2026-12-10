// Concept D, "Field of view": you fly through fog along an RNA being spliced,
// and the CV hangs in the space around the flight path.
//
// This file builds the page from content.js and switches between the two views:
//   3D view   - the flight (flight.js, three.js; loaded only when needed)
//   List view - a plain, readable page with a still figure of the splicing
//               (default on phones and under reduced motion).
import './style.css';
import { content, forestPhoto } from '../../content.js';
import { mountSwitcher } from '../../switcher.js';
import { STAGES } from '../../../hero/model.js';
import { buildTimeline, yearsOf } from './timeline.js';
import { createStill } from './still.js';

const params = new URLSearchParams(location.search);
const reduced = params.has('rm') ? params.get('rm') !== '0' : matchMedia('(prefers-reduced-motion: reduce)').matches;
const narrow = matchMedia('(max-width: 720px)').matches;
let mode = params.get('view') === '3d' || params.get('view') === 'list' ? params.get('view') : reduced || narrow ? 'list' : '3d';

const root = document.documentElement;
if (reduced) root.classList.add('is-reduced');

// ---------------------------------------------------------------------------
// Content -> stations along the flight path

const items = buildTimeline(content);
const years = yearsOf(items);

// Splicing progress at each stop: the hero and About see the pre-mRNA, the
// CV items spread across the five stages, contact sees the finished mRNA.
const P_FIRST = 0.18;
const P_LAST = 0.9;
const stations = [
  { id: 'hero', p: 0.125, year: null },
  { id: 'about', p: 0.145, year: null },
  ...items.map((item, k) => ({ id: `item-${k}`, item, p: P_FIRST + ((P_LAST - P_FIRST) * k) / Math.max(1, items.length - 1), year: String(item.year) })),
  { id: 'contact', p: 0.965, year: 'now' },
  { id: 'photo', p: 1, year: 'now' },
];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function panelHTML(st, i) {
  const it = st.item;
  if (st.id === 'about') {
    return `<article class="panel panel--about" data-station="${i}" aria-labelledby="p-about">
      <h3 class="panel-title" id="p-about">About</h3>
      <p class="panel-lede">${content.about}</p>
    </article>`;
  }
  if (st.id === 'contact') {
    return `<article class="panel panel--contact" data-station="${i}" aria-labelledby="p-contact">
      <p class="panel-meta"><span class="panel-year" aria-hidden="true">Now</span></p>
      <h3 class="panel-title" id="p-contact">Contact</h3>
      <ul class="contact-list">${contactItems()}</ul>
    </article>`;
  }
  const id = `p-${i}`;
  const meta = `<p class="panel-meta"><span class="panel-year"${it.kind === 'publication' ? '' : ' aria-hidden="true"'}>${esc(it.year)}</span><span class="panel-kind">${it.label}</span></p>`;
  if (it.kind === 'publication') {
    const body = it.citation
      ? `<h3 class="panel-title panel-title--pub" id="${id}">Publication, ${esc(it.year)}</h3><p class="panel-cite">${it.citation}</p>`
      : `<h3 class="panel-title panel-title--pub" id="${id}">${it.title}</h3>
         <p class="panel-authors">${it.authors}</p>
         <p class="panel-journal"><em>${it.journal}</em></p>`;
    return `<article class="panel panel--pub" data-station="${i}" aria-labelledby="${id}">${meta}${body}</article>`;
  }
  return `<article class="panel panel--${it.kind}" data-station="${i}" aria-labelledby="${id}">
    ${meta}
    <h3 class="panel-title" id="${id}">${esc(it.title)}</h3>
    <p class="panel-where">${esc(it.where)}</p>
    <p class="panel-dates"><time>${esc(it.dates)}</time></p>
    ${it.desc ? `<p class="panel-desc">${it.desc}</p>` : ''}
  </article>`;
}

function contactItems() {
  return content.contact
    .map((c) => {
      const ext = c.href.startsWith('http') ? ' rel="noreferrer"' : '';
      const extra = c.display !== c.label ? `<span class="contact-detail">${esc(c.display)}</span>` : '';
      return `<li><a href="${esc(c.href)}"${ext}><span class="contact-label">${esc(c.label)}</span>${extra}</a></li>`;
    })
    .join('');
}

// List view: the same content in the usual order (newest first within each section).
function listHTML() {
  const phd = content.phd;
  const entry = (r) => `<article class="entry">
      <p class="entry-dates"><time>${esc(r.dates)}</time></p>
      <div class="entry-body">
        <h4 class="entry-title">${esc(r.role)}</h4>
        <p class="entry-where">${esc(r.lab)}, ${esc(r.org)}</p>
        ${r.description ? `<p class="entry-desc">${r.description}</p>` : ''}
      </div>
    </article>`;
  return `
    <figure class="still" aria-labelledby="still-caption">
      <div class="still-frame"><canvas class="still-canvas" role="img" aria-label="${esc(STAGES[0].caption)}"></canvas></div>
      <figcaption class="still-cap">
        <p class="still-title">How splicing works, in five steps</p>
        <ol class="still-steps">${STAGES.map((s, k) => `<li><button type="button" data-step="${k}" aria-pressed="${k === 0}"><span class="still-n">${k + 1}</span>${esc(s.name)}</button></li>`).join('')}</ol>
        <p class="still-caption" id="still-caption">${esc(STAGES[0].caption)}</p>
        <button type="button" class="pill-btn still-skip" hidden>Skip the middle exon</button>
      </figcaption>
    </figure>
    <section class="l-sec" aria-labelledby="l-about">
      <h2 class="l-h2" id="l-about">About</h2>
      <p class="l-lede">${content.about}</p>
    </section>
    <section class="l-sec" aria-labelledby="l-research">
      <h2 class="l-h2" id="l-research">Research</h2>
      <h3 class="l-h3">Current PhD</h3>
      ${entry(phd)}
      <h3 class="l-h3">Research experience</h3>
      ${content.positions.map(entry).join('')}
    </section>
    <section class="l-sec" aria-labelledby="l-pubs">
      <h2 class="l-h2" id="l-pubs">Publications</h2>
      <ol class="l-pubs">${content.publications.map((p) => `<li>${p.html}</li>`).join('')}</ol>
    </section>
    <section class="l-sec" aria-labelledby="l-edu">
      <h2 class="l-h2" id="l-edu">Education</h2>
      <ul class="l-plain">${content.education
        .map((e) => `<li class="entry"><p class="entry-dates"><time>${esc(e.dates)}</time></p><div class="entry-body"><h3 class="entry-title">${esc(e.title)}</h3><p class="entry-where">${esc(e.place)}</p></div></li>`)
        .join('')}</ul>
    </section>
    <section class="l-sec" aria-labelledby="l-contact">
      <h2 class="l-h2" id="l-contact">Contact</h2>
      <ul class="contact-list contact-list--list">${contactItems()}</ul>
    </section>`;
}

const [first, ...rest] = content.name.split(' ');
document.getElementById('app').innerHTML = `
  <header class="bar">
    <a class="brand" href="#top">${esc(content.name)}</a>
    <div class="views" role="group" aria-label="Choose a view">
      <button type="button" data-view="3d">3D view</button>
      <button type="button" data-view="list">List view</button>
    </div>
  </header>
  <nav class="years" aria-label="Jump to a year">
    <ol class="years-list">${years
      .map((y) => (y.has ? `<li><button type="button" data-year="${y.id}">${y.label}</button></li>` : `<li class="years-gap" aria-hidden="true"><span>${y.label}</span></li>`))
      .join('')}</ol>
    <span class="years-bead" aria-hidden="true"></span>
  </nav>
  <main id="main">
    <section class="hero" id="top" aria-labelledby="name">
      <h1 class="hero-name" id="name"><span>${esc(first)}</span> <span>${esc(rest.join(' '))}</span></h1>
      <p class="hero-tagline">${esc(content.tagline)}</p>
      <p class="hero-hint hero-hint--3d"><span class="hint-track" aria-hidden="true"><span></span></span>Scroll to fly along the RNA</p>
      <div class="hero-hint hero-hint--list">
        <p>There is also a 3D version of this page: a flight along an RNA molecule being spliced, with the CV placed along the way.</p>
        <button type="button" class="pill-btn" data-view="3d">Try the 3D view</button>
      </div>
    </section>
    <section class="flight" aria-labelledby="flight-title" style="--n:${stations.length}">
      <h2 class="visually-hidden" id="flight-title">From 2019 to now</h2>
      ${stations.map((st, i) => (st.id === 'hero' || st.id === 'photo' ? '' : panelHTML(st, i))).join('')}
    </section>
    <aside class="readout" aria-label="Splicing animation">
      <ol class="readout-steps" aria-hidden="true">${STAGES.map(() => '<li></li>').join('')}</ol>
      <p class="readout-name"></p>
      <p class="readout-caption"></p>
      <button type="button" class="pill-btn readout-skip" hidden>Skip the middle exon</button>
    </aside>
    <div class="list">${listHTML()}</div>
    <section class="photo" aria-labelledby="photo-title">
      <div class="photo-media">${forestPhoto.picture({ sizes: '100vw', className: 'photo-pic' })}</div>
      <h2 class="photo-title" id="photo-title"><a class="photo-link" href="${content.gallery.href}"><span class="photo-word">${esc(content.gallery.label)}</span><span class="photo-sub">Open the gallery</span></a></h2>
    </section>
  </main>
  <footer class="foot"><p>© ${new Date().getFullYear()} ${esc(content.name)}</p></footer>
  <div class="tags" aria-hidden="true"></div>`;

mountSwitcher('d');

const $ = (s) => document.querySelector(s);
const heroEl = $('.hero');
const flightEl = $('.flight');
stations.forEach((st, i) => {
  st.el = st.id === 'hero' ? heroEl : flightEl.querySelector(`[data-station="${i}"]`);
});

// ---------------------------------------------------------------------------
// List view figure (still frames, step buttons)

const still = createStill($('.still'));

// ---------------------------------------------------------------------------
// Switching views

let flight = null;
let switching = 0;

async function setMode(next, { scrollTop = true } = {}) {
  mode = next;
  const token = ++switching;
  root.classList.toggle('mode-3d', mode === '3d');
  root.classList.toggle('mode-list', mode === 'list');
  document.querySelectorAll('.views [data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === mode)));
  if (flight) {
    flight.destroy();
    flight = null;
  }
  if (scrollTop) window.scrollTo(0, 0);
  if (mode === 'list') {
    still.show();
    return;
  }
  still.hide();
  root.classList.add('is-loading');
  const { startFlight } = await import('./flight.js');
  if (token !== switching) return; // the view changed while loading
  flight = startFlight({
    stations,
    heroEl,
    flightEl,
    yearsEl: $('.years'),
    readoutEl: $('.readout'),
    tagsEl: $('.tags'),
    reduced,
    light: narrow,
  });
  root.classList.remove('is-loading');
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-view]');
  if (!b || b.dataset.view === mode) return;
  setMode(b.dataset.view);
  if (b.closest('.hero')) document.querySelector('.views [data-view="3d"]').focus();
});

setMode(mode, { scrollTop: false });
