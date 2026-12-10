// Short captions for the animation (stage captions come from STAGES in the model).
// When the middle exon is skipped, stages 2-5 read differently.
import { STAGES } from '../../../hero/model.js';

const SKIPPED = {
  2: 'The splicing machinery pairs the start of the first intron with the end of the second.',
  3: 'The whole stretch, middle exon included, curls into one loop.',
  4: 'The outer exons are joined and the loop is let go.',
  5: 'The middle exon was skipped: the finished RNA is shorter.',
};

export function caption(stageId, skip, { interactive = true } = {}) {
  if (skip && SKIPPED[stageId]) return SKIPPED[stageId];
  if (stageId === 5) return interactive ? 'The finished RNA. Click the middle exon (or the button) to skip it.' : STAGES[4].caption;
  return STAGES[stageId - 1].caption;
}
