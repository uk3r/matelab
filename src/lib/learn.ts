// Learn mode for openings: plain-language move ideas, Stockfish-found traps, and which lines you've learned.
import { Chess, type Color, type Move, type Square } from 'chess.js'
import { NAME, VALUE } from './coach'
import type { Engine, EngineLine } from './engine'
import { explainWrong } from './explain'
import { moveToUci } from './game'
import { formatScore, winPercent } from './review'
import type { TrieNode } from './openings'
import type { PracticeData } from './practice'

const side = (c: Color) => (c === 'w' ? 'White' : 'Black')
const CENTER: Square[] = ['d4', 'e4', 'd5', 'e5']
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
const sq = (f: number, r: number) => (f >= 0 && f < 8 && r >= 0 && r < 8 ? (`${'abcdefgh'[f]}${r + 1}` as Square) : null)
const and = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0])

/** The move's UCI from a position, or null if it isn't legal there. */
export function sanToUci(fen: string, san: string): string | null {
  try { return moveToUci(new Chess(fen).move(san)) } catch { return null }
}

/** Squares the piece on `from` attacks in this position (whoever is to move). */
function attacksFrom(c: Chess, from: Square, color: Color): Square[] {
  const out: Square[] = []
  for (let f = 0; f < 8; f++) for (let r = 0; r < 8; r++) {
    const s = sq(f, r)!
    if (c.attackers(s, color).includes(from)) out.push(s)
  }
  return out
}

/** A line piece on `from` pinning an enemy piece to something more valuable behind it. */
function pinFrom(c: Chess, from: Square, color: Color): string | null {
  const p = c.get(from)
  if (!p || !'brq'.includes(p.type)) return null
  const f0 = from.charCodeAt(0) - 97, r0 = Number(from[1]) - 1
  for (const [df, dr] of DIRS) {
    const diag = df !== 0 && dr !== 0
    if ((diag && p.type === 'r') || (!diag && p.type === 'b')) continue
    const hit: { type: string; color: Color }[] = []
    for (let k = 1; k < 8 && hit.length < 2; k++) {
      const s = sq(f0 + df * k, r0 + dr * k)
      if (!s) break
      const q = c.get(s)
      if (q) hit.push(q)
    }
    const [a, b] = hit
    // A real pin: to the king, or a piece (not a pawn) to the queen.
    if (a && b && a.color !== color && b.color !== color && a.type !== 'k' && (b.type === 'k' || (b.type === 'q' && a.type !== 'p'))) {
      return `pins the ${NAME[a.type as 'n']} to the ${NAME[b.type as 'k']}`
    }
  }
  return null
}

/**
 * One or two sentences on what an opening move is for: development, the center, castling,
 * captures, gambits, pins and threats. `prev` is the move before it (to spot recaptures).
 */
export function explainOpeningMove(fenBefore: string, san: string, prev?: Move): string {
  const c = new Chess(fenBefore)
  let m: Move
  try { m = c.move(san) } catch { return '' }
  const me = m.color, them: Color = me === 'w' ? 'b' : 'w'
  const rank = Number(m.to[1]), home = me === 'w' ? 1 : 8
  let main: string
  const extra: string[] = []
  const wasAttacked = new Chess(fenBefore).attackers(m.from, them).length > 0

  if (m.isKingsideCastle()) return `${san}: ${side(me)} castles kingside, tucking the king away and bringing the rook toward the center.`
  if (m.isQueensideCastle()) return `${san}: ${side(me)} castles queenside, moving the king to safety and putting the rook straight onto the d-file.`

  if (m.captured) {
    if (prev?.captured && prev.to === m.to) main = `recaptures on ${m.to}`
    else if (m.captured === 'p' && prev?.piece === 'p' && prev.to === m.to) main = `accepts the pawn, grabbing material in return for time`
    else main = `takes the ${NAME[m.captured]} on ${m.to}`
  } else if (m.piece === 'p') {
    const file = m.to[0]
    const fianchetto = (file === 'g' || file === 'b') && Math.abs(rank - home) === 2
    const bishopHome = c.get(`${file === 'g' ? 'f' : 'c'}${home}` as Square)
    if (CENTER.includes(m.to)) main = c.attackers(m.to, them).length ? `challenges the center` : `stakes a claim in the center`
    else if (fianchetto && bishopHome?.type === 'b' && bishopHome.color === me) main = `makes room to fianchetto the bishop on ${file}${home === 1 ? 2 : 7}`
    else if ('cf'.includes(file)) main = `fights for the center from the side`
    else if ('ah'.includes(file) && Math.abs(rank - home) === 2) {
      const guard = sq(file === 'a' ? 1 : 6, rank - 1 + (me === 'w' ? 1 : -1))
      main = `keeps enemy pieces off ${guard}`
    } else main = `builds a solid pawn chain`
    // Did it open a diagonal for a bishop or the queen?
    const opened = ['b', 'q'].find((t) => {
      const turnFix = (f: string) => f.replace(/ [wb] /, ` ${me} `).replace(/ [a-h][36] /, ' - ')
      try {
        const before = new Chess(turnFix(fenBefore)).moves({ verbose: true }).filter((x) => x.piece === t).length
        const after = new Chess(turnFix(c.fen())).moves({ verbose: true }).filter((x) => x.piece === t).length
        return after > before + 1
      } catch { return false }
    })
    if (opened && !main.includes('fianchetto')) extra.push(`opens a diagonal for the ${opened === 'b' ? 'bishop' : 'queen'}`)
  } else if ((m.piece === 'n' || m.piece === 'b') && Number(m.from[1]) === home) {
    main = `develops the ${NAME[m.piece]}`
  } else if (wasAttacked && m.piece !== 'k') main = `steps the ${NAME[m.piece]} out of the attack`
  else if (m.piece === 'q') main = `brings the queen out`
  else if (m.piece === 'r') main = `puts the rook on the ${m.to[0]}-file`
  else if (m.piece === 'k') main = `moves the king`
  else main = `moves the ${NAME[m.piece]} to ${m.to}`

  // What the moved piece does from its new square.
  if (c.inCheck()) extra.push('gives check')
  const pin = pinFrom(c, m.to, me)
  if (pin) extra.push(pin)
  else {
    const targets = attacksFrom(c, m.to, me)
      .map((s) => ({ s, p: c.get(s) }))
      .filter(({ p, s }) => p && p.color === them && p.type !== 'k' && (VALUE[p.type] > VALUE[m.piece] || !c.attackers(s, them).length))
    if (targets.length && m.piece !== 'p') extra.push(`attacks the ${and(targets.map(({ p, s }) => `${NAME[p!.type]} on ${s}`))}`)
    else if (targets.length) {
      extra.push(`attacks the ${NAME[targets[0].p!.type]} on ${targets[0].s}`)
      if (main === 'builds a solid pawn chain') main = 'gains space'
    } else if (m.piece !== 'p') {
      // Pressure on a defended piece of the same value (Bb5 against a knight on c6).
      const press = attacksFrom(c, m.to, me).map((s) => ({ s, p: c.get(s) })).find(({ p }) => p && p.color === them && p.type !== 'p' && p.type !== 'k')
      if (press) extra.push(`puts pressure on the ${NAME[press.p!.type]} on ${press.s}`)
    }
  }
  if ((m.piece === 'n' || m.piece === 'b') && !m.captured) {
    const eyes = attacksFrom(c, m.to, me).filter((s) => CENTER.includes(s))
    if (eyes.length && !pin) extra.push(`eyes the ${and(eyes)} square${eyes.length > 1 ? 's' : ''}`)
  }
  // Clears the last piece between the king and the rook on the kingside.
  const between = me === 'w' ? ['f1', 'g1'] : ['f8', 'g8']
  if (between.includes(m.from) && between.every((s) => !c.get(s as Square)) && c.getCastlingRights(me).k) extra.push('clears the way to castle')
  // Left where it can be taken for free: a gambit (pawn) or an offer.
  if (!m.captured && c.attackers(m.to, them).length && !c.attackers(m.to, me).length) {
    extra.push(m.piece === 'p' ? 'offers the pawn as a gambit, trading it for quicker development' : `leaves the ${NAME[m.piece]} where it can be taken, on purpose`)
  }
  return `${san} ${main}.${extra.length ? ` It ${and(extra.slice(0, 2))}.` : ''}`
}

// ---- Traps ---------------------------------------------------------------------------
export type Trap = { uci: string; san: string; punishUci: string; punishSan: string; text: string; swing: number }

/** Moves a club player might reach for: captures, checks, castling, development, central pawns. */
function naturalMoves(fen: string): Move[] {
  const c = new Chess(fen)
  const home = c.turn() === 'w' ? '1' : '8'
  return c.moves({ verbose: true })
    .filter((m) => m.captured || m.san.includes('+') || m.isKingsideCastle() || m.isQueensideCastle()
      || ((m.piece === 'n' || m.piece === 'b') && m.from[1] === home)
      || (m.piece === 'p' && 'cdef'.includes(m.from[0])))
    // A quiet move that simply puts the piece where it can be taken isn't a trap anyone falls into.
    .filter((m) => {
      if (m.captured || m.piece === 'p' || m.piece === 'k') return true
      const after = new Chess(m.after)
      const them = after.turn()
      const attackers = after.attackers(m.to, them)
      if (!attackers.length) return true
      const cheaper = attackers.some((s) => VALUE[after.get(s)!.type] < VALUE[m.piece])
      return !cheaper && after.attackers(m.to, m.color).length > 0
    })
    .sort((a, b) => Number(!!b.captured) - Number(!!a.captured))
}

const winFor = (l: EngineLine, c: Color) => (c === 'w' ? winPercent(l) : 100 - winPercent(l))

/**
 * Natural-looking moves outside the book that lose a lot here (at least 15 points of winning
 * chances worse than the book move), with Stockfish's punishment. `book` = the book moves (UCI).
 */
export async function findTraps(engine: Engine, fen: string, book: string[], depth = 12): Promise<Trap[] | null> {
  const cands = naturalMoves(fen).filter((m) => !book.includes(moveToUci(m))).slice(0, 10)
  if (!cands.length || !book.length) return []
  const moves = [...book, ...cands.map(moveToUci)]
  const lines = await engine.analyze(fen, { depth, multiPv: moves.length, moves })
  if (!lines) return null
  const mover = new Chess(fen).turn()
  const bookBest = Math.max(...lines.filter((l) => book.includes(l.pv[0])).map((l) => winFor(l, mover)))
  if (!Number.isFinite(bookBest)) return []
  return lines
    .filter((l) => l.pv.length > 1 && !book.includes(l.pv[0]) && bookBest - winFor(l, mover) >= 15)
    .map((l) => {
      const c = new Chess(fen)
      const san = c.move({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), promotion: l.pv[0][4] }).san
      const punish = c.move({ from: l.pv[1].slice(0, 2), to: l.pv[1].slice(2, 4), promotion: l.pv[1][4] })
      const punishSan = punish.san
      const score = formatScore(l, winPercent(l))
      const mated = l.mate !== undefined && (l.mate > 0) !== (mover === 'w')
      const text = mated
        ? explainWrong(fen, l.pv[0], [{ ...l, pv: l.pv.slice(1) }])
        : punish.captured
          ? `${san} leaves the ${NAME[punish.captured]} on ${punish.to} short of defenders: ${punishSan} wins it. Stockfish: ${score}.`
          : `${san} gives you the initiative: after ${punishSan}, Stockfish rates it ${score}.`
      return {
        uci: l.pv[0], san, punishUci: l.pv[1], punishSan, text,
        swing: Math.round(bookBest - winFor(l, mover)),
      }
    })
    .sort((a, b) => b.swing - a.swing)
    .slice(0, 4)
}

// ---- Progress ------------------------------------------------------------------------
const KEY = 'matelab.openingProgress'
export type Progress = { learned: Record<string, number>; practice?: PracticeData } // learned: "w:e4 c5 Nf3" → when
const lineKey = (s: Color, sans: string[]) => `${s}:${sans.join(' ')}`

export function loadProgress(): Progress {
  try { return { learned: {}, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return { learned: {} } }
}
export function markLearned(s: Color, sans: string[]): Progress {
  const p = loadProgress()
  p.learned[lineKey(s, sans)] = Date.now()
  localStorage.setItem(KEY, JSON.stringify(p))
  return p
}
export const isLearned = (p: Progress, s: Color, sans: string[]) => !!p.learned[lineKey(s, sans)]
export const learnedAny = (p: Progress, sans: string[]) => isLearned(p, 'w', sans) || isLearned(p, 'b', sans)

/** Every named position below (and including) a node, in tree order: the "all variations" queue. */
export function namedBelow(node: TrieNode, includeSelf = true): string[][] {
  const out: string[][] = includeSelf && node.lines.length ? [node.sans] : []
  for (const c of [...node.children.values()].sort((a, b) => b.size - a.size)) out.push(...namedBelow(c))
  return out
}
