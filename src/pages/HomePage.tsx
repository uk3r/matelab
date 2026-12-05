import { GameSources } from '../components/GameSources'
import { loadMyPuzzles, loadMySolved, loadStats } from '../lib/puzzles'

type Props = {
  onOpen: (dest: 'review' | 'puzzles' | 'mistakes') => void
  onLoadPgn: (pgn: string, perspective?: string, url?: string) => void
  activeUrl: string | null
}

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

/** The front page: one centered column, the sections as a ruled index, then your games. */
export default function HomePage({ onOpen, onLoadPgn, activeUrl }: Props) {
  const user = localStorage.getItem('matelab.chesscomUser')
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
      <h1 className="home-greeting">{greeting()}{user ? `, ${user}` : ''}.</h1>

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

      <GameSources onLoadPgn={onLoadPgn} activeUrl={activeUrl} />
    </main>
  )
}
