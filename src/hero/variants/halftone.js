// Variant: Halftone print (canvas 2D).
// A two-colour risograph print. The scene is first painted, small and blurry,
// into an offscreen buffer (one buffer pixel per halftone cell):
//   red channel   = the RNA strand (exons full strength, introns a lighter tint)
//   green channel = the spliceosome (soft round blobs) and the 2'-5' branch link
// Then each channel is printed as a dot screen, dot area following the tone:
//   ink 1 (palette.exon)   square screen
//   ink 2 (palette.splice) 45-degree screen, slightly mis-registered, overprinted
//                          (multiply on light paper, screen on the black page)
// A fixed per-dot "grain" makes the print a little uneven, like real riso ink.
import { BEADS } from '../model.js';
import { makeView, sizeCanvas } from '../view.js';

const isExon = (i) => BEADS[i].kind === 'exon';

export function create(mount, { palette }) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  mount.append(canvas);
  let ctx = canvas.getContext('2d');
  const buf = document.createElement('canvas'); // offscreen, never in the DOM
  const bctx = buf.getContext('2d', { willReadFrequently: true });
  let pal = palette;
  let view = makeView(1, 1);
  let cell = 6; // halftone cell size in CSS px
  let gw = 1;
  let gh = 1;
  let grain = new Float32Array(1);

  function paintBuffer(state) {
    const { positions: P, bonds, blobs } = state;
    const s = view.scale;
    const xy = (i) => view.toScreen(P[i * 3], P[i * 3 + 1]);
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.globalCompositeOperation = 'source-over';
    bctx.fillStyle = '#000';
    bctx.fillRect(0, 0, gw, gh);
    bctx.setTransform(1 / cell, 0, 0, 1 / cell, 0, 0); // draw in CSS px
    bctx.globalCompositeOperation = 'lighten'; // per-channel max: layers stay apart
    bctx.lineCap = 'round';

    // Spliceosome: soft spheres in the green channel.
    for (const b of blobs) {
      const c = view.toScreen(b.x, b.y);
      const R = b.r * s * 1.1;
      const g = bctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, R);
      g.addColorStop(0, `rgb(0,${Math.round(235 * b.a)},0)`);
      g.addColorStop(0.55, `rgb(0,${Math.round(150 * b.a)},0)`);
      g.addColorStop(1, 'rgb(0,0,0)');
      bctx.fillStyle = g;
      bctx.beginPath();
      bctx.arc(c.x, c.y, R, 0, Math.PI * 2);
      bctx.fill();
    }

    // Strand: introns first (lighter tint), then exons on top (full tint).
    const intronW = Math.max(cell * 0.9, s * 0.026);
    const exonW = Math.max(cell * 2.2, s * 0.06);
    for (const pass of ['intron', 'exon']) {
      for (const [i, j, a, kind] of bonds) {
        const exon = isExon(i) && isExon(j);
        if ((pass === 'exon') !== exon) continue;
        const p0 = xy(i);
        const p1 = xy(j);
        // Two strokes give a tonal profile: lighter rim, dense core.
        const strokes =
          kind === 'branch'
            ? [[`rgb(0,${Math.round(255 * a)},0)`, intronW * 1.3]]
            : exon
              ? [[`rgb(${Math.round(150 * a)},0,0)`, exonW], [`rgb(${Math.round(255 * a)},0,0)`, exonW * 0.5]]
              : [[`rgb(${Math.round(60 * a)},0,0)`, intronW * 1.4], [`rgb(${Math.round(115 * a)},0,0)`, intronW * 0.7]];
        for (const [color, width] of strokes) {
          bctx.strokeStyle = color;
          bctx.lineWidth = width;
          bctx.beginPath();
          bctx.moveTo(p0.x, p0.y);
          bctx.lineTo(p1.x, p1.y);
          bctx.stroke();
        }
      }
    }
    return bctx.getImageData(0, 0, gw, gh).data;
  }

  function render(state) {
    const d = paintBuffer(state);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, view.w, view.h);

    // Ink 1: strand, square screen. Dot area ~ tone.
    const r1 = cell * 0.62;
    ctx.fillStyle = pal.exon;
    ctx.globalAlpha = pal.dark ? 1 : 0.92;
    ctx.beginPath();
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const k = y * gw + x;
        const v = d[k * 4] / 255;
        if (v < 0.05) continue;
        const r = r1 * Math.sqrt(v) * grain[k];
        const cx = x * cell + cell / 2;
        const cy = y * cell + cell / 2;
        ctx.moveTo(cx + r, cy);
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
      }
    }
    ctx.fill();

    // Ink 2: spliceosome, 45-degree screen (checkerboard cells), overprinted and
    // a touch out of register.
    const mis = Math.max(1, cell * 0.22);
    const r2 = cell * 0.9;
    ctx.fillStyle = pal.splice;
    ctx.globalAlpha = pal.dark ? 0.95 : 0.85;
    ctx.globalCompositeOperation = pal.dark ? 'screen' : 'multiply';
    ctx.beginPath();
    for (let y = 0; y < gh; y++) {
      for (let x = (y & 1); x < gw; x += 2) {
        const k = y * gw + x;
        // average this cell with its right neighbour so the coarser screen
        // still sees everything
        const v = Math.max(d[k * 4 + 1], x + 1 < gw ? d[(k + 1) * 4 + 1] : 0) / 255;
        if (v < 0.05) continue;
        const r = r2 * Math.sqrt(v) * grain[k];
        const cx = x * cell + cell / 2 + mis;
        const cy = y * cell + cell / 2 - mis * 0.6;
        ctx.moveTo(cx + r, cy);
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
      }
    }
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  return {
    render,
    resize(w, h, dpr) {
      ctx = sizeCanvas(canvas, w, h, dpr);
      view = makeView(w, h);
      cell = Math.max(4, Math.round(view.scale * 0.0135));
      gw = Math.max(1, Math.ceil(w / cell));
      gh = Math.max(1, Math.ceil(h / cell));
      buf.width = gw;
      buf.height = gh;
      grain = new Float32Array(gw * gh);
      for (let k = 0; k < grain.length; k++) {
        const x = Math.sin(k * 12.9898) * 43758.5453;
        grain[k] = 0.84 + 0.16 * (x - Math.floor(x));
      }
    },
    project: (x, y) => view.toScreen(x, y),
    setPalette(p) {
      pal = p;
    },
    destroy() {
      canvas.remove();
      buf.width = buf.height = 0; // release the offscreen buffer
    },
  };
}
