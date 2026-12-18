// Main page. The text is plain HTML in index.html; this file
// 1. turns the scroll through the story into which of the five steps is shown, and
// 2. loads the 3D film strip (src/reel.js, with three.js) once the page is up,
//    so the words appear first and the 3D never holds them up.
import './styles.css';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const storyEl = document.getElementById('story');
const statsEl = document.getElementById('stats');
const steps = [...storyEl.querySelectorAll('.step')];

// shared with the 3D scene: how far through the story we are (0..1)
const state = { p: 0, inHero: true, visible: true };
let shown = -1;

// Where each step starts and ends in the story's scroll (SCROLL), and the same
// points on the story's own timeline (STORY) that src/reel.js keys its scenes to.
// Step 2 (the copy) only needs a short scroll: its copier light plays by itself.
const SCROLL = [0, 0.156, 0.248, 0.447, 0.691, 1];
const STORY = [0, 0.14, 0.32, 0.5, 0.72, 1];
function toStory(x) {
  let k = 0;
  while (k < SCROLL.length - 2 && x > SCROLL[k + 1]) k++;
  return STORY[k] + ((x - SCROLL[k]) / (SCROLL[k + 1] - SCROLL[k])) * (STORY[k + 1] - STORY[k]);
}

function onScroll() {
  const r = storyEl.getBoundingClientRect();
  state.p = toStory(Math.min(1, Math.max(0, -r.top / (r.height - window.innerHeight))));
  state.inHero = r.top > window.innerHeight * 0.5;
  state.visible = r.bottom > 0;
  const p = state.p;
  const step = p < 0.14 ? 0 : p < 0.32 ? 1 : p < 0.5 ? 2 : p < 0.72 ? 3 : 4;
  if (step === shown) return;
  steps.forEach((el, i) => {
    el.classList.toggle('is-current', i === step);
    el.classList.toggle('is-before', i < step);
  });
  statsEl.classList.toggle('is-shown', step === steps.length - 1);
  shown = step;
}
window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', onScroll);
onScroll();

function loadReel() {
  const lite = window.matchMedia('(max-width: 760px), (pointer: coarse)').matches;
  import('./reel.js')
    .then(({ startReel }) => startReel(document.getElementById('reel'), { state, storyEl, statsEl, reducedMotion, lite }))
    .catch((err) => console.warn('The 3D film strip could not start; the page works without it.', err));
}
if (document.readyState === 'complete') requestAnimationFrame(loadReel);
else window.addEventListener('load', () => requestAnimationFrame(loadReel), { once: true });
