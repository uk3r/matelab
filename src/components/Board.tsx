import { useMemo, useState, type ReactNode } from 'react'
import { Chess, type Square } from 'chess.js'
import { Chessboard, defaultArrowOptions, type ChessboardOptions, type PieceRenderObject } from 'react-chessboard'
import { ANIMATION_MS, useBoardSettings } from '../lib/boardSettings'

// Piece images per set (public/pieces/<set>/wK.svg …; licenses in public/pieces/CREDITS.md).
const KEYS = ['wP', 'wN', 'wB', 'wR', 'wQ', 'wK', 'bP', 'bN', 'bB', 'bR', 'bQ', 'bK']
const pieceCache = new Map<string, PieceRenderObject>()
function piecesFor(set: string) {
  let p = pieceCache.get(set)
  if (!p) {
    p = Object.fromEntries(KEYS.map((k) => [k, () => <img src={`/pieces/${set}/${k}.svg`} alt="" draggable={false} style={{ width: '100%', height: '100%', display: 'block' }} />]))
    pieceCache.set(set, p)
  }
  return p
}
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']

const notation = { fontFamily: 'var(--mono)', fontSize: '10px', fontWeight: 500 }

// Drawn arrows appear only when the right-click is released (no preview while dragging).
const arrowOptions = { ...defaultArrowOptions, activeOpacity: 0 }

/**
 * The app's chessboard: walnut squares from the theme tokens, shared piece set and notation style.
 * When the page passes a FEN `position` and `onPieceDrop`, pieces can also be moved by clicking:
 * the selected piece's square is tinted, legal moves get a dot and captures a ring.
 */
export function Board(props: { options: ChessboardOptions }) {
  const o = props.options
  const settings = useBoardSettings()
  const fen = typeof o.position === 'string' ? o.position : null
  const movable = !!fen && !!o.onPieceDrop && o.allowDragging !== false

  // The selection belongs to one position: it clears itself as soon as the position changes.
  const [sel, setSel] = useState<{ square: string; fen: string } | null>(null)
  const [drag, setDrag] = useState<{ square: string; fen: string } | null>(null)
  const from = movable ? ((sel?.fen === fen && sel.square) || (drag?.fen === fen && drag.square) || null) : null

  // Right-click highlights: toggled per square, cleared by any left-click or when the position changes.
  const [marks, setMarks] = useState<{ fen: string; squares: Set<string> }>({ fen: '', squares: new Set() })
  const marked = marks.fen === fen ? marks.squares : null
  const toggleMark = (sq: string) => {
    const next = new Set(marked ?? [])
    if (next.has(sq)) next.delete(sq); else next.add(sq)
    setMarks({ fen: fen!, squares: next })
  }
  const clearMarks = () => { if (marked?.size) setMarks({ fen: '', squares: new Set() }) }

  const chess = useMemo(() => {
    if (!fen) return null
    try { return new Chess(fen) } catch { return null }
  }, [fen])
  const targets = useMemo(() => {
    const m = new Map<string, 'move' | 'capture'>()
    if (!chess || !from) return m
    for (const mv of chess.moves({ square: from as Square, verbose: true })) m.set(mv.to, mv.captured ? 'capture' : 'move')
    return m
  }, [chess, from])
  const hasMoves = (sq: string) => !!chess && chess.moves({ square: sq as Square }).length > 0

  const move = (to: string) => {
    if (!from || !o.onPieceDrop || !chess) return false
    const p = chess.get(from as Square)
    setSel(null)
    setDrag(null)
    return o.onPieceDrop({
      piece: { isSparePiece: false, position: from, pieceType: p ? `${p.color}${p.type.toUpperCase()}` : '' },
      sourceSquare: from,
      targetSquare: to,
    })
  }
  const select = (sq: string) => setSel(sel?.square === sq && sel.fen === fen ? null : hasMoves(sq) ? { square: sq, fen: fen! } : null)

  const pageRenderer = o.squareRenderer
  const squareRenderer = ({ piece, square, children }: { piece: { pieceType: string } | null; square: string; children?: ReactNode }) => {
    const inner = pageRenderer
      ? pageRenderer({ piece, square, children })
      : <div style={{ position: 'relative', width: '100%', height: '100%', ...o.squareStyles?.[square] }}>{children}</div>
    const hint = targets.get(square)
    return (
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
        {square === from && <span className="sq-selected" aria-hidden="true" />}
        {inner}
        {marked?.has(square) && <span className="sq-marked" aria-hidden="true" />}
        {hint && settings.moveDots && <span className={`move-hint ${hint}`} aria-hidden="true" />}
      </div>
    )
  }

  const board = (
    <Chessboard
      options={{
        pieces: piecesFor(settings.pieces),
        showNotation: settings.coords === 'inside',
        darkSquareStyle: { backgroundColor: 'var(--sq-dark)' },
        lightSquareStyle: { backgroundColor: 'var(--sq-light)' },
        darkSquareNotationStyle: { ...notation, color: 'var(--sq-light)' },
        lightSquareNotationStyle: { ...notation, color: 'var(--sq-dark)' },
        animationDurationInMs: ANIMATION_MS[settings.animation],
        boardStyle: { borderRadius: '2px', overflow: 'hidden' },
        // The piece leaves its square on press, follows the pointer at its normal size, no ghost left behind.
        dragActivationDistance: 0,
        draggingPieceStyle: { transform: 'none' },
        draggingPieceGhostStyle: { opacity: 0 },
        arrowOptions,
        ...o,
        ...(movable && {
          squareRenderer,
          // Only the side to move can be picked up; clicking an enemy piece then lands on onSquareClick.
          canDragPiece: ({ piece }) => !!chess && piece.pieceType[0] === chess.turn(),
          onPieceDrag: ({ square }) => {
            clearMarks()
            if (square) setDrag({ square, fen: fen! })
          },
          // The board skips this when the right-press ended an arrow drag, so only true right-clicks mark.
          onSquareRightClick: ({ square }) => toggleMark(square),
          onPieceDragCancel: () => setDrag(null),
          onPieceDrop: (args) => {
            const source = args.sourceSquare
            setDrag(null)
            // Dropped back where it started: that's a click, so select (or deselect) the piece.
            if (!args.targetSquare || args.targetSquare === source) {
              select(source)
              return false
            }
            setSel(null)
            return o.onPieceDrop!(args)
          },
          onSquareClick: ({ square }) => {
            clearMarks()
            if (from && targets.has(square)) move(square)
            else select(square)
          },
        }),
      }}
    />
  )
  if (settings.coords !== 'outside' || o.showNotation === false) return board

  // Coordinates outside the board: files along the bottom, ranks down the left side.
  const flipped = o.boardOrientation === 'black'
  const files = flipped ? [...FILES].reverse() : FILES
  const ranks = flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1]
  return (
    <div className="board-outside">
      <div className="coords-ranks" aria-hidden="true">{ranks.map((r) => <span key={r}>{r}</span>)}</div>
      {board}
      <div className="coords-files" aria-hidden="true">{files.map((f) => <span key={f}>{f}</span>)}</div>
    </div>
  )
}
