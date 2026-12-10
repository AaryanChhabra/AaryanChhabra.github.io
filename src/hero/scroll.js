// Turns scrolling into splicing progress (0..1).
//
// Normal: Lenis smooth scroll + GSAP ScrollTrigger pins the hero while the
// reader scrolls through the five stages.
// Reduced motion: no pinning, no smooth scroll; the hero shows still frames
// and the reader steps through the stages with buttons instead.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);

export function createScrollDriver({ trigger, onProgress, reducedMotion, pinLength = '+=320%' }) {
  if (reducedMotion) {
    return { destroy() {}, refresh() {} };
  }

  const lenis = new Lenis({ lerp: 0.12 });
  const raf = (t) => lenis.raf(t * 1000);
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(raf);
  gsap.ticker.lagSmoothing(0);

  const st = ScrollTrigger.create({
    trigger,
    start: 'top top',
    end: pinLength,
    pin: true,
    scrub: true,
    onUpdate: (self) => onProgress(self.progress),
  });

  return {
    refresh: () => ScrollTrigger.refresh(),
    destroy() {
      st.kill(true);
      gsap.ticker.remove(raf);
      lenis.destroy();
    },
  };
}

export function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
