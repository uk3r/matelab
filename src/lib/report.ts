// Your openings report: your games replayed against your repertoire. Where each game left it
// (your own different move, or a reply you haven't prepared), and your score per named line.
import { Chess, type Color } from 'chess.js'
import { bookKey } from './review'
import type { Rep } from './repertoire'
import type { GameOpening } from './openings'

export type Exit = {
  sans: string[] // the moves to the position where the game left the repertoire
  who: 'you' | 'them'
  played: string
  expected: string[] // your move there, or the replies you've prepared
  games: GameOpening[]
}
export type RepReport = { games: GameOpening[]; stayed: GameOpening[]; left: GameOpening[]; exits: Exit[] }

/**
 * Replay each game you played as `side` through the repertoire. A game "stayed" if it followed
 * the repertoire until the repertoire ran out (or the game ended); otherwise it left at the first
 * move that isn't in it.
 */
export function repertoireReport(all: GameOpening[], side: Color, rep: Rep): RepReport {
  const games = all.filter((g) => g.color === side)
  const stayed: GameOpening[] = [], left: GameOpening[] = []
  const by = new Map<string, Exit>()
  for (const g of games) {
    const c = new Chess()
    let exit: Omit<Exit, 'games'> | null = null
    for (let ply = 0; ply < g.sans.length; ply++) {
      const k = bookKey(c.fen())
      const moves = rep[k]
      if (!moves?.length) break // the repertoire ends here
      const san = g.sans[ply]
      if (!moves.includes(san)) {
        exit = { sans: g.sans.slice(0, ply), who: c.turn() === side ? 'you' : 'them', played: san, expected: moves }
        break
      }
      try { c.move(san) } catch { break }
    }
    if (!exit) { stayed.push(g); continue }
    left.push(g)
    const key = `${exit.sans.join(' ')}|${exit.played}`
    const e = by.get(key) ?? { ...exit, games: [] }
    e.games.push(g)
    by.set(key, e)
  }
  const exits = [...by.values()].sort((a, b) => b.games.length - a.games.length || a.sans.length - b.sans.length)
  return { games, stayed, left, exits }
}

/** Named lines you reach as `side` with at least `min` games, worst score first. */
export function linesByScore(all: GameOpening[], side: Color, min = 3): { name: string; games: GameOpening[] }[] {
  const by = new Map<string, GameOpening[]>()
  for (const g of all) if (g.color === side && g.book) by.set(g.book, [...(by.get(g.book) ?? []), g])
  const score = (l: GameOpening[]) => l.reduce((a, g) => a + (g.result === 'win' ? 1 : g.result === 'draw' ? 0.5 : 0), 0) / l.length
  return [...by]
    .filter(([, l]) => l.length >= min)
    .map(([name, games]) => ({ name, games }))
    .sort((a, b) => score(a.games) - score(b.games) || b.games.length - a.games.length)
}

/** The moves as an address query: `at=e4 e5 Nf3`. */
export const atQuery = (sans: string[]) => (sans.length ? `?at=${encodeURIComponent(sans.join(' '))}` : '')
export function parseAt(q: string | undefined): string[] {
  const at = new URLSearchParams(q ?? '').get('at')
  return at ? at.split(' ').filter(Boolean) : []
}
