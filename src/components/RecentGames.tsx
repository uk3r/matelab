import { useMemo } from 'react'
import { Chess } from 'chess.js'
import { Board } from './Board'
import { resultFor, type ChessComGame } from '../lib/chesscom'
import { formatTimeControl, timeClassLabel } from '../lib/games'

/** A position from after the opening (move 10 on), picked from the game's URL so it stays the same each visit. */
function snapshotFen(pgn: string, seed: string): string {
  const c = new Chess()
  try { c.loadPgn(pgn) } catch { return c.fen() }
  const moves = c.history()
  let hash = 0
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  const from = Math.min(20, moves.length)
  const ply = from + (moves.length > from ? hash % (moves.length - from + 1) : 0)
  const replay = new Chess()
  for (const m of moves.slice(0, ply)) replay.move(m)
  return replay.fen()
}

function Recent({ game, me, onOpen }: { game: ChessComGame; me: string; onOpen: () => void }) {
  const fen = useMemo(() => snapshotFen(game.pgn ?? '', game.url), [game.pgn, game.url])
  const iAmWhite = game.white.username.toLowerCase() === me
  const opp = iAmWhite ? game.black : game.white
  const res = resultFor(game, me)
  return (
    <li>
      <button className="recent" onClick={onOpen} aria-label={`Review your game against ${opp.username}`}>
        <span className="recent-board">
          <Board
            options={{
              position: fen,
              boardOrientation: iAmWhite ? 'white' : 'black',
              allowDragging: false,
              showNotation: false,
              animationDurationInMs: 0,
              id: `recent-${game.url}`,
            }}
          />
        </span>
        <span className="recent-line">
          <span className={`game-result ${res}`}>{res === 'win' ? 'W' : res === 'loss' ? 'L' : '½'}</span>
          <span className="game-main">
            <span className="game-opp">{opp.username} <span className="mono muted small">{opp.rating}</span></span>
            <span className="game-meta mono">
              {timeClassLabel(game.time_class)} · {formatTimeControl(game.time_control)} · {new Date(game.end_time * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              {!game.rated && <span className="casual-tag">Casual</span>}
            </span>
          </span>
        </span>
      </button>
    </li>
  )
}

/** Home's three most recent games, each with a board showing a moment from the game. */
export function RecentGames({ games, me, onLoadPgn }: { games: ChessComGame[]; me: string; onLoadPgn: (pgn: string, perspective: string, url: string) => void }) {
  return (
    <ol className="recent-list">
      {games.slice(0, 3).map((g) => (
        <Recent key={g.url} game={g} me={me} onOpen={() => g.pgn && onLoadPgn(g.pgn, me, g.url)} />
      ))}
    </ol>
  )
}
