// Spaced-repetition drills for your repertoire (FSRS, via ts-fsrs). Each of your moves in a
// repertoire is one card: the position before it, and the move you've chosen there. Trap cards
// are a line ending in their mistake, and the move that punishes it.
import { Chess, type Color } from 'chess.js'
import { createEmptyCard, fsrs, generatorParameters, Rating, type Card, type Grade } from 'ts-fsrs'
import { START_FEN } from './game'
import { bookKey } from './review'
import type { Repertoires } from './repertoire'

export { Rating }
export type Stored = { move: string; path?: string[]; card: Card }
export type CardStore = { cards: Record<string, Stored>; newToday?: { date: string; count: number } }
const KEY = 'matelab.openingCards'
export const NEW_PER_DAY = 10

// One learning step: a right answer on a new card is due in days; a miss comes back once this session.
const scheduler = fsrs(generatorParameters({ enable_fuzz: true, learning_steps: ['1m'], relearning_steps: ['10m'] }))
const today = () => new Date().toLocaleDateString('en-CA')

function revive(c: Card): Card {
  return { ...c, due: new Date(c.due), last_review: c.last_review ? new Date(c.last_review) : undefined }
}
export function loadCards(): CardStore {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as CardStore
    const cards: Record<string, Stored> = {}
    for (const [k, v] of Object.entries(s.cards ?? {})) cards[k] = { ...v, card: revive(v.card) }
    return { cards, newToday: s.newToday }
  } catch { return { cards: {} } }
}
const saveCards = (s: CardStore) => localStorage.setItem(KEY, JSON.stringify(s))
export const newLeftToday = (s: CardStore) => Math.max(0, NEW_PER_DAY - (s.newToday?.date === today() ? s.newToday.count : 0))

// ---- What there is to drill ---------------------------------------------------------------
export type DrillItem = {
  key: string
  side: Color
  path: string[] // the moves to the position, ending with their move (if any)
  move: string // your answer
  trap: boolean
  card: Card | null // null: never drilled (or your move there changed)
}

/** Every position in a repertoire where it's your move, with the shortest way there. */
function repItems(rep: Repertoires, side: Color, store: CardStore): DrillItem[] {
  const r = rep[side]
  const out: DrillItem[] = []
  const seen = new Set<string>()
  let frontier: { fen: string; path: string[] }[] = [{ fen: START_FEN, path: [] }]
  while (frontier.length) {
    const next: typeof frontier = []
    for (const { fen, path } of frontier) {
      const k = bookKey(fen)
      if (seen.has(k) || !r[k]) continue
      seen.add(k)
      const turn = k.split(' ')[1] as Color
      if (turn === side && r[k][0]) {
        const key = `r|${side}|${k}`
        const s = store.cards[key]
        out.push({ key, side, path, move: r[k][0], trap: false, card: s && s.move === r[k][0] ? s.card : null })
      }
      for (const san of r[k]) {
        const c = new Chess(fen)
        try { c.move(san) } catch { continue }
        next.push({ fen: c.fen(), path: [...path, san] })
      }
    }
    frontier = next
  }
  return out
}

/** Repertoire and trap cards, optionally only those on the way to or beyond `scope` (moves from the start). */
export function allItems(rep: Repertoires, store: CardStore, scope?: string[]): DrillItem[] {
  const items = [...repItems(rep, 'w', store), ...repItems(rep, 'b', store)]
  for (const [key, s] of Object.entries(store.cards)) {
    if (!key.startsWith('t|') || !s.path) continue
    items.push({ key, side: key[2] as Color, path: s.path, move: s.move, trap: true, card: s.card })
  }
  if (!scope?.length) return items
  const sc = scope.join(' ')
  return items.filter((it) => {
    const p = it.path.join(' ')
    if (p === sc || p.startsWith(`${sc} `)) return true
    // On the way there: only if your move here is the opening's next move.
    return (p === '' || sc.startsWith(`${p} `)) && scope[it.path.length] === it.move
  })
}

/**
 * Today's queue: cards that are due, soonest first, then new ones up to the daily limit. New
 * cards go shallowest first; at the same depth the order is shuffled, so different replies
 * come up on different days.
 */
export function buildQueue(items: DrillItem[], store: CardStore, now = new Date()): { due: DrillItem[]; fresh: DrillItem[] } {
  const due = items.filter((it) => it.card && it.card.due <= now).sort((a, b) => +a.card!.due - +b.card!.due)
  const fresh = items
    .filter((it) => !it.card)
    .map((it) => ({ it, r: Math.random() }))
    .sort((a, b) => a.it.path.length - b.it.path.length || a.r - b.r)
    .map((x) => x.it)
    .slice(0, newLeftToday(store))
  return { due, fresh }
}

/** For Home: cards due now plus the new ones you can start today. */
export function dueCount(): number {
  const store = loadCards()
  let rep: Repertoires
  try { rep = { w: {}, b: {}, ...JSON.parse(localStorage.getItem('matelab.repertoire') ?? '{}') } } catch { return 0 }
  const { due, fresh } = buildQueue(allItems(rep, store), store)
  return due.length + fresh.length
}

// ---- Grading ------------------------------------------------------------------------------
/** Record an answer. Returns the card's next due date. */
export function grade(it: DrillItem, rating: Grade, now = new Date()): Date {
  const store = loadCards()
  const prev = store.cards[it.key]
  const isNew = !prev || prev.move !== it.move
  const card = scheduler.next(isNew ? createEmptyCard(now) : prev.card, now, rating).card
  store.cards[it.key] = { move: it.move, ...(it.trap ? { path: it.path } : {}), card }
  if (isNew && !it.trap) {
    const n = store.newToday?.date === today() ? store.newToday.count : 0
    store.newToday = { date: today(), count: n + 1 }
  }
  saveCards(store)
  return card.due
}

// ---- Trap cards ---------------------------------------------------------------------------
export const trapKey = (side: Color, path: string[]) => `t|${side}|${path.join(' ')}`
export function addTrapCard(side: Color, path: string[], punishSan: string) {
  const store = loadCards()
  const key = trapKey(side, path)
  if (store.cards[key]) return
  // Trap cards start due now, as new cards outside the daily limit.
  store.cards[key] = { move: punishSan, path, card: createEmptyCard(new Date()) }
  saveCards(store)
}
export const hasTrapCard = (side: Color, path: string[]) => !!loadCards().cards[trapKey(side, path)]

// ---- Tree marks ---------------------------------------------------------------------------
/**
 * True when the line is in one of your repertoires (their moves as replies you've prepared) and
 * every one of your moves along it is a card you've drilled.
 */
export function drilledLine(store: CardStore, reps: Repertoires, sans: string[]): boolean {
  return (['w', 'b'] as const).some((side) => {
    const c = new Chess()
    let any = false
    for (const san of sans) {
      const k = bookKey(c.fen())
      if (c.turn() === side) {
        const s = store.cards[`r|${side}|${k}`]
        if (!s || s.move !== san || !s.card.reps) return false
        any = true
      } else if (!(reps[side][k] ?? []).includes(san)) return false
      try { c.move(san) } catch { return false }
    }
    return any
  })
}

/** When a card is next due, in words. */
export function dueIn(d: Date, now = new Date()): string {
  const m = Math.round((+d - +now) / 60000)
  if (m < 60) return m <= 1 ? 'in a minute' : `in ${m} minutes`
  const h = Math.round(m / 60)
  if (h < 24) return `in ${h} hour${h === 1 ? '' : 's'}`
  const days = Math.round(h / 24)
  return days < 31 ? `in ${days} day${days === 1 ? '' : 's'}` : `in ${Math.round(days / 30)} month${days < 45 ? '' : 's'}`
}
