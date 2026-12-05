import { Chess } from 'chess.js'
import { analyzeMany, type EngineLine, type Score } from './engine'
import { fenAt, moveToUci, uciLineToSan, type GameData } from './game'

export type Classification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'forced'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'missedWin'
  | 'blunder'

/** Colors are theme tokens (--cls-* in index.css). `icon` marks are drawn by ClassMark. */
export const CLASS_INFO: Record<Classification, { label: string; color: string; symbol: string; icon?: 'thumbs' | 'check' | 'book' }> = {
  brilliant: { label: 'Brilliant', color: 'var(--cls-brilliant)', symbol: '!!' },
  great: { label: 'Great', color: 'var(--cls-great)', symbol: '!' },
  best: { label: 'Best', color: 'var(--cls-best)', symbol: '★' },
  excellent: { label: 'Excellent', color: 'var(--cls-excellent)', symbol: '', icon: 'thumbs' },
  good: { label: 'Good', color: 'var(--cls-good)', symbol: '', icon: 'check' },
  book: { label: 'Book', color: 'var(--cls-book)', symbol: '', icon: 'book' },
  forced: { label: 'Forced', color: 'var(--cls-forced)', symbol: '□' },
  inaccuracy: { label: 'Inaccuracy', color: 'var(--cls-inaccuracy)', symbol: '?!' },
  mistake: { label: 'Mistake', color: 'var(--cls-mistake)', symbol: '?' },
  miss: { label: 'Miss', color: 'var(--cls-miss)', symbol: '×' },
  missedWin: { label: 'Missed win', color: 'var(--cls-missed-win)', symbol: '−' },
  blunder: { label: 'Blunder', color: 'var(--cls-blunder)', symbol: '??' },
}

export const CLASS_ORDER: Classification[] = [
  'brilliant', 'great', 'best', 'excellent', 'good', 'book', 'forced',
  'inaccuracy', 'mistake', 'miss', 'missedWin', 'blunder',
]

/** Classes that count as errors (tinted square, scoresheet rule, graph dot, lessons). */
export const ERROR_CLASSES: Classification[] = ['mistake', 'miss', 'missedWin', 'blunder']

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

let bookPromise: Promise<Record<string, string | 1>> | null = null
export function loadBook() {
  bookPromise ??= fetch('/openings.json').then((r) => r.json()).catch(() => ({}))
  return bookPromise
}
export const bookKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ')

/** The moved piece is left where the opponent can win it: a real sacrifice, not a trade. */
function isSacrifice(fenBefore: string, uci: string): boolean {
  const c = new Chess(fenBefore)
  const piece = c.get(uci.slice(0, 2) as never)
  if (!piece || VALUE[piece.type] < 3) return false
  const captured = c.get(uci.slice(2, 4) as never)
  let mv
  try { mv = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? 'q' }) } catch { return false }
  if ((captured ? VALUE[captured.type] : 0) >= VALUE[piece.type]) return false
  const them = c.turn()
  const attackers = c.attackers(mv.to, them)
  if (!attackers.length) return false
  const defended = c.attackers(mv.to, piece.color).length > 0
  const cheapest = Math.min(...attackers.map((sq) => VALUE[c.get(sq)!.type] || 100))
  return !defended || cheapest < VALUE[piece.type]
}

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
  opening?: string // "ECO Name" of the last named book position reached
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
  const [raw, book] = await Promise.all([
    analyzeMany(toAnalyze, { depth, multiPv: 2 }, (d) => onProgress(d, toAnalyze.length), signal),
    loadBook(),
  ])
  if (signal.cancelled) return null
  let inBook = true
  let opening: string | undefined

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

    // A "missed win": a forced mate or a decisive shot was there and the move let it go.
    const mateWasOn = pos.score.mate !== undefined && pos.score.mate !== 0 && (pos.score.mate > 0) === (mover === 'w')
    if ((mateWasOn && after < 90) || (before >= 90 && after < 70 && drop >= 20)) cls = 'missedWin'

    // "Brilliant": a sound sacrifice (best or nearly best) when the game wasn't already won.
    if ((isBest || drop < 2) && before < 90 && after >= 45 && isSacrifice(fens[i], moveToUci(mv))) cls = 'brilliant'

    // "Forced" (only legal move) and "Book" (still in known theory) override the rest.
    if (new Chess(fens[i]).moves().length === 1) cls = 'forced'
    const entry = inBook ? book[bookKey(fens[i + 1])] : undefined
    if (entry) {
      cls = 'book'
      if (typeof entry === 'string') opening = entry
    } else inBook = false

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
    opening,
  }
}
