import { CLASS_INFO, ERROR_CLASSES, type GameReview } from '../lib/review'

type Props = { review: GameReview; ply: number; onSelect: (ply: number) => void }

/** White's winning chances across the game. Click anywhere to jump to that move. */
export function EvalGraph({ review, ply, onSelect }: Props) {
  const n = review.positions.length - 1
  const W = 600
  const H = 72
  const x = (i: number) => (n === 0 ? 0 : (i / n) * W)
  const y = (win: number) => H - (win / 100) * H
  const pts = review.positions.map((p, i) => `${x(i).toFixed(1)},${y(p.win).toFixed(1)}`)
  const area = `M0,${H} L${pts.join(' L')} L${W},${H} Z`

  const click = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    onSelect(Math.round(((e.clientX - r.left) / r.width) * n))
  }

  return (
    <div className="evalgraph-wrap">
      <svg className="evalgraph" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" onClick={click} role="img" aria-label="Evaluation over the game">
        <rect width={W} height={H} fill="var(--eval-black)" />
        <path d={area} fill="var(--eval-white)" />
        <line x1={0} x2={W} y1={H / 2} y2={H / 2} stroke="var(--faint)" strokeWidth={1} strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
        <line x1={x(ply)} x2={x(ply)} y1={0} y2={H} stroke="var(--brass)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </svg>
      {/* Error marks sit in HTML so they stay round when the graph stretches. */}
      {review.moves.map((m, i) =>
        ERROR_CLASSES.includes(m.cls) || m.cls === 'brilliant' ? (
          <span
            key={i}
            className="evalgraph-dot"
            style={{ left: `${(x(i + 1) / W) * 100}%`, top: `${(y(review.positions[i + 1].win) / H) * 100}%`, background: CLASS_INFO[m.cls].color }}
          />
        ) : null,
      )}
    </div>
  )
}
