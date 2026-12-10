// Design lab (local preview only). Loads the real page content, then adds a
// floating "Mock options" panel to switch hero variants and page styles live.
import '../styles/themes.css';
import '../styles/base.css';
import './panel.css';
import pageHtml from '../../index.html?raw';
import { VARIANTS } from '../hero/variants/index.js';
import { createHero } from '../hero/hero.js';
import { STAGES, STAGE_FRAMES, stageAt } from '../hero/model.js';
import { prefersReducedMotion } from '../hero/scroll.js';

const STYLES = [
  { id: 'browser', name: 'Genome browser', note: 'light, cool' },
  { id: 'stain', name: 'H&E slide', note: 'light, pink-violet' },
  { id: 'manila', name: 'Manila notebook', note: 'warm' },
  { id: 'confocal', name: 'Confocal', note: 'dark' },
];

// ---------- 1. Real page content ----------
const doc = new DOMParser().parseFromString(pageHtml, 'text/html');
doc.querySelectorAll('script').forEach((s) => s.remove());
document.getElementById('lab-page').replaceWith(...doc.body.childNodes);

// ---------- 2. State from the URL ----------
const params = new URLSearchParams(location.search);
const pick = (list, id) => (list.some((x) => x.id === id) ? id : list[0].id);
const state = {
  hero: pick(VARIANTS, params.get('hero')),
  style: pick(STYLES, params.get('style')),
  p: params.has('stage') ? STAGE_FRAMES[Math.min(5, Math.max(1, Number(params.get('stage')))) - 1] : params.has('p') ? Number(params.get('p')) : null,
  labels: params.get('labels') === '1',
  skip: params.get('skip') === '1',
  rm: params.has('rm') ? params.get('rm') === '1' : prefersReducedMotion(),
};
document.documentElement.dataset.theme = state.style;

// ---------- 3. Hero ----------
const heroSection = document.getElementById('hero');
const hero = createHero(heroSection, {
  variants: VARIANTS,
  variantId: state.hero,
  reducedMotion: state.rm,
  labels: state.labels,
  skip: state.skip,
});
hero.setOverride(state.p);

// ---------- 4. Panel ----------
const panel = document.createElement('aside');
panel.className = 'lab-panel';
panel.setAttribute('aria-label', 'Mock options');
const radios = (name, list, current, keyHint) =>
  list
    .map(
      (x, i) => `<label><input type="radio" name="${name}" value="${x.id}" ${x.id === current ? 'checked' : ''} />
        <span>${x.name}${x.note ? ` <small>${x.note}</small>` : ''}</span><kbd>${keyHint}${i + 1}</kbd></label>`,
    )
    .join('');
panel.innerHTML = `
  <button type="button" class="lab-toggle" aria-expanded="true" aria-controls="lab-body">Mock options</button>
  <div class="lab-body" id="lab-body">
    <fieldset><legend>Hero</legend>${radios('hero', VARIANTS, state.hero, '')}</fieldset>
    <fieldset><legend>Page style</legend>${radios('style', STYLES, state.style, '⇧')}</fieldset>
    <fieldset>
      <legend>Stage</legend>
      <input type="range" min="0" max="1000" step="1" value="${Math.round((state.p ?? 0) * 1000)}" aria-label="Splicing progress" />
      <output class="lab-stage"></output>
      <label><input type="checkbox" name="follow" ${state.p == null ? 'checked' : ''} /> Follow scroll</label>
    </fieldset>
    <fieldset>
      <legend>Show</legend>
      <label><input type="checkbox" name="labels" ${state.labels ? 'checked' : ''} /> Labels</label>
      <label><input type="checkbox" name="skip" ${state.skip ? 'checked' : ''} /> Skip the middle exon</label>
      <label><input type="checkbox" name="rm" ${state.rm ? 'checked' : ''} /> Reduced motion</label>
    </fieldset>
    <p class="lab-note">Local preview only, never deployed. Simplified: in the inclusion version both introns are removed at once, and the spliceosome is drawn as one cluster.</p>
  </div>`;
document.body.append(panel);

const $ = (sel) => panel.querySelector(sel);
const slider = $('input[type=range]');
const follow = $('input[name=follow]');
const stageOut = $('.lab-stage');
const toggle = $('.lab-toggle');

function saveUrl() {
  const q = new URLSearchParams();
  q.set('hero', state.hero);
  q.set('style', state.style);
  if (state.p != null) q.set('p', state.p.toFixed(3));
  if (state.labels) q.set('labels', '1');
  if (state.skip) q.set('skip', '1');
  if (state.rm !== prefersReducedMotion()) q.set('rm', state.rm ? '1' : '0');
  history.replaceState(null, '', `?${q}`);
}

function setHero(id) {
  state.hero = id;
  panel.querySelector(`input[name=hero][value="${id}"]`).checked = true;
  hero.setVariant(id);
  saveUrl();
}

function setStyle(id) {
  state.style = id;
  panel.querySelector(`input[name=style][value="${id}"]`).checked = true;
  document.documentElement.dataset.theme = id;
  hero.setPalette();
  // Re-read once the new fonts have loaded (canvas variants draw text).
  document.fonts.ready.then(() => hero.setPalette());
  saveUrl();
}

panel.addEventListener('change', (e) => {
  const t = e.target;
  if (t.name === 'hero') setHero(t.value);
  if (t.name === 'style') setStyle(t.value);
  if (t.name === 'follow') {
    state.p = t.checked ? null : hero.progress;
    hero.setOverride(state.p);
  }
  if (t.name === 'labels') {
    state.labels = t.checked;
    hero.setLabels(t.checked);
  }
  if (t.name === 'skip') {
    state.skip = t.checked;
    hero.setSkip(t.checked);
  }
  if (t.name === 'rm') {
    state.rm = t.checked;
    hero.setReducedMotion(t.checked);
  }
  saveUrl();
});

slider.addEventListener('input', () => {
  state.p = slider.value / 1000;
  follow.checked = false;
  hero.setOverride(state.p);
  saveUrl();
});

heroSection.addEventListener('hero:skip', (e) => {
  state.skip = e.detail.skip;
  $('input[name=skip]').checked = state.skip;
  saveUrl();
});

toggle.addEventListener('click', () => {
  const open = toggle.getAttribute('aria-expanded') !== 'true';
  toggle.setAttribute('aria-expanded', String(open));
  panel.classList.toggle('is-collapsed', !open);
});
if (window.matchMedia('(max-width: 40rem)').matches) toggle.click(); // start collapsed on phones

// Keep the slider and stage readout in step with the hero.
(function sync() {
  const p = hero.progress;
  if (follow.checked) slider.value = Math.round(p * 1000);
  const s = stageAt(p);
  stageOut.textContent = `${s.id} of ${STAGES.length}: ${s.name}`;
  requestAnimationFrame(sync);
})();

// Keyboard: 1–7 hero, Shift+1–4 page style.
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.matches?.('input[type=range], input[type=text], textarea')) return;
  const m = /^Digit(\d)$/.exec(e.code);
  if (!m) return;
  const n = Number(m[1]) - 1;
  if (e.shiftKey && STYLES[n]) setStyle(STYLES[n].id);
  else if (!e.shiftKey && VARIANTS[n]) setHero(VARIANTS[n].id);
});

saveUrl();
