// Figure 2: the same gene as a small sashimi plot, drawn in SVG from the
// model's SEGMENT_RANGES (lengths in nucleotides, to scale). Arcs are the
// exon–exon junctions: 1–2 and 2–3 with exon 2 included, 1–3 when skipped.
import { SEGMENT_RANGES as SEG, N } from '../../../hero/model.js';

const NS = 'http://www.w3.org/2000/svg';
const INK = '#1C1C1A';
const FAINT = '#8F8E87';
const GREEN = '#1F5D4C';
const MUTED = '#66655F';

export function createFigure2(slot) {
  const fig = document.createElement('figure');
  fig.className = 'row fig fig-2';
  fig.id = 'figure-2';
  fig.setAttribute('aria-labelledby', 'figure-2-caption');
  fig.innerHTML = `
    <div class="fig-body">
      <div class="fig-frame">
        <div class="sashimi" role="img"></div>
        <div class="fig-controls">
          <fieldset class="choice">
            <legend class="visually-hidden">The middle exon</legend>
            <label><input type="radio" name="exon2" value="include" checked /> Exon 2 included</label>
            <label><input type="radio" name="exon2" value="skip" /> Exon 2 skipped</label>
          </fieldset>
        </div>
      </div>
    </div>
    <figcaption class="note fig-legend" id="figure-2-caption">
      <p><span class="fig-label">Figure 2.</span> The same gene drawn as a sashimi plot, the way RNA sequencing results are often shown. Boxes are exons, the line between them introns; each arc is a junction, where two exons were joined in the finished RNA. <span class="legend-arcs"></span></p>
    </figcaption>`;
  slot.replaceWith(fig);

  const holder = fig.querySelector('.sashimi');
  const legendArcs = fig.querySelector('.legend-arcs');
  const svg = document.createElementNS(NS, 'svg');
  holder.append(svg);
  let skip = false;
  let w = 0;
  const h = 170;

  const el = (tag, attrs, parent = svg) => {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    parent.append(node);
    return node;
  };

  function build() {
    svg.textContent = '';
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.setAttribute('width', w);
    svg.setAttribute('height', h);
    const m = 6;
    const x = (nt) => m + (nt / N) * (w - 2 * m);
    const y = 112; // gene line
    const boxH = Math.max(12, Math.min(18, w / 34));
    const small = w < 420;

    // Intron line with chevrons pointing 5' -> 3'
    el('line', { x1: x(0), y1: y, x2: x(N), y2: y, stroke: FAINT, 'stroke-width': 1.25 });
    for (const id of ['I1', 'I2']) {
      const r = SEG[id];
      const a = x(r.start);
      const b = x(r.end + 1);
      const step = small ? 12 : 16;
      for (let cx = a + step / 2 + 2; cx < b - 4; cx += step) {
        el('path', { d: `M${cx - 2.5},${y - 3} L${cx + 0.5},${y} L${cx - 2.5},${y + 3}`, fill: 'none', stroke: FAINT, 'stroke-width': 1 });
      }
      label('intron', (a + b) / 2, y + 30, MUTED);
    }

    // Exon boxes
    ['E1', 'E2', 'E3'].forEach((id, k) => {
      const r = SEG[id];
      const a = x(r.start);
      const b = x(r.end + 1);
      el('rect', { x: a, y: y - boxH / 2, width: b - a, height: boxH, fill: INK, stroke: INK, 'stroke-width': 1, class: `exon exon-${k + 1}` });
      label(small ? `${k + 1}` : `exon ${k + 1}`, (a + b) / 2, y + 30, INK);
    });

    // Junction arcs above the gene: from the end of one exon to the start of the next
    const arc = (from, to, cls) => {
      const a = x(SEG[from].end + 1);
      const b = x(SEG[to].start);
      const top = y - boxH / 2 - 4;
      const lift = Math.min(92, (b - a) * 0.62);
      const path = el('path', {
        d: `M${a},${top} C${a},${top - lift} ${b},${top - lift} ${b},${top}`,
        fill: 'none',
        stroke: GREEN,
        'stroke-width': 1.75,
        'stroke-linecap': 'round',
        class: `arc ${cls}`,
        pathLength: 1,
      });
      return path;
    };
    arc('E1', 'E2', 'arc-include');
    arc('E2', 'E3', 'arc-include');
    arc('E1', 'E3', 'arc-skip');
    apply();
  }

  function label(text, cx, cy, fill) {
    const t = el('text', { x: cx, y: cy, 'text-anchor': 'middle', fill, class: 'sashimi-label' });
    t.textContent = text;
  }

  function apply() {
    svg.classList.toggle('is-skipped', skip);
    holder.setAttribute(
      'aria-label',
      skip
        ? 'Sashimi plot of a three-exon gene with exon 2 skipped: one arc joins exon 1 directly to exon 3.'
        : 'Sashimi plot of a three-exon gene with exon 2 included: one arc joins exon 1 to exon 2, another joins exon 2 to exon 3.',
    );
    legendArcs.textContent = skip
      ? 'Skipped, a single arc joins exon 1 straight to exon 3.'
      : 'Included, there are two arcs: exon 1 to 2, and 2 to 3.';
  }

  fig.querySelector('.choice').addEventListener('change', (ev) => {
    skip = ev.target.value === 'skip';
    apply();
  });

  new ResizeObserver(([entry]) => {
    const next = Math.round(entry.contentRect.width);
    if (next && next !== w) {
      w = next;
      build();
    }
  }).observe(holder);

  return {
    setSkip(v) {
      skip = v;
      fig.querySelector(`input[value="${v ? 'skip' : 'include'}"]`).checked = true;
      apply();
    },
  };
}
