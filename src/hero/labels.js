// Plain-language labels (exon, intron, splice site, branch point, lariat),
// drawn as HTML on top of any variant using the variant's project() function.
export function createLabels(container) {
  const layer = document.createElement('div');
  layer.className = 'hero-labels';
  layer.setAttribute('aria-hidden', 'true'); // the captions carry the meaning
  container.append(layer);
  const pool = new Map();
  let enabled = false;

  function update(state, project) {
    const seen = new Set();
    if (enabled && project) {
      for (const l of state.labels) {
        const xy = project(l.x, l.y, l.z ?? 0);
        if (!xy) continue;
        let el = pool.get(l.key);
        if (!el) {
          el = document.createElement('span');
          el.className = 'hero-label';
          layer.append(el);
          pool.set(l.key, el);
        }
        el.textContent = l.text;
        el.style.transform = `translate(${xy.x.toFixed(1)}px, ${xy.y.toFixed(1)}px) translate(-50%, -50%)`;
        el.style.opacity = l.a.toFixed(3);
        seen.add(l.key);
      }
    }
    for (const [key, el] of pool) if (!seen.has(key)) el.style.opacity = '0';
  }

  return {
    update,
    setEnabled(on) {
      enabled = on;
    },
    destroy() {
      layer.remove();
    },
  };
}
