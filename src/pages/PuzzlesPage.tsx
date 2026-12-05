import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Chess, type Move } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import {
  THEMES, loadMyPuzzles, loadMySolved, loadStats, markMySolved, pickPuzzle, recordAttempt, themeLabel,
  type Puzzle, type PuzzleStats,
} from '../lib/puzzles'

type Props = { active: boolean; theme: string; onThemeChange: (t: string) => void }
type Status = 'loading' | 'empty' | 'opponent' | 'yourTurn' | 'wrong' | 'solved' | 'failed'
type Mode = 'rated' | 'mine'

function applyUci(fen: string, uci: string): { fen: string; move: Move } | null {
  const c = new Chess(fen)
  try {
    const move = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    return { fen: c.fen(), move }
  } catch {
    return null
  }
}

export default function PuzzlesPage({ active, theme, onThemeChange }: Props) {
  const [mode, setMode] = useState<Mode>('rated')
  const [stats, setStats] = useState<PuzzleStats>(loadStats)
  const [mine, setMine] = useState<Puzzle[]>(loadMyPuzzles)
  const [mySolved, setMySolved] = useState<Set<string>>(loadMySolved)

  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [fen, setFen] = useState('8/8/8/8/8/8/8/8 w - - 0 1')
  const [step, setStep] = useState(0)
  const [status, setStatus] = useState<Status>('loading')
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null)
  const [hint, setHint] = useState<string | null>(null)
  const [hintUsed, setHintUsed] = useState(false)
  const [delta, setDelta] = useState<number | null>(null)
  const [progressMsg, setProgressMsg] = useState<string | null>(null)

  const recorded = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const started = useRef(false)

  const solver: 'w' | 'b' = useMemo(() => {
    if (!puzzle) return 'w'
    const toMove = puzzle.fen.split(' ')[1] as 'w' | 'b'
    // Lichess puzzles open with the opponent's move, so you play the other side.
    return puzzle.source === 'lichess' ? (toMove === 'w' ? 'b' : 'w') : toMove
  }, [puzzle])

  // ---- Starting puzzles -------------------------------------------------------
  const start = useCallback((p: Puzzle) => {
    window.clearTimeout(timer.current)
    recorded.current = false
    setPuzzle(p)
    setFen(p.fen)
    setStep(0)
    setLastMove(null)
    setHint(null)
    setHintUsed(false)
    setDelta(null)
    setProgressMsg(null)
    if (p.source === 'lichess') {
      setStatus('opponent')
      timer.current = window.setTimeout(() => {
        const r = applyUci(p.fen, p.moves[0])
        if (!r) return
        setFen(r.fen)
        setLastMove(r.move)
        setStep(1)
        setStatus('yourTurn')
      }, 700)
    } else {
      setStatus('yourTurn')
    }
  }, [])

  const next = useCallback(
    async (m: Mode = mode, t: string = theme) => {
      setStatus('loading')
      if (m === 'mine') {
        const list = loadMyPuzzles()
        setMine(list)
        const solved = loadMySolved()
        const p = list.find((x) => !solved.has(x.id) && x.id !== puzzle?.id) ?? list.find((x) => !solved.has(x.id))
        if (p) start(p)
        else setStatus('empty')
        return
      }
      const exclude = new Set(loadStats().history.map((h) => h.id))
      const p = await pickPuzzle(loadStats().rating, t, exclude)
      if (p) start(p)
      else setStatus('empty')
    },
    [mode, theme, puzzle?.id, start],
  )

  // First visit to the tab: load a puzzle. Coming back: refresh your-game puzzles.
  useEffect(() => {
    if (!active) return
    setMine(loadMyPuzzles())
    setMySolved(loadMySolved())
    if (!started.current) {
      started.current = true
      void next()
    }
  }, [active, next])

  // A theme picked elsewhere (e.g. "Practice" in a review) loads a matching puzzle.
  const lastTheme = useRef(theme)
  useEffect(() => {
    if (theme === lastTheme.current) return
    lastTheme.current = theme
    setMode('rated')
    void next('rated', theme)
  }, [theme, next])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  // ---- Results ------------------------------------------------------------------
  const finish = (solved: boolean) => {
    if (!puzzle || recorded.current) return
    recorded.current = true
    if (puzzle.source === 'lichess') {
      const r = recordAttempt(stats, puzzle, solved && !hintUsed)
      setStats(r.stats)
      setDelta(r.delta)
    } else if (solved) {
      markMySolved(puzzle.id)
      setMySolved(loadMySolved())
    }
  }

  // ---- Playing moves ------------------------------------------------------------
  const onPieceDrop = ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) => {
    if (!puzzle || !targetSquare || (status !== 'yourTurn' && status !== 'wrong')) return false
    const c = new Chess(fen)
    let mv: Move
    try {
      mv = c.move({ from: sourceSquare, to: targetSquare, promotion: 'q' })
    } catch {
      return false
    }
    const expected = puzzle.moves[step]
    const uci = mv.from + mv.to + (mv.promotion ?? '')
    const correct = uci === expected || (mv.from + mv.to === expected.slice(0, 4)) || c.isCheckmate()

    if (!correct) {
      finish(false)
      setStatus('wrong')
      setProgressMsg(null)
      return false
    }

    let nextFen = c.fen()
    // Promotion to something other than a queen: replay with the solution's piece.
    if (expected.length === 5 && uci !== expected) nextFen = applyUci(fen, expected)?.fen ?? nextFen
    setFen(nextFen)
    setLastMove(mv)
    setHint(null)
    const idx = step + 1
    if (idx >= puzzle.moves.length || c.isCheckmate()) {
      finish(true)
      setStep(puzzle.moves.length)
      setStatus('solved')
      return true
    }
    setStep(idx)
    setStatus('opponent')
    setProgressMsg('Correct! Keep going…')
    timer.current = window.setTimeout(() => {
      const r = applyUci(nextFen, puzzle.moves[idx])
      if (!r) return
      setFen(r.fen)
      setLastMove(r.move)
      setStep(idx + 1)
      setStatus('yourTurn')
    }, 500)
    return true
  }

  const showHint = () => {
    if (!puzzle || step >= puzzle.moves.length) return
    setHint(puzzle.moves[step].slice(0, 2))
    setHintUsed(true)
  }

  const showSolution = () => {
    if (!puzzle) return
    finish(false)
    window.clearTimeout(timer.current)
    setHint(null)
    setStatus('failed')
    let f = fen
    let i = step
    const playNext = () => {
      if (i >= puzzle.moves.length) return
      const r = applyUci(f, puzzle.moves[i])
      if (!r) return
      f = r.fen
      i++
      setFen(f)
      setLastMove(r.move)
      setStep(i)
      timer.current = window.setTimeout(playNext, 700)
    }
    playNext()
  }

  // ---- Board decoration -------------------------------------------------------------
  const squareStyles = useMemo(() => {
    const s: Record<string, React.CSSProperties> = {}
    if (lastMove) {
      s[lastMove.from] = { backgroundImage: 'linear-gradient(rgba(255,214,79,.35), rgba(255,214,79,.35))' }
      s[lastMove.to] = { backgroundImage: 'linear-gradient(rgba(255,214,79,.55), rgba(255,214,79,.55))' }
    }
    if (hint) s[hint] = { boxShadow: 'inset 0 0 0 4px #5b8bd9', backgroundImage: 'linear-gradient(rgba(91,139,217,.35), rgba(91,139,217,.35))' }
    return s
  }, [lastMove, hint])

  const done = status === 'solved' || status === 'failed'
  const recent = stats.history.slice(0, 20)
  const solvedRate = stats.history.length
    ? Math.round((stats.history.filter((h) => h.solved).length / stats.history.length) * 100)
    : null
  const mineOpen = mine.filter((p) => !mySolved.has(p.id)).length
  const sideName = solver === 'w' ? 'White' : 'Black'

  return (
    <main className="layout">
      <aside className="panel sources">
        <h2>Mode</h2>
        <div className="seg wide">
          <button className={mode === 'rated' ? 'on' : ''} onClick={() => { setMode('rated'); void next('rated') }}>
            Rated
          </button>
          <button className={mode === 'mine' ? 'on' : ''} onClick={() => { setMode('mine'); void next('mine') }}>
            Your mistakes ({mineOpen})
          </button>
        </div>

        {mode === 'rated' && (
          <>
            <div className="stat-big">
              <span className="muted small">Puzzle rating</span>
              <span className="stat-num">{stats.rating}</span>
              <span className="muted tiny">
                {stats.played} played{solvedRate !== null && ` · ${solvedRate}% solved`} · streak {stats.streak} (best {stats.best})
              </span>
            </div>
            {recent.length > 0 && (
              <div className="history-dots" title="Last 20 puzzles, newest first">
                {recent.map((h, i) => (
                  <span key={i} className={`hdot ${h.solved ? 'ok' : 'bad'}`} title={`${h.rating}: ${h.solved ? 'solved' : 'missed'}`} />
                ))}
              </div>
            )}
            <h2>Theme</h2>
            <div className="theme-list">
              {THEMES.map((t) => (
                <button
                  key={t.key}
                  className={`theme-btn ${theme === t.key ? 'on' : ''}`}
                  onClick={() => { onThemeChange(t.key); lastTheme.current = t.key; void next('rated', t.key) }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </>
        )}
        {mode === 'mine' && (
          <p className="muted small">
            Positions from your reviewed games where you went wrong and one move was clearly best. Review more of your games to add more.
            These don’t change your puzzle rating.
          </p>
        )}
      </aside>

      <section className="center">
        <div className={`puzzle-banner ${status}`}>
          {status === 'loading' && 'Loading puzzle…'}
          {status === 'empty' && (mode === 'mine' ? 'No puzzles from your games yet.' : 'No puzzles found for this theme.')}
          {status === 'opponent' && (progressMsg ?? 'Opponent is moving…')}
          {status === 'yourTurn' && `Your turn: find the best move for ${sideName}.`}
          {status === 'wrong' && 'Not quite. Try again.'}
          {status === 'solved' && 'Solved!'}
          {status === 'failed' && 'Here’s the solution.'}
        </div>
        <div className="board-wrap puzzle-board">
          <div className="board">
            <Chessboard
              options={{
                position: fen,
                boardOrientation: solver === 'w' ? 'white' : 'black',
                onPieceDrop,
                squareStyles,
                allowDrawingArrows: true,
                animationDurationInMs: 200,
                darkSquareStyle: { backgroundColor: '#7a8c6a' },
                lightSquareStyle: { backgroundColor: '#e9e6d4' },
              }}
            />
          </div>
        </div>
      </section>

      <aside className="panel analysis">
        <h2>Puzzle</h2>
        {status === 'empty' && mode === 'mine' && (
          <p className="small">Go to <strong>Review</strong>, load your Chess.com games and review a few. Your clear-cut mistakes show up here.</p>
        )}
        {puzzle && (
          <>
            {puzzle.note && <p className="small">{puzzle.note}</p>}
            <div className="row">
              <button className="secondary" onClick={showHint} disabled={done || status === 'opponent' || !!hint}>Hint</button>
              <button className="secondary" onClick={showSolution} disabled={done}>Show solution</button>
              <button onClick={() => void next()} className={done ? '' : 'secondary'}>{done ? 'Next puzzle' : 'Skip'}</button>
            </div>
            {hintUsed && !done && puzzle.source === 'lichess' && (
              <p className="muted tiny">Using a hint counts as a miss for your rating.</p>
            )}
            {done && (
              <div className="puzzle-result">
                {delta !== null && (
                  <p className={delta >= 0 ? 'gain' : 'loss'}>
                    Rating {stats.rating} ({delta >= 0 ? '+' : ''}{delta})
                  </p>
                )}
                <p className="small">
                  {puzzle.source === 'lichess' ? <>Puzzle rating <strong>{puzzle.rating}</strong></> : <>Your rating in that game: <strong>{puzzle.rating}</strong></>}
                </p>
                <div className="chips">
                  {puzzle.themes.filter((t) => t !== 'mine').map((t) => <span className="chip" key={t}>{themeLabel(t)}</span>)}
                </div>
                {puzzle.source === 'lichess' ? (
                  <a className="small" href={`https://lichess.org/training/${puzzle.id}`} target="_blank" rel="noreferrer">View on Lichess ↗</a>
                ) : puzzle.gameUrl ? (
                  <a className="small" href={puzzle.gameUrl} target="_blank" rel="noreferrer">Open the game on Chess.com ↗</a>
                ) : null}
              </div>
            )}
          </>
        )}
        <p className="muted tiny puzzle-credit">Rated puzzles come from the Lichess puzzle database (public domain).</p>
      </aside>
    </main>
  )
}
