import { useState } from 'react'
import { resultFor, type ChessComGame } from '../lib/chesscom'
import { byTimeControl, formatTimeControl, loadGames, timeClassLabel, useGames } from '../lib/games'

type Props = {
  onLoadPgn: (pgn: string, perspective?: string, url?: string) => void
  activeUrl: string | null
  onEmptyBoard: () => void
}

const SHOWN = 8

/** The Review page's game picker: your games by time control (most played first), plus PGN import. */
export function GameSources({ onLoadPgn, activeUrl, onEmptyBoard }: Props) {
  const { username: saved, games, loading, error } = useGames()
  const [username, setUsername] = useState(saved)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasted, setPasted] = useState('')

  const load = () => loadGames(username)

  const loadFile = async (file: File) => {
    const text = await file.text()
    // A .pgn file can hold many games; load the first one.
    onLoadPgn(text.split(/\r?\n\s*\r?\n(?=\[Event )/)[0])
  }

  const me = saved.trim().toLowerCase()

  const row = (g: ChessComGame) => {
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
              {opp.rating} · {formatTimeControl(g.time_control)} · {new Date(g.end_time * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              {!g.rated && <span className="casual-tag">Casual</span>}
            </span>
          </span>
        </button>
      </li>
    )
  }

  return (
    <section className="sources">
      <h1 className="home-greeting">Choose a game to review.</h1>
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

      {loading && <p className="label">Loading games…</p>}
      {byTimeControl(games).map(({ key, games: list }) => {
        const open = expanded.has(key)
        return (
          <section key={key} className="tc-section">
            <div className="tc-head">
              <span className="tc-title">{timeClassLabel(key)}</span>
              <span className="mono muted small">{list.length} games</span>
            </div>
            <ol className="gamelist">{(open ? list : list.slice(0, SHOWN)).map(row)}</ol>
            {list.length > SHOWN && (
              <button className="link tc-more" onClick={() => setExpanded((s) => {
                const n = new Set(s)
                if (open) n.delete(key); else n.add(key)
                return n
              })}>
                {open ? 'Show fewer' : `Show all ${list.length}`}
              </button>
            )}
          </section>
        )
      })}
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
        <button className="ghost" onClick={onEmptyBoard}>Analyze a position</button>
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
