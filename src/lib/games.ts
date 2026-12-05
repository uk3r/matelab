// One shared copy of the user's Chess.com games, used by Home and the Review game picker.
import { useSyncExternalStore } from 'react'
import { fetchRecentGames, type ChessComGame } from './chesscom'

export const USER_KEY = 'matelab.chesscomUser'

type State = { username: string; games: ChessComGame[]; loading: boolean; error: string | null }

let state: State = { username: localStorage.getItem(USER_KEY) ?? '', games: [], loading: false, error: null }
const listeners = new Set<() => void>()
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

export function useGames(): State {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state)
}

/** Loads (and remembers) a username's recent games. */
export async function loadGames(username: string) {
  const name = username.trim()
  if (!name) return
  localStorage.setItem(USER_KEY, name)
  set({ username: name, loading: true, error: null })
  try {
    set({ games: await fetchRecentGames(name, 100), loading: false })
  } catch (e) {
    set({ games: [], loading: false, error: e instanceof Error ? e.message : 'Could not load games.' })
  }
}

// A saved username loads its games as soon as the app opens.
if (state.username) void loadGames(state.username)

/** Chess.com time control in words: "180+2" → "3 min + 2 sec", "30" → "30 sec", "1/86400" → "1 day per move". */
export function formatTimeControl(tc: string): string {
  const daily = tc.match(/^1\/(\d+)$/)
  if (daily) {
    const days = Math.round(Number(daily[1]) / 86400)
    return `${days} day${days === 1 ? '' : 's'} per move`
  }
  const [base, inc] = tc.split('+').map(Number)
  const b = base >= 60 ? `${base / 60} min` : `${base} sec`
  return inc ? `${b} + ${inc} sec` : b
}

/** "rapid" → "Rapid". */
export const timeClassLabel = (tc: string) => tc[0].toUpperCase() + tc.slice(1)

const ORDER = ['bullet', 'blitz', 'rapid', 'daily']

/** Games grouped by time control, the one you play most first. */
export function byTimeControl(games: ChessComGame[]): { key: string; games: ChessComGame[] }[] {
  const groups = new Map<string, ChessComGame[]>()
  for (const g of games) groups.set(g.time_class, [...(groups.get(g.time_class) ?? []), g])
  return [...groups.entries()]
    .map(([key, list]) => ({ key, games: list }))
    .sort((a, b) => b.games.length - a.games.length || ORDER.indexOf(a.key) - ORDER.indexOf(b.key))
}
