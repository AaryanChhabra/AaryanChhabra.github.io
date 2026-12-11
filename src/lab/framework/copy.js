// Round 3 (helix-first mocks): the page copy, shared by every mock.
//
// The story retells Dent et al. (2025) "A basic framework to explain
// splice-site choice in eukaryotes", Nature Communications 16, 8284,
// doi:10.1038/s41467-025-63622-9. Every number below is taken from the paper
// (abstract, Table 1, Table 2 and the results text). Keep it that way: no
// numbers or claims that are not in the paper.
import { content } from '../content.js';

export const PAPER = {
  title: 'A basic framework to explain splice-site choice in eukaryotes',
  journal: 'Nature Communications',
  year: '2025',
  doi: 'https://doi.org/10.1038/s41467-025-63622-9',
  // the full citation as it appears on the site
  citation: content.publications.find((p) => /splice-site choice/i.test(p.text))?.html ?? '',
};

// One chapter per scene of the scroll story.
export const CHAPTERS = [
  {
    id: 'candidates',
    title: 'Too many candidates',
    body: 'An RNA molecule holds many sequences that could serve as splice sites, but only some of them are used. What decides which?',
  },
  {
    id: 'measure',
    title: 'Measure every site',
    body: 'We measured how often each individual splice site is used, its splice-site strength, in RNA-seq data from natural populations of <em>Arabidopsis</em>, <em>Drosophila</em> and humans: 767,199 splice sites in 39,734 genes. More than half of them varied by over 20% between individuals.',
  },
  {
    id: 'gwas',
    title: 'More than 130,000 genome scans',
    body: 'Treating the use of each splice site as a trait, we ran more than 130,000 genome-wide association studies to find the genetic variants behind those differences.',
  },
  {
    id: 'cis',
    title: 'Mostly close to home',
    body: 'Most of these variants sit near the splice site they affect: 78–91% of the associations were cis, and there were no major trans hotspots in any of the three species.',
  },
  {
    id: 'hexamer',
    title: 'Six letters decide',
    body: 'The strongest effects lay in the intron, right beside the splice site. Grouping sites by their first six intron letters at a donor, or last six at an acceptor, and ranking these hexamers by how much they are used gives a simple rule: among nearby competing sites, the higher-ranked hexamer usually wins. It explains about 71% of donor and about 60% of acceptor choices.',
  },
  {
    id: 'species',
    title: 'One logic across eukaryotes',
    body: 'Hexamer rankings explain roughly 60–85% of splice-site choices across 25 eukaryotic species, and the rankings of different species correlate, partly reflecting how closely related they are.',
  },
  {
    id: 'rewrite',
    title: 'Rewrite six letters, rewrite the splice',
    body: 'Changing only the hexamers turned an efficiently removed intron into a poorly removed one, and a poor intron into a good one, read out with a red fluorescent reporter.',
  },
];

export { content };
