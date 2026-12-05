// Rating-aware coaching: spots what went wrong in a move (motifs), then explains it
// in a way that fits the player's level. Pure rules, no AI service needed.
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { fenAt, moveToUci, uciLineToSan, type GameData } from './game'
import { ERROR_CLASSES, type GameReview, type MoveReview } from './review'
import type { Puzzle } from './puzzles'

// ---- Rating bands ----------------------------------------------------------

export type Band = 'beginner' | 'novice' | 'intermediate' | 'advanced' | 'expert'

export const BAND_INFO: Record<Band, { label: string; range: string; focus: string }> = {
  beginner: { label: 'Beginner', range: 'under 800', focus: 'keeping your pieces safe and spotting free material' },
  novice: { label: 'Novice', range: '800–1199', focus: 'blunder-checking every move and basic tactics' },
  intermediate: { label: 'Intermediate', range: '1200–1599', focus: 'tactics (forks, pins, skewers) and solid openings' },
  advanced: { label: 'Advanced', range: '1600–1999', focus: 'calculation, candidate moves and planning' },
  expert: { label: 'Expert', range: '2000+', focus: 'precision, deep calculation and converting small edges' },
}

export function bandFor(rating: number): Band {
  if (rating < 800) return 'beginner'
  if (rating < 1200) return 'novice'
  if (rating < 1600) return 'intermediate'
  if (rating < 2000) return 'advanced'
  return 'expert'
}

type Tier = 'low' | 'mid' | 'high'
const tierOf = (b: Band): Tier => (b === 'beginner' || b === 'novice' ? 'low' : b === 'intermediate' ? 'mid' : 'high')

// ---- Material helpers ------------------------------------------------------

export const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
export const NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }

function materialDiff(chess: Chess, pov: Color) {
  let d = 0
  for (const row of chess.board()) for (const p of row) if (p) d += (p.color === pov ? 1 : -1) * VALUE[p.type]
  return d
}

type LineOutcome = {
  gain: number
  captured: PieceSymbol[]
  lost: PieceSymbol[]
  sans: string[]
  lostAt: number // index in `sans` where pov lost its most valuable piece, or -1
}

/**
 * Play `uci` moves from `fen` until the position goes quiet (no capture or check just
 * made, not escaping check, no capture coming next), and report the material change for `pov`.
 */
export function playLine(fen: string, uci: string[], pov: Color, maxPlies = 10): LineOutcome {
  const chess = new Chess(fen)
  const start = materialDiff(chess, pov)
  const out: LineOutcome = { gain: 0, captured: [], lost: [], sans: [], lostAt: -1 }
  for (let i = 0; i < Math.min(maxPlies, uci.length); i++) {
    const wasInCheck = chess.inCheck()
    let m: Move
    try {
      m = chess.move({ from: uci[i].slice(0, 2), to: uci[i].slice(2, 4), promotion: uci[i][4] })
    } catch {
      break
    }
    out.sans.push(m.san)
    if (m.captured) {
      if (m.color === pov) out.captured.push(m.captured)
      else {
        if (out.lostAt < 0 || VALUE[m.captured] > Math.max(...out.lost.map((p) => VALUE[p]))) out.lostAt = i
        out.lost.push(m.captured)
      }
    }
    const next = uci[i + 1]
    const nextIsCapture = next ? !!chess.get(next.slice(2, 4) as Square) : false
    if (i >= 1 && !m.captured && !chess.inCheck() && !wasInCheck && !nextIsCapture) break
  }
  out.gain = materialDiff(chess, pov) - start
  return out
}

const biggest = (ps: PieceSymbol[]) => ps.slice().sort((a, b) => VALUE[b] - VALUE[a])[0]

/** After `uci` is played from `fen`, which enemy pieces (worth 3+, or the king) does the moved piece attack? */
export function forkTargets(fen: string, uci: string): PieceSymbol[] {
  const chess = new Chess(fen)
  let m: Move
  try {
    m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
  } catch {
    return []
  }
  const targets: PieceSymbol[] = []
  for (const row of chess.board()) {
    for (const p of row) {
      if (!p || p.color === m.color) continue
      if (p.type !== 'k' && VALUE[p.type] < 3) continue
      if (chess.attackers(p.square, m.color).includes(m.to)) targets.push(p.type)
    }
  }
  return targets
}

// ---- Motif detection ---------------------------------------------------------

export type Motif =
  | { kind: 'allowedMate'; mateIn: number; reply: string }
  | { kind: 'missedMate'; mateIn: number; best: string }
  | { kind: 'lostMaterial'; piece: PieceSymbol; amount: number; line: string[] }
  | { kind: 'missedFork'; best: string; targets: PieceSymbol[] }
  | { kind: 'missedMaterial'; best: string; amount: number; line: string[] }
  | { kind: 'missedCheck'; best: string }
  | { kind: 'earlyQueen' }
  | { kind: 'kingWalk' }
  | { kind: 'samePieceTwice'; piece: PieceSymbol }
  | { kind: 'edgePawn' }

export type MotifKind = Motif['kind']

function detectMotifs(game: GameData, review: GameReview, i: number): Motif[] {
  const mv = game.moves[i]
  const me = mv.color
  const sign = me === 'w' ? 1 : -1
  const before = review.positions[i]
  const after = review.positions[i + 1]
  const fenBefore = fenAt(game, i)
  const fenAfter = fenAt(game, i + 1)
  const r = review.moves[i]
  const motifs: Motif[] = []

  const mateFor = (s: { mate?: number }) => (s.mate !== undefined && s.mate !== 0 ? s.mate * sign : undefined)
  const mateBefore = mateFor(before.score)
  const mateAfter = mateFor(after.score)

  // Mates
  if (mateAfter !== undefined && mateAfter < 0 && !(mateBefore !== undefined && mateBefore < 0)) {
    motifs.push({ kind: 'allowedMate', mateIn: -mateAfter, reply: uciLineToSan(fenAfter, after.pv, 1)[0] ?? '' })
  }
  if (mateBefore !== undefined && mateBefore > 0 && !(mateAfter !== undefined && mateAfter > 0) && before.bestUci) {
    motifs.push({ kind: 'missedMate', mateIn: mateBefore, best: r.bestSan ?? '' })
  }

  const notBest = before.bestUci && before.bestUci !== moveToUci(mv)
  if (notBest && r.drop >= 5) {
    // What the played move leads to vs. what the best move would have won.
    const played = playLine(fenBefore, [moveToUci(mv), ...after.pv], me)
    const best = playLine(fenBefore, before.pv, me)
    if (played.gain <= -2 && played.lost.length) {
      const piece = biggest(played.lost)
      // The opponent's moves up to and including the one that wins the piece.
      motifs.push({ kind: 'lostMaterial', piece, amount: -played.gain, line: played.sans.slice(1, played.lostAt + 1) })
    }
    if (best.gain - Math.max(played.gain, 0) >= 2 && best.captured.length) {
      const targets = forkTargets(fenBefore, before.bestUci!)
      if (targets.length >= 2) motifs.push({ kind: 'missedFork', best: r.bestSan ?? '', targets })
      else motifs.push({ kind: 'missedMaterial', best: r.bestSan ?? '', amount: best.gain, line: best.sans.slice(0, 6) })
    }
    const materialMotif = motifs.some((m) => m.kind !== 'allowedMate')
    if (!materialMotif && r.bestSan?.includes('+') && !mv.san.includes('+')) {
      motifs.push({ kind: 'missedCheck', best: r.bestSan })
    }
  }

  // Opening habits (first 10 moves each)
  const moveNo = Number(fenBefore.split(' ')[5])
  if (moveNo <= 10 && !mv.captured) {
    const castleRights = fenBefore.split(' ')[2]
    const myRights = me === 'w' ? /[KQ]/.test(castleRights) : /[kq]/.test(castleRights)
    if (mv.piece === 'q' && moveNo <= 6 && !mv.san.includes('+')) motifs.push({ kind: 'earlyQueen' })
    if (mv.piece === 'k' && !mv.san.startsWith('O-O') && myRights && !new Chess(fenBefore).inCheck()) motifs.push({ kind: 'kingWalk' })
    if ((mv.piece === 'n' || mv.piece === 'b') && moveNo <= 8) {
      const earlier = game.moves.slice(0, i).filter((m) => m.color === me)
      if (earlier.some((m) => m.to === mv.from && m.piece === mv.piece)) motifs.push({ kind: 'samePieceTwice', piece: mv.piece })
    }
    if (mv.piece === 'p' && (mv.from[0] === 'a' || mv.from[0] === 'h') && moveNo <= 6) motifs.push({ kind: 'edgePawn' })
  }
  return motifs
}

// ---- Turning motifs into advice ----------------------------------------------

export type Tip = { headline: string; detail: string }

function tipFor(m: Motif, tier: Tier): Tip {
  switch (m.kind) {
    case 'allowedMate':
      return {
        headline: `This allows checkmate${m.reply ? `, starting with ${m.reply}` : ''} (mate in ${m.mateIn}).`,
        detail: {
          low: 'Before every move, look at every check your opponent could give next. Most mates come from a check you didn’t see.',
          mid: 'Scan your opponent’s forcing moves (checks first) before committing. Ask: “What does this move stop defending near my king?”',
          high: 'Your king safety check failed here. Before moving a defender or opening a line, calculate their most forcing sequence to the end.',
        }[tier],
      }
    case 'missedMate':
      return {
        headline: `You had a forced mate in ${m.mateIn}, starting with ${m.best}.`,
        detail: {
          low: 'When the enemy king has few escape squares, check every check you can give. Checks are the first thing to look at.',
          mid: 'Look at checks, captures and threats, in that order, every move. Mating patterns often start with a sacrifice that forces the king out.',
          high: 'In attacking positions, calculate forcing lines first. A mate in the position outweighs any positional plan.',
        }[tier],
      }
    case 'lostMaterial': {
      const what = m.piece === 'p' ? `${m.amount > 1 ? 'material' : 'a pawn'}` : `your ${NAME[m.piece]}`
      return {
        headline: `This loses ${what}${m.line.length ? ` after ${m.line.join(' ')}` : ''}.`,
        detail: {
          low: 'Blunder-check: before you let go of a piece, ask “Can it be captured? Is it protected?” Also check whether your move left another piece unguarded.',
          mid: 'Count attackers and defenders on the squares you touch, and look for what your move stopped protecting. Undefended pieces are where tactics start.',
          high: 'The tactical justification was missing. Calculate the opponent’s forcing replies (captures, checks, intermezzos) before choosing between candidate moves.',
        }[tier],
      }
    }
    case 'missedFork':
      return {
        headline: `${m.best} was a fork, attacking your opponent’s ${m.targets.map((t) => NAME[t]).join(' and ')} at once.`,
        detail: {
          low: 'Look for moves that attack two things at the same time, especially knight moves and checks. They often win a piece for free.',
          mid: 'Forks appear when enemy pieces sit on squares one of your pieces can hit together. Notice loose pieces and the king, then search for a double attack.',
          high: 'You missed a double attack. Run a quick “loose pieces and king” scan each move. Forks were the tactical theme of this position.',
        }[tier],
      }
    case 'missedCheck':
      return {
        headline: `${m.best} was a strong check you didn’t play.`,
        detail: {
          low: 'Always look at every check you can give. Checks force your opponent to respond, so they are the easiest moves to calculate.',
          mid: 'Forcing moves first: checks limit your opponent’s replies and often reveal tactics, even sacrifices that look crazy at first.',
          high: 'The forcing continuation was the key resource here. Calculate checks before quiet moves, especially when you’re worse.',
        }[tier],
      }
    case 'missedMaterial':
      return {
        headline: `${m.best} won material, about ${m.amount} point${m.amount === 1 ? '' : 's'}: ${m.line.join(' ')}.`,
        detail: {
          low: 'Every move, check if any enemy piece can be captured for free. Look at every capture before deciding on your move.',
          mid: 'Look at every capture and check, even ones that seem silly at first, before settling on a quiet move.',
          high: 'There was a concrete tactical gain here. Don’t let a plan stop you from checking forcing moves first.',
        }[tier],
      }
    case 'earlyQueen':
      return {
        headline: 'Bringing the queen out this early lets your opponent gain time by attacking it.',
        detail: {
          low: 'In the opening, develop knights and bishops first, castle, and then bring out your queen.',
          mid: 'Early queen moves cost tempo. Develop minor pieces and castle first unless there’s a concrete tactic.',
          high: 'Early queen activity needs concrete justification. Otherwise it hands your opponent developing moves with tempo.',
        }[tier],
      }
    case 'kingWalk':
      return {
        headline: 'Moving your king gave up your right to castle.',
        detail: {
          low: 'Try to castle in the first 10 moves. It keeps your king safe and brings a rook into play.',
          mid: 'Avoid king moves in the opening unless forced. Castling is usually both safer and faster.',
          high: 'Giving up castling rights costs king safety and rook coordination. Make sure the position really calls for it.',
        }[tier],
      }
    case 'samePieceTwice':
      return {
        headline: `You moved the same ${NAME[m.piece]} twice in the opening.`,
        detail: {
          low: 'Try to move each knight and bishop once before moving any of them again, so all your pieces join the game.',
          mid: 'Moving one piece twice in the opening costs development unless it wins something or avoids a threat.',
          high: 'Repeat moves in the opening need a concrete reason, or you fall behind in development.',
        }[tier],
      }
    case 'edgePawn':
      return {
        headline: 'Edge pawn moves don’t help control the center.',
        detail: {
          low: 'Start with center pawns (e- and d-pawns) and develop your knights and bishops toward the center.',
          mid: 'Flank pawn moves in the opening are usually slow. Prioritize the center and development.',
          high: 'Early flank pawn moves need a specific purpose, like gaining space or a ...h6 to stop Bg5.',
        }[tier],
      }
  }
}

/** Which move labels deserve coaching at each level (lower ratings: only the big ones). */
const COACHED: Record<Tier, MoveReview['cls'][]> = {
  low: ['blunder', 'missedWin', 'mistake', 'miss'],
  mid: ['blunder', 'missedWin', 'mistake', 'miss', 'inaccuracy'],
  high: ['blunder', 'missedWin', 'mistake', 'miss', 'inaccuracy'],
}
const OPENING_KINDS: MotifKind[] = ['earlyQueen', 'kingWalk', 'samePieceTwice', 'edgePawn']

export type MoveCoaching = { motifs: Motif[]; tips: Tip[] }

export function coachMove(game: GameData, review: GameReview, i: number, band: Band): MoveCoaching {
  const tier = tierOf(band)
  const r = review.moves[i]
  const motifs = detectMotifs(game, review, i)
  // Opening habits matter most for lower ratings; stronger players only hear about them when it cost something.
  const shown = motifs.filter((m) =>
    OPENING_KINDS.includes(m.kind) ? tier === 'low' || r.drop >= 5 : COACHED[tier].includes(r.cls) || m.kind === 'missedMate',
  )
  const tips = shown.slice(0, 2).map((m) => tipFor(m, tier))

  if (!tips.length && COACHED[tier].includes(r.cls) && r.bestSan) {
    tips.push({
      headline: `${r.bestSan} was stronger.`,
      detail: {
        low: `Set up the position and play ${r.bestSan} on the board to see what it does. Usually it attacks something, defends something, or improves a piece.`,
        mid: `Compare your move with ${r.bestSan}: which pieces does each one activate, and what does each allow your opponent?`,
        high: `A quieter inaccuracy. ${r.bestSan} keeps more control. Look at the engine line to see the plan behind it.`,
      }[tier],
    })
  }
  return { motifs, tips }
}

// ---- Puzzles from your own mistakes ---------------------------------------------

/**
 * Positions where `side` went wrong and exactly one move was clearly best: those make fair
 * puzzles ("find what you missed"). Solution is the engine's best move.
 */
export function puzzlesFromGame(game: GameData, review: GameReview, side: Color): Puzzle[] {
  const h = game.headers
  const opp = side === 'w' ? h.Black : h.White
  const rating = Number(side === 'w' ? h.WhiteElo : h.BlackElo) || 1000
  const gameId = h.Link || `${h.White}-${h.Black}-${h.Date}-${h.UTCTime ?? ''}`
  const out: Puzzle[] = []
  game.moves.forEach((mv, i) => {
    if (mv.color !== side) return
    const r = review.moves[i]
    const pos = review.positions[i]
    if (!ERROR_CLASSES.includes(r.cls) || !pos.bestUci || pos.secondWin === undefined) return
    const pov = (w: number) => (side === 'w' ? w : 100 - w)
    if (pov(pos.win) - pov(pos.secondWin) < 12) return // several good moves: not a fair puzzle
    const motifs = detectMotifs(game, review, i)
    const themes = new Set(['mine'])
    for (const m of motifs) {
      if (m.kind === 'missedFork') themes.add('fork')
      if (m.kind === 'missedMaterial') themes.add('advantage')
      if (m.kind === 'missedMate') themes.add('mate')
      if (m.kind === 'missedCheck' || m.kind === 'lostMaterial' || m.kind === 'allowedMate') themes.add('defensiveMove')
    }
    out.push({
      id: `${gameId}#${i}`,
      fen: mv.before,
      moves: [pos.bestUci],
      rating,
      themes: [...themes],
      source: 'mine',
      note: `From your game${opp ? ` vs ${opp}` : ''}, move ${mv.before.split(' ')[5]}. You played ${mv.san}.`,
      gameUrl: h.Link,
    })
  })
  return out
}

// ---- Whole-game lessons ------------------------------------------------------

export type Lesson = { title: string; detail: string; count: number; practice?: string }

/** Which puzzle theme trains each recurring problem. */
const PRACTICE: Partial<Record<MotifKind, string>> = {
  lostMaterial: 'hangingPiece',
  missedMaterial: 'hangingPiece',
  missedFork: 'fork',
  allowedMate: 'defensiveMove',
  missedMate: 'mateIn2',
  missedCheck: 'kingsideAttack',
}

const LESSONS: Partial<Record<MotifKind, (tier: Tier) => { title: string; detail: string }>> = {
  lostMaterial: (t) => ({
    title: 'Pieces left unprotected',
    detail: {
      low: 'This is the #1 thing to fix at your level. Before each move, check: is the piece I’m moving safe, and did I leave anything unguarded?',
      mid: 'Do a quick blunder-check every move. Look at what your opponent attacks after your move, not just before.',
      high: 'Material went missing to tactics you didn’t calculate. Slow down in sharp positions and check forcing replies.',
    }[t],
  }),
  missedMaterial: (t) => ({
    title: 'Free material not taken',
    detail: {
      low: 'Your opponent left pieces unprotected and you didn’t take them. Always check every capture first.',
      mid: 'You missed tactical chances. Solving 10–15 tactics puzzles a day builds the pattern recognition to spot them.',
      high: 'Some concrete wins slipped by. Make forcing-move scans a habit even when you’re following a plan.',
    }[t],
  }),
  missedFork: (t) => ({
    title: 'Missed forks',
    detail: {
      low: 'Look for knight jumps and checks that attack two pieces at once. Fork puzzles are a great way to practice.',
      mid: 'Double attacks were available. Train fork and double-attack puzzles.',
      high: 'Double attacks went unnoticed. Make a habit of spotting loose pieces.',
    }[t],
  }),
  missedCheck: (t) => ({
    title: 'Forcing moves overlooked',
    detail: {
      low: 'Strong checks went unplayed. Make “What checks do I have?” the first question every move.',
      mid: 'Key checks were missed. Scan checks, captures and threats before choosing a quiet move.',
      high: 'Forcing resources were missed. Calculate checks first, especially in worse positions.',
    }[t],
  }),
  allowedMate: (t) => ({
    title: 'King safety',
    detail: {
      low: 'Your opponent had checkmate chances. Each move, look at every check they could give.',
      mid: 'Mating threats were missed. Keep defenders near your king and check your opponent’s forcing moves.',
      high: 'Your king came under fire. Assess king safety before committing pieces to the other side of the board.',
    }[t],
  }),
  missedMate: (t) => ({
    title: 'Missed checkmates',
    detail: {
      low: 'You had checkmate available. When the enemy king looks trapped, try every check.',
      mid: 'Forced mates were on the board. Mate-in-2 and mate-in-3 puzzles will sharpen this.',
      high: 'Forced mates slipped by. Calculate forcing lines first in attacking positions.',
    }[t],
  }),
}

/** Top themes for one side across the whole game, phrased for their level. */
export function gameLessons(game: GameData, review: GameReview, side: Color, band: Band): Lesson[] {
  const tier = tierOf(band)
  const counts = new Map<MotifKind, number>()
  let openingSlips = 0
  game.moves.forEach((mv, i) => {
    if (mv.color !== side) return
    for (const m of detectMotifs(game, review, i)) {
      if (OPENING_KINDS.includes(m.kind)) openingSlips++
      else counts.set(m.kind, (counts.get(m.kind) ?? 0) + 1)
    }
  })
  const lessons: Lesson[] = [...counts.entries()]
    .filter(([k]) => LESSONS[k])
    .map(([k, count]) => ({ ...LESSONS[k]!(tier), count, practice: PRACTICE[k] }))
  if (openingSlips && tier !== 'high') {
    lessons.push({
      title: 'Opening principles',
      count: openingSlips,
      detail:
        tier === 'low'
          ? 'Control the center with pawns, develop knights and bishops, castle early, and wait to bring out your queen.'
          : 'A few opening moves broke basic principles. Picking one or two openings and learning their ideas will help.',
    })
  }
  return lessons.sort((a, b) => b.count - a.count).slice(0, 3)
}
