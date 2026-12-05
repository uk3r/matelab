import { useEffect, useRef } from 'react'
import type { Move } from 'chess.js'
import { CLASS_INFO, type GameReview } from '../lib/review'

type Props = {
  moves: Move[]
  ply: number
  review: GameReview | null
  onSelect: (ply: number) => void
  dimmed: boolean
}

export function MoveList({ moves, ply, review, onSelect, dimmed }: Props) {
  const activeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' })
  }, [ply])

  if (!moves.length) return <p className="muted small">No moves yet. Drag a piece to start analyzing.</p>

  // Group into rows of [white, black]; a game starting with black gets an empty first cell.
  const offset = moves[0].color === 'b' ? 1 : 0
  const firstNumber = Number(moves[0].before.split(' ')[5])
  const rows: (number | null)[][] = []
  for (let i = -offset; i < moves.length; i += 2) rows.push([i < 0 ? null : i, i + 1 < moves.length ? i + 1 : null])

  const cell = (i: number | null) => {
    if (i === null) return <span className="move-cell" />
    const r = review?.moves[i]
    const info = r ? CLASS_INFO[r.cls] : null
    const active = !dimmed && ply === i + 1
    return (
      <button
        ref={active ? activeRef : undefined}
        className={`move-cell ${active ? 'active' : ''}`}
        onClick={() => onSelect(i + 1)}
      >
        {moves[i].san}
        {info && r && r.cls !== 'good' && r.cls !== 'excellent' && (
          <span className="move-badge" style={{ color: info.color }} title={info.label}>
            {info.symbol}
          </span>
        )}
      </button>
    )
  }

  return (
    <div className="movelist">
      {rows.map((row, r) => (
        <div className="move-row" key={r}>
          <span className="move-num">{firstNumber + r}.</span>
          {cell(row[0])}
          {cell(row[1])}
        </div>
      ))}
    </div>
  )
}
