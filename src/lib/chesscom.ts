// Chess.com Published-Data API: public, read-only, no login or key needed.
// https://www.chess.com/news/view/published-data-api

export type ChessComPlayer = { username: string; rating: number; result: string }

export type ChessComGame = {
  url: string
  pgn?: string
  time_class: string
  time_control: string
  end_time: number
  rated: boolean
  rules: string
  white: ChessComPlayer
  black: ChessComPlayer
}

const BASE = 'https://api.chess.com/pub/player'

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (res.status === 404) throw new Error('No Chess.com player with that username.')
  if (!res.ok) throw new Error(`Chess.com returned an error (${res.status}). Try again in a moment.`)
  return res.json() as Promise<T>
}

/** Recent standard-chess games, newest first. Reads monthly archives until it has `limit` games. */
export async function fetchRecentGames(username: string, limit = 50): Promise<ChessComGame[]> {
  const user = encodeURIComponent(username.trim().toLowerCase())
  const { archives } = await getJson<{ archives: string[] }>(`${BASE}/${user}/games/archives`)
  const games: ChessComGame[] = []
  for (const url of archives.slice().reverse()) {
    const month = await getJson<{ games: ChessComGame[] }>(url)
    games.push(...month.games.filter((g) => g.rules === 'chess' && g.pgn).reverse())
    if (games.length >= limit || archives.length - archives.indexOf(url) > 6) break
  }
  return games.slice(0, limit)
}

const DRAWS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'])

/** "win" | "loss" | "draw" from the point of view of `username`. */
export function resultFor(game: ChessComGame, username: string): 'win' | 'loss' | 'draw' {
  const me = game.white.username.toLowerCase() === username.toLowerCase() ? game.white : game.black
  if (me.result === 'win') return 'win'
  return DRAWS.has(me.result) ? 'draw' : 'loss'
}
