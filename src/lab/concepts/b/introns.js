// The page's introns: bands of lowercase sequence between the CV exons.
//
// Each band is ONE intron built from the model's own intron sequences
// (BEADS with kind 'intron'): it starts with the model intron's 5' end
// (gu...), repeats the model introns' middle parts as needed to fill the band,
// and ends with the model intron's last 22 nucleotides: the branch-point a,
// the pyrimidine tract and the 3' splice site ag. So the consensus is kept:
// gu at the start, branch-point a 18 nt before the end, no ag after it.
//
// spliceAnimated(): the band's sites light up, the sequence condenses into a
// strand that curls into a lariat (loop closed by a 2'-5' link at the branch
// point, tail running to the 3' end), the lariat lifts away, and the band
// collapses so the exons on either side snap together.
import { gsap } from 'gsap';
import { BEADS } from '../../../hero/model.js';
import { BASE } from './trace.js';

const intronLetters = (id) => BEADS.filter((b) => b.segment === id).map((b) => b.letter).join('');
const MODEL = [intronLetters('I1'), intronLetters('I2')];
const HEAD = 6; // gu(r)agu
const TAIL = 22; // cugac (branch-point a = 4th) + 14-nt pyrimidine tract + cag
const BP_FROM_END = 19; // the branch-point a is the 19th letter from the end

export function intronSequence(k, length) {
  const src = MODEL[k % 2];
  const head = src.slice(0, HEAD);
  const tail = src.slice(-TAIL);
  const mids = [MODEL[0].slice(HEAD, -TAIL), MODEL[1].slice(HEAD, -TAIL)];
  let body = '';
  let n = k;
  while (head.length + body.length + tail.length < length) {
    const m = mids[n % 2];
    const rot = (n * 5) % m.length;
    body += m.slice(rot) + m.slice(0, rot);
    n++;
  }
  body = body.slice(0, Math.max(0, length - head.length - tail.length));
  const seq = head + body + tail;
  return { seq, bp: seq.length - BP_FROM_END };
}

// Markup for the sequence: gu and ag marked as splice sites, the branch point
// highlighted. Labels ride on the marks (CSS) and use only the allowed words.
export function sequenceHTML(seq, bp) {
  const mid = seq.slice(2, bp);
  const after = seq.slice(bp + 1, -2);
  return (
    `<b class="site ss5" data-label="splice site">${seq.slice(0, 2)}</b>${mid}` +
    `<b class="site bp" data-label="branch point">${seq[bp]}</b>${after}` +
    `<b class="site ss3" data-label="splice site">${seq.slice(-2)}</b>`
  );
}

// ---------------------------------------------------------------------------
// The lariat animation (SVG, drawn over the band while it is removed).

const SVGNS = 'http://www.w3.org/2000/svg';
const K = 72; // letters on the animated strand
const INTRON_GREY = '#8c8c8c';

function strandLetters(seq) {
  // the first 6 and last 22 letters exactly, the middle evenly sampled
  const out = [...seq.slice(0, HEAD)];
  const mid = seq.slice(HEAD, -TAIL);
  const want = K - HEAD - TAIL;
  for (let i = 0; i < want; i++) out.push(mid[Math.floor((i * mid.length) / want)] ?? 'u');
  out.push(...seq.slice(-TAIL));
  return out; // branch point at K - 19
}

export function spliceAnimated(el, { onDone, junctionHeight }) {
  const inner = el.querySelector('.intron-inner');
  const seqEl = el.querySelector('.intron-seq');
  const rect = inner.getBoundingClientRect();
  const sRect = seqEl.getBoundingClientRect();
  const w = rect.width;
  const h = rect.height;
  const letters = strandLetters(el.dataset.seq);
  const bp = K - BP_FROM_END;

  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('class', 'lariat');
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('width', w);
  svg.setAttribute('height', h);
  svg.setAttribute('aria-hidden', 'true');
  const g = document.createElementNS(SVGNS, 'g');
  const link = document.createElementNS(SVGNS, 'path');
  link.setAttribute('class', 'lariat-link');
  link.setAttribute('fill', 'none');
  link.setAttribute('stroke', BASE.U);
  link.setAttribute('stroke-width', '2');
  link.style.opacity = '0';
  const label = document.createElementNS(SVGNS, 'text');
  label.setAttribute('class', 'lariat-label');
  label.textContent = 'lariat';
  label.style.opacity = '0';
  g.append(link);
  const nodes = letters.map((ch, k) => {
    const t = document.createElementNS(SVGNS, 'text');
    t.textContent = ch;
    const site = k < 2 || k >= K - 2 || k === bp;
    t.setAttribute('fill', site ? '#000' : INTRON_GREY);
    if (site) t.setAttribute('font-weight', '600');
    g.append(t);
    return t;
  });
  g.append(label);
  svg.append(g);
  inner.append(svg);

  // Geometry, in band pixels.
  const x0 = sRect.left - rect.left + 6;
  const x1 = sRect.right - rect.left - 6;
  const yMid = sRect.top - rect.top + sRect.height / 2;
  const R = Math.max(22, Math.min(62, h * 0.36)); // loop radius
  const loopN = bp; // letters 0..bp go round the loop
  const step = (2 * Math.PI * R) / (loopN + 1); // letter spacing on the loop
  const fsLoop = Math.max(8, Math.min(12, step * 1.55));
  const O = { x: x0 + R + Math.min(140, w * 0.12), y: Math.min(h - R - 8, Math.max(R + 8, yMid - R * 0.15)) };
  const phi0 = Math.PI * 0.42; // where the loop closes (lower right of the circle)
  const eps = (0.5 * step) / R; // keeps the 5' g one letter away from the branch-point a
  const C = { x: O.x + R * Math.cos(phi0), y: O.y + R * Math.sin(phi0) };

  const S = new Float32Array(K * 2);
  const L = new Float32Array(K * 2);
  for (let k = 0; k < K; k++) {
    S[k * 2] = x0 + (k * (x1 - x0)) / (K - 1);
    S[k * 2 + 1] = yMid;
  }
  function lariatShape(release) {
    for (let k = 0; k <= bp; k++) {
      const a = phi0 + eps + ((2 * Math.PI - 2 * eps) * k) / loopN;
      L[k * 2] = O.x + R * Math.cos(a);
      L[k * 2 + 1] = O.y + R * Math.sin(a);
    }
    // tail: runs right (still joined to the next exon), then hangs once released
    const th = 0.08 + release * 1.1;
    for (let k = bp + 1; k < K; k++) {
      const j = k - bp;
      L[k * 2] = C.x + j * step * 1.15 * Math.cos(th);
      L[k * 2 + 1] = C.y + j * step * 1.15 * Math.sin(th);
    }
  }

  const st = { t: 0, r: 0 };
  function place() {
    lariatShape(st.r);
    const t = st.t;
    const fs = 13 + (fsLoop - 13) * t;
    for (let k = 0; k < K; k++) {
      const x = S[k * 2] + (L[k * 2] - S[k * 2]) * t;
      const y = S[k * 2 + 1] + (L[k * 2 + 1] - S[k * 2 + 1]) * t;
      nodes[k].setAttribute('x', x.toFixed(1));
      nodes[k].setAttribute('y', y.toFixed(1));
      nodes[k].setAttribute('font-size', fs.toFixed(1));
    }
    // 2'-5' link between the 5' g and the branch-point a (once the loop is shut)
    const ax = +nodes[0].getAttribute('x');
    const ay = +nodes[0].getAttribute('y');
    const bx = +nodes[bp].getAttribute('x');
    const by = +nodes[bp].getAttribute('y');
    link.setAttribute('d', `M${ax} ${ay} Q${(ax + bx) / 2 + (O.x - (ax + bx) / 2) * 0.35} ${(ay + by) / 2 + (O.y - (ay + by) / 2) * 0.35} ${bx} ${by}`);
    label.setAttribute('x', (O.x + R + 14).toFixed(1));
    label.setAttribute('y', (O.y - R * 0.45).toFixed(1));
    g.setAttribute('transform', `translate(${(st.r * 14).toFixed(1)} ${(-st.r * 54).toFixed(1)})`);
    g.style.opacity = String(1 - st.r);
  }
  place();

  const h0 = el.offsetHeight;
  el.style.height = `${h0}px`;
  el.classList.add('is-splicing');
  const tl = gsap.timeline({
    onComplete() {
      svg.remove();
      el.style.height = '';
      el.classList.remove('is-recognised', 'is-strand', 'is-splicing');
      el.classList.add('is-spliced');
      onDone?.();
    },
  });
  tl.add(() => el.classList.add('is-recognised'))
    .to({}, { duration: 0.28 })
    .add(() => el.classList.add('is-strand'))
    .to(st, { t: 1, duration: 0.38, ease: 'expo.inOut', onUpdate: place })
    .add(() => {
      link.style.opacity = '1';
      label.style.opacity = '1';
    })
    .to({}, { duration: 0.22 })
    .to(st, { r: 1, duration: 0.32, ease: 'expo.in', onUpdate: place })
    .fromTo(el, { height: h0 }, { height: junctionHeight, duration: 0.3, ease: 'expo.inOut' }, '-=0.24');
  return tl;
}
