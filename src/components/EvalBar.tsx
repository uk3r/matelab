import { formatScore } from '../lib/review'
import type { Score } from '../lib/engine'

type Props = { score: Score | null; win: number; flipped: boolean }

export function EvalBar({ score, win, flipped }: Props) {
  const whiteShare = Math.max(2, Math.min(98, win))
  const label = score ? formatScore(score, win).replace('+', '') : ''
  const whiteAhead = win >= 50
  return (
    <div className={`evalbar ${flipped ? 'flipped' : ''}`} aria-label={`Evaluation ${label}`}>
      <div className="evalbar-white" style={{ height: `${whiteShare}%` }} />
      <span className={`evalbar-label ${whiteAhead ? 'on-white' : 'on-black'}`}>{label}</span>
    </div>
  )
}
