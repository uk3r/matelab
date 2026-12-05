// Accounts: email-link sign-in, and keeping each user's saved data in their private row.
//
// The app keeps reading and writing localStorage as before. When signed in, this module
// (1) on page load merges the account's row into localStorage before the app renders, and
// (2) pushes any later change to a synced key up to the account, a moment after it happens.
import { useSyncExternalStore } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

// localStorage key → user_data column (or a field inside `settings`).
const KEYS = {
  user: 'matelab.chesscomUser',
  stats: 'matelab.puzzleStats',
  mine: 'matelab.myPuzzles',
  solved: 'matelab.myPuzzlesSolved',
  depth: 'matelab.reviewDepth',
  board: 'matelab.boardSettings',
  openings: 'matelab.openingProgress',
  repertoire: 'matelab.repertoire',
  cards: 'matelab.openingCards',
} as const
const SYNCED = new Set<string>(Object.values(KEYS))

type Row = {
  chesscom_username: string | null
  puzzle_stats: { played?: number } | null
  my_puzzles: { id: string }[] | null
  my_puzzles_solved: string[] | null
  settings: { reviewDepth?: string; board?: unknown } | null
  opening_progress?: Times | null
  repertoire?: Reps | null
  opening_cards?: Cards | null
}

// ---- Session store ----------------------------------------------------------------
let session: Session | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function useSession(): Session | null {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => session)
}

// ---- Local storage helpers (the original setItem, so our own writes don't trigger a push) ---
const rawSet = Storage.prototype.setItem
const getJson = <T,>(k: string): T | null => {
  try { return JSON.parse(localStorage.getItem(k) ?? 'null') as T } catch { return null }
}
const setLocal = (k: string, v: string | null) => (v === null ? localStorage.removeItem(k) : rawSet.call(localStorage, k, v))

function localRow(): Row {
  return {
    chesscom_username: localStorage.getItem(KEYS.user),
    puzzle_stats: getJson(KEYS.stats),
    my_puzzles: getJson(KEYS.mine),
    my_puzzles_solved: getJson(KEYS.solved),
    settings: { reviewDepth: localStorage.getItem(KEYS.depth) ?? undefined, board: getJson(KEYS.board) ?? undefined },
    opening_progress: getJson(KEYS.openings),
    repertoire: getJson(KEYS.repertoire),
    opening_cards: getJson(KEYS.cards),
  }
}

type Tally = { w: number; d: number; l: number }
type Times = { learned?: Record<string, number>; practice?: { level?: number; results?: Record<string, Record<string, Tally>> } }
function mergeLatest(a?: Times | null, b?: Times | null): Times | null {
  if (!a && !b) return null
  const learned = { ...a?.learned }
  for (const [k, t] of Object.entries(b?.learned ?? {})) learned[k] = Math.max(learned[k] ?? 0, t)
  // Practice results per line and level: keep whichever record has more games.
  const results: Record<string, Record<string, Tally>> = { ...a?.practice?.results }
  for (const [k, byLevel] of Object.entries(b?.practice?.results ?? {})) {
    const merged = { ...results[k] }
    for (const [lvl, t] of Object.entries(byLevel)) {
      const o = merged[lvl]
      if (!o || t.w + t.d + t.l > o.w + o.d + o.l) merged[lvl] = t
    }
    results[k] = merged
  }
  return { ...a, ...b, learned, practice: { level: b?.practice?.level ?? a?.practice?.level, results } }
}

// Repertoires: the more recently edited copy wins (so removed lines stay removed), and replies
// the other copy prepared at positions it still has are added.
type Reps = { w?: Record<string, string[]>; b?: Record<string, string[]>; updated?: number }
function mergeReps(a?: Reps | null, b?: Reps | null): Reps | null {
  if (!a || !b) return a ?? b ?? null
  const [older, newer] = (a.updated ?? 0) > (b.updated ?? 0) ? [b, a] : [a, b]
  const out: Reps = { updated: newer.updated }
  for (const side of ['w', 'b'] as const) {
    const merged: Record<string, string[]> = { ...newer[side] }
    for (const [pos, moves] of Object.entries(older[side] ?? {})) {
      if (merged[pos] && pos.split(' ')[1] !== side) merged[pos] = [...new Set([...merged[pos], ...moves])]
    }
    out[side] = merged
  }
  return out
}

// Drill cards: for each card, the copy reviewed last.
type Cards = { cards?: Record<string, { card: { last_review?: string } }>; newToday?: { date: string; count: number } }
function mergeCards(a?: Cards | null, b?: Cards | null): Cards | null {
  if (!a || !b) return a ?? b ?? null
  const cards = { ...a.cards }
  const t = (c?: { card: { last_review?: string } }) => (c?.card.last_review ? Date.parse(c.card.last_review) : 0)
  for (const [k, c] of Object.entries(b.cards ?? {})) if (!cards[k] || t(c) >= t(cards[k])) cards[k] = c
  const [x, y] = [a.newToday, b.newToday]
  const newToday = !x || !y ? x ?? y : x.date !== y.date ? (x.date > y.date ? x : y) : x.count >= y.count ? x : y
  return { cards, newToday }
}

/** Combine the account's data with what this browser already has, keeping the most. */
function merge(cloud: Row, local: Row): Row {
  const byId = new Map<string, { id: string }>()
  for (const p of [...(cloud.my_puzzles ?? []), ...(local.my_puzzles ?? [])]) if (!byId.has(p.id)) byId.set(p.id, p)
  return {
    chesscom_username: cloud.chesscom_username || local.chesscom_username,
    // Puzzle stats aren't additive: keep whichever record has more puzzles played.
    puzzle_stats: (cloud.puzzle_stats?.played ?? -1) >= (local.puzzle_stats?.played ?? -1) ? cloud.puzzle_stats : local.puzzle_stats,
    my_puzzles: [...byId.values()],
    my_puzzles_solved: [...new Set([...(cloud.my_puzzles_solved ?? []), ...(local.my_puzzles_solved ?? [])])],
    settings: { ...local.settings, ...cloud.settings },
    // Learned lines from both, keeping the latest time for each.
    opening_progress: mergeLatest(cloud.opening_progress, local.opening_progress),
    repertoire: mergeReps(cloud.repertoire, local.repertoire),
    opening_cards: mergeCards(cloud.opening_cards, local.opening_cards),
  }
}

function writeLocal(r: Row) {
  setLocal(KEYS.user, r.chesscom_username)
  setLocal(KEYS.stats, r.puzzle_stats ? JSON.stringify(r.puzzle_stats) : null)
  setLocal(KEYS.mine, r.my_puzzles ? JSON.stringify(r.my_puzzles) : null)
  setLocal(KEYS.solved, r.my_puzzles_solved ? JSON.stringify(r.my_puzzles_solved) : null)
  setLocal(KEYS.depth, r.settings?.reviewDepth ?? null)
  setLocal(KEYS.board, r.settings?.board ? JSON.stringify(r.settings.board) : null)
  setLocal(KEYS.openings, r.opening_progress ? JSON.stringify(r.opening_progress) : null)
  setLocal(KEYS.repertoire, r.repertoire ? JSON.stringify(r.repertoire) : null)
  setLocal(KEYS.cards, r.opening_cards ? JSON.stringify(r.opening_cards) : null)
}

// ---- Pushing changes ----------------------------------------------------------------
let pushTimer: number | undefined
async function push() {
  if (!session) return
  const row: Partial<Row> = localRow()
  let { error } = await supabase.from('user_data').upsert({ user_id: session.user.id, ...row, updated_at: new Date().toISOString() })
  // Until supabase/schema.sql's newer columns are added, save everything else.
  for (const col of ['opening_progress', 'repertoire', 'opening_cards'] as const) {
    if (error && error.message.includes(col)) {
      delete row[col]
      ;({ error } = await supabase.from('user_data').upsert({ user_id: session.user.id, ...row, updated_at: new Date().toISOString() }))
    }
  }
  if (error) console.warn('MateLab: could not save to your account.', error.message)
}
function schedulePush() {
  window.clearTimeout(pushTimer)
  pushTimer = window.setTimeout(() => void push(), 800)
}

// Any app write to a synced key schedules a push (no changes needed where the app saves).
Storage.prototype.setItem = function (key: string, value: string) {
  rawSet.call(this, key, value)
  if (this === localStorage && SYNCED.has(key) && session) schedulePush()
}

// ---- Start-up ----------------------------------------------------------------------
/**
 * Runs before the app renders: picks up a session (including one arriving from an emailed
 * sign-in link) and merges the account's saved data into this browser. Gives up after a few
 * seconds so the app still opens offline.
 */
export async function initAccount() {
  const work = (async () => {
    const { data } = await supabase.auth.getSession()
    session = data.session
    if (!session) return
    const { data: row, error } = await supabase.from('user_data').select('*').eq('user_id', session.user.id).maybeSingle()
    if (error) return console.warn('MateLab: could not load your account.', error.message)
    const merged = row ? merge(row as Row, localRow()) : localRow()
    writeLocal(merged)
    await push() // creates the row on first sign-in, and saves anything this browser added
  })()
  await Promise.race([work, new Promise((r) => setTimeout(r, 4000))])

  supabase.auth.onAuthStateChange((event, s) => {
    const was = session?.user.id
    session = s
    emit()
    // Signed in or out in another tab (e.g. the tab the email link opened): reload to match.
    if (event === 'SIGNED_IN' && s && was !== s.user.id) location.reload()
    if (event === 'SIGNED_OUT' && was) {
      for (const k of SYNCED) localStorage.removeItem(k)
      location.reload()
    }
  })
}

/** Sends the sign-in email. The link brings the user back to this page, signed in. */
export async function sendSignInLink(email: string): Promise<string | null> {
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim(),
    options: { emailRedirectTo: window.location.origin, shouldCreateUser: true },
  })
  return error ? error.message : null
}

/** Erases the account's saved data row, then signs out and clears this browser's copy. */
export async function deleteMyData(): Promise<string | null> {
  if (!session) return null
  const id = session.user.id
  window.clearTimeout(pushTimer)
  session = null // stop any further pushes recreating the row
  const { error } = await supabase.from('user_data').delete().eq('user_id', id)
  if (error) return error.message
  await supabase.auth.signOut()
  for (const k of SYNCED) localStorage.removeItem(k)
  location.reload()
  return null
}

/** Signs out and clears this browser's copy of the account's data (it stays in the account). */
export async function signOut() {
  await push()
  await supabase.auth.signOut()
  for (const k of SYNCED) localStorage.removeItem(k)
  location.reload()
}
