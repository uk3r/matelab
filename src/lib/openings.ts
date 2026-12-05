// The Lichess chess-openings lines (public/openings-index.json, built by tools/build_openings.mjs)
// as a move tree, plus which openings appear in your Chess.com games.
import { Chess, type Move } from 'chess.js'
import { resultFor, type ChessComGame } from './chesscom'
import { bookKey, loadBook } from './review'

export type Line = { i: number; eco: string; name: string; family: string; sans: string[]; t: number[] }

/** One position of the tree: the lines that end exactly here, and the moves played from here. */
export type TrieNode = { sans: string[]; lines: Line[]; children: Map<string, TrieNode>; size: number }

export type Openings = {
  lines: Line[]
  byName: Map<string, Line[]> // a name can label several move orders; shortest first
  bySlug: Map<string, string> // slug → name or family
  families: { name: string; count: number }[] // A–Z
  root: TrieNode
}

export const familyOf = (name: string) => name.split(':')[0]

/** "Queen's Gambit Declined: Lasker Defense" → "queens-gambit-declined-lasker-defense". */
export const slugify = (name: string) =>
  name.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** The hash link of an opening page; `k` picks one of several lines sharing the name. */
export const openingHref = (name: string, k = 0) => `#/openings/${slugify(name)}${k ? `/${k + 1}` : ''}`

/** Strips the ECO code from a Review book name: "B90 Sicilian Defense: Najdorf" → "Sicilian Defense: Najdorf". */
export const nameFromBook = (entry: string) => entry.replace(/^[A-E]\d\d /, '')

let promise: Promise<Openings> | null = null
export function loadOpenings(): Promise<Openings> {
  promise ??= fetch('/openings-index.json')
    .then((r) => r.json() as Promise<[string, string, string, number[]?][]>)
    .then(build)
  return promise
}

function build(rows: [string, string, string, number[]?][]): Openings {
  const lines = rows.map(([eco, name, sans, t], i): Line => ({ i, eco, name, family: familyOf(name), sans: sans.split(' '), t: t ?? [] }))
  const byName = new Map<string, Line[]>()
  const familyCount = new Map<string, number>()
  const root: TrieNode = { sans: [], lines: [], children: new Map(), size: 0 }
  for (const l of lines) {
    byName.set(l.name, [...(byName.get(l.name) ?? []), l])
    familyCount.set(l.family, (familyCount.get(l.family) ?? 0) + 1)
    let node = root
    for (const san of l.sans) {
      let next = node.children.get(san)
      if (!next) node.children.set(san, (next = { sans: [...node.sans, san], lines: [], children: new Map(), size: 0 }))
      node = next
    }
    node.lines.push(l)
  }
  for (const list of byName.values()) list.sort((a, b) => a.sans.length - b.sans.length)
  const count = (n: TrieNode): number => (n.size = n.lines.length + [...n.children.values()].reduce((s, c) => s + count(c), 0))
  count(root)
  const bySlug = new Map<string, string>()
  for (const f of familyCount.keys()) bySlug.set(slugify(f), f)
  for (const n of byName.keys()) bySlug.set(slugify(n), n)
  const families = [...familyCount].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name))
  return { lines, byName, bySlug, families, root }
}

export function nodeAt(o: Openings, sans: string[]): TrieNode | null {
  let node: TrieNode | undefined = o.root
  for (const san of sans) if (!(node = node.children.get(san))) return null
  return node
}

/**
 * The lines a page shows: those with exactly this name, or, for a family that has no line of
 * its own name, every line of the family. The main line is the shortest.
 */
export function linesFor(o: Openings, name: string): Line[] {
  return o.byName.get(name) ?? o.lines.filter((l) => l.family === name).sort((a, b) => a.sans.length - b.sans.length)
}

/** A variation-tree entry: the moves from its parent, the line(s) named here, and what follows. */
export type TreeItem = { sans: string[]; node: TrieNode; children: TreeItem[] }

/**
 * The named variations below a position, nested. Runs of single moves are folded into one entry;
 * an entry without a name is a position where the theory splits.
 */
export function variationTree(node: TrieNode): TreeItem[] {
  return [...node.children.values()]
    .sort((a, b) => b.size - a.size)
    .map((c) => {
      const sans = [c.sans.at(-1)!]
      while (!c.lines.length && c.children.size === 1) {
        c = c.children.values().next().value!
        sans.push(c.sans.at(-1)!)
      }
      return { sans, node: c, children: variationTree(c) }
    })
}

/** The line's moves as chess.js moves (for the scoresheet), and the position after each. */
export function playSans(sans: string[]): Move[] {
  const c = new Chess()
  for (const s of sans) c.move(s)
  return c.history({ verbose: true })
}

/** "1. e4 c5 2. Nf3" from a list of moves starting at ply `from`. */
export function numbered(sans: string[], from = 0): string {
  return sans
    .map((s, k) => {
      const ply = from + k
      return ply % 2 === 0 ? `${ply / 2 + 1}. ${s}` : k === 0 ? `${(ply + 1) / 2}… ${s}` : s
    })
    .join(' ')
}

// ---- Your games ----------------------------------------------------------------------
export type GameOpening = {
  game: ChessComGame; color: 'w' | 'b'; result: 'win' | 'loss' | 'draw'; positions: Set<string>; book: string | null
  bookSans: string[] // the moves up to the deepest named book position
  sans: string[] // the game's first 60 moves
}

const gameCache = new Map<string, GameOpening>()

/** Each game's first 30 moves as positions, and the deepest named book position it reached. */
export async function gameOpenings(games: ChessComGame[], username: string): Promise<GameOpening[]> {
  const book = await loadBook()
  const me = username.toLowerCase()
  return games.flatMap((g) => {
    if (!g.pgn) return []
    let entry = gameCache.get(g.url)
    if (!entry) {
      const c = new Chess()
      try { c.loadPgn(g.pgn) } catch { return [] }
      const replay = new Chess()
      const positions = new Set<string>()
      let name: string | null = null
      let inBook = true
      const history = c.history().slice(0, 60)
      let bookPly = 0
      history.forEach((m, i) => {
        replay.move(m)
        const k = bookKey(replay.fen())
        positions.add(k)
        const b = inBook ? book[k] : undefined
        if (typeof b === 'string') { name = nameFromBook(b); bookPly = i + 1 }
        else if (!b) inBook = false
      })
      entry = { game: g, color: g.white.username.toLowerCase() === me ? 'w' : 'b', result: resultFor(g, username), positions, book: name, bookSans: history.slice(0, bookPly), sans: history }
      gameCache.set(g.url, entry)
    }
    return [entry]
  })
}

/** The position key after a list of moves (to find games that reached it by any move order). */
export function positionKey(sans: string[]): string {
  const c = new Chess()
  for (const s of sans) c.move(s)
  return bookKey(c.fen())
}

export type Tally = { games: number; win: number; draw: number; loss: number }
export function tally(list: GameOpening[]): Tally {
  const t = { games: list.length, win: 0, draw: 0, loss: 0 }
  for (const g of list) t[g.result]++
  return t
}
/** Your score in percent (a draw counts half). */
export const scorePct = (t: Tally) => Math.round(((t.win + t.draw / 2) / Math.max(1, t.games)) * 100)
