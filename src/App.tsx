import { useRef, useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import HomePage from './pages/HomePage'
import ReviewPage, { type ReviewHandle } from './pages/ReviewPage'
import PuzzlesPage, { type PuzzlesHandle } from './pages/PuzzlesPage'
import { currentTheme, setTheme, type Theme } from './lib/theme'
import './App.css'

type Tab = 'home' | 'review' | 'puzzles'
const TABS: { key: Tab; label: string }[] = [
  { key: 'home', label: 'Home' },
  { key: 'review', label: 'Review' },
  { key: 'puzzles', label: 'Puzzles' },
]

export default function App() {
  const [tab, setTab] = useState<Tab>('home')
  const [activeUrl, setActiveUrl] = useState<string | null>(null)
  const reviewRef = useRef<ReviewHandle>(null)
  const puzzlesRef = useRef<PuzzlesHandle>(null)
  const [puzzleTheme, setPuzzleTheme] = useState('all')
  const [theme, setThemeState] = useState<Theme>(currentTheme)

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    setThemeState(next)
  }

  return (
    <div className="app">
      <header className="masthead">
        <span className="wordmark">MateLab</span>
        <span className="masthead-rule" aria-hidden="true" />
        <nav className="nav" aria-label="Sections">
          {TABS.map((t, i) => (
            <span key={t.key} className="nav-item">
              {i > 0 && <span className="nav-sep" aria-hidden="true">·</span>}
              <button className={tab === t.key ? 'on' : ''} onClick={() => setTab(t.key)} aria-current={tab === t.key ? 'page' : undefined}>
                {t.label}
              </button>
            </span>
          ))}
        </nav>
        <button
          className="ghost theme-toggle"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
        >
          {theme === 'dark' ? <Sun size={16} strokeWidth={1.6} /> : <Moon size={16} strokeWidth={1.6} />}
        </button>
      </header>

      {/* All pages stay mounted so switching tabs keeps your games, loaded review and puzzle. */}
      <div className="page" hidden={tab !== 'home'}>
        <HomePage
          activeUrl={activeUrl}
          onOpen={(dest) => {
            if (dest === 'mistakes') puzzlesRef.current?.openMode('mine')
            setTab(dest === 'mistakes' ? 'puzzles' : dest)
          }}
          onLoadPgn={(pgn, perspective, url) => {
            reviewRef.current?.loadPgn(pgn, perspective) // a bad PGN shows its error on the Review page
            setActiveUrl(url ?? null)
            setTab('review')
          }}
        />
      </div>
      <div className="page" hidden={tab !== 'review'}>
        <ReviewPage
          ref={reviewRef}
          active={tab === 'review'}
          onHome={() => setTab('home')}
          onPractice={(t) => {
            setPuzzleTheme(t)
            setTab('puzzles')
          }}
        />
      </div>
      <div className="page" hidden={tab !== 'puzzles'}>
        <PuzzlesPage ref={puzzlesRef} active={tab === 'puzzles'} theme={puzzleTheme} onThemeChange={setPuzzleTheme} />
      </div>
    </div>
  )
}
