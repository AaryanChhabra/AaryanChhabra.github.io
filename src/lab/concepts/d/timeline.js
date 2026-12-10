// Turns the site content into one chronological path (2019 -> now) for the
// flight. Every word comes from content.js; this file only orders and groups.
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const firstYear = (dates) => Number((dates.match(/\d{4}/) || [])[0]) || null;

// Sort key from the start of a date range: "May 2023 – Apr 2024" or "2019 – 2024".
function startKey(dates) {
  const m = dates.match(/([A-Za-z]{3})[a-z]*\.?\s+(\d{4})/);
  if (m) return Number(m[2]) * 12 + Math.max(0, MONTHS.indexOf(m[1].toLowerCase()));
  const y = firstYear(dates);
  return y ? y * 12 : Infinity;
}

// Splits a citation into authors / title / journal for display, keeping the
// inline markup (<strong> on Aaryan's name, <em> on the journal). Falls back to
// the full citation if the pattern does not match.
export function splitCitation(pub) {
  const m = pub.html.match(/^(.*?)\s*\((\d{4})\)\.\s*(.*?)\s*<em>(.*?)<\/em>\.?\s*$/);
  if (!m) return { citation: pub.html };
  return {
    authors: m[1].replace(/[\s,]+$/, ''),
    title: m[3].replace(/\.\s*$/, ''),
    journal: m[4],
  };
}

export function buildTimeline(content) {
  const phd = content.phd;
  // The education list repeats the PhD; on the path it is one stop.
  const eduPhd = content.education.find((e) => /^PhD/.test(e.title) && e.dates === phd.dates);
  const items = [];

  for (const e of content.education) {
    if (e === eduPhd) continue;
    items.push({ kind: 'education', label: 'Education', key: startKey(e.dates), year: firstYear(e.dates), dates: e.dates, title: e.title, where: e.place });
  }
  items.push({
    kind: 'phd',
    label: 'Current research',
    key: startKey(phd.dates),
    year: firstYear(phd.dates),
    dates: phd.dates,
    title: phd.role,
    where: [phd.lab, eduPhd ? eduPhd.place : phd.org].join(', '),
    desc: phd.description,
  });
  for (const r of content.positions) {
    items.push({ kind: 'research', label: 'Research', key: startKey(r.dates), year: firstYear(r.dates), dates: r.dates, title: r.role, where: `${r.lab}, ${r.org}`, desc: r.description });
  }
  for (const pub of content.publications) {
    const y = Number(pub.year) || null;
    items.push({ kind: 'publication', label: 'Publication', key: y ? y * 12 + 6 : Infinity, year: y, dates: pub.year, pub, ...splitCitation(pub) });
  }
  items.sort((a, b) => a.key - b.key); // stable: keeps the page's order within a month
  return items;
}

// Years for the scrubber: every year from the first to the last item, then "Now".
export function yearsOf(items) {
  const ys = items.map((i) => i.year).filter(Boolean);
  const out = [];
  for (let y = Math.min(...ys); y <= Math.max(...ys); y++) out.push({ id: String(y), label: String(y), has: ys.includes(y) });
  out.push({ id: 'now', label: 'Now', has: true });
  return out;
}
