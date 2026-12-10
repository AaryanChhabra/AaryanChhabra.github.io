// Variant: Sequence (canvas 2D).
// The strand is its own sequence: each nucleotide is drawn as its letter at its
// bead position. Exons are CAPITALS, bold, in the exon colour; introns are
// lowercase, regular weight, in the lighter intron colour (the model supplies
// the letters and their case; nothing here changes them).
// Bonds are short faint dashes between neighbouring letters, so a cut shows as
// a missing dash plus a widening gap. The 2'-5' branch link is a thin arc in the
// splice colour; a new exon-exon junction is a dash in the exon colour.
// While splicing is under way the special letters (g of gu at the 5' splice
// site, the branch-point a, the g of ag at the 3' splice site) turn splice
// coloured. The spliceosome is a soft translucent disc behind the letters.
import { BEADS } from '../model.js';
import { makeView, sizeCanvas } from '../view.js';

const N = BEADS.length;
const smooth = (p, a, b) => {
  const t = Math.min(1, Math.max(0, (p - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function create(mount, { palette }) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  mount.append(canvas);
  let ctx = canvas.getContext('2d');
  let pal = palette;
  let view = makeView(1, 1);
  const sx = new Float32Array(N);
  const sy = new Float32Array(N);
  const siteOf = new Int8Array(N);

  function render(state) {
    const { positions: P, bonds, blobs, alpha, p } = state;
    const s = view.scale;
    ctx.clearRect(0, 0, view.w, view.h);
    for (let i = 0; i < N; i++) {
      const q = view.toScreen(P[i * 3], P[i * 3 + 1]);
      sx[i] = q.x;
      sy[i] = q.y;
    }
    const fs = Math.min(24, Math.max(8, s * 0.04)); // letter size, px (text-like spacing)

    // 1. Spliceosome: soft translucent discs.
    for (const b of blobs) {
      const c = view.toScreen(b.x, b.y);
      const R = b.r * s * 1.15;
      const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, R);
      g.addColorStop(0, pal.splice);
      g.addColorStop(1, 'transparent');
      ctx.globalAlpha = b.a * (pal.dark ? 0.32 : 0.2);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(c.x, c.y, R, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Bonds: dashes between letters, trimmed so they never cross a glyph.
    const trim = fs * 0.36;
    ctx.lineCap = 'round';
    for (const [i, j, a, kind] of bonds) {
      const dx = sx[j] - sx[i];
      const dy = sy[j] - sy[i];
      const l = Math.hypot(dx, dy);
      if (kind === 'branch') {
        // thin arc bowing into the loop, from the 5' g to the branch-point a
        ctx.strokeStyle = pal.splice;
        ctx.globalAlpha = a * 0.9;
        ctx.lineWidth = Math.max(1, fs * 0.09);
        const mx = (sx[i] + sx[j]) / 2;
        const my = (sy[i] + sy[j]) / 2;
        ctx.beginPath();
        ctx.moveTo(sx[i] + (dx / (l || 1)) * trim * 0.6, sy[i] + (dy / (l || 1)) * trim * 0.6);
        // bow towards the centre of the nearest lariat loop
        const lar = state.lariats.reduce((m, q) => (Math.hypot(q.x - P[i * 3], q.y - P[i * 3 + 1]) < Math.hypot(m.x - P[i * 3], m.y - P[i * 3 + 1]) ? q : m));
        const lc = view.toScreen(lar.x, lar.y);
        ctx.quadraticCurveTo(mx + (lc.x - mx) * 0.35, my + (lc.y - my) * 0.35, sx[j] - (dx / (l || 1)) * trim * 0.6, sy[j] - (dy / (l || 1)) * trim * 0.6);
        ctx.stroke();
        continue;
      }
      if (l < trim * 2 + 1) continue; // letters touching: nothing to draw
      const ux = dx / l;
      const uy = dy / l;
      const exon = BEADS[i].kind === 'exon' && BEADS[j].kind === 'exon';
      ctx.strokeStyle = exon ? pal.exon : pal.intron;
      ctx.globalAlpha = a * (kind === 'junction' ? 0.9 : exon ? 0.45 : 0.4);
      ctx.lineWidth = kind === 'junction' ? Math.max(1.5, fs * 0.13) : Math.max(1, fs * 0.08);
      ctx.beginPath();
      ctx.moveTo(sx[i] + ux * trim, sy[i] + uy * trim);
      ctx.lineTo(sx[j] - ux * trim, sy[j] - uy * trim);
      ctx.stroke();
    }

    // 3. Letters. Exons bold capitals, introns lighter lowercase.
    siteOf.fill(0);
    const siteA = smooth(p, 0.16, 0.24);
    for (const site of state.sites) siteOf[site.bead] = 1;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const exonFont = `700 ${fs.toFixed(1)}px ${pal.fontBody}`;
    const intronFont = `400 ${(fs * 0.95).toFixed(1)}px ${pal.fontBody}`;
    for (const pass of ['intron', 'exon']) {
      ctx.font = pass === 'exon' ? exonFont : intronFont;
      ctx.fillStyle = pass === 'exon' ? pal.exon : pal.intron;
      for (let i = 0; i < N; i++) {
        if (BEADS[i].kind !== pass || alpha[i] < 0.01) continue;
        const hl = siteOf[i] ? siteA : 0;
        ctx.globalAlpha = alpha[i] * (1 - hl);
        // nudge the baseline: lowercase sits visually low with 'middle'
        const y = sy[i] + (pass === 'intron' ? -fs * 0.06 : fs * 0.04);
        if (ctx.globalAlpha > 0.01) ctx.fillText(BEADS[i].letter, sx[i], y);
        if (hl > 0.01) {
          ctx.font = `700 ${(fs * 1.12).toFixed(1)}px ${pal.fontBody}`;
          ctx.fillStyle = pal.splice;
          ctx.globalAlpha = alpha[i] * hl;
          ctx.fillText(BEADS[i].letter, sx[i], y);
          ctx.font = pass === 'exon' ? exonFont : intronFont;
          ctx.fillStyle = pass === 'exon' ? pal.exon : pal.intron;
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  return {
    render,
    resize(w, h, dpr) {
      ctx = sizeCanvas(canvas, w, h, dpr);
      view = makeView(w, h);
    },
    project: (x, y) => view.toScreen(x, y),
    setPalette(p) {
      pal = p;
    },
    destroy() {
      canvas.remove();
    },
  };
}
