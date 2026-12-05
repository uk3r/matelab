import { RecentGames } from '../components/RecentGames'
import { useGames } from '../lib/games'
import { useSession } from '../lib/account'
import { loadMyPuzzles, loadMySolved, loadStats } from '../lib/puzzles'

type Dest = 'review' | 'puzzles' | 'mistakes' | 'account' | 'about'
type Props = {
  onOpen: (dest: Dest) => void
  onLoadPgn: (pgn: string, perspective?: string, url?: string) => void
}

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

/** The front page: one centered column, the sections as a ruled index, then your latest games. */
export default function HomePage({ onOpen, onLoadPgn }: Props) {
  const { username, games, loading, error } = useGames()
  const session = useSession()
  const stats = loadStats()
  const solved = loadMySolved()
  const mistakes = loadMyPuzzles().filter((p) => !solved.has(p.id)).length

  const sections = [
    { key: 'review', title: 'Review a game', note: 'Every move checked by Stockfish, explained at your level.', meta: null },
    { key: 'puzzles', title: 'Puzzles', note: 'Rated tactics from the Lichess database, by theme.', meta: String(stats.rating) },
    { key: 'mistakes', title: 'Your mistakes', note: 'Positions from your own games where one move was clearly best.', meta: mistakes ? String(mistakes) : null },
  ] as const

  return (
    <main className="home">
      <h1 className="home-greeting">{greeting()}{username ? `, ${username}` : ''}.</h1>

      <ol className="home-index">
        {sections.map((s) => (
          <li key={s.key}>
            <button className="home-entry" onClick={() => onOpen(s.key)}>
              <span className="home-entry-title">{s.title}</span>
              <span className="home-entry-note">{s.note}</span>
              {s.meta && <span className="home-entry-meta mono">{s.meta}</span>}
            </button>
          </li>
        ))}
        <li>
          <div className="home-entry disabled" aria-disabled="true">
            <span className="home-entry-title">Openings</span>
            <span className="home-entry-note">Build a repertoire and drill it.</span>
            <span className="home-entry-meta label">Coming soon</span>
          </div>
        </li>
      </ol>

      <section className="sources">
        <div className="section-head">
          <span className="label">Recent games</span>
          {username && <button className="link small" onClick={() => onOpen('review')}>See all games →</button>}
        </div>
        {!username ? (
          <p className="body">
            <button className="link" onClick={() => onOpen('account')}>{session ? 'Link your Chess.com account' : 'Create an account'}</button>
            <span className="muted"> to see your recent games here.</span>
          </p>
        ) : loading && !games.length ? (
          <p className="label">Loading games…</p>
        ) : error ? (
          <p className="error small">{error}</p>
        ) : (
          <RecentGames games={games} me={username.toLowerCase()} onLoadPgn={onLoadPgn} />
        )}
      </section>

      <footer className="site-footer">
        <button className="link" onClick={() => onOpen('about')}>About, credits &amp; privacy</button>
        <span className="label">Free and open-source · AGPL-3.0</span>
      </footer>
    </main>
  )
}
