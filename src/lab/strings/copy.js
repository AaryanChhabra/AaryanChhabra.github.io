// String mocks (J-M): the words. Same layout as the Claude Design "Lariat" page
// (Noodle website/), told in plain language for a general audience.
//
// The last step and the numbers come from Dent et al. (2025) "A basic framework to
// explain splice-site choice in eukaryotes", Nature Communications 16, 8284,
// doi:10.1038/s41467-025-63622-9. Keep every number as it is in the paper.
import { content } from '../content.js';

export const PAPER = {
  title: 'A basic framework to explain splice-site choice in eukaryotes',
  journal: 'Nature Communications',
  year: '2025',
  doi: 'https://doi.org/10.1038/s41467-025-63622-9',
};

export const STEPS = [
  {
    title: 'Every gene arrives in pieces',
    body: 'When a gene is switched on, the cell makes an RNA copy of it. That copy mixes the parts the cell needs, called exons, with stretches it has to throw away, called introns.',
  },
  {
    title: 'The intron loops out',
    body: 'A molecular machine called the spliceosome grabs the start and the end of the intron and bends it into a loop.',
  },
  {
    title: 'The exons join, the loop is let go',
    body: 'The intron is cut out as a lasso-shaped loop, a lariat, and the exons are stitched together. Cut a few letters to one side and the protein made from this RNA can change.',
  },
  {
    title: 'Where to cut is written in six letters',
    body: 'In our 2025 study we measured how often hundreds of thousands of splice sites are used in plants, flies and people. A simple rule, based on the six letters right next to each possible cut, predicts which one the cell picks most of the time.',
  },
];

// The numbers under the last step (all from the paper).
export const STATS = [
  { value: '767,199', label: 'splice sites measured' },
  { value: '130,000+', label: 'genetic scans for what changes them' },
  { value: 'About 71%', label: 'of choices at an intron’s start, predicted by six letters', accent: true },
  { value: '25', label: 'species where the same rule works' },
];

// "May 2023 – Apr 2024" -> "2023–24"; "Aug 2022 – Nov 2022" -> "2022"
export function shortYears(dates) {
  const years = (dates.match(/\d{4}/g) || []).map(Number);
  if (/present/i.test(dates)) return `${years[0]}–now`;
  if (years.length < 2 || years[0] === years[1]) return String(years[0] ?? dates);
  return `${years[0]}–${String(years[1]).slice(2)}`;
}

// Split a publication into authors (with the bold name), title and journal.
export function splitPublication(p) {
  const m = p.html.match(/^(.*?\(\d{4}\)\.)\s*(.*?)\.\s*<em>(.*?)<\/em>\.?$/);
  if (!m) return { authors: '', title: p.html, journal: '' };
  return { authors: m[1], title: m[2], journal: m[3] };
}

export { content };
