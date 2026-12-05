import { useState } from 'react'
import ReviewPage from './pages/ReviewPage'
import PuzzlesPage from './pages/PuzzlesPage'
import './App.css'

type Tab = 'review' | 'puzzles'

export default function App() {
  const [tab, setTab] = useState<Tab>('review')
  const [puzzleTheme, setPuzzleTheme] = useState('all')

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">Outpost</span>
        <nav className="tabs">
          <button className={tab === 'review' ? 'on' : ''} onClick={() => setTab('review')}>Review</button>
          <button className={tab === 'puzzles' ? 'on' : ''} onClick={() => setTab('puzzles')}>Puzzles</button>
        </nav>
      </header>
      {/* Both pages stay mounted so switching tabs keeps your loaded game and puzzle. */}
      <div className="page" hidden={tab !== 'review'}>
        <ReviewPage
          active={tab === 'review'}
          onPractice={(theme) => {
            setPuzzleTheme(theme)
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
