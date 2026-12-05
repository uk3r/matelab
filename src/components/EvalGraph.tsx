import { CLASS_INFO, type GameReview } from '../lib/review'

type Props = { review: GameReview; ply: number; onSelect: (ply: number) => void }

/** White's winning chances across the game. Click anywhere to jump to that move. */
export function EvalGraph({ review, ply, onSelect }: Props) {
  const n = review.positions.length - 1
  const W = 600
  const H = 90
  const x = (i: number) => (n === 0 ? 0 : (i / n) * W)
  const y = (win: number) => H - (win / 100) * H
  const pts = review.positions.map((p, i) => `${x(i).toFixed(1)},${y(p.win).toFixed(1)}`)
  const area = `M0,${H} L${pts.join(' L')} L${W},${H} Z`

  const click = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    onSelect(Math.round(((e.clientX - r.left) / r.width) * n))
  }

  return (
    <svg className="evalgraph" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" onClick={click}>
      <rect width={W} height={H} className="evalgraph-bg" />
      <path d={area} className="evalgraph-area" />
      <line x1={0} x2={W} y1={H / 2} y2={H / 2} className="evalgraph-mid" />
      <line x1={x(ply)} x2={x(ply)} y1={0} y2={H} className="evalgraph-cursor" />
      {review.moves.map((m, i) =>
        m.cls === 'blunder' || m.cls === 'mistake' || m.cls === 'miss' || m.cls === 'great' ? (
          <circle
            key={i}
            cx={x(i + 1)}
            cy={y(review.positions[i + 1].win)}
            r={3.5}
            fill={CLASS_INFO[m.cls].color}
            vectorEffect="non-scaling-stroke"
          />
        ) : null,
      )}
    </svg>
  )
}
