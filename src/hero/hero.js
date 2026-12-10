// The hero: wires the splicing model, the scroll driver, the labels and one
// visual variant together. The lab swaps variants live; the final site will
// use the same controller with the chosen variant.
import { gsap } from 'gsap';
import { getState, STAGES, STAGE_FRAMES } from './model.js';
import { createScrollDriver, prefersReducedMotion } from './scroll.js';
import { createLabels } from './labels.js';
import { readPalette } from './palette.js';

const CLICK_RADIUS = 22; // px around exon 2 that counts as a click on it

export function createHero(section, { variants, variantId, reducedMotion = prefersReducedMotion(), labels = false, skip = false, onStageChange } = {}) {
  const sceneSlot = section.querySelector('#hero-scene');
  sceneSlot.textContent = '';
  sceneSlot.classList.add('hero-scene');
  sceneSlot.setAttribute('role', 'img');

  const mount = document.createElement('div');
  mount.className = 'hero-canvas';
  sceneSlot.append(mount);
  const labelLayer = createLabels(sceneSlot);
  labelLayer.setEnabled(labels);

  // Stage captions (the text that explains each stage)
  const captions = document.createElement('ol');
  captions.className = 'hero-stages';
  captions.innerHTML = STAGES.map((s) => `<li data-stage="${s.id}"><span class="hero-stage-name">${s.name}</span> <span class="hero-stage-caption">${s.caption}</span></li>`).join('');

  // Controls: skip toggle (always), previous/next stage (reduced motion only)
  const controls = document.createElement('div');
  controls.className = 'hero-controls';
  controls.innerHTML = `
    <button type="button" class="hero-skip" aria-pressed="false">Skip the middle exon</button>
    <span class="hero-stepper">
      <button type="button" data-step="-1">Previous stage</button>
      <button type="button" data-step="1">Next stage</button>
    </span>`;
  sceneSlot.after(captions, controls);
  const skipBtn = controls.querySelector('.hero-skip');
  const stepper = controls.querySelector('.hero-stepper');

  let variant = null;
  let variantToken = 0;
  let scrollP = 0;
  let override = null; // lab stage slider
  let stepIndex = 0; // reduced-motion stage buttons
  const replay = { active: false, p: 0 };
  let lastStage = null;
  let lastState = null;
  let driver = null;
  let rafId = 0;
  let width = 0;
  let height = 0;

  function displayProgress() {
    if (replay.active) return replay.p;
    if (override != null) return override;
    if (reducedMotion) return STAGE_FRAMES[stepIndex];
    return scrollP;
  }

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    const time = reducedMotion ? 0 : now / 1000;
    const state = getState(displayProgress(), { skip, time });
    lastState = state;
    if (variant) {
      variant.render(state);
      labelLayer.update(state, variant.project);
    }
    if (state.stage !== lastStage) {
      lastStage = state.stage;
      for (const li of captions.children) {
        if (Number(li.dataset.stage) === state.stage.id) li.setAttribute('aria-current', 'step');
        else li.removeAttribute('aria-current');
      }
      sceneSlot.setAttribute('aria-label', `Animation of RNA splicing, stage ${state.stage.id} of 5: ${state.stage.caption}`);
      onStageChange?.(state.stage, state.p);
    }
  }

  async function setVariant(id) {
    const entry = variants.find((v) => v.id === id) ?? variants[0];
    const token = ++variantToken;
    const mod = await entry.load();
    if (token !== variantToken) return; // a newer choice arrived meanwhile
    variant?.destroy();
    mount.textContent = '';
    mount.dataset.variant = entry.id;
    variant = mod.create(mount, { palette: readPalette() });
    variant.resize(width, height, Math.min(window.devicePixelRatio || 1, 2));
  }

  function setSkip(next, { animate = true } = {}) {
    if (next === skip) return;
    skip = next;
    skipBtn.setAttribute('aria-pressed', String(skip));
    skipBtn.textContent = skip ? 'Include the middle exon' : 'Skip the middle exon';
    // At the end of the story, replay the splicing so the new mRNA visibly forms.
    if (animate && !reducedMotion && displayProgress() >= 0.8) {
      gsap.killTweensOf(replay);
      replay.active = true;
      replay.p = 0.15;
      gsap.to(replay, { p: 1, duration: 5, ease: 'none', onComplete: () => (replay.active = false) });
    }
    section.dispatchEvent(new CustomEvent('hero:skip', { detail: { skip } }));
  }

  function setReducedMotion(on) {
    reducedMotion = on;
    section.classList.toggle('is-reduced-motion', on);
    stepper.hidden = !on;
    driver?.destroy();
    driver = createScrollDriver({ trigger: section, reducedMotion: on, onProgress: (p) => (scrollP = p) });
  }

  // Exon 2 is clickable when the mRNA is finished.
  function exon2Hit(ev) {
    if (!lastState?.clickable || !variant?.project) return false;
    const r = mount.getBoundingClientRect();
    const mx = ev.clientX - r.left;
    const my = ev.clientY - r.top;
    const P = lastState.positions;
    return lastState.clickBeads.some((i) => {
      const xy = variant.project(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      return xy && Math.hypot(xy.x - mx, xy.y - my) < CLICK_RADIUS;
    });
  }
  sceneSlot.addEventListener('click', (ev) => exon2Hit(ev) && setSkip(true));
  sceneSlot.addEventListener('pointermove', (ev) => {
    sceneSlot.style.cursor = exon2Hit(ev) ? 'pointer' : '';
  });
  skipBtn.addEventListener('click', () => setSkip(!skip));
  stepper.addEventListener('click', (ev) => {
    const d = Number(ev.target.closest('button')?.dataset.step || 0);
    stepIndex = Math.min(STAGE_FRAMES.length - 1, Math.max(0, stepIndex + d));
  });

  const ro = new ResizeObserver(([entry]) => {
    width = Math.round(entry.contentRect.width);
    height = Math.round(entry.contentRect.height);
    variant?.resize(width, height, Math.min(window.devicePixelRatio || 1, 2));
  });
  ro.observe(mount);

  setReducedMotion(reducedMotion);
  setSkip(skip, { animate: false });
  skipBtn.setAttribute('aria-pressed', String(skip));
  skipBtn.textContent = skip ? 'Include the middle exon' : 'Skip the middle exon';
  rafId = requestAnimationFrame(frame);
  const ready = setVariant(variantId);

  return {
    ready,
    setVariant,
    setSkip,
    setReducedMotion,
    setLabels: (on) => labelLayer.setEnabled(on),
    setOverride: (p) => (override = p),
    setPalette: () => variant?.setPalette(readPalette()),
    get progress() {
      return displayProgress();
    },
    get skip() {
      return skip;
    },
    destroy() {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      driver?.destroy();
      variant?.destroy();
      labelLayer.destroy();
    },
  };
}
