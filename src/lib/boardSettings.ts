// Board & pieces settings: saved in this browser and, when signed in, to the account
// (lib/account.ts syncs the `matelab.boardSettings` key).
import { useSyncExternalStore } from 'react'

export type BoardTheme = 'walnut' | 'brown' | 'green' | 'blue' | 'slate' | 'rosewood'
export type BoardSettings = {
  theme: BoardTheme
  pieces: string
  coords: 'inside' | 'outside' | 'off'
  lastMove: boolean
  moveDots: boolean
  animation: 'fast' | 'normal' | 'off'
}

export const BOARD_THEMES: { key: BoardTheme; label: string; light: string; dark: string }[] = [
  { key: 'walnut', label: 'Walnut', light: '#d9bf94', dark: '#8b5e3c' },
  { key: 'brown', label: 'Classic brown', light: '#f0d9b5', dark: '#b58863' },
  { key: 'green', label: 'Tournament green', light: '#ebecd0', dark: '#779556' },
  { key: 'blue', label: 'Ice blue', light: '#dee3e6', dark: '#8ca2ad' },
  { key: 'slate', label: 'Slate gray', light: '#d6d8dc', dark: '#7d8796' },
  { key: 'rosewood', label: 'Rosewood', light: '#ecd3c2', dark: '#9b5a4b' },
]

/** Piece sets in public/pieces (licenses in public/pieces/CREDITS.md). */
export const PIECE_SETS: { key: string; label: string }[] = [
  { key: 'cburnett', label: 'Cburnett' },
  { key: 'merida', label: 'Merida' },
  { key: 'chessnut', label: 'Chessnut' },
  { key: 'fantasy', label: 'Fantasy' },
  { key: 'spatial', label: 'Spatial' },
  { key: 'celtic', label: 'Celtic' },
  { key: 'pirouetti', label: 'Pirouetti' },
  { key: 'pixel', label: 'Pixel' },
  { key: 'papercut', label: 'Papercut' },
  { key: 'firi', label: 'Firi' },
]

export const ANIMATION_MS = { fast: 100, normal: 180, off: 0 } as const

const KEY = 'matelab.boardSettings'
const DEFAULTS: BoardSettings = { theme: 'walnut', pieces: 'cburnett', coords: 'inside', lastMove: true, moveDots: true, animation: 'normal' }

function read(): BoardSettings {
  try {
    const s = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } as BoardSettings
    if (!BOARD_THEMES.some((t) => t.key === s.theme)) s.theme = DEFAULTS.theme
    if (!PIECE_SETS.some((p) => p.key === s.pieces)) s.pieces = DEFAULTS.pieces
    return s
  } catch {
    return DEFAULTS
  }
}

let current = read()
const listeners = new Set<() => void>()
const applyTheme = () => { document.documentElement.dataset.board = current.theme }
applyTheme()

export function useBoardSettings(): BoardSettings {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => current)
}

export function updateBoardSettings(patch: Partial<BoardSettings>) {
  current = { ...current, ...patch }
  localStorage.setItem(KEY, JSON.stringify(current))
  applyTheme()
  listeners.forEach((l) => l())
}
