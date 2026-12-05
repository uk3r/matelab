import { useState } from 'react'
import { fetchRecentGames, resultFor, type ChessComGame } from '../lib/chesscom'

type Props = {
  onLoadPgn: (pgn: string, perspective?: string) => void
  activeUrl: string | null
}

const USER_KEY = 'outpost.chesscomUser'

export function GameSources({ onLoadPgn, activeUrl }: Props) {
  const [username, setUsername] = useState(() => localStorage.getItem(USER_KEY) ?? 'uk3r')
  const [games, setGames] = useState<ChessComGame[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasted, setPasted] = useState('')

  const load = async () => {
    if (!username.trim()) return
    setLoading(true)
    setError(null)
    try {
      localStorage.setItem(USER_KEY, username.trim())
      setGames(await fetchRecentGames(username))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load games.')
    } finally {
      setLoading(false)
    }
  }

  const loadFile = async (file: File) => {
    const text = await file.text()
    // A .pgn file can hold many games; load the first one.
    onLoadPgn(text.split(/\r?\n\s*\r?\n(?=\[Event )/)[0])
  }

  const me = username.trim().toLowerCase()

  return (
    <aside className="panel sources">
      <h2>Chess.com games</h2>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          void load()
        }}
      >
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Chess.com username"
          aria-label="Chess.com username"
        />
        <button type="submit" disabled={loading}>
          {loading ? 'Loading…' : 'Load'}
        </button>
      </form>
      {error && <p className="error small">{error}</p>}

      <div className="gamelist">
        {games.map((g) => {
          const iAmWhite = g.white.username.toLowerCase() === me
          const opp = iAmWhite ? g.black : g.white
          const res = resultFor(g, me)
          return (
            <button
              key={g.url}
              className={`game-item ${activeUrl === g.url ? 'active' : ''}`}
              onClick={() => g.pgn && onLoadPgn(g.pgn, me)}
            >
              <span className={`result-dot ${res}`} title={res} />
              <span className="game-main">
                <span className="game-opp">
                  <span className={`piece-dot ${iAmWhite ? 'white' : 'black'}`} />
                  {opp.username} <span className="muted">({opp.rating})</span>
                </span>
                <span className="muted small">
                  {g.time_class} · {new Date(g.end_time * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                </span>
              </span>
            </button>
          )
        })}
        {!games.length && !loading && !error && (
          <p className="muted small">Load your recent games, then pick one to review.</p>
        )}
      </div>

      <h2>Other games</h2>
      <div className="row">
        <label className="button secondary">
          Upload PGN
          <input
            type="file"
            accept=".pgn,text/plain"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void loadFile(f)
              e.target.value = ''
            }}
          />
        </label>
        <button className="secondary" onClick={() => setPasteOpen((o) => !o)}>
          Paste PGN
        </button>
      </div>
      {pasteOpen && (
        <div className="paste">
          <textarea value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="Paste a PGN here" rows={6} />
          <button
            onClick={() => {
              onLoadPgn(pasted)
              setPasteOpen(false)
            }}
            disabled={!pasted.trim()}
          >
            Load game
          </button>
        </div>
      )}
    </aside>
  )
}
