import { useRef, useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import HomePage from './pages/HomePage'
import AccountPage from './pages/AccountPage'
import ReviewPage, { type ReviewHandle } from './pages/ReviewPage'
import PuzzlesPage, { type PuzzlesHandle } from './pages/PuzzlesPage'
import { currentTheme, setTheme, type Theme } from './lib/theme'
import { useSession } from './lib/account'
import './App.css'

type Tab = 'home' | 'review' | 'puzzles' | 'account'
const TABS: { key: Tab; label: string }[] = [
  { key: 'home', label: 'Home' },
  { key: 'review', label: 'Review' },
  { key: 'puzzles', label: 'Puzzles' },
]

export default function App() {
  const [tab, setTab] = useState<Tab>('home')
  const reviewRef = useRef<ReviewHandle>(null)
  const puzzlesRef = useRef<PuzzlesHandle>(null)
  const session = useSession()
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
          className={`account-chip ${session ? 'in' : ''}`}
          onClick={() => setTab('account')}
          aria-label={session ? `Account: ${session.user.email}` : 'Sign in'}
          title={session ? session.user.email : 'Sign in'}
        >
          {session ? (session.user.email ?? '?')[0].toUpperCase() : 'Sign in'}
        </button>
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
          onOpen={(dest) => {
            if (dest === 'mistakes') puzzlesRef.current?.openMode('mine')
            if (dest === 'review') reviewRef.current?.showPicker()
            setTab(dest === 'mistakes' ? 'puzzles' : dest)
          }}
          onLoadPgn={(pgn, perspective) => {
            reviewRef.current?.loadPgn(pgn, perspective)
            setTab('review')
          }}
        />
      </div>
      {tab === 'account' && <AccountPage onDone={() => setTab('home')} />}
      <div className="page" hidden={tab !== 'review'}>
        <ReviewPage
          ref={reviewRef}
          active={tab === 'review'}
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
