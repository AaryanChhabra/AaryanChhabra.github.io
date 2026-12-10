// Variant: gene model / sashimi (SVG).
// Genome-browser notation: exons are thick boxes, introns thin lines with
// chevrons pointing 5' -> 3'. The spliceosome is a dashed outline. At the end a
// small genome track appears with sashimi-style junction arcs showing which
// exons were joined (inclusion: 1–2 and 2–3; skipping: 1–3).
import { BEADS, SEGMENT_RANGES as SEG } from '../model.js';
import { makeView } from '../view.js';

const NS = 'http://www.w3.org/2000/svg';
const smooth = (p, a, b) => {
  const t = Math.min(1, Math.max(0, (p - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function create(mount, { palette }) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'genemodel');
  svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;overflow:visible';
  mount.append(svg);
  const layers = {};
  for (const name of ['track', 'blobs', 'introns', 'exons', 'marks']) {
    layers[name] = document.createElementNS(NS, 'g');
    svg.append(layers[name]);
  }

  // Element pools: reuse SVG nodes frame to frame.
  const pools = {};
  function pool(layer, tag, n) {
    const key = `${layer}:${tag}`;
    const list = (pools[key] ??= []);
    while (list.length < n) {
      const el = document.createElementNS(NS, tag);
      layers[layer].append(el);
      list.push(el);
    }
    list.forEach((el, k) => (el.style.display = k < n ? '' : 'none'));
    return list;
  }

  let pal = palette;
  let view = makeView(1, 1);

  function render(state) {
    const { positions: P, bonds, blobs, p } = state;
    const s = view.scale;
    const xy = (i) => view.toScreen(P[i * 3], P[i * 3 + 1]);
    const exonH = Math.max(6, s * 0.075);

    // Bonds: exon–exon links are thick "boxes", everything else a thin line.
    const exonBonds = [];
    const intronBonds = [];
    for (const b of bonds) {
      const bothExon = BEADS[b[0]].kind === 'exon' && BEADS[b[1]].kind === 'exon';
      (bothExon ? exonBonds : intronBonds).push(b);
    }
    // Chain consecutive exon links into one path per run, so boxes have no seams.
    const runs = [];
    for (const b of exonBonds) {
      const last = runs.at(-1);
      if (last && last.end === b[0] && Math.abs(last.a - b[2]) < 1e-3) {
        last.pts.push(b[1]);
        last.end = b[1];
      } else runs.push({ pts: [b[0], b[1]], end: b[1], a: b[2] });
    }
    const ex = pool('exons', 'path', runs.length);
    runs.forEach((r, k) => {
      ex[k].setAttribute('d', r.pts.map((i, n) => `${n ? 'L' : 'M'}${xy(i).x.toFixed(1)},${xy(i).y.toFixed(1)}`).join(''));
      ex[k].setAttribute('fill', 'none');
      ex[k].setAttribute('stroke', pal.exon);
      ex[k].setAttribute('stroke-width', exonH);
      ex[k].setAttribute('stroke-opacity', r.a);
      ex[k].setAttribute('stroke-linecap', 'butt');
      ex[k].setAttribute('stroke-linejoin', 'round');
    });
    const intr = pool('introns', 'line', intronBonds.length);
    intronBonds.forEach(([i, j, a, kind], k) =>
      line(intr[k], xy(i), xy(j), kind === 'branch' ? pal.splice : pal.intron, Math.max(1.5, s * 0.008), a, 'round'),
    );

    // Exon–exon junctions: a thin mark across the box where exons were joined.
    const joins = bonds.filter((b) => b[3] === 'junction');
    const jm = pool('marks', 'line', joins.length);
    joins.forEach(([i, j, a], k) => {
      const a0 = xy(i);
      const b0 = xy(j);
      const m = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 };
      const ang = Math.atan2(b0.y - a0.y, b0.x - a0.x) + Math.PI / 2;
      const d = exonH * 0.5;
      line(jm[k], { x: m.x - Math.cos(ang) * d, y: m.y - Math.sin(ang) * d }, { x: m.x + Math.cos(ang) * d, y: m.y + Math.sin(ang) * d }, pal.bg, 2, a, 'butt');
    });

    // Chevrons on introns, every 5th nucleotide, pointing downstream.
    const chev = [];
    for (let i = 1; i < BEADS.length - 1; i++) {
      if (BEADS[i].kind !== 'intron' || i % 5 !== 0 || state.alpha[i] < 0.05) continue;
      chev.push(i);
    }
    const cv = pool('introns', 'path', chev.length);
    chev.forEach((i, k) => {
      const a = xy(i - 1);
      const b = xy(i + 1);
      const c = xy(i);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const r = Math.max(3, s * 0.018);
      const p1 = rot(-r, -r * 0.8, ang, c);
      const p2 = rot(-r, r * 0.8, ang, c);
      cv[k].setAttribute('d', `M${p1.x},${p1.y} L${c.x},${c.y} L${p2.x},${p2.y}`);
      cv[k].setAttribute('fill', 'none');
      cv[k].setAttribute('stroke', pal.intron);
      cv[k].setAttribute('stroke-width', Math.max(1.2, s * 0.006));
      cv[k].setAttribute('stroke-opacity', state.alpha[i]);
    });

    // Spliceosome: dashed outline with a light fill.
    const bl = pool('blobs', 'circle', blobs.length);
    blobs.forEach((b, k) => {
      const c = view.toScreen(b.x, b.y);
      bl[k].setAttribute('cx', c.x);
      bl[k].setAttribute('cy', c.y);
      bl[k].setAttribute('r', b.r * s);
      bl[k].setAttribute('fill', pal.splice);
      bl[k].setAttribute('fill-opacity', 0.1 * b.a);
      bl[k].setAttribute('stroke', pal.splice);
      bl[k].setAttribute('stroke-opacity', b.a);
      bl[k].setAttribute('stroke-width', 1.5);
      bl[k].setAttribute('stroke-dasharray', '4 3');
    });

    // Site marks: ticks at the splice sites, a dot at the branch point.
    const siteA = smooth(p, 0.16, 0.24) * (1 - smooth(p, 0.56, 0.62));
    const marks = pool('marks', 'path', state.sites.length);
    state.sites.forEach((site, k) => {
      const c = view.toScreen(site.x, site.y);
      const r = Math.max(4, s * 0.02);
      const d = site.type === 'bp' ? `M${c.x - r / 2},${c.y} a${r / 2},${r / 2} 0 1,0 ${r},0 a${r / 2},${r / 2} 0 1,0 ${-r},0` : `M${c.x},${c.y - r * 1.6} L${c.x},${c.y + r * 1.6}`;
      marks[k].setAttribute('d', d);
      marks[k].setAttribute('fill', site.type === 'bp' ? pal.splice : 'none');
      marks[k].setAttribute('stroke', pal.splice);
      marks[k].setAttribute('stroke-width', 2);
      marks[k].setAttribute('opacity', siteA * state.alpha[site.bead]);
    });

    // Genome track + sashimi arcs, fading in at the end.
    const trackA = smooth(p, 0.84, 0.95);
    drawTrack(state, trackA);
  }

  function drawTrack(state, a) {
    const s = view.scale;
    const n = BEADS.length;
    const y0 = -0.17;
    const x = (i) => view.toScreen((i - (n - 1) / 2) * 0.0225, y0);
    const segs = Object.entries(SEG);
    const rects = pool('track', 'rect', 3);
    const lines = pool('track', 'line', 2);
    const arcs = pool('track', 'path', 2);
    let ei = 0;
    let ii = 0;
    for (const [id, r] of segs) {
      const a0 = x(r.start);
      const a1 = x(r.end + 1);
      if (r.kind === 'exon') {
        const el = rects[ei++];
        el.setAttribute('x', a0.x);
        el.setAttribute('y', a0.y - Math.max(4, s * 0.025));
        el.setAttribute('width', a1.x - a0.x);
        el.setAttribute('height', Math.max(8, s * 0.05));
        el.setAttribute('fill', pal.exon);
        el.setAttribute('opacity', a);
        el.dataset.seg = id;
      } else {
        line(lines[ii++], { x: a0.x, y: a0.y }, { x: a1.x, y: a1.y }, pal.intron, 1.5, a, 'butt');
      }
    }
    // Junction arcs: from the end of one exon to the start of the next kept exon.
    const joins = state.skip ? [['E1', 'E3']] : [['E1', 'E2'], ['E2', 'E3']];
    arcs.forEach((el, k) => {
      const j = joins[k];
      if (!j) {
        el.style.display = 'none';
        return;
      }
      const p0 = x(SEG[j[0]].end + 0.5);
      const p1 = x(SEG[j[1]].start + 0.5);
      // Arcs hang below the track (sashimi plots draw them either side).
      const h = Math.min(60, (p1.x - p0.x) * 0.35);
      el.setAttribute('d', `M${p0.x},${p0.y + 6} C${p0.x},${p0.y + h} ${p1.x},${p1.y + h} ${p1.x},${p1.y + 6}`);
      el.setAttribute('fill', 'none');
      el.setAttribute('stroke', pal.splice);
      el.setAttribute('stroke-width', 2);
      el.setAttribute('opacity', a);
    });
  }

  return {
    render,
    resize(w, h) {
      view = makeView(w, h);
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    },
    project: (x, y) => view.toScreen(x, y),
    setPalette(p) {
      pal = p;
    },
    destroy() {
      svg.remove();
    },
  };
}

function line(el, a, b, color, width, opacity, cap) {
  el.setAttribute('x1', a.x);
  el.setAttribute('y1', a.y);
  el.setAttribute('x2', b.x);
  el.setAttribute('y2', b.y);
  el.setAttribute('stroke', color);
  el.setAttribute('stroke-width', width);
  el.setAttribute('stroke-opacity', opacity);
  el.setAttribute('stroke-linecap', cap);
}

function rot(dx, dy, ang, c) {
  return { x: c.x + dx * Math.cos(ang) - dy * Math.sin(ang), y: c.y + dx * Math.sin(ang) + dy * Math.cos(ang) };
}
