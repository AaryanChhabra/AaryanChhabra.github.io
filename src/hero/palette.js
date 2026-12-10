// Reads the active page style's colours from CSS custom properties, so every
// hero variant matches whichever page style is switched on.
export function readPalette(el = document.documentElement) {
  const cs = getComputedStyle(el);
  const v = (name, fallback) => cs.getPropertyValue(name).trim() || fallback;
  return {
    bg: v('--bg', '#ffffff'),
    ink: v('--ink', '#111111'),
    muted: v('--muted', '#666666'),
    exon: v('--exon', '#1f4fb8'),
    intron: v('--intron', '#9aa3b2'),
    splice: v('--splice', '#d7263d'),
    fontDisplay: v('--font-display', 'serif'),
    fontBody: v('--font-body', 'sans-serif'),
    dark: cs.getPropertyValue('--is-dark').trim() === '1',
  };
}
