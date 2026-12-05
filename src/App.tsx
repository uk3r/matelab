import { useEffect, useRef, useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import HomePage from './pages/HomePage'
import AccountPage from './pages/AccountPage'
import SettingsPage from './pages/SettingsPage'
import AboutPage from './pages/AboutPage'
import ReviewPage, { type ReviewHandle } from './pages/ReviewPage'
import PuzzlesPage, { type PuzzlesHandle } from './pages/PuzzlesPage'
import OpeningsPage, { type OpeningRoute } from './pages/OpeningsPage'
import { currentTheme, setTheme, type Theme } from './lib/theme'
import { signOut, useSession } from './lib/account'
import './App.css'

type Tab = 'home' | 'review' | 'openings' | 'puzzles' | 'account' | 'settings' | 'about'

// The public source code (AGPL). Set once the repository exists.
const REPO_URL: string | null = 'https://github.com/uk3r/matelab'
const TABS: { key: Tab; label: string }[] = [
  { key: 'home', label: 'Home' },
  { key: 'review', label: 'Review' },
  { key: 'openings', label: 'Openings' },
  { key: 'puzzles', label: 'Puzzles' },
]

// Opening pages have links: #/openings, #/openings/<name>, #/openings/<name>/<n> for the nth line of that name,
// optionally with ?tab=learn|practice|drill, or ?at=<moves> for the repertoire builder and drill.
function parseHash(): OpeningRoute | null {
  const m = location.hash.match(/^#\/openings(?:\/([^/?]+)(?:\/(\d+))?)?\/?(?:\?(.*))?$/)
  return m ? { slug: m[1] ?? null, k: m[2] ? Number(m[2]) - 1 : 0, ...(m[3] ? { q: m[3] } : {}) } : null
}
const routeHash = (r: OpeningRoute) => `#/openings${r.slug ? `/${r.slug}` : ''}${r.k ? `/${r.k + 1}` : ''}${r.q ? `?${r.q}` : ''}`

export default function App() {
  const [tab, setTab] = useState<Tab>(() => (parseHash() ? 'openings' : 'home'))
  const [opening, setOpening] = useState<OpeningRoute>(() => parseHash() ?? { slug: null, k: 0 })
  const reviewRef = useRef<ReviewHandle>(null)
  const puzzlesRef = useRef<PuzzlesHandle>(null)
  const session = useSession()
  const [puzzleTheme, setPuzzleTheme] = useState('all')
  const [theme, setThemeState] = useState<Theme>(currentTheme)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  // Close the account menu on any click outside it.
  useEffect(() => {
    if (!menuOpen) return
    const close = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [menuOpen])
  const go = (t: Tab) => { setTab(t); setMenuOpen(false) }

  // Following an opening link (or Back/Forward) opens that page; other tabs keep the address bare.
  const lastTab = useRef<Tab>('home') // where Back returns to from an opening page
  useEffect(() => {
    const onHash = () => {
      const r = parseHash()
      if (r) { setOpening(r); setTab('openings'); window.scrollTo(0, 0) }
      else if (!location.hash) setTab((t) => (t === 'openings' ? lastTab.current : t))
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  useEffect(() => {
    if (tab !== 'openings') lastTab.current = tab
    const want = tab === 'openings' ? routeHash(opening) : ''
    if (location.hash !== want) history.replaceState(null, '', want || location.pathname + location.search)
  }, [tab, opening])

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
        <div className="account-menu-wrap" ref={menuRef}>
          <button
            className={`account-chip ${session ? 'in' : ''}`}
            onClick={() => setMenuOpen((o) => !o)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label={session ? `Account: ${session.user.email}` : 'Sign in and settings'}
            title={session ? session.user.email : undefined}
          >
            {session ? (session.user.email ?? '?')[0].toUpperCase() : 'Sign in'}
          </button>
          {menuOpen && (
            <div className="account-menu" role="menu">
              {session && <span className="account-menu-email mono">{session.user.email}</span>}
              <button role="menuitem" onClick={() => go('settings')}>Board &amp; pieces</button>
              <button role="menuitem" onClick={() => go('account')}>{session ? 'Account' : 'Sign in'}</button>
              {session && <button role="menuitem" onClick={() => void signOut()}>Sign out</button>}
            </div>
          )}
        </div>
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
      {tab === 'settings' && <SettingsPage />}
      {tab === 'about' && <AboutPage repoUrl={REPO_URL} />}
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
      <div className="page" hidden={tab !== 'openings'}>
        <OpeningsPage
          route={opening}
          active={tab === 'openings'}
          onLoadPgn={(pgn, perspective) => {
            reviewRef.current?.loadPgn(pgn, perspective)
            setTab('review')
          }}
        />
      </div>
      <div className="page" hidden={tab !== 'puzzles'}>
        <PuzzlesPage ref={puzzlesRef} active={tab === 'puzzles'} theme={puzzleTheme} onThemeChange={setPuzzleTheme} />
      </div>
    </div>
  )
}
