import { useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import ReviewPage from './pages/ReviewPage'
import PuzzlesPage from './pages/PuzzlesPage'
import { currentTheme, setTheme, type Theme } from './lib/theme'
import './App.css'

type Tab = 'review' | 'puzzles'
const TABS: { key: Tab; label: string }[] = [
  { key: 'review', label: 'Review' },
  { key: 'puzzles', label: 'Puzzles' },
]

export default function App() {
  const [tab, setTab] = useState<Tab>('review')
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

      {/* Both pages stay mounted so switching tabs keeps your loaded game and puzzle. */}
      <div className="page" hidden={tab !== 'review'}>
        <ReviewPage
          active={tab === 'review'}
          onPractice={(t) => {
            setPuzzleTheme(t)
            setTab('puzzles')
          }}
        />
      </div>
      <div className="page" hidden={tab !== 'puzzles'}>
        <PuzzlesPage active={tab === 'puzzles'} theme={puzzleTheme} onThemeChange={setPuzzleTheme} />
      </div>
    </div>
  )
}
