// Your opening repertoires, one for White and one for Black, kept by position: on your turn the
// one move you play there, on theirs every reply you've prepared for. Keying by position means
// transpositions meet in the same place.
import { Chess, type Color } from 'chess.js'
import { START_FEN } from './game'
import { bookKey } from './review'
import type { GameOpening } from './openings'

export type Rep = Record<string, string[]> // position → moves (SAN)
export type Repertoires = { w: Rep; b: Rep; updated?: number }
const KEY = 'matelab.repertoire'

export function loadRepertoires(): Repertoires {
  try { return { w: {}, b: {}, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return { w: {}, b: {} } }
}
export function saveRepertoires(r: Repertoires) {
  localStorage.setItem(KEY, JSON.stringify({ ...r, updated: Date.now() }))
}

const turnOf = (key: string) => key.split(' ')[1] as Color

/** Drop positions no longer reachable from the start (after a move was removed or replaced). */
function prune(rep: Rep): Rep {
  const keep: Rep = {}
  const walk = (fen: string, depth: number) => {
    const k = bookKey(fen)
    if (keep[k] || !rep[k] || depth > 60) return
    keep[k] = rep[k]
    for (const san of rep[k]) {
      const c = new Chess(fen)
      try { c.move(san) } catch { continue }
      walk(c.fen(), depth + 1)
    }
  }
  walk(START_FEN, 0)
  return keep
}

export type Conflict = { ply: number; existing: string; wanted: string }

/**
 * Add a line (moves from the start). On your turn the repertoire has one move per position: a
 * different move there stops the add and reports the conflict, unless `replace` is set.
 */
export function addLine(rep: Rep, side: Color, sans: string[], replace = false): { rep: Rep; conflict?: Conflict } {
  const out: Rep = { ...rep }
  const c = new Chess()
  for (let ply = 0; ply < sans.length; ply++) {
    const k = bookKey(c.fen())
    const san = sans[ply]
    const have = out[k] ?? []
    if (turnOf(k) === side) {
      if (have.length && have[0] !== san) {
        if (!replace) return { rep: prune(out), conflict: { ply, existing: have[0], wanted: san } }
        out[k] = [san]
      } else out[k] = [san]
    } else if (!have.includes(san)) out[k] = [...have, san]
    try { c.move(san) } catch { break }
  }
  return { rep: prune(out) }
}

/** Remove the last move of a path (and whatever followed only from it). */
export function removeMove(rep: Rep, sans: string[]): Rep {
  if (!sans.length) return rep
  const c = new Chess()
  for (const s of sans.slice(0, -1)) c.move(s)
  const k = bookKey(c.fen())
  const out: Rep = { ...rep, [k]: (rep[k] ?? []).filter((m) => m !== sans.at(-1)) }
  if (!out[k].length) delete out[k]
  return prune(out)
}

/** The moves stored for the position after `sans`. */
export function movesAt(rep: Rep, sans: string[]): string[] {
  const c = new Chess()
  try { for (const s of sans) c.move(s) } catch { return [] }
  return rep[bookKey(c.fen())] ?? []
}

/** Every line from the start to where the repertoire stops (cycles cut off). */
export function repLines(rep: Rep, max = 500): string[][] {
  const out: string[][] = []
  const walk = (fen: string, path: string[], seen: Set<string>) => {
    if (out.length >= max) return
    const k = bookKey(fen)
    const moves = seen.has(k) ? [] : rep[k] ?? []
    if (!moves.length) { if (path.length) out.push(path); return }
    const next = new Set(seen).add(k)
    for (const san of moves) {
      const c = new Chess(fen)
      try { c.move(san) } catch { continue }
      walk(c.fen(), [...path, san], next)
    }
  }
  walk(START_FEN, [], new Set())
  return out
}

/** Positions where it's your move and you've chosen one (what drills will test). */
export const yourPositions = (rep: Rep, side: Color) => Object.keys(rep).filter((k) => turnOf(k) === side)

// ---- Suggestions from your games ---------------------------------------------------------
export type Suggestion = { sans: string[]; name: string | null; games: number; score: number }

/**
 * The book lines you actually reach as this color, most played first: each game's moves up to
 * its deepest named book position, grouped. Lines already fully in the repertoire are left out.
 */
export function suggestFromGames(games: GameOpening[], side: Color, rep: Rep): Suggestion[] {
  const by = new Map<string, { sans: string[]; name: string | null; list: GameOpening[] }>()
  for (const g of games) {
    if (g.color !== side || g.bookSans.length < 2) continue
    const key = g.bookSans.join(' ')
    const e = by.get(key) ?? { sans: g.bookSans, name: g.book, list: [] }
    e.list.push(g)
    by.set(key, e)
  }
  const inRep = (sans: string[]) => {
    const c = new Chess()
    for (const s of sans) {
      if (!(rep[bookKey(c.fen())] ?? []).includes(s)) return false
      c.move(s)
    }
    return true
  }
  return [...by.values()]
    .filter((e) => !inRep(e.sans))
    .map((e) => ({
      sans: e.sans,
      name: e.name,
      games: e.list.length,
      score: Math.round((e.list.reduce((a, g) => a + (g.result === 'win' ? 1 : g.result === 'draw' ? 0.5 : 0), 0) / e.list.length) * 100),
    }))
    .sort((a, b) => b.games - a.games)
    .slice(0, 8)
}
