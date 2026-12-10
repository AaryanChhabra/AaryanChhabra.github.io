// Concept C: "Monograph". The CV set like a carefully typeset scientific
// monograph: a title block, a reading column with Tufte-style margin notes,
// a contents list that follows the reader, and the splicing as two figures.
import './style.css';
import { content, forestPhoto } from '../../content.js';
import { mountSwitcher } from '../../switcher.js';
import { createFigure1 } from './figure1.js';
import { createFigure2 } from './figure2.js';

const params = new URLSearchParams(location.search);
const reducedMotion = params.get('rm') === '1' || matchMedia('(prefers-reduced-motion: reduce)').matches;
document.documentElement.classList.toggle('rm', reducedMotion);

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Typesetting only: straight double quotes in the source become curly ones.
const curly = (html) => html.replace(/"([^"<>]*)"/g, '“$1”');

const SECTIONS = [
  { id: 'abstract', n: '', title: 'Abstract' },
  { id: 'research', n: '1', title: 'Research' },
  { id: 'earlier-work', n: '2', title: 'Earlier work' },
  { id: 'references', n: '3', title: 'References' },
  { id: 'education', n: '4', title: 'Education' },
  { id: 'correspondence', n: '5', title: 'Correspondence' },
];
const FIGURES = { research: [['figure-1', 'Figure 1'], ['figure-2', 'Figure 2']], education: [['plate', 'Plate I']] };

const heading = (s) =>
  `<h2 id="${s.id}-title" class="section-title">${s.n ? `<span class="secno">${s.n}</span>` : ''}${s.title}</h2>`;

const { phd } = content;
const email = content.contact.find((c) => c.href.startsWith('mailto:'));
const profiles = content.contact.filter((c) => c !== email);

document.body.insertAdjacentHTML(
  'afterbegin',
  `
<a class="skip-link" href="#main">Skip to the text</a>
<div class="page">
  <header class="title-block">
    <h1 class="name">${esc(content.name)}</h1>
    <p class="tagline">${esc(content.tagline)}</p>
  </header>

  <nav class="toc" aria-labelledby="toc-title">
    <h2 id="toc-title" class="toc-title">Contents</h2>
    <ol class="toc-list">
      ${SECTIONS.map(
        (s) => `<li>
        <a href="#${s.id}" data-target="${s.id}"><span class="toc-n">${s.n}</span><span class="toc-t">${s.title}</span></a>
        ${
          FIGURES[s.id]
            ? `<ol class="toc-figs">${FIGURES[s.id].map(([id, label]) => `<li><a href="#${id}" data-target="${id}">${label}</a></li>`).join('')}</ol>`
            : ''
        }
      </li>`,
      ).join('')}
    </ol>
  </nav>

  <main id="main" tabindex="-1">
    <section id="abstract" class="section" aria-labelledby="abstract-title">
      ${heading(SECTIONS[0])}
      <div class="row">
        <p class="lead">${content.about}</p>
      </div>
    </section>

    <section id="research" class="section" aria-labelledby="research-title">
      ${heading(SECTIONS[1])}
      <div class="row">
        <p class="body-text">${curly(phd.description)}</p>
        <p class="note"><span class="dates">${esc(phd.dates)}</span><br />${esc(phd.role)}, ${esc(phd.lab)}<br /><i>${esc(phd.org)}</i></p>
      </div>
      <div id="figure-1-slot"></div>
      <div id="figure-2-slot"></div>
    </section>

    <section id="earlier-work" class="section" aria-labelledby="earlier-work-title">
      ${heading(SECTIONS[2])}
      <ol class="positions">
        ${content.positions
          .map(
            (p) => `<li class="row position">
          <p class="body-text"><span class="runin"><i>${esc(p.role)}</i>, ${esc(p.lab)}.</span> ${p.description}</p>
          <p class="note"><span class="dates">${esc(p.dates)}</span><br /><i>${esc(p.org)}</i></p>
        </li>`,
          )
          .join('')}
      </ol>
    </section>

    <section id="references" class="section" aria-labelledby="references-title">
      ${heading(SECTIONS[3])}
      <div class="row">
        <ol class="refs">
          ${content.publications.map((p) => `<li>${p.html}</li>`).join('')}
        </ol>
      </div>
    </section>

    <section id="education" class="section" aria-labelledby="education-title">
      ${heading(SECTIONS[4])}
      <div class="row">
        <table class="booktabs" aria-labelledby="education-title">
          <thead>
            <tr><th scope="col">Degree</th><th scope="col">Years</th></tr>
          </thead>
          <tbody>
            ${content.education
              .map(
                (e) => `<tr>
              <td><span class="degree">${esc(e.title)}</span><span class="place">${esc(e.place)}</span></td>
              <td class="years">${esc(e.dates)}</td>
            </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </section>

    <figure class="plate" id="plate" aria-labelledby="plate-caption">
      <div class="plate-image">
        ${forestPhoto.picture({ sizes: '100vw', className: 'plate-picture' })}
        <div class="plate-dense" aria-hidden="true"></div>
      </div>
      <div class="row plate-text">
        <p class="plate-link-line"><a class="plate-link" href="${content.gallery.href}">${esc(content.gallery.label)}</a></p>
        <figcaption class="note" id="plate-caption"><span class="fig-label">Plate I.</span> Forest in low cloud. Further photographs are kept on a page of their own.</figcaption>
      </div>
    </figure>

    <section id="correspondence" class="section" aria-labelledby="correspondence-title">
      ${heading(SECTIONS[5])}
      <div class="row">
        <div class="corr">
          ${email ? `<p class="corr-email"><a href="${esc(email.href)}">${esc(email.display)}</a></p>` : ''}
          <ul class="corr-links">
            ${profiles.map((c) => `<li><a href="${esc(c.href)}" rel="noreferrer">${esc(c.label)}</a></li>`).join('')}
          </ul>
        </div>
      </div>
    </section>
  </main>

  <footer class="colophon">
    <p>© ${new Date().getFullYear()} ${esc(content.name)}. Set in Literata.</p>
  </footer>
</div>`,
);

// Figures
createFigure1(document.getElementById('figure-1-slot'), { reducedMotion });
createFigure2(document.getElementById('figure-2-slot'), { reducedMotion });

// ---------------------------------------------------------------------------
// Contents: highlight the section (and figure) currently being read.
const tocLinks = new Map([...document.querySelectorAll('.toc a[data-target]')].map((a) => [a.dataset.target, a]));
const sectionEls = SECTIONS.map((s) => document.getElementById(s.id));
const inBand = new Set();
let activeSection = null;

function setCurrent(id, on) {
  const a = tocLinks.get(id);
  if (!a) return;
  a.classList.toggle('is-current', on);
  if (on) a.setAttribute('aria-current', 'true');
  else a.removeAttribute('aria-current');
}

// A thin reading band a quarter of the way down the screen.
const sectionIO = new IntersectionObserver(
  (entries) => {
    for (const e of entries) e.isIntersecting ? inBand.add(e.target.id) : inBand.delete(e.target.id);
    const first = sectionEls.find((el) => inBand.has(el.id));
    // Above the first section (the title block) nothing is current.
    const next = first ? first.id : window.scrollY < sectionEls[0].offsetTop - innerHeight * 0.3 ? null : activeSection;
    if (next !== activeSection) {
      if (activeSection) setCurrent(activeSection, false);
      activeSection = next;
      if (activeSection) setCurrent(activeSection, true);
    }
  },
  { rootMargin: '-22% 0px -70% 0px' },
);
sectionEls.forEach((el) => sectionIO.observe(el));

// Figures and the plate: current while they cross the middle of the screen.
const figureIO = new IntersectionObserver(
  (entries) => {
    for (const e of entries) setCurrent(e.target.id, e.isIntersecting);
  },
  { rootMargin: '-48% 0px -50% 0px' },
);
['figure-1', 'figure-2', 'plate'].forEach((id) => figureIO.observe(document.getElementById(id)));

// ---------------------------------------------------------------------------
// The plate: drift only while visible; the contents list steps aside while the
// photograph passes behind it (desktop, where the list is pinned in the margin).
const plate = document.getElementById('plate');
new IntersectionObserver(([e]) => plate.classList.toggle('in-view', e.isIntersecting), { rootMargin: '10% 0px' }).observe(plate);
const toc = document.querySelector('.toc');
const dense = plate.querySelector('.plate-dense');
let behindIO = null;
function watchPlateBehindToc() {
  behindIO?.disconnect();
  // The band of the screen the pinned contents list occupies.
  const top = parseFloat(getComputedStyle(toc).top) || 0;
  const bottom = Math.max(0, innerHeight - top - toc.offsetHeight);
  behindIO = new IntersectionObserver(([e]) => toc.classList.toggle('is-behind-plate', e.isIntersecting), {
    rootMargin: `-${Math.round(top)}px 0px -${Math.round(bottom)}px 0px`,
  });
  behindIO.observe(dense);
}
watchPlateBehindToc();
let resizeTimer = 0;
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(watchPlateBehindToc, 150);
});

mountSwitcher('c');
