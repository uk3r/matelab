// Practice an opening against Stockfish at club levels: how the bot picks book moves, when it
// leaves the book, how it plays at each level afterwards, and your results per line and level.
import { Chess, type Color } from 'chess.js'
import type { Engine, EngineLine } from './engine'
import { moveToUci } from './game'
import { winPercent } from './review'

export const LEVELS = Array.from({ length: 13 }, (_, i) => 400 + i * 200) // 400 … 2800

export type Opponent = 'line' | 'any' | 'popular' | 'realistic' | 'traps'
export const OPPONENTS: { key: Opponent; label: string }[] = [
  { key: 'line', label: 'Chosen line' },
  { key: 'any', label: 'Any book line' },
  { key: 'popular', label: 'Popular first' },
  { key: 'realistic', label: 'Realistic' },
  { key: 'traps', label: 'Walks into traps' },
]
export const BOOK_DEPTHS = [0, 4, 6, 8, 10] // 0 = to the end of the line; otherwise until move N

// ---- Book moves ------------------------------------------------------------------------
let popPromise: Promise<Record<string, Record<string, number>>> | null = null
/** Masters' move counts at branching book positions (built by tools/build_popularity.mjs). */
export function loadPopularity() {
  popPromise ??= fetch('/openings-popularity.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}))
  return popPromise
}

/** One move picked from `options`, more often the heavier ones. */
function weighted<T>(options: T[], weight: (t: T) => number): T {
  const ws = options.map(weight)
  let r = Math.random() * ws.reduce((a, b) => a + b, 0)
  for (let i = 0; i < options.length; i++) if ((r -= ws[i]) <= 0) return options[i]
  return options[options.length - 1]
}

/** A book reply: evenly from all of them, or by how often masters played each. */
export function pickBookMove(children: string[], counts: Record<string, number> | undefined, popular: boolean): string {
  if (!popular || !counts) return children[Math.floor(Math.random() * children.length)]
  return weighted(children, (s) => (counts[s] ?? 0) + 1)
}

/**
 * "Realistic": the ply after which a player of this level stops knowing theory. Around move
 * 3–5 at 400, deeper with every level, and the whole line at 2400 and up.
 */
export function realisticBookPlies(level: number): number {
  if (level >= 2400) return Infinity
  const base = 5 + ((level - 400) / 200) * 3
  return Math.round(base + (Math.random() * 4 - 2))
}

// ---- Playing at a level -------------------------------------------------------------------
const winFor = (l: EngineLine, c: Color) => (c === 'w' ? winPercent(l) : 100 - winPercent(l))

/**
 * Stockfish's move at a club level. From 1400 up it uses Stockfish's own strength limit
 * (UCI_Elo, which starts at about 1320). Below that it looks at a few candidate moves at a low
 * depth and picks weaker ones more often, with an occasional random move, the way beginners play.
 */
export async function levelMove(engine: Engine, fen: string, level: number): Promise<string | null> {
  const c = new Chess(fen)
  const legal = c.moves({ verbose: true })
  if (!legal.length) return null
  if (level >= 1400) {
    engine.setOption('UCI_LimitStrength', true)
    engine.setOption('UCI_Elo', level)
    const lines = await engine.analyze(fen, { depth: Math.min(18, 8 + Math.round((level - 1400) / 200)) })
    return lines?.[0]?.pv[0] ?? null
  }
  engine.setOption('UCI_LimitStrength', false)
  const blunder = 0.25 - ((level - 400) / 800) * 0.2 // 25% at 400 down to 5% at 1200
  if (Math.random() < blunder) return moveToUci(legal[Math.floor(Math.random() * legal.length)])
  const lines = await engine.analyze(fen, { depth: 2 + Math.round((level - 400) / 200), multiPv: Math.min(5, legal.length) })
  if (!lines?.length) return null
  const me = c.turn()
  const best = Math.max(...lines.map((l) => winFor(l, me)))
  const t = 40 - ((level - 400) / 800) * 20 // how loosely it chooses: 40 at 400, 20 at 1200
  return weighted(lines, (l) => Math.exp(-(best - winFor(l, me)) / t)).pv[0]
}

// ---- Results ---------------------------------------------------------------------------
export type Tally = { w: number; d: number; l: number }
export type PracticeData = { level?: number; results?: Record<string, Record<string, Tally>> } // "w:e4 e5 Nf3" → level → tally
const KEY = 'matelab.openingProgress'

function read(): { learned: Record<string, number>; practice: PracticeData } {
  try { return { learned: {}, practice: {}, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return { learned: {}, practice: {} } }
}
export const loadPractice = (): PracticeData => read().practice

export function saveLevel(level: number) {
  const all = read()
  all.practice = { ...all.practice, level }
  localStorage.setItem(KEY, JSON.stringify(all))
}

/** Record a finished game for a line (its moves) at a level, from your side. */
export function recordResult(side: Color, sans: string[], level: number, result: 'w' | 'd' | 'l'): PracticeData {
  const all = read()
  const results = { ...all.practice.results }
  const key = `${side}:${sans.join(' ')}`
  const byLevel = { ...results[key] }
  const t: Tally = byLevel[level] ? { ...byLevel[level] } : { w: 0, d: 0, l: 0 }
  t[result]++
  byLevel[level] = t
  results[key] = byLevel
  all.practice = { ...all.practice, results }
  localStorage.setItem(KEY, JSON.stringify(all))
  return all.practice
}

/** Your results per level for a line and everything below it. */
export function resultsBelow(p: PracticeData, sans: string[]): Map<number, Tally> {
  const out = new Map<number, Tally>()
  const prefix = sans.join(' ')
  for (const [key, byLevel] of Object.entries(p.results ?? {})) {
    const s = key.slice(2)
    if (s !== prefix && !s.startsWith(`${prefix} `) && prefix !== '') continue
    for (const [lvl, t] of Object.entries(byLevel)) {
      const o = out.get(Number(lvl)) ?? { w: 0, d: 0, l: 0 }
      out.set(Number(lvl), { w: o.w + t.w, d: o.d + t.d, l: o.l + t.l })
    }
  }
  return out
}
export const practicedAny = (p: PracticeData, sans: string[]) => ['w', 'b'].some((s) => !!p.results?.[`${s}:${sans.join(' ')}`])

/** The game as PGN for Review. */
export function toPgn(sans: string[], side: Color, level: number, result: string, opening: string): string {
  const me = 'You', bot = `Stockfish ${level}`
  const tags = { Event: 'MateLab practice', Opening: opening, White: side === 'w' ? me : bot, Black: side === 'w' ? bot : me, Result: result }
  const moves = sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${s}` : s)).join(' ')
  return `${Object.entries(tags).map(([k, v]) => `[${k} "${v}"]`).join('\n')}\n\n${moves} ${result}`
}
