import { formatScore } from '../lib/review'
import type { Score } from '../lib/engine'

type Props = { score: Score | null; win: number; flipped: boolean }

export function EvalBar({ score, win, flipped }: Props) {
  const whiteShare = Math.max(3, Math.min(97, win))
  // Short label: one decimal, no sign (the end it sits at shows who's ahead); mates as M3.
  const label = !score ? '' : score.mate !== undefined ? formatScore(score, win).replace('-', '') : Math.abs((score.cp ?? 0) / 100).toFixed(1)
  const whiteAhead = win >= 50
  return (
    <div className={`evalbar ${flipped ? 'flipped' : ''}`} aria-label={`Evaluation ${label}`}>
      <div className="evalbar-white" style={{ height: `${whiteShare}%` }} />
      <span className={`evalbar-label ${whiteAhead ? 'on-white' : 'on-black'}`}>{label}</span>
    </div>
  )
}
