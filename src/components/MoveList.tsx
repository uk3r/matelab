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

const MARKED = new Set(['great', 'inaccuracy', 'mistake', 'miss', 'blunder'])
const ERRORS = new Set(['mistake', 'miss', 'blunder'])

/** The game as a tournament scoresheet: numbered rows, White and Black columns, errors in the margin. */
export function MoveList({ moves, ply, review, onSelect, dimmed }: Props) {
  const activeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' })
  }, [ply])

  if (!moves.length) return <p className="muted small">No moves yet. Drag a piece to analyze.</p>

  const offset = moves[0].color === 'b' ? 1 : 0
  const firstNumber = Number(moves[0].before.split(' ')[5])
  const rows: (number | null)[][] = []
  for (let i = -offset; i < moves.length; i += 2) rows.push([i < 0 ? null : i, i + 1 < moves.length ? i + 1 : null])

  const cell = (i: number | null) => {
    if (i === null) return <td className="ss-cell" />
    const r = review?.moves[i]
    const active = !dimmed && ply === i + 1
    const mark = r && MARKED.has(r.cls) ? CLASS_INFO[r.cls] : null
    return (
      <td className="ss-cell">
        <button ref={active ? activeRef : undefined} className={`ss-move ${active ? 'on' : ''}`} onClick={() => onSelect(i + 1)}>
          {moves[i].san}
          {mark && (
            <span className="ss-mark" style={{ color: mark.color }} title={mark.label}>
              {mark.symbol}
            </span>
          )}
        </button>
      </td>
    )
  }

  return (
    <div className="scoresheet">
      <table>
        <thead>
          <tr>
            <th className="ss-no">No.</th>
            <th>White</th>
            <th>Black</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => {
            const err = row.find((i) => i !== null && review && ERRORS.has(review.moves[i!].cls))
            const errColor = err !== undefined && err !== null && review ? CLASS_INFO[review.moves[err].cls].color : undefined
            const current = row.some((i) => i !== null && !dimmed && ply === i + 1)
            return (
              <tr key={r} className={current ? 'current' : ''} style={errColor ? { boxShadow: `inset 3px 0 0 ${errColor}` } : undefined}>
                <td className="ss-no">{firstNumber + r}</td>
                {cell(row[0])}
                {cell(row[1])}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
