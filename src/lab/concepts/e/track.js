// Concept E: the career drawn as a genome-browser track.
//   Research      each position is an exon block spanning its dates; the PhD runs to "now";
//                 the thin line between blocks is the gap (intron)
//   Education     a second track of blocks
//   Publications  tick marks at their year
// Overlapping features are stacked into rows, as a genome browser does in "expanded" mode.
// Dates are parsed from the content ("May 2023 – Apr 2024", "2019 – 2024", "2024 – Present").
// Year-only dates are drawn to whole-year boundaries (no months are invented).

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function nowYears() {
  const d = new Date();
  return d.getFullYear() + (d.getMonth() + d.getDate() / 31) / 12;
}

// "May 2023" -> 2023.333 (start) or 2023.417 (end, inclusive month); "2019" -> 2019 / 2020.
function parsePoint(str, isEnd) {
  const s = str.trim().toLowerCase();
  if (/present|now/.test(s)) return { t: nowYears(), open: true };
  const m = s.match(/([a-z]{3})[a-z]*\.?\s+(\d{4})/);
  if (m) {
    const mi = MONTHS.indexOf(m[1]);
    const y = Number(m[2]);
    return { t: y + (mi + (isEnd ? 1 : 0)) / 12 };
  }
  const y = Number((s.match(/\d{4}/) || [])[0]);
  return { t: isEnd ? y + 1 : y };
}

export function parseRange(dates) {
  const [a, b = a] = dates.split(/\s*[–—-]\s*/);
  const start = parsePoint(a, false);
  const end = parsePoint(b, true);
  return { start: start.t, end: end.t, open: !!end.open };
}

// Greedy row packing: first row whose last item ends before this one starts.
function pack(items, startKey, endKey) {
  const rowEnds = [];
  for (const it of items) {
    let r = rowEnds.findIndex((e) => e <= it[startKey] + 1e-6); // touching is fine
    if (r < 0) r = rowEnds.push(-Infinity) - 1;
    rowEnds[r] = it[endKey];
    it.row = r;
  }
  return rowEnds.length;
}

let measureCtx;
function textWidth(text, font) {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  measureCtx.font = font;
  return measureCtx.measureText(text).width;
}

/**
 * Build the track DOM.
 * @param {HTMLElement} canvas   container (gets sized here)
 * @param {object} content       from content.js
 * @param {object} opts          { left, pxPerYear, barH, labelH, labelSize, trackGap, axisH, font, onSelect }
 * @returns {{ width, height, features, select(id), selected }}
 */
export function buildTrack(canvas, content, opts) {
  const { left, pxPerYear, barH, labelH, trackGap, axisH, font } = opts;

  // --- Features from content
  const research = [...content.positions, content.phd].map((pos, k) => ({
    id: k === content.positions.length ? 'phd' : `pos${k}`,
    track: 'research',
    label: k === content.positions.length ? pos.role : pos.lab,
    data: pos,
    kind: 'position',
    ...parseRange(pos.dates),
  }));
  research.sort((a, b) => a.start - b.start);
  const education = content.education.map((ed, k) => ({
    id: `edu${k}`,
    track: 'education',
    label: ed.title,
    data: ed,
    kind: 'education',
    ...parseRange(ed.dates),
  }));
  education.sort((a, b) => a.start - b.start);
  const byYear = {};
  const pubs = content.publications.map((pub, k) => {
    const y = Number(pub.year);
    byYear[y] = (byYear[y] ?? 0) + 1;
    return { id: `pub${k}`, track: 'publications', label: pub.journal, data: pub, kind: 'publication', year: y, n: k };
  });
  // spread same-year ticks across the middle of their year
  const seen = {};
  for (const pub of pubs) {
    const count = byYear[pub.year];
    const idx = (seen[pub.year] = (seen[pub.year] ?? -1) + 1);
    pub.start = pub.year + (count === 1 ? 0.5 : 0.3 + (0.4 * idx) / (count - 1));
    pub.end = pub.start;
  }
  pubs.sort((a, b) => a.start - b.start);

  const all = [...research, ...education, ...pubs];
  const t0 = Math.floor(Math.min(...all.map((f) => f.start)));
  const tNow = nowYears();
  const t1 = Math.ceil(Math.max(tNow, ...all.map((f) => f.end)) + 0.001);
  const X = (t) => left + (t - t0) * pxPerYear;
  const width = X(t1) + 24;

  // --- Layout: rows (features) and label rows (text that does not fit in its block)
  const LABEL_FONT = `500 ${opts.labelSize}px ${font}`;
  const INSIDE_FONT = `600 ${opts.labelSize}px ${font}`;
  // pack() writes .row, so pack features first, then labels into .lrow
  function layout(features, isTick) {
    const rows = pack(features, 'start', 'end');
    const groups = Array.from({ length: rows }, () => []);
    for (const ft of features) {
      ft.x0 = X(ft.start);
      ft.x1 = isTick ? ft.x0 + 6 : X(ft.end);
      ft.inside = !isTick && ft.x1 - ft.x0 >= textWidth(ft.label, INSIDE_FONT) + 20;
      groups[ft.row].push(ft);
    }
    const out = [];
    let y = 0;
    const tickH = Math.round(barH * 1.5);
    for (const list of groups) {
      const outside = list.filter((ft) => !ft.inside);
      // a label starts at its block; one that would run off the end of the track
      // is set flush right with its block instead
      for (const ft of outside) {
        const w = textWidth(ft.label, LABEL_FONT);
        ft.lx0 = ft.x0 + w > width - 8 ? ft.x1 - w : ft.x0;
        ft.lx1 = ft.lx0 + w;
      }
      outside.sort((a, b) => a.lx0 - b.lx0);
      const lrowEnds = [];
      for (const ft of outside) {
        let r = lrowEnds.findIndex((e) => e + 24 <= ft.lx0);
        if (r < 0) r = lrowEnds.push(-Infinity) - 1;
        lrowEnds[r] = ft.lx1;
        ft.lrow = r;
      }
      const h = isTick ? tickH : barH;
      for (const ft of list) {
        ft.y = y;
        ft.h = h;
      }
      y += h + lrowEnds.length * labelH + (lrowEnds.length ? 4 : 0) + 10;
      out.push(list);
    }
    return { groups: out, height: y };
  }

  const tracks = [
    { key: 'research', name: 'Research', features: research, ...layout(research, false) },
    { key: 'education', name: 'Education', features: education, ...layout(education, false) },
    { key: 'publications', name: 'Publications', features: pubs, ...layout(pubs, true) },
  ];

  // --- DOM
  canvas.textContent = '';
  canvas.style.width = `${width}px`;
  canvas.style.setProperty('--ct-label', `${opts.labelSize}px`);
  canvas.style.setProperty('--ct-label-h', `${labelH}px`);

  // Axis: a tick per year (decorative; every feature's own name carries its dates)
  const axis = el('div', 'ct-axis');
  axis.setAttribute('aria-hidden', 'true');
  axis.style.height = `${axisH}px`;
  axis.style.marginLeft = `${X(t0)}px`;
  axis.style.width = `${X(t1) - X(t0)}px`;
  for (let y = t0; y < t1; y++) {
    const tick = el('span', 'ct-year');
    tick.style.left = `${X(y) - X(t0)}px`;
    tick.textContent = String(y);
    axis.append(tick);
  }
  const now = el('span', 'ct-now');
  now.style.left = `${X(tNow) - X(t0)}px`;
  now.textContent = 'now';
  axis.append(now);
  canvas.append(axis);

  const grid = []; // year lines + the "now" line run down through all tracks
  for (let y = t0 + 1; y < t1; y++) grid.push(el('span', 'ct-yearline'));
  grid.forEach((g, k) => (g.style.left = `${X(t0 + 1 + k)}px`));
  const nowLine = el('span', 'ct-nowline');
  nowLine.style.left = `${X(tNow)}px`;
  grid.push(nowLine);
  grid.forEach((g) => {
    g.setAttribute('aria-hidden', 'true');
    g.style.top = `${axisH}px`;
    canvas.append(g);
  });

  const buttons = new Map();
  for (const tr of tracks) {
    const box = el('div', `ct-track ct-track--${tr.key}`);
    box.style.setProperty('--ct-gap', `${trackGap}px`);
    const name = el('h3', 'ct-name ct-sticky');
    name.textContent = tr.name;
    name.style.marginLeft = `${X(t0)}px`;
    box.append(name);
    const rows = el('div', 'ct-rows');
    rows.style.height = `${tr.height}px`;

    // the thin "intron" line between blocks (research + education), the baseline for ticks
    if (tr.key !== 'publications') {
      tr.groups.forEach((list) => {
        if (list.length < 2) return;
        const a = Math.min(...list.map((f) => f.x0));
        const b = Math.max(...list.map((f) => f.x1));
        rows.append(line(a, b - a, list[0].y + barH / 2));
      });
    } else {
      rows.append(line(X(t0), X(t1) - X(t0), Math.round(barH * 1.5)));
    }

    const ul = el('ul', 'ct-features');
    ul.setAttribute('aria-label', tr.name);
    for (const ft of tr.features) {
      const li = el('li', 'ct-feature');
      const b = el('button', `ct-block ct-block--${ft.kind}${ft.inside ? ' is-inside' : ''}${ft.open ? ' is-open' : ''}`);
      b.type = 'button';
      b.dataset.id = ft.id;
      // blocks are inset by 2px at each end so neighbouring months never merge
      const inset = ft.kind === 'publication' ? 0 : 2;
      b.style.left = `${ft.x0 + inset}px`;
      b.style.top = `${ft.y}px`;
      b.style.width = `${Math.max(ft.kind === 'publication' ? 6 : 8, ft.x1 - ft.x0 - 2 * inset)}px`;
      b.style.height = `${ft.h}px`;
      b.setAttribute('aria-pressed', 'false');
      b.setAttribute('aria-controls', 'ct-detail');
      const lab = el('span', 'ct-label');
      lab.textContent = ft.label;
      if (!ft.inside) {
        lab.style.top = `${ft.h + 4 + (ft.lrow ?? 0) * labelH}px`;
        lab.style.left = `${Math.round(ft.lx0 - ft.x0 - inset)}px`;
      }
      const sr = el('span', 'visually-hidden');
      sr.textContent = ft.kind === 'publication' ? `, ${ft.data.year}` : `, ${ft.data.dates}`;
      b.append(lab, sr);
      li.append(b);
      ul.append(li);
      buttons.set(ft.id, b);
    }
    rows.append(ul);
    box.append(rows);
    canvas.append(box);
  }
  const height = canvas.offsetHeight;
  grid.forEach((g) => (g.style.height = `${Math.max(0, height - axisH)}px`));

  const byId = new Map(all.map((f) => [f.id, f]));
  let selected = null;
  function select(id) {
    const ft = byId.get(id);
    if (!ft) return;
    if (selected) buttons.get(selected)?.setAttribute('aria-pressed', 'false');
    selected = id;
    buttons.get(id).setAttribute('aria-pressed', 'true');
    opts.onSelect?.(ft);
  }
  canvas.addEventListener('click', (e) => {
    const b = e.target.closest('.ct-block');
    if (b) select(b.dataset.id);
  });

  return { width, height, features: all, select, get selected() { return selected; }, byId, buttons };
}

function line(left, width, top) {
  const l = el('span', 'ct-line');
  l.setAttribute('aria-hidden', 'true');
  l.style.left = `${left}px`;
  l.style.width = `${width}px`;
  l.style.top = `${top}px`;
  return l;
}

function el(tag, cls) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}
