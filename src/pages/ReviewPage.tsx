import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import { Chess, type Move } from 'chess.js'
import { ArrowDownUp, ChevronFirst, ChevronLast, ChevronLeft, ChevronRight } from 'lucide-react'
import { Engine, CORES, type EngineLine } from '../lib/engine'
import { START_FEN, fenAt, moveNumberLabel, parsePgn, uciLineToSan, type GameData } from '../lib/game'
import { CLASS_INFO, CLASS_ORDER, ERROR_CLASSES, formatScore, reviewGame, winPercent, type Classification, type GameReview } from '../lib/review'
import { Board } from '../components/Board'
import { ClassMark } from '../components/ClassMark'
import { GameSources } from '../components/GameSources'
import { useBoardSettings } from '../lib/boardSettings'
import { BAND_INFO, bandFor, coachMove, gameLessons, puzzlesFromGame } from '../lib/coach'
import { saveMyPuzzles, themeLabel } from '../lib/puzzles'
import { EvalBar } from '../components/EvalBar'
import { EvalGraph } from '../components/EvalGraph'
import { MoveList } from '../components/MoveList'
import { nameFromBook, openingHref } from '../lib/openings'

const EMPTY_GAME: GameData = { headers: {}, startFen: START_FEN, moves: [] }
/** Classes that need no "best was" arrow, and classes that tint the board in their own color. */
const NO_BETTER: Classification[] = ['brilliant', 'great', 'best', 'book', 'forced']
const TINTED: Classification[] = ['brilliant', 'great', 'inaccuracy', ...ERROR_CLASSES]
const LIVE_DEPTH = 24

const DEPTHS = { fast: 14, standard: 18, deep: 22 } as const
type DepthKey = keyof typeof DEPTHS
const DEPTH_KEY = 'matelab.reviewDepth'

type Exploration = { basePly: number; moves: Move[]; idx: number }

export type ReviewHandle = { loadPgn: (pgn: string, perspective?: string) => void; showPicker: () => void }
type Props = { active: boolean; onPractice: (theme: string) => void; ref?: Ref<ReviewHandle> }

export default function ReviewPage({ active, onPractice, ref }: Props) {
  const [game, setGame] = useState<GameData>(EMPTY_GAME)
  const [ply, setPly] = useState(0)
  const [explore, setExplore] = useState<Exploration | null>(null)
  const [orientation, setOrientation] = useState<'white' | 'black'>('white')
  const [loadError, setLoadError] = useState<string | null>(null)
  const board = useBoardSettings()
  const [picking, setPicking] = useState(true) // the game picker shows until a game (or an empty board) is chosen

  const [engineOn, setEngineOn] = useState(true)
  const [lines, setLines] = useState<EngineLine[]>([])
  const engineRef = useRef<Engine | null>(null)

  const [review, setReview] = useState<GameReview | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const reviewing = progress !== null
  const reviewSignal = useRef<{ cancelled: boolean } | null>(null)
  const [depthKey, setDepthKey] = useState<DepthKey>(
    () => (localStorage.getItem(DEPTH_KEY) as DepthKey | null) ?? 'standard',
  )

  // Coaching: whose moves get tips, and at what rating level.
  const [coachSide, setCoachSide] = useState<'w' | 'b'>('w')
  const [ratingOverride, setRatingOverride] = useState<number | null>(null)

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
    // Paused while a review runs, so the review gets every CPU core.
    if (!eng || !engineOn || reviewing || !active || picking) {
      eng?.stop()
      return
    }
    void eng.analyze(fen, { depth: LIVE_DEPTH, multiPv: 3 }, setLines)
  }, [fen, engineOn, reviewing, active, picking])

  // ---- Loading games and running review -----------------------------------
  const startReview = useCallback(async (g: GameData, depth: number) => {
    if (reviewSignal.current) reviewSignal.current.cancelled = true
    setReview(null)
    if (!g.moves.length) return
    const signal = { cancelled: false }
    reviewSignal.current = signal
    setProgress({ done: 0, total: g.moves.length + 1 })
    const result = await reviewGame(g, depth, (done, total) => !signal.cancelled && setProgress({ done, total }), signal)
    if (signal.cancelled) return
    setProgress(null)
    setReview(result)
    // Save your own mistakes as puzzles (only for games you played, by Chess.com username).
    const me = localStorage.getItem('matelab.chesscomUser')?.toLowerCase()
    const side = me && g.headers.White?.toLowerCase() === me ? 'w' : me && g.headers.Black?.toLowerCase() === me ? 'b' : null
    if (result && side) saveMyPuzzles(puzzlesFromGame(g, result, side))
  }, [])

  const changeDepth = (k: DepthKey) => {
    setDepthKey(k)
    localStorage.setItem(DEPTH_KEY, k)
    if (game.moves.length) void startReview(game, DEPTHS[k])
  }

  const loadPgn = useCallback(
    (pgn: string, perspective?: string) => {
      try {
        const g = parsePgn(pgn)
        if (!g.moves.length) throw new Error('empty')
        setGame(g)
        setPly(0)
        setExplore(null)
        setLoadError(null)
        const iAmBlack = !!perspective && g.headers.Black?.toLowerCase() === perspective
        setOrientation(iAmBlack ? 'black' : 'white')
        setCoachSide(iAmBlack ? 'b' : 'w')
        setRatingOverride(null)
        setPicking(false)
        void startReview(g, DEPTHS[depthKey])
      } catch {
        setLoadError("That doesn't look like a valid PGN game.")
      }
    },
    [startReview, depthKey],
  )
  useImperativeHandle(ref, () => ({ loadPgn, showPicker: () => setPicking(true) }), [loadPgn])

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
    if (!active || picking) return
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
  }, [step, goTo, game.moves.length, active, picking])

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

  const headerRating = Number(game.headers[coachSide === 'w' ? 'WhiteElo' : 'BlackElo']) || null
  const rating = ratingOverride ?? headerRating
  const band = bandFor(rating ?? 1200)
  const coaching = useMemo(() => {
    if (!review || explore || ply === 0 || game.moves[ply - 1]?.color !== coachSide) return null
    return coachMove(game, review, ply - 1, band)
  }, [review, explore, ply, game, coachSide, band])
  const lessons = useMemo(
    () => (review ? gameLessons(game, review, coachSide, band) : []),
    [review, game, coachSide, band],
  )

  const arrows = useMemo(() => {
    const out: { startSquare: string; endSquare: string; color: string }[] = []
    // Arrow colors are theme tokens; the board draws SVG, so resolve them to real colors.
    const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    if (currentMoveReview && currentMoveReview.bestUci && !NO_BETTER.includes(currentMoveReview.cls)) {
      const u = currentMoveReview.bestUci
      out.push({ startSquare: u.slice(0, 2), endSquare: u.slice(2, 4), color: token('--arrow-best') })
    } else if (engineOn && lines[0]?.pv[0]) {
      const u = lines[0].pv[0]
      out.push({ startSquare: u.slice(0, 2), endSquare: u.slice(2, 4), color: token('--arrow-engine') })
    }
    return out
  }, [currentMoveReview, engineOn, lines])

  const squareStyles = useMemo(() => {
    const s: Record<string, React.CSSProperties> = {}
    if (!lastMove) return s
    // Tint with a gradient overlay so it layers on top of the square's own color.
    const overlay = (c: string) => ({ backgroundImage: `linear-gradient(${c}, ${c})` })
    // Errors tint in their own color; everything else uses the board's brass highlight.
    const err = currentMoveReview && TINTED.includes(currentMoveReview.cls)
    if (!err && !board.lastMove) return s // last-move highlight turned off in Settings
    const base = err ? CLASS_INFO[currentMoveReview!.cls].color : 'var(--sq-hi)'
    const mix = (pct: number) => `color-mix(in srgb, ${base} ${pct}%, transparent)`
    s[lastMove.from] = overlay(mix(45))
    s[lastMove.to] = overlay(mix(75))
    return s
  }, [lastMove, currentMoveReview, board.lastMove])

  const badgeSquare = currentMoveReview ? lastMove?.to : undefined
  const squareRenderer = useCallback(
    ({ square, children }: { square: string; children?: React.ReactNode }) => (
      <div style={{ position: 'relative', width: '100%', height: '100%', ...squareStyles[square] }}>
        {children}
        {square === badgeSquare && currentMoveReview && (
          <span className="square-badge" style={{ background: CLASS_INFO[currentMoveReview.cls].color }}>
            <ClassMark cls={currentMoveReview.cls} size={12} />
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
  const player = (color: 'White' | 'Black') => (
    <div className="player">
      <span className={`piece-dot ${color.toLowerCase()}`} aria-hidden="true" />
      <span className="player-name">{h[color] ?? color}</span>
      {h[`${color}Elo`] && <span className="mono muted small">{h[`${color}Elo`]}</span>}
      {review && (
        <span className="player-acc serif" title="Accuracy">
          {(color === 'White' ? review.white : review.black).accuracy.toFixed(1)}
        </span>
      )}
    </div>
  )

  const coachName = h[coachSide === 'w' ? 'White' : 'Black'] ?? (coachSide === 'w' ? 'White' : 'Black')
  const cls = currentMoveReview?.cls
  const showBetter = !!currentMoveReview?.bestSan && !!cls && !NO_BETTER.includes(cls)

  if (picking) {
    return (
      <main className="home">
        {loadError && <p className="error small">{loadError}</p>}
        <GameSources onLoadPgn={loadPgn} activeUrl={h.Link ?? null} onEmptyBoard={() => setPicking(false)} />
      </main>
    )
  }

  return (
    <main className="layout">
      <section className="center">
        {player(topIsBlack ? 'Black' : 'White')}
        <div className="board-wrap">
          <EvalBar score={barScore} win={barWin} flipped={orientation === 'black'} />
          <div className="board">
            <Board
              options={{
                position: fen,
                boardOrientation: orientation,
                onPieceDrop,
                arrows,
                squareRenderer,
                allowDrawingArrows: true,
                clearArrowsOnPositionChange: true,
              }}
            />
          </div>
        </div>
        {player(topIsBlack ? 'White' : 'Black')}
        {loadError && <p className="error small">{loadError}</p>}
      </section>

      <aside className="report">
        <div className="report-top">
          <button className="link back-link" onClick={() => setPicking(true)}>← Games</button>
          <div className="controls">
            <button className="ghost" onClick={() => goTo(0)} aria-label="Start" title="Start (Home)"><ChevronFirst size={18} strokeWidth={1.6} /></button>
            <button className="ghost" onClick={() => step(-1)} aria-label="Previous move" title="Back (←)"><ChevronLeft size={18} strokeWidth={1.6} /></button>
            <button className="ghost" onClick={() => step(1)} aria-label="Next move" title="Forward (→)"><ChevronRight size={18} strokeWidth={1.6} /></button>
            <button className="ghost" onClick={() => goTo(game.moves.length)} aria-label="End" title="End (End)"><ChevronLast size={18} strokeWidth={1.6} /></button>
            <span className="controls-sep" aria-hidden="true" />
            <button className="ghost" onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))} aria-label="Flip board" title="Flip board (F)"><ArrowDownUp size={16} strokeWidth={1.6} /></button>
          </div>
        </div>
        {/* ---- Current move, written like a coach's note ---- */}
        {progress && (
          <div className="progress" role="status">
            <div className="progress-bar" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
            <span className="label">Reviewing · {progress.done} of {progress.total} positions</span>
          </div>
        )}

        {!review && !progress && (
          <div className="note">
            <div className="label brass">Game report</div>
            <p className="headline">{game.moves.length ? 'Preparing the review.' : 'Choose a game to review.'}</p>
            <p className="muted small">
              {game.moves.length
                ? 'Every move is checked by Stockfish, then explained at your level.'
                : 'Drag pieces on the board to analyze a position, or choose one of your games.'}
            </p>
            {!game.moves.length && <button className="primary home-cta" onClick={() => setPicking(true)}>Choose a game</button>}
          </div>
        )}

        {review && currentMoveReview && lastMove && cls && (
          <div className="note">
            <div className="label brass">
              Move {lastMove.before.split(' ')[5]} · <span style={{ color: CLASS_INFO[cls].color }}>{CLASS_INFO[cls].label}</span>
            </div>
            <p className="headline">{headlineFor(cls, lastMove.san)}</p>
            <p className="body">
              {coaching?.tips[0]?.headline && <>{coaching.tips[0].headline} </>}
              {showBetter && !coaching?.tips[0]?.headline.includes(currentMoveReview.bestSan!) && (
                <>Best was <strong>{currentMoveReview.bestSan}</strong>. </>
              )}
              <span className="mono muted small">
                {formatScore(review.positions[ply].score, review.positions[ply].win)}
              </span>
            </p>
            {coaching?.tips[0]?.detail && <p className="margin-note">{coaching.tips[0].detail}</p>}
            {coaching?.tips[1] && (
              <p className="body muted small">
                {coaching.tips[1].headline}
              </p>
            )}
          </div>
        )}

        {review && !currentMoveReview && !explore && (
          <div className="note">
            <div className="label brass">Game report · {h.Result ?? ''}</div>
            <p className="headline">
              {h.White ?? 'White'} <span className="muted">vs</span> {h.Black ?? 'Black'}
            </p>
            {review.opening && <p className="margin-note"><a href={openingHref(nameFromBook(review.opening))}>{review.opening}</a></p>}
            <p className="muted small">Step through the moves, or click a move on the scoresheet. Errors are marked in the margin.</p>
          </div>
        )}

        {explore && (
          <div className="note variation">
            <div className="label brass">Your line</div>
            <div className="variation-moves mono">
              {explore.moves.map((m, i) => (
                <button key={i} className={`ghost ${explore.idx === i + 1 ? 'on' : ''}`} onClick={() => setExplore({ ...explore, idx: i + 1 })}>
                  {m.san}
                </button>
              ))}
            </div>
            {game.moves.length > 0 && (
              <button className="link small" onClick={() => goTo(explore.basePly)}>Back to the game</button>
            )}
          </div>
        )}

        {/* ---- Scoresheet ---- */}
        <section className="report-section">
          <div className="section-head">
            <span className="label">Scoresheet</span>
          </div>
          <MoveList moves={game.moves} ply={ply} review={review} onSelect={goTo} dimmed={!!explore} />
        </section>

        {review && (
          <section className="report-section">
            <EvalGraph review={review} ply={explore ? explore.basePly : ply} onSelect={goTo} />
          </section>
        )}

        {/* ---- Engine ---- */}
        <section className="report-section">
          <div className="section-head">
            <span className="label">Engine · Stockfish 19</span>
            <label className="switch small">
              <input type="checkbox" checked={engineOn} onChange={(e) => setEngineOn(e.target.checked)} />
              {engineOn ? 'On' : 'Off'}
            </label>
          </div>
          {engineOn && (
            <div className="lines">
              {lines.length === 0 && (
                <p className="muted small">
                  {reviewing ? 'Paused while the game is reviewed.' : new Chess(fen).isGameOver() ? 'Game over.' : 'Thinking…'}
                </p>
              )}
              {lines.map((l) => (
                <div className="line" key={l.multipv}>
                  <span className="line-score mono">{formatScore(l)}</span>
                  <span className="line-pv mono">
                    <span className="muted">{moveNumberLabel(fen)} </span>
                    {uciLineToSan(fen, l.pv, 10).join(' ')}
                  </span>
                </div>
              ))}
              {lines[0] && <p className="label">Depth {lines[0].depth}</p>}
            </div>
          )}
        </section>

        {/* ---- Lessons and tally ---- */}
        {review && (
          <section className="report-section">
            <div className="section-head">
              <span className="label">Lessons for {coachName}</span>
              <span className="label" title={`Focus: ${BAND_INFO[band].focus}`}>{BAND_INFO[band].label}</span>
            </div>
            {lessons.length === 0 && <p className="muted small">No recurring problems in this game.</p>}
            {lessons.map((l) => (
              <div className="lesson" key={l.title}>
                <span className="lesson-count serif">{l.count}</span>
                <div>
                  <div className="lesson-title">{l.title}</div>
                  <p className="muted small">{l.detail}</p>
                  {l.practice && (
                    <button className="link small" onClick={() => onPractice(l.practice!)}>
                      Practice {themeLabel(l.practice).toLowerCase()} →
                    </button>
                  )}
                </div>
              </div>
            ))}

            <table className="tally mono">
              <thead>
                <tr>
                  <th />
                  <th className="label">{h.White ?? 'White'}</th>
                  <th className="label">{h.Black ?? 'Black'}</th>
                </tr>
              </thead>
              <tbody>
                {CLASS_ORDER.map((c) => (
                  <tr key={c}>
                    <td>
                      <span className="tally-mark" style={{ color: CLASS_INFO[c].color }}><ClassMark cls={c} /></span>
                      {CLASS_INFO[c].label}
                    </td>
                    <td>{review.white.counts[c] || '–'}</td>
                    <td>{review.black.counts[c] || '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {/* ---- Settings ---- */}
        <section className="report-section settings">
          <div className="section-head">
            <span className="label">Review settings</span>
          </div>
          <div className="setting-row">
            <span className="small muted">Depth</span>
            <div className="text-tabs" role="group" aria-label="Review depth">
              {(Object.keys(DEPTHS) as DepthKey[]).map((k) => (
                <button key={k} className={depthKey === k ? 'on' : ''} onClick={() => changeDepth(k)} title={`Depth ${DEPTHS[k]}`}>
                  {k[0].toUpperCase() + k.slice(1)}
                </button>
              ))}
            </div>
          </div>
          {game.moves.length > 0 && (
            <div className="setting-row">
              <span className="small muted">Coach</span>
              <select value={coachSide} onChange={(e) => { setCoachSide(e.target.value as 'w' | 'b'); setRatingOverride(null) }}>
                <option value="w">{h.White ?? 'White'}</option>
                <option value="b">{h.Black ?? 'Black'}</option>
              </select>
              <span className="small muted">at</span>
              <input
                className="rating-input"
                type="number"
                min={100}
                max={3200}
                step={50}
                value={rating ?? ''}
                placeholder="Rating"
                aria-label="Rating used for coaching"
                onChange={(e) => setRatingOverride(e.target.value ? Number(e.target.value) : null)}
              />
            </div>
          )}
          <p className="label">{CORES} engines in parallel · depth {DEPTHS[depthKey]}</p>
        </section>
      </aside>
    </main>
  )
}

function headlineFor(cls: Classification, san: string): string {
  switch (cls) {
    case 'brilliant': return `${san}! A sound sacrifice.`
    case 'great': return `${san}, the only move that holds.`
    case 'book': return `${san} is known opening theory.`
    case 'forced': return `${san} was the only legal move.`
    case 'missedWin': return `${san} lets a win slip away.`
    case 'best': return `${san} is the engine’s first choice.`
    case 'excellent': return `${san} is a strong move.`
    case 'good': return `${san} keeps things steady.`
    case 'inaccuracy': return `${san} is slightly imprecise.`
    case 'mistake': return `${san} gives ground.`
    case 'miss': return `${san} lets them off the hook.`
    case 'blunder': return `${san} is a serious error.`
  }
}
