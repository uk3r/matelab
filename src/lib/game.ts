import { Chess, type Move } from 'chess.js'

export type GameData = {
  headers: Record<string, string>
  startFen: string
  moves: Move[] // verbose moves, each with .before and .after FEN
}

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

export function parsePgn(pgn: string): GameData {
  const chess = new Chess()
  chess.loadPgn(pgn.trim(), { strict: false })
  const headers = chess.getHeaders()
  const moves = chess.history({ verbose: true })
  const startFen = moves.length ? moves[0].before : chess.fen()
  return { headers, startFen, moves }
}

/** FEN of the position after `ply` half-moves (0 = start). */
export function fenAt(game: GameData, ply: number) {
  return ply === 0 ? game.startFen : game.moves[ply - 1].after
}

/** Convert a list of UCI moves from a FEN into SAN, stopping at the first illegal move. */
export function uciLineToSan(fen: string, uci: string[], max = 12): string[] {
  const chess = new Chess(fen)
  const out: string[] = []
  for (const u of uci.slice(0, max)) {
    try {
      const m = chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })
      out.push(m.san)
    } catch {
      break
    }
  }
  return out
}

export function moveToUci(m: Move) {
  return m.from + m.to + (m.promotion ?? '')
}

/** Move number label for a FEN, e.g. "12." for white or "12..." for black. */
export function moveNumberLabel(fen: string) {
  const [, side, , , , full] = fen.split(' ')
  return side === 'w' ? `${full}.` : `${full}...`
}
