import { Chess } from 'chess.js'
import { analyzeMany, type EngineLine, type Score } from './engine'
import { fenAt, moveToUci, uciLineToSan, type GameData } from './game'

export type Classification =
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder'

export const CLASS_INFO: Record<Classification, { label: string; color: string; symbol: string }> = {
  // Muted, ink-like colors that read on both the espresso and linen themes.
  great: { label: 'Great', color: '#5f86b8', symbol: '!' },
  best: { label: 'Best', color: '#7d9a55', symbol: '★' },
  excellent: { label: 'Excellent', color: '#8c9e62', symbol: '!?' },
  good: { label: 'Good', color: '#9a8f78', symbol: '·' },
  inaccuracy: { label: 'Inaccuracy', color: '#c39a3f', symbol: '?!' },
  mistake: { label: 'Mistake', color: '#cc7638', symbol: '?' },
  miss: { label: 'Miss', color: '#c25d48', symbol: '×' },
  blunder: { label: 'Blunder', color: '#c8402c', symbol: '??' },
}

export const CLASS_ORDER: Classification[] = [
  'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'miss', 'blunder',
]

export type PositionEval = {
  score: Score // White's point of view; { mate: 0 } means the game is over by checkmate
  win: number // White's winning chances, 0–100
  bestUci?: string
  pv: string[]
  secondWin?: number // winning chances after the second-best move (White POV)
}

export type MoveReview = {
  cls: Classification
  drop: number // winning chances lost by the mover, 0–100
  accuracy: number
  bestUci?: string
  bestSan?: string
}

export type PlayerSummary = { accuracy: number; counts: Record<Classification, number> }

export type GameReview = {
  positions: PositionEval[] // one per ply, index 0 = start position
  moves: MoveReview[] // one per move, index i = move from position i to i+1
  white: PlayerSummary
  black: PlayerSummary
  depth: number
}

/** Winning chances (0–100) for White from an engine score; the same curve Lichess uses. */
export function winPercent(s: Score): number {
  if (s.mate !== undefined) return s.mate > 0 ? 100 : s.mate < 0 ? 0 : 50
  const cp = Math.max(-1000, Math.min(1000, s.cp ?? 0))
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)
}

export function formatScore(s: Score, win?: number): string {
  if (s.mate === 0) return win !== undefined && win > 50 ? '1-0' : '0-1'
  if (s.mate !== undefined) return `${s.mate > 0 ? '' : '-'}M${Math.abs(s.mate)}`
  const v = (s.cp ?? 0) / 100
  return `${v > 0 ? '+' : ''}${v.toFixed(2)}`
}

function moveAccuracy(drop: number) {
  // Lichess's per-move accuracy formula.
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669 + 1))
}

function terminalEval(fen: string): PositionEval | null {
  const c = new Chess(fen)
  if (c.isCheckmate()) {
    const whiteMated = c.turn() === 'w'
    return { score: { mate: 0 }, win: whiteMated ? 0 : 100, pv: [] }
  }
  if (c.isDraw() || c.isStalemate()) return { score: { cp: 0 }, win: 50, pv: [] }
  return null
}

function toPositionEval(lines: EngineLine[] | null): PositionEval {
  const top = lines?.[0]
  if (!top) return { score: { cp: 0 }, win: 50, pv: [] }
  const second = lines?.[1]
  return {
    score: { cp: top.cp, mate: top.mate },
    win: winPercent(top),
    bestUci: top.pv[0],
    pv: top.pv,
    secondWin: second ? winPercent(second) : undefined,
  }
}

function summarize(moves: MoveReview[], movers: ('w' | 'b')[], color: 'w' | 'b'): PlayerSummary {
  const counts = Object.fromEntries(CLASS_ORDER.map((c) => [c, 0])) as Record<Classification, number>
  const accs: number[] = []
  moves.forEach((m, i) => {
    if (movers[i] !== color) return
    counts[m.cls]++
    accs.push(m.accuracy)
  })
  if (!accs.length) return { accuracy: 0, counts }
  const mean = accs.reduce((a, b) => a + b, 0) / accs.length
  const harmonic = accs.length / accs.reduce((a, b) => a + 1 / Math.max(b, 1), 0)
  return { accuracy: (mean + harmonic) / 2, counts }
}

export async function reviewGame(
  game: GameData,
  depth: number,
  onProgress: (done: number, total: number) => void,
  signal: { cancelled: boolean },
): Promise<GameReview | null> {
  const fens = Array.from({ length: game.moves.length + 1 }, (_, i) => fenAt(game, i))
  const terminal = fens.map(terminalEval)
  const toAnalyze = fens.map((f, i) => (terminal[i] ? null : f)).filter((f): f is string => !!f)
  const raw = await analyzeMany(toAnalyze, { depth, multiPv: 2 }, (d) => onProgress(d, toAnalyze.length), signal)
  if (signal.cancelled) return null

  let k = 0
  const positions: PositionEval[] = fens.map((_, i) => terminal[i] ?? toPositionEval(raw[k++]))

  const moves: MoveReview[] = []
  game.moves.forEach((mv, i) => {
    const mover = mv.color
    const pov = (w: number) => (mover === 'w' ? w : 100 - w)
    const before = pov(positions[i].win)
    const after = pov(positions[i + 1].win)
    const drop = Math.max(0, before - after)
    const pos = positions[i]
    const isBest = pos.bestUci === moveToUci(mv)

    let cls: Classification
    if (isBest) {
      const onlyMove = pos.secondWin !== undefined && before - pov(pos.secondWin) >= 15 && before < 97
      cls = onlyMove ? 'great' : 'best'
    } else if (drop < 2) cls = 'excellent'
    else if (drop < 5) cls = 'good'
    else if (drop < 10) cls = 'inaccuracy'
    else if (drop < 20) cls = 'mistake'
    else cls = 'blunder'

    // A "miss": the opponent just erred and this move let them off the hook without losing outright.
    const prev = moves[i - 1]
    if (prev && (prev.cls === 'mistake' || prev.cls === 'blunder') && drop >= 10 && after >= 40) cls = 'miss'

    moves.push({
      cls,
      drop,
      accuracy: moveAccuracy(drop),
      bestUci: pos.bestUci,
      bestSan: pos.bestUci ? uciLineToSan(fenAt(game, i), [pos.bestUci])[0] : undefined,
    })
  })

  const movers = game.moves.map((m) => m.color)
  return {
    positions,
    moves,
    white: summarize(moves, movers, 'w'),
    black: summarize(moves, movers, 'b'),
    depth,
  }
}
