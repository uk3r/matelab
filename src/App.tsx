import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Chess, type Move } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import { Engine, type EngineLine } from './lib/engine'
import { START_FEN, fenAt, moveNumberLabel, parsePgn, uciLineToSan, type GameData } from './lib/game'
import { CLASS_INFO, CLASS_ORDER, formatScore, reviewGame, winPercent, type GameReview } from './lib/review'
import { EvalBar } from './components/EvalBar'
import { EvalGraph } from './components/EvalGraph'
import { MoveList } from './components/MoveList'
import { GameSources } from './components/GameSources'
import './App.css'

const EMPTY_GAME: GameData = { headers: {}, startFen: START_FEN, moves: [] }
const LIVE_DEPTH = 20
const REVIEW_DEPTH = 14

type Exploration = { basePly: number; moves: Move[]; idx: number }

export default function App() {
  const [game, setGame] = useState<GameData>(EMPTY_GAME)
  const [ply, setPly] = useState(0)
  const [explore, setExplore] = useState<Exploration | null>(null)
  const [orientation, setOrientation] = useState<'white' | 'black'>('white')
  const [loadError, setLoadError] = useState<string | null>(null)

  const [engineOn, setEngineOn] = useState(true)
  const [lines, setLines] = useState<EngineLine[]>([])
  const engineRef = useRef<Engine | null>(null)

  const [review, setReview] = useState<GameReview | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const reviewSignal = useRef<{ cancelled: boolean } | null>(null)

  const fen = explore
    ? explore.idx === 0
      ? fenAt(game, explore.basePly)
      : explore.moves[explore.idx - 1].after
    : fenAt(game, ply)

  const lastMove: Move | undefined = explore
    ? explore.idx > 0
      ? explore.moves[explore.idx - 1]
      : game.moves[explore.basePly - 1]
    : game.moves[ply - 1]

  // ---- Live engine -------------------------------------------------------
  useEffect(() => {
    const eng = new Engine()
    engineRef.current = eng
    return () => eng.terminate()
  }, [])

  useEffect(() => {
    const eng = engineRef.current
    setLines([])
    if (!eng || !engineOn) {
      eng?.stop()
      return
    }
    void eng.analyze(fen, { depth: LIVE_DEPTH, multiPv: 3 }, setLines)
  }, [fen, engineOn])

  // ---- Loading games and running review -----------------------------------
  const startReview = useCallback(async (g: GameData) => {
    if (reviewSignal.current) reviewSignal.current.cancelled = true
    setReview(null)
    if (!g.moves.length) return
    const signal = { cancelled: false }
    reviewSignal.current = signal
    setProgress({ done: 0, total: g.moves.length + 1 })
    const result = await reviewGame(g, REVIEW_DEPTH, (done, total) => !signal.cancelled && setProgress({ done, total }), signal)
    if (signal.cancelled) return
    setProgress(null)
    setReview(result)
  }, [])

  const loadPgn = useCallback(
    (pgn: string, perspective?: string) => {
      try {
        const g = parsePgn(pgn)
        if (!g.moves.length) throw new Error('empty')
        setGame(g)
        setPly(0)
        setExplore(null)
        setLoadError(null)
        const blackName = g.headers.Black?.toLowerCase()
        setOrientation(perspective && blackName === perspective ? 'black' : 'white')
        void startReview(g)
      } catch {
        setLoadError("That doesn't look like a valid PGN game.")
      }
    },
    [startReview],
  )

  // ---- Navigation ---------------------------------------------------------
  const goTo = useCallback((p: number) => {
    setExplore(null)
    setPly(Math.max(0, Math.min(game.moves.length, p)))
  }, [game.moves.length])

  const step = useCallback(
    (dir: -1 | 1) => {
      if (explore) {
        const idx = explore.idx + dir
        if (idx < 0) return
        if (idx === 0 && dir === -1) {
          setExplore(null)
          setPly(explore.basePly)
          return
        }
        if (idx > explore.moves.length) return
        setExplore({ ...explore, idx })
      } else {
        goTo(ply + dir)
      }
    },
    [explore, ply, goTo],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'ArrowLeft') step(-1)
      else if (e.key === 'ArrowRight') step(1)
      else if (e.key === 'Home') goTo(0)
      else if (e.key === 'End') goTo(game.moves.length)
      else if (e.key === 'f') setOrientation((o) => (o === 'white' ? 'black' : 'white'))
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step, goTo, game.moves.length])

  const onPieceDrop = ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) => {
    if (!targetSquare) return false
    const chess = new Chess(fen)
    let mv: Move
    try {
      mv = chess.move({ from: sourceSquare, to: targetSquare, promotion: 'q' })
    } catch {
      return false
    }
    if (!explore) {
      const next = game.moves[ply]
      if (next && next.san === mv.san) setPly(ply + 1)
      else setExplore({ basePly: ply, moves: [mv], idx: 1 })
    } else {
      const moves = [...explore.moves.slice(0, explore.idx), mv]
      setExplore({ ...explore, moves, idx: moves.length })
    }
    return true
  }

  // ---- What to draw on the board -------------------------------------------
  const currentMoveReview = !explore && review && ply > 0 ? review.moves[ply - 1] : null

  const arrows = useMemo(() => {
    const out: { startSquare: string; endSquare: string; color: string }[] = []
    if (currentMoveReview && currentMoveReview.bestUci && !['best', 'great'].includes(currentMoveReview.cls)) {
      const u = currentMoveReview.bestUci
      out.push({ startSquare: u.slice(0, 2), endSquare: u.slice(2, 4), color: 'rgba(94, 168, 63, 0.85)' })
    } else if (engineOn && lines[0]?.pv[0]) {
      const u = lines[0].pv[0]
      out.push({ startSquare: u.slice(0, 2), endSquare: u.slice(2, 4), color: 'rgba(80, 140, 230, 0.8)' })
    }
    return out
  }, [currentMoveReview, engineOn, lines])

  const squareStyles = useMemo(() => {
    const s: Record<string, React.CSSProperties> = {}
    if (!lastMove) return s
    // Tint with a gradient overlay so it layers on top of the square's own color.
    const overlay = (c: string) => ({ backgroundImage: `linear-gradient(${c}, ${c})` })
    const base = currentMoveReview ? CLASS_INFO[currentMoveReview.cls].color : '#ffd64f'
    s[lastMove.from] = overlay(base + '66')
    s[lastMove.to] = overlay(base + 'aa')
    return s
  }, [lastMove, currentMoveReview])

  const badgeSquare = currentMoveReview ? lastMove?.to : undefined
  const squareRenderer = useCallback(
    ({ square, children }: { square: string; children?: React.ReactNode }) => (
      <div style={{ position: 'relative', width: '100%', height: '100%', ...squareStyles[square] }}>
        {children}
        {square === badgeSquare && currentMoveReview && (
          <span className="square-badge" style={{ background: CLASS_INFO[currentMoveReview.cls].color }}>
            {CLASS_INFO[currentMoveReview.cls].symbol}
          </span>
        )}
      </div>
    ),
    [badgeSquare, currentMoveReview, squareStyles],
  )

  // Eval bar: live engine if it has an answer, otherwise the review's stored eval.
  const reviewEval = !explore && review ? review.positions[ply] : null
  const barScore = lines[0] ? { cp: lines[0].cp, mate: lines[0].mate } : (reviewEval?.score ?? null)
  const barWin = lines[0] ? winPercent(lines[0]) : (reviewEval?.win ?? 50)

  const h = game.headers
  const topIsBlack = orientation === 'white'
  const player = (color: 'White' | 'Black') =>
    h[color] ? (
      <div className="player">
        <span className={`piece-dot ${color.toLowerCase()}`} />
        <strong>{h[color]}</strong>
        {h[`${color}Elo`] && <span className="muted">({h[`${color}Elo`]})</span>}
        {review && (
          <span className="player-acc">{(color === 'White' ? review.white : review.black).accuracy.toFixed(1)}%</span>
        )}
      </div>
    ) : (
      <div className="player muted">{color}</div>
    )

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">Outpost</span>
        <span className="muted small">Game review &amp; analysis</span>
      </header>

      <main className="layout">
        <GameSources onLoadPgn={loadPgn} activeUrl={h.Link ?? null} />

        <section className="center">
          {player(topIsBlack ? 'Black' : 'White')}
          <div className="board-wrap">
            <EvalBar score={barScore} win={barWin} flipped={orientation === 'black'} />
            <div className="board">
              <Chessboard
                options={{
                  position: fen,
                  boardOrientation: orientation,
                  onPieceDrop,
                  arrows,
                  squareRenderer,
                  allowDrawingArrows: true,
                  clearArrowsOnPositionChange: true,
                  animationDurationInMs: 150,
                  darkSquareStyle: { backgroundColor: '#7a8c6a' },
                  lightSquareStyle: { backgroundColor: '#e9e6d4' },
                }}
              />
            </div>
          </div>
          {player(topIsBlack ? 'White' : 'Black')}
          <div className="controls">
            <button onClick={() => goTo(0)} title="Start (Home)">⏮</button>
            <button onClick={() => step(-1)} title="Back (←)">◀</button>
            <button onClick={() => step(1)} title="Forward (→)">▶</button>
            <button onClick={() => goTo(game.moves.length)} title="End (End)">⏭</button>
            <button onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))} title="Flip board (F)">⇅</button>
          </div>
          {loadError && <p className="error small">{loadError}</p>}
        </section>

        <aside className="panel analysis">
          <div className="panel-head">
            <h2>Engine</h2>
            <label className="toggle">
              <input type="checkbox" checked={engineOn} onChange={(e) => setEngineOn(e.target.checked)} />
              Stockfish 19
            </label>
          </div>
          {engineOn && (
            <div className="lines">
              {lines.length === 0 && <p className="muted small">{new Chess(fen).isGameOver() ? 'Game over.' : 'Thinking…'}</p>}
              {lines.map((l) => (
                <div className="line" key={l.multipv}>
                  <span className={`line-score ${winPercent(l) >= 50 ? 'pos' : 'neg'}`}>{formatScore(l)}</span>
                  <span className="line-pv">
                    <span className="muted">{moveNumberLabel(fen)} </span>
                    {uciLineToSan(fen, l.pv, 10).join(' ')}
                  </span>
                </div>
              ))}
              {lines[0] && <p className="muted tiny">depth {lines[0].depth}</p>}
            </div>
          )}

          {explore && (
            <div className="variation">
              <span className="muted small">Your variation: </span>
              {explore.moves.map((m, i) => (
                <button
                  key={i}
                  className={`move-cell inline ${explore.idx === i + 1 ? 'active' : ''}`}
                  onClick={() => setExplore({ ...explore, idx: i + 1 })}
                >
                  {m.san}
                </button>
              ))}
              {game.moves.length > 0 && (
                <button className="secondary small-btn" onClick={() => goTo(explore.basePly)}>
                  Back to game
                </button>
              )}
            </div>
          )}

          <h2>Review</h2>
          {progress && (
            <div className="progress">
              <div className="progress-bar" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
              <span className="small">Reviewing… {progress.done}/{progress.total} positions</span>
            </div>
          )}
          {!review && !progress && <p className="muted small">Load a game and it will be reviewed automatically.</p>}

          {review && (
            <>
              {currentMoveReview && lastMove && (
                <div className="coach" style={{ borderColor: CLASS_INFO[currentMoveReview.cls].color }}>
                  <span className="coach-badge" style={{ background: CLASS_INFO[currentMoveReview.cls].color }}>
                    {CLASS_INFO[currentMoveReview.cls].symbol}
                  </span>
                  <div>
                    <strong>
                      {moveNumberLabel(lastMove.before)} {lastMove.san}
                    </strong>{' '}
                    is {currentMoveReview.cls === 'excellent' || currentMoveReview.cls === 'inaccuracy' ? 'an' : 'a'}{' '}
                    {CLASS_INFO[currentMoveReview.cls].label.toLowerCase()} move
                    {currentMoveReview.cls === 'miss' && ' (it missed a chance to punish the last move)'}.
                    {currentMoveReview.bestSan && !['best', 'great'].includes(currentMoveReview.cls) && (
                      <>
                        {' '}Best was <strong>{currentMoveReview.bestSan}</strong>.
                      </>
                    )}
                    <div className="muted small">Eval after move: {formatScore(review.positions[ply].score, review.positions[ply].win)}</div>
                  </div>
                </div>
              )}

              <EvalGraph review={review} ply={explore ? explore.basePly : ply} onSelect={goTo} />

              <table className="summary">
                <thead>
                  <tr>
                    <th />
                    <th>{h.White ?? 'White'}</th>
                    <th>{h.Black ?? 'Black'}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="acc-row">
                    <td>Accuracy</td>
                    <td>{review.white.accuracy.toFixed(1)}</td>
                    <td>{review.black.accuracy.toFixed(1)}</td>
                  </tr>
                  {CLASS_ORDER.map((c) => (
                    <tr key={c}>
                      <td>
                        <span className="cls-dot" style={{ background: CLASS_INFO[c].color }}>{CLASS_INFO[c].symbol}</span>
                        {CLASS_INFO[c].label}
                      </td>
                      <td>{review.white.counts[c]}</td>
                      <td>{review.black.counts[c]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          <h2>Moves</h2>
          <MoveList moves={game.moves} ply={ply} review={review} onSelect={goTo} dimmed={!!explore} />
        </aside>
      </main>
    </div>
  )
}
