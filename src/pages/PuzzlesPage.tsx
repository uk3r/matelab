import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import { Chess, type Move } from 'chess.js'
import { Board } from '../components/Board'
import {
  THEMES, loadMyPuzzles, loadMySolved, loadStats, markMySolved, pickPuzzle, recordAttempt, themeLabel,
  type Puzzle, type PuzzleStats,
} from '../lib/puzzles'

type Status = 'loading' | 'empty' | 'opponent' | 'yourTurn' | 'wrong' | 'solved' | 'failed'
type Mode = 'rated' | 'mine'
export type PuzzlesHandle = { openMode: (m: Mode) => void }
type Props = { active: boolean; theme: string; onThemeChange: (t: string) => void; ref?: Ref<PuzzlesHandle> }

function applyUci(fen: string, uci: string): { fen: string; move: Move } | null {
  const c = new Chess(fen)
  try {
    const move = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    return { fen: c.fen(), move }
  } catch {
    return null
  }
}

export default function PuzzlesPage({ active, theme, onThemeChange, ref }: Props) {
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

  // Home's "Your mistakes" opens this page straight into that mode.
  useImperativeHandle(ref, () => ({
    openMode: (m: Mode) => {
      started.current = true
      setMode(m)
      void next(m)
    },
  }), [next])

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
      s[lastMove.from] = { backgroundImage: 'linear-gradient(color-mix(in srgb, var(--sq-hi) 45%, transparent), color-mix(in srgb, var(--sq-hi) 45%, transparent))' }
      s[lastMove.to] = { backgroundImage: 'linear-gradient(color-mix(in srgb, var(--sq-hi) 75%, transparent), color-mix(in srgb, var(--sq-hi) 75%, transparent))' }
    }
    if (hint) s[hint] = { boxShadow: 'inset 0 0 0 3px var(--brass)' }
    return s
  }, [lastMove, hint])

  const done = status === 'solved' || status === 'failed'
  const recent = stats.history.slice(0, 20)
  const solvedRate = stats.history.length
    ? Math.round((stats.history.filter((h) => h.solved).length / stats.history.length) * 100)
    : null
  const mineOpen = mine.filter((p) => !mySolved.has(p.id)).length
  const sideName = solver === 'w' ? 'White' : 'Black'

  const headline: Record<Status, string> = {
    loading: 'Setting up the position…',
    empty: mode === 'mine' ? 'No puzzles from your games yet.' : 'No puzzles for this theme.',
    opponent: progressMsg ?? 'Your opponent moves.',
    yourTurn: 'Find the best move.',
    wrong: 'Not quite. Try again.',
    solved: 'Solved.',
    failed: 'Here’s the solution.',
  }

  return (
    <main className="layout">
      <section className="center">
        <div className={`puzzle-head ${status}`}>
          <span className="label brass">
            {puzzle ? `${puzzle.source === 'mine' ? 'From your game' : `Puzzle ${puzzle.id}`} · ${sideName} to move` : 'Puzzle'}
          </span>
          <p className="headline" aria-live="polite">{headline[status]}</p>
        </div>
        <div className="board-wrap puzzle-board">
          <div className="board">
            <Board
              options={{
                position: fen,
                boardOrientation: solver === 'w' ? 'white' : 'black',
                onPieceDrop,
                squareStyles,
                allowDrawingArrows: true,
              }}
            />
          </div>
        </div>
      </section>

      <aside className="report">
        <div className="section-head">
          <span className="label">Puzzles</span>
        </div>
        <div className="text-tabs" role="group" aria-label="Puzzle mode">
          <button className={mode === 'rated' ? 'on' : ''} onClick={() => { setMode('rated'); void next('rated') }}>Rated</button>
          <button className={mode === 'mine' ? 'on' : ''} onClick={() => { setMode('mine'); void next('mine') }}>
            Your mistakes <span className="mono muted">{mineOpen}</span>
          </button>
        </div>

        {mode === 'rated' && (
          <>
            <div className="rating-block">
              <span className="label">Puzzle rating</span>
              <span className="rating-num">{stats.rating}</span>
              <span className="mono muted tiny">
                {stats.played} played{solvedRate !== null && ` · ${solvedRate}% solved`} · streak {stats.streak} · best {stats.best}
              </span>
              {recent.length > 0 && (
                <div className="ticks" title="Last 20 puzzles, newest first">
                  {recent.map((h, i) => (
                    <span key={i} className={`tick ${h.solved ? 'ok' : 'bad'}`} title={`${h.rating}: ${h.solved ? 'solved' : 'missed'}`} />
                  ))}
                </div>
              )}
            </div>
            <div className="section-head">
              <span className="label">Themes</span>
            </div>
            <ul className="theme-index inline">
              {THEMES.map((t) => (
                <li key={t.key}>
                  <button
                    className={theme === t.key ? 'on' : ''}
                    onClick={() => { onThemeChange(t.key); lastTheme.current = t.key; void next('rated', t.key) }}
                  >
                    {t.label}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {mode === 'mine' && (
          <p className="muted small">
            Positions from your reviewed games where you went wrong and one move was clearly best. Review more games to add more.
            These don’t change your puzzle rating.
          </p>
        )}
        {status === 'empty' && mode === 'mine' && (
          <div className="note">
            <p className="body">Open <strong>Review</strong>, load your Chess.com games and review a few. Your clear-cut mistakes appear here as puzzles.</p>
          </div>
        )}
        {puzzle && (
          <>
            {puzzle.note && (
              <div className="note">
                <div className="label brass">Where it happened</div>
                <p className="margin-note">{puzzle.note}</p>
              </div>
            )}
            <div className="actions">
              <button onClick={showHint} disabled={done || status === 'opponent' || !!hint}>Hint</button>
              <button onClick={showSolution} disabled={done}>Show solution</button>
              <button className={done ? 'primary' : ''} onClick={() => void next()}>{done ? 'Next puzzle' : 'Skip'}</button>
            </div>
            {hintUsed && !done && puzzle.source === 'lichess' && (
              <p className="label">A hint counts as a miss for your rating</p>
            )}
            {done && (
              <section className="report-section">
                <div className="section-head">
                  <span className="label">Result</span>
                </div>
                {delta !== null && (
                  <span className={`result-delta ${delta >= 0 ? 'gain' : 'loss'}`}>
                    {delta >= 0 ? '+' : '−'}{Math.abs(delta)}
                  </span>
                )}
                <dl className="facts">
                  {delta !== null && (<><dt>Your rating</dt><dd className="mono">{stats.rating}</dd></>)}
                  <dt>{puzzle.source === 'lichess' ? 'Puzzle rating' : 'Your rating then'}</dt>
                  <dd className="mono">{puzzle.rating}</dd>
                  {puzzle.themes.filter((t) => t !== 'mine').length > 0 && (
                    <><dt>Themes</dt><dd>{puzzle.themes.filter((t) => t !== 'mine').map(themeLabel).join(', ')}</dd></>
                  )}
                </dl>
                <p className="small result-link">
                  {puzzle.source === 'lichess' ? (
                    <a href={`https://lichess.org/training/${puzzle.id}`} target="_blank" rel="noreferrer">View on Lichess ↗</a>
                  ) : puzzle.gameUrl ? (
                    <a href={puzzle.gameUrl} target="_blank" rel="noreferrer">Open the game on Chess.com ↗</a>
                  ) : null}
                </p>
              </section>
            )}
          </>
        )}
        <p className="label credit">Rated puzzles from the Lichess puzzle database · public domain</p>
      </aside>
    </main>
  )
}
