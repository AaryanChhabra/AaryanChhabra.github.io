// Lab chrome: a small floating pill to move between the five concepts.
// Deliberately neutral so it never reads as part of a concept's design.
const CONCEPTS = [
  { id: 'a', name: 'Helix' },
  { id: 'b', name: 'Spliced' },
  { id: 'c', name: 'Monograph' },
  { id: 'd', name: 'Field of view' },
  { id: 'e', name: 'Gene track' },
  // round 3: helix-first mocks telling the splice-site framework story
  { id: 'f', name: 'Porcelain ribbon', round: 3 },
  { id: 'g', name: 'Particle helix', round: 3 },
  { id: 'h', name: 'Molecular model', round: 3 },
  { id: 'i', name: 'Line engraving', round: 3 },
  // strings: the Claude Design "Lariat" layout, each with a different string
  { id: 'j', name: 'Light', round: 4 },
  { id: 'k', name: 'Beads', round: 4 },
  { id: 'l', name: 'Ribbon', round: 4 },
  { id: 'm', name: 'Rope', round: 4 },
  { id: 'n', name: 'Chalk', round: 4 },
  { id: 'o', name: 'Chain', round: 4 },
  // the chosen Claude Design page, copied as it is
  { id: 'p', name: 'Reel', round: 5 },
];

export function mountSwitcher(current) {
  const style = document.createElement('style');
  style.textContent = `
    .lab-switcher { position: fixed; left: 50%; bottom: 12px; transform: translateX(-50%); z-index: 2147483000;
      display: flex; align-items: center; gap: 2px; padding: 4px; border-radius: 999px;
      font: 500 12px/1 system-ui, -apple-system, 'Segoe UI', sans-serif; letter-spacing: 0;
      max-width: calc(100vw - 16px); overflow-x: auto; scrollbar-width: none;
      background: rgb(20 20 20 / 0.82); color: #fff; box-shadow: 0 4px 18px rgb(0 0 0 / 0.25);
      -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); }
    .lab-switcher a { flex: none; display: inline-grid; place-items: center; min-width: 28px; height: 28px; padding: 0 8px;
      border-radius: 999px; color: #fff; text-decoration: none; }
    .lab-switcher a:hover { background: rgb(255 255 255 / 0.14); }
    .lab-switcher a[aria-current='page'] { background: #fff; color: #111; }
    .lab-switcher a:focus-visible { outline: 2px solid #7fb0ff; outline-offset: 2px; }
    .lab-switcher .lab-switcher-home { opacity: 0.75; }
    .lab-switcher-sep { flex: none; width: 1px; height: 18px; margin: 0 4px; background: rgb(255 255 255 / 0.3); }
    @media print { .lab-switcher { display: none; } }`;
  document.head.append(style);
  const nav = document.createElement('nav');
  nav.className = 'lab-switcher';
  nav.setAttribute('aria-label', 'Design lab concepts');
  nav.innerHTML =
    `<a class="lab-switcher-home" href="/lab/" title="All concepts">Lab</a>` +
    CONCEPTS.map(
      (c) => `${(c.round === 3 && c.id === 'f') || (c.round === 4 && c.id === 'j') || (c.round === 5 && c.id === 'p') ? '<span class="lab-switcher-sep" aria-hidden="true"></span>' : ''}<a href="/lab/${c.id}/" title="${c.id.toUpperCase()}: ${c.name}" ${c.id === current ? 'aria-current="page"' : ''}>${c.id.toUpperCase()}</a>`,
    ).join('');
  document.body.append(nav);
  return nav;
}

export { CONCEPTS };
