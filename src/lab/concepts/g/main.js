// Mock G: "Particle helix". Deep indigo field; one set of glowing particles
// forms the helix, then re-forms into every scene of the paper story. The
// scene owns the top of the screen; all text sits in a solid band below it.
import './style.css';
import { mountShell } from '../../framework/shell.js';
import { forestPhoto } from '../../content.js';
import { createScene } from './scene.js';

const root = document.documentElement;
const css = getComputedStyle(root);
const v = (n) => css.getPropertyValue(n).trim();
const colors = {
  groundHi: v('--ground-hi'),
  groundLo: v('--ground'),
  ink: v('--p-ink'),
  inkCool: v('--p-ink-cool'),
  amber: v('--amber'),
  ice: v('--ice'),
  lilac: v('--p-lilac'),
  red: v('--red'),
  dust: v('--p-dust'),
  // four nucleotide classes (colour only, never letters)
  nuc0: v('--amber'),
  nuc1: v('--ice'),
  nuc2: v('--mint'),
  nuc3: v('--rose'),
};

// phones and low-power devices get a lighter particle set
const light = window.innerWidth < 760 || (navigator.hardwareConcurrency || 8) <= 4 || Boolean(navigator.connection?.saveData);

mountShell({
  id: 'g',
  layout: 'bottom',
  hint: 'Drag to turn the helix, or brush the cursor through it. Scroll for the story.',
  createScene: (canvas, opts) => createScene(canvas, { ...opts, colors, light }),
});

// ---------- band cards fade once they slide up under the scene ----------
// (the scene covers them anyway; this matters while the scene fades out after
// the story, so an old chapter card never shows through)
const probe = document.createElement('div');
probe.className = 'band-probe';
probe.setAttribute('aria-hidden', 'true');
document.body.append(probe);
const all = [...document.querySelectorAll('.story-head, .chapter .col')];
let cards = [];
const pickSticky = () => {
  // only cards that hold the band (sticky) need this; on phones the paper header simply scrolls
  all.forEach((el) => (el.style.opacity = ''));
  cards = all.filter((el) => getComputedStyle(el).position === 'sticky');
};
pickSticky();
let queued = false;
function fadeCards() {
  queued = false;
  const bandTop = probe.getBoundingClientRect().top;
  for (const el of cards) {
    const top = el.getBoundingClientRect().top;
    const o = Math.min(1, Math.max(0, (top - (bandTop - 90)) / 90));
    const s = o > 0.999 ? '' : o.toFixed(3);
    if (el.style.opacity !== s) el.style.opacity = s;
  }
}
const queueFade = () => {
  if (!queued) {
    queued = true;
    requestAnimationFrame(fadeCards);
  }
};
window.addEventListener('scroll', queueFade, { passive: true });
window.addEventListener('resize', () => {
  pickSticky();
  queueFade();
});
queueFade();

// ---------- photography: specks of light where the mist is ----------
// Built once from the photo's own brightness, when the section comes near.
const photo = document.querySelector('.photo');
if (photo) {
  const io = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      buildSpecks(photo);
    },
    { rootMargin: '800px 0px' },
  );
  io.observe(photo);
}

function buildSpecks(section) {
  const pick = forestPhoto.jpg.split(', ').find((s) => s.endsWith(' 960w'));
  const img = new Image();
  img.decoding = 'async';
  img.src = pick ? pick.split(' ')[0] : forestPhoto.src;
  img.onload = () => {
    const sw = 320;
    const sh = Math.round((sw * img.naturalHeight) / img.naturalWidth);
    const sample = document.createElement('canvas');
    sample.width = sw;
    sample.height = sh;
    const sctx = sample.getContext('2d', { willReadFrequently: true });
    sctx.drawImage(img, 0, 0, sw, sh);
    const lum = sctx.getImageData(0, 0, sw, sh).data;

    const W = 1600;
    const H = Math.round((W * sh) / sw);
    const out = document.createElement('canvas');
    out.width = W;
    out.height = H;
    const ctx = out.getContext('2d');
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let k = 0; k < 26000; k++) {
      const x = rnd() * W;
      const y = rnd() * H;
      const si = (Math.floor((y / H) * sh) * sw + Math.floor((x / W) * sw)) * 4;
      const l = (0.2126 * lum[si] + 0.7152 * lum[si + 1] + 0.0722 * lum[si + 2]) / 255;
      const t = Math.min(1, Math.max(0, (l - 0.5) / 0.38));
      if (rnd() > t * t * (3 - 2 * t)) continue;
      const r = 0.55 + rnd() ** 3 * 1.5;
      ctx.fillStyle = rnd() > 0.35 ? `rgba(255, 240, 217, ${(0.25 + 0.6 * rnd()).toFixed(2)})` : `rgba(185, 182, 242, ${(0.3 + 0.5 * rnd()).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    out.toBlob((blob) => {
      if (!blob) return;
      section.style.setProperty('--specks', `url("${URL.createObjectURL(blob)}")`);
      section.classList.add('has-specks');
    });
  };
}
