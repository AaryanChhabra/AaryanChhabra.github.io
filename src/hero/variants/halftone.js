// Variant: Halftone print. STUB: not built yet (filled in during step 2).
// Interface: see ./index.js.
export function create(mount) {
  const note = document.createElement('p');
  note.className = 'hero-variant-stub';
  note.textContent = 'Halftone print: not built yet.';
  mount.append(note);
  return {
    render() {},
    resize() {},
    project: () => null,
    setPalette() {},
    destroy() {
      note.remove();
    },
  };
}
