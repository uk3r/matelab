// Puzzle data (Lichess puzzle database subset in /public/puzzles), the player's puzzle
// rating, and puzzles made from the player's own reviewed games.

export type Puzzle = {
  id: string
  fen: string
  /** UCI moves. Lichess puzzles start with the opponent's move; own-game puzzles start with yours. */
  moves: string[]
  rating: number
  themes: string[]
  source: 'lichess' | 'mine'
  note?: string // e.g. "From your game vs X, move 16"
  gameUrl?: string
}

// ---- Themes ----------------------------------------------------------------

export const THEMES: { key: string; label: string }[] = [
  { key: 'all', label: 'All themes' },
  { key: 'hangingPiece', label: 'Free pieces' },
  { key: 'fork', label: 'Forks' },
  { key: 'pin', label: 'Pins' },
  { key: 'skewer', label: 'Skewers' },
  { key: 'discoveredAttack', label: 'Discovered attacks' },
  { key: 'mateIn1', label: 'Mate in 1' },
  { key: 'mateIn2', label: 'Mate in 2' },
  { key: 'mateIn3', label: 'Mate in 3' },
  { key: 'backRankMate', label: 'Back-rank mate' },
  { key: 'sacrifice', label: 'Sacrifices' },
  { key: 'trappedPiece', label: 'Trapped pieces' },
  { key: 'defensiveMove', label: 'Defense' },
  { key: 'kingsideAttack', label: 'King attack' },
  { key: 'endgame', label: 'Endgames' },
  { key: 'opening', label: 'Opening traps' },
]

const THEME_LABEL: Record<string, string> = {
  ...Object.fromEntries(THEMES.map((t) => [t.key, t.label])),
  mate: 'Checkmate', crushing: 'Crushing', advantage: 'Advantage', short: 'Short', long: 'Long',
  veryLong: 'Very long', oneMove: 'One move', middlegame: 'Middlegame', deflection: 'Deflection',
  attraction: 'Attraction', quietMove: 'Quiet move', promotion: 'Promotion', advancedPawn: 'Advanced pawn',
  doubleCheck: 'Double check', exposedKing: 'Exposed king', intermezzo: 'In-between move',
  clearance: 'Clearance', interference: 'Interference', xRayAttack: 'X-ray', zugzwang: 'Zugzwang',
  rookEndgame: 'Rook endgame', pawnEndgame: 'Pawn endgame', queenEndgame: 'Queen endgame',
  bishopEndgame: 'Bishop endgame', knightEndgame: 'Knight endgame', capturingDefender: 'Remove the defender',
  attackingF2F7: 'Attacking f2/f7', castling: 'Castling', enPassant: 'En passant', equality: 'Equality',
  smotheredMate: 'Smothered mate', anastasiaMate: 'Anastasia’s mate', arabianMate: 'Arabian mate',
  hookMate: 'Hook mate', dovetailMate: 'Dovetail mate', bodenMate: 'Boden’s mate', mateIn4: 'Mate in 4',
  mateIn5: 'Mate in 5', master: 'Master game', masterVsMaster: 'Masters', superGM: 'Super GM',
  queensideAttack: 'Queenside attack', underPromotion: 'Underpromotion', mine: 'Your game',
}
export const themeLabel = (t: string) => THEME_LABEL[t] ?? t.replace(/([A-Z])/g, ' $1').toLowerCase()

// ---- Loading the Lichess set ----------------------------------------------------

type Raw = [string, string, string, number, string]
const cache = new Map<number, Promise<Puzzle[]>>()

function loadBand(bucket: number): Promise<Puzzle[]> {
  let p = cache.get(bucket)
  if (!p) {
    p = fetch(`/puzzles/r${bucket}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Raw[]>) : []))
      .then((rows) =>
        rows.map(([id, fen, moves, rating, themes]) => ({
          id, fen, moves: moves.split(' '), rating, themes: themes.split(' '), source: 'lichess' as const,
        })),
      )
      .catch(() => [])
    cache.set(bucket, p)
  }
  return p
}

/** A random unsolved puzzle near `rating`, widening the search if a theme is rare. */
export async function pickPuzzle(rating: number, theme: string, exclude: Set<string>): Promise<Puzzle | null> {
  const center = Math.max(400, Math.min(2800, Math.round(rating / 100) * 100))
  for (const spread of [100, 200, 400, 800]) {
    const bands: number[] = []
    for (let b = center - spread; b <= center + spread; b += 100) if (b >= 400 && b <= 2800) bands.push(b)
    const pool = (await Promise.all(bands.map(loadBand)))
      .flat()
      .filter((p) => Math.abs(p.rating - rating) <= spread + 50)
      .filter((p) => !exclude.has(p.id) && (theme === 'all' || p.themes.includes(theme)))
    if (pool.length) return pool[Math.floor(Math.random() * pool.length)]
  }
  return null
}

// ---- Player stats (saved in the browser) ---------------------------------------

export type Attempt = { id: string; rating: number; solved: boolean; at: number }
export type PuzzleStats = { rating: number; played: number; streak: number; best: number; history: Attempt[] }

const STATS_KEY = 'outpost.puzzleStats'

export function loadStats(): PuzzleStats {
  try {
    const s = JSON.parse(localStorage.getItem(STATS_KEY) ?? '')
    if (typeof s.rating === 'number') return s
  } catch {
    /* first visit */
  }
  return { rating: 1000, played: 0, streak: 0, best: 0, history: [] }
}

/** Elo-style update; moves faster during the first 20 puzzles so it finds your level quickly. */
export function recordAttempt(stats: PuzzleStats, puzzle: Puzzle, solved: boolean): { stats: PuzzleStats; delta: number } {
  const expected = 1 / (1 + 10 ** ((puzzle.rating - stats.rating) / 400))
  const k = stats.played < 20 ? 64 : 24
  const delta = Math.round(k * ((solved ? 1 : 0) - expected))
  const streak = solved ? stats.streak + 1 : 0
  const next: PuzzleStats = {
    rating: Math.max(100, stats.rating + delta),
    played: stats.played + 1,
    streak,
    best: Math.max(stats.best, streak),
    history: [{ id: puzzle.id, rating: puzzle.rating, solved, at: Date.now() }, ...stats.history].slice(0, 200),
  }
  localStorage.setItem(STATS_KEY, JSON.stringify(next))
  return { stats: next, delta }
}

// ---- Puzzles from your own games ------------------------------------------------

const MINE_KEY = 'outpost.myPuzzles'
const MINE_DONE_KEY = 'outpost.myPuzzlesSolved'

export function loadMyPuzzles(): Puzzle[] {
  try {
    return JSON.parse(localStorage.getItem(MINE_KEY) ?? '[]')
  } catch {
    return []
  }
}

/** Add puzzles (replacing any with the same id), newest first. */
export function saveMyPuzzles(add: Puzzle[]) {
  const ids = new Set(add.map((p) => p.id))
  const merged = [...add, ...loadMyPuzzles().filter((p) => !ids.has(p.id))].slice(0, 500)
  localStorage.setItem(MINE_KEY, JSON.stringify(merged))
}

export function loadMySolved(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(MINE_DONE_KEY) ?? '[]'))
  } catch {
    return new Set()
  }
}

export function markMySolved(id: string) {
  const s = loadMySolved()
  s.add(id)
  localStorage.setItem(MINE_DONE_KEY, JSON.stringify([...s]))
}
