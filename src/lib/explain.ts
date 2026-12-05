// Plain-language explanations for puzzle moves: why a correct move works, why a wrong one fails.
import { Chess, type Color, type Move, type PieceSymbol } from 'chess.js'
import { NAME, VALUE, forkTargets, playLine } from './coach'
import type { EngineLine } from './engine'
import { winPercent } from './review'

const side = (c: Color) => (c === 'w' ? 'White' : 'Black')
const list = (ps: PieceSymbol[]) => {
  const names = [...new Set(ps)].sort((a, b) => (VALUE[b] || 99) - (VALUE[a] || 99)).map((p) => (p === 'k' ? 'king' : NAME[p]))
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]
}
/** "…Qxg2" for Black's moves, "Qxg2" for White's. */
const shown = (m: { color: Color; san: string }) => (m.color === 'b' ? `…${m.san}` : m.san)

function play(fen: string, uci: string): { chess: Chess; move: Move } | null {
  const chess = new Chess(fen)
  try {
    return { chess, move: chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? 'q' }) }
  } catch {
    return null
  }
}

/**
 * What the mover nets over a whole line, counting the obvious recapture after a line that
 * ends on a capture (puzzle solutions stop before it). Returns pieces won minus pieces lost.
 */
function netLine(fen: string, line: string[], pov: Color): { gain: number; won: PieceSymbol[] } {
  const chess = new Chess(fen)
  const won: PieceSymbol[] = []
  const lost: PieceSymbol[] = []
  let last: Move | null = null
  for (const u of line) {
    try { last = chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] ?? 'q' }) } catch { break }
    if (last.captured) (last.color === pov ? won : lost).push(last.captured)
  }
  // The line ends with our capture: if they can take back on that square, assume they do.
  if (last?.color === pov && last.captured && !chess.isGameOver() && chess.attackers(last.to, chess.turn()).length) lost.push(last.piece)
  const remaining = [...won] // pieces won that weren't paid back with the same kind of piece
  for (const p of lost) {
    const i = remaining.indexOf(p)
    if (i >= 0) remaining.splice(i, 1)
  }
  const value = (ps: PieceSymbol[]) => ps.reduce((a, p) => a + VALUE[p], 0)
  return { gain: value(won) - value(lost), won: remaining }
}

/** Mate in how many of the mover's moves, if the line ends in checkmate. */
function mateLength(fen: string, line: string[]): number | null {
  const chess = new Chess(fen)
  for (let i = 0; i < line.length; i++) {
    try { chess.move({ from: line[i].slice(0, 2), to: line[i].slice(2, 4), promotion: line[i][4] ?? 'q' }) } catch { return null }
    if (chess.isCheckmate()) return Math.floor(i / 2) + 1
  }
  return null
}

/**
 * Why a correct move works. `line` is the rest of the solution starting with this move
 * (the mover's moves and the forced replies), from `fen`.
 */
export function explainCorrect(fen: string, line: string[]): string {
  const r = play(fen, line[0])
  if (!r) return ''
  const { chess, move } = r
  const san = move.san
  if (chess.isCheckmate()) return `${san} is checkmate.`

  const mate = mateLength(fen, line)
  const forks = forkTargets(fen, line[0])
  const reply = line[1] ? play(chess.fen(), line[1])?.move : undefined

  if (move.promotion) return `${san} promotes to a ${NAME[move.promotion]}${mate ? ', and mate follows' : ''}.`
  if (mate && mate <= 4) {
    if (reply?.captured && reply.to === move.to) return `${san} gives up the ${NAME[move.piece]} to force mate: after ${shown(reply)} it's mate in ${mate - 1}.`
    if (chess.inCheck()) return `${san} starts a forced mate in ${mate}: every reply runs out of squares.`
    return `${san} sets up a forced mate in ${mate}. Nothing ${side(chess.turn())} does can stop it.`
  }
  if (forks.length >= 2) return `${san} attacks the ${list(forks)} at once. Only one can be saved.`
  const net = netLine(fen, line, move.color)
  const prize = net.won.length ? NAME[net.won.slice().sort((a, b) => VALUE[b] - VALUE[a])[0]] : null
  const recaptured = !!reply?.captured && reply.to === move.to
  if (move.captured && net.gain >= 2 && prize) {
    return recaptured
      ? `${san} starts a sequence that wins their ${prize}: after ${shown(reply!)}, the follow-up comes out ahead.`
      : `${san} wins their ${prize}, which isn't properly defended.`
  }
  if (recaptured && (!move.captured || VALUE[move.captured] < VALUE[move.piece]) && net.gain > 0) {
    return `${san} is a sacrifice: after ${shown(reply!)}, the follow-up wins back more than the ${NAME[move.piece]}.`
  }
  if (move.captured && Math.abs(net.gain) <= 1) {
    let ahead = 0
    for (const row of chess.board()) for (const p of row) if (p) ahead += (p.color === move.color ? 1 : -1) * VALUE[p.type]
    if (ahead >= 2) return `${san} trades off the ${NAME[move.captured]}. With fewer pieces left, your extra material decides the game.`
  }
  if (chess.inCheck() && reply) return `${san} gives check, forcing ${shown(reply)}${net.gain >= 2 && prize ? `, and their ${prize} falls next` : ''}.`
  if (net.gain >= 2 && prize) return `${san} sets up a win of material: their ${prize} falls in the next moves.`
  return `${san} is the only move that keeps the advantage. Every alternative lets ${side(chess.turn())} off the hook.`
}

/**
 * Why a wrong move fails, from a quick engine look at the position after it (`lines` are the
 * engine's answer for `fenAfter`, White's point of view). Never names the correct move.
 */
export function explainWrong(fenBefore: string, uci: string, lines: EngineLine[] | null): string {
  const r = play(fenBefore, uci)
  if (!r) return ''
  const mover = r.move.color
  const san = r.move.san
  const top = lines?.[0]
  if (!top?.pv.length) return `${san} doesn't do enough here. Look for something more forcing.`
  const reply = play(r.chess.fen(), top.pv[0])?.move
  const replyText = reply ? shown(reply) : ''
  const moverWin = mover === 'w' ? winPercent(top) : 100 - winPercent(top)

  if (top.mate !== undefined && (top.mate > 0) !== (mover === 'w')) {
    return Math.abs(top.mate) === 1
      ? `${san} allows mate: ${replyText}.`
      : `${san} walks into a forced mate, starting with ${replyText}.`
  }
  const outcome = playLine(r.chess.fen(), top.pv, mover)
  if (outcome.gain <= -2 && outcome.lost.length) {
    const lost = outcome.lost.slice().sort((a, b) => VALUE[b] - VALUE[a])[0]
    return outcome.lostAt === 0
      ? `${san} drops the ${NAME[lost]}: ${replyText} takes it.`
      : `${san} drops the ${NAME[lost]}. After ${replyText}, it's lost within a few moves.`
  }
  if (r.move.captured && outcome.gain < 0) return `${san} grabs material, but ${replyText} wins more back.`
  if (moverWin >= 65) return `${san} is playable, but there's something much stronger here. Look for a forcing move: a check, a capture or a threat.`
  return `${san} lets the advantage slip. After ${replyText}, ${side(mover === 'w' ? 'b' : 'w')} is fine.`
}
