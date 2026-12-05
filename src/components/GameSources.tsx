import { useState } from 'react'
import { fetchRecentGames, resultFor, type ChessComGame } from '../lib/chesscom'

type Props = {
  onLoadPgn: (pgn: string, perspective?: string, url?: string) => void
  activeUrl: string | null
}

const USER_KEY = 'matelab.chesscomUser'

export function GameSources({ onLoadPgn, activeUrl }: Props) {
  const [username, setUsername] = useState(() => localStorage.getItem(USER_KEY) ?? '')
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
    <section className="sources">
      <div className="section-head">
        <span className="label">Your Chess.com games</span>
      </div>
      <form
        className="inline-form"
        onSubmit={(e) => {
          e.preventDefault()
          void load()
        }}
      >
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Username"
          aria-label="Chess.com username"
        />
        <button type="submit" className="primary" disabled={loading}>
          {loading ? 'Loading' : 'Load'}
        </button>
      </form>
      {error && <p className="error small">{error}</p>}

      <ol className="gamelist">
        {games.map((g) => {
          const iAmWhite = g.white.username.toLowerCase() === me
          const opp = iAmWhite ? g.black : g.white
          const res = resultFor(g, me)
          return (
            <li key={g.url}>
              <button className={`game-row ${activeUrl === g.url ? 'on' : ''}`} onClick={() => g.pgn && onLoadPgn(g.pgn, me, g.url)}>
                <span className={`game-result ${res}`} title={res}>{res === 'win' ? 'W' : res === 'loss' ? 'L' : '½'}</span>
                <span className="game-main">
                  <span className="game-opp">
                    <span className={`piece-dot ${iAmWhite ? 'white' : 'black'}`} aria-label={iAmWhite ? 'You played White' : 'You played Black'} />
                    {opp.username}
                  </span>
                  <span className="game-meta mono">
                    {opp.rating} · {g.time_class} · {new Date(g.end_time * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      {!games.length && !loading && !error && (
        <p className="muted small">Enter your username to see your recent games.</p>
      )}

      <div className="section-head">
        <span className="label">Other games</span>
      </div>
      <div className="inline-form">
        <label className="button">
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
        <button onClick={() => setPasteOpen((o) => !o)}>Paste PGN</button>
      </div>
      {pasteOpen && (
        <div className="paste">
          <textarea value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="[Event &quot;Casual game&quot;] 1. e4 e5 2. Nf3 …" rows={6} />
          <button
            className="primary"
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
    </section>
  )
}
