import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Chess, type Color } from 'chess.js'
import { RotateCcw } from 'lucide-react'
import { Board } from './Board'
import { MoveList } from './MoveList'
import { VariationTree } from './VariationTree'
import { Engine, type EngineLine } from '../lib/engine'
import { START_FEN, moveToUci, uciLineToSan } from '../lib/game'
import { bookKey, formatScore, loadBook, winPercent } from '../lib/review'
import { explainWrong } from '../lib/explain'
import { useBoardSettings } from '../lib/boardSettings'
import { addLine, loadRepertoires, saveRepertoires } from '../lib/repertoire'
import { addTrapCard, hasTrapCard } from '../lib/drill'
import {
  explainOpeningMove, findTraps, isLearned, loadProgress, markLearned, namedBelow, sanToUci, type Progress, type Trap,
} from '../lib/learn'
import { nameFromBook, nodeAt, numbered, openingHref, playSans, variationTree, type Line, type Openings, type TrieNode } from '../lib/openings'

type Phase = 'guess' | 'shown' | 'wrong' | 'explore' | 'split' | 'done'
type Mode = 'line' | 'all' | 'random'
type Msg = { tone: 'ok' | 'bad' | 'info'; label: string; headline: string; body?: string }
type Explore = { moves: string[]; expect?: Trap; resume: Phase }
type Props = { data: Openings; main: Line; node: TrieNode; name: string; tabs: ReactNode; active: boolean; onProgress: (p: Progress) => void }

const sideName = (c: Color) => (c === 'w' ? 'White' : 'Black')
const turnAt = (ply: number): Color => (ply % 2 === 0 ? 'w' : 'b')
const moveLabel = (ply: number) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '…' : '.'}`
const prefixLen = (a: string[], b: string[]) => { let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i }
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

// Engine answers, kept for the session so stepping back is instant.
const cache = new Map<string, unknown>()
type Job = { kind: 'alts' | 'eval' | 'split' | 'traps'; fen: string; moves?: string[] }
const jobKey = (j: Job) => `${j.kind}|${j.fen}|${j.moves?.join(',') ?? ''}`

/**
 * Learn an opening: the line plays one move at a time with what each move is for. On your
 * side's moves you find the book move first; Stockfish explains wrong guesses, rates the
 * alternatives, finds traps for the opponent's natural mistakes, and evaluates each branch
 * where the theory splits.
 */
export function OpeningLearn({ data, main, node, name, tabs, active, onProgress }: Props) {
  const boardSettings = useBoardSettings()
  const [side, setSide] = useState<Color>(/Defen[cs]e|Countergambit/.test(main.name) ? 'b' : 'w')
  const [mode, setMode] = useState<Mode>('line')
  const [target, setTarget] = useState<string[]>(main.sans)
  const [walk, setWalk] = useState<string[]>([])
  const [, setTrapsTick] = useState(0) // re-render after a trap is added to the drills
  const [phase, setPhase] = useState<Phase>('shown')
  const [explore, setExplore] = useState<Explore | null>(null)
  const [msg, setMsg] = useState<Msg | null>(null)
  const [hint, setHint] = useState(false)
  const [queue, setQueue] = useState<string[][]>([])
  const [progress, setProgressState] = useState<Progress>(loadProgress)
  const [book, setBook] = useState<Record<string, string | 1>>({})
  const [, setTick] = useState(0)
  useEffect(() => { void loadBook().then(setBook) }, [])

  const walkMoves = useMemo(() => playSans(walk), [walk])
  const fenWalk = walk.length ? walkMoves[walk.length - 1].after : START_FEN
  const exploreMoves = useMemo(() => {
    if (!explore) return []
    const c = new Chess(fenWalk)
    for (const s of explore.moves) c.move(s)
    return c.history({ verbose: true })
  }, [explore, fenWalk])
  const fen = exploreMoves.length ? exploreMoves[exploreMoves.length - 1].after : fenWalk
  const nodeHere = useMemo(() => nodeAt(data, walk), [data, walk])
  const next = walk.length < target.length ? target[walk.length] : null
  const childUcis = useMemo(() => [...(nodeHere?.children.keys() ?? [])].map((s) => sanToUci(fenWalk, s)!).filter(Boolean), [nodeHere, fenWalk])

  // ---- Walking the line ----------------------------------------------------------------
  const lineName = (sans: string[]) => nodeAt(data, sans)?.lines[0]?.name
  const say = (m: Msg) => { setMsg(m); setHint(false) }

  /** What happens at the position after `w`: your guess, their move, or the end of this line. */
  function step(w: string[], t: string[], q = queue) {
    setExplore(null)
    if (w.length < t.length) {
      const san = t[w.length]
      if (turnAt(w.length) === side) {
        setWalk(w)
        setPhase('guess')
        say({ tone: 'info', label: `${moveLabel(w.length)} Your move`, headline: `Find ${sideName(side)}’s book move.` })
      } else {
        const fenBefore = w.length ? playSans(w).at(-1)!.after : START_FEN
        const prev = w.length ? playSans(w).at(-1) : undefined
        setWalk([...w, san])
        const why = explainOpeningMove(fenBefore, san, prev)
        // Your move comes next: guess it straight away, with their move explained above.
        if (w.length + 1 < t.length) {
          setPhase('guess')
          say({ tone: 'info', label: `${moveLabel(w.length)} ${san} · Your move`, headline: `Find ${sideName(side)}’s reply.`, body: why })
        } else {
          setPhase('shown')
          say({ tone: 'info', label: `${moveLabel(w.length)} Their move`, headline: san, body: why })
        }
      }
      return
    }
    // The end of this line.
    setWalk(w)
    const here = nodeAt(data, w)
    const named = here?.lines[0]?.name
    if (named) {
      const p = markLearned(side, w)
      setProgressState(p)
      onProgress(p)
    }
    if (mode === 'all' && q.length) {
      setPhase('done')
      say({ tone: 'ok', label: 'Line learned', headline: named ?? 'End of the line', body: `Next: ${lineName(q[0]) ?? numbered(q[0])}.` })
    } else if (here?.children.size && mode !== 'all') {
      setPhase('split')
      say({ tone: 'ok', label: named ? 'Line learned' : 'Branch point', headline: 'The line splits here.', body: named ? `${named}. Choose a continuation to keep going.` : 'Choose a continuation to keep going.' })
    } else {
      setPhase('done')
      say({ tone: 'ok', label: 'Line learned', headline: named ?? 'End of the line', body: mode === 'all' ? 'That was the last variation below this opening.' : 'No named theory continues from here.' })
    }
  }

  /** Start a line, keeping the moves it shares with where you are now. */
  function begin(t: string[], fromStart = false, q = queue) {
    setTarget(t)
    step(fromStart ? [] : walk.slice(0, prefixLen(walk, t)), t, q)
  }

  function nextInQueue() {
    const [first, ...rest] = queue
    setQueue(rest)
    if (first) begin(first, false, rest)
  }

  function chooseMode(m: Mode) {
    setMode(m)
    if (m === 'line') { setQueue([]); begin(main.sans, true, []) }
    else {
      const all = namedBelow(node).filter((s) => s.length > main.sans.length || s.join(' ') === main.sans.join(' '))
      const open = all.filter((s) => !isLearned(progress, side, s))
      const list = open.length ? open : all
      if (m === 'all') { setQueue(list.slice(1)); begin(list[0], true, list.slice(1)) }
      else { const pick = list[Math.floor(Math.random() * list.length)]; setQueue([]); begin(pick, true, []) }
    }
  }

  // Start (or restart) when the page opens or the side changes.
  const started = useRef<string | null>(null)
  useEffect(() => {
    const key = `${main.sans.join(' ')}|${side}`
    if (started.current === key) return
    started.current = key
    setMode('line')
    setQueue([])
    setTarget(main.sans)
    step([], main.sans, [])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [main, side])

  // ---- Moves on the board ----------------------------------------------------------------
  const onPieceDrop = ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) => {
    if (!targetSquare) return false
    const c = new Chess(fen)
    let mv
    try { mv = c.move({ from: sourceSquare, to: targetSquare, promotion: 'q' }) } catch { return false }
    const uci = moveToUci(mv)

    if (explore) {
      if (explore.expect) {
        const t = explore.expect
        if (uci === t.punishUci) {
          setExplore({ ...explore, moves: [...explore.moves, mv.san], expect: undefined })
          say({ tone: 'ok', label: 'Punished', headline: `${mv.san} is the punishment.`, body: t.text })
        } else {
          setExplore({ ...explore, expect: undefined, moves: [...explore.moves, t.punishSan] })
          say({ tone: 'bad', label: 'Not quite', headline: `The punishment is ${t.punishSan}.`, body: t.text })
        }
        return true
      }
      setExplore({ ...explore, moves: [...explore.moves, mv.san] })
      setPhase('explore')
      say({ tone: 'info', label: 'Exploring', headline: `${numbered([...explore.moves, mv.san], walk.length)}`, body: 'Stockfish evaluates each position. Keep moving either side, or go back to the line.' })
      return true
    }

    if (phase === 'guess' && next) {
      if (mv.san === next) {
        const prev = walkMoves.at(-1)
        setWalk([...walk, mv.san])
        setPhase('shown')
        say({ tone: 'ok', label: `${moveLabel(walk.length)} Correct`, headline: `${mv.san} is the book move.`, body: explainOpeningMove(fenWalk, mv.san, prev) })
        return true
      }
      if (nodeHere?.children.has(mv.san)) {
        const other = namedBelow(nodeHere.children.get(mv.san)!)[0]
        say({ tone: 'info', label: 'Also theory', headline: `${mv.san} is book too.`, body: `It leads to ${other ? lineName(other) : 'other lines'}, but this line continues differently. Try again.` })
        return false
      }
      setExplore({ moves: [mv.san], resume: 'guess' })
      setPhase('wrong')
      say({ tone: 'bad', label: 'Not the book move', headline: `${mv.san} isn’t the move here.`, body: 'Stockfish is checking it…' })
      return true
    }

    // Any other moment: try your own idea from here.
    setExplore({ moves: [mv.san], resume: phase })
    setPhase('explore')
    say({ tone: 'info', label: 'Your idea', headline: numbered([mv.san], walk.length), body: 'Stockfish is checking it…' })
    return true
  }

  function backToLine() {
    const resume = explore?.resume ?? 'shown'
    setExplore(null)
    if (resume === 'shown') {
      setPhase('shown')
      say({ tone: 'info', label: 'Back on the line', headline: walk.length ? `${moveLabel(walk.length - 1)} ${walk.at(-1)}` : 'The starting position', body: 'Press Next to continue.' })
    } else step(walk, target)
  }

  function playBookMove() {
    if (!next) return
    const prev = walkMoves.at(-1)
    setExplore(null)
    setWalk([...walk, next])
    setPhase('shown')
    say({ tone: 'info', label: `${moveLabel(walk.length)} Book move`, headline: next, body: explainOpeningMove(fenWalk, next, prev) })
  }

  function tryTrap(t: Trap) {
    setExplore({ moves: [t.san], expect: t, resume: phase })
    setPhase('explore')
    say({ tone: 'info', label: 'Trap', headline: `If they play ${t.san}…`, body: 'Find the move that punishes it.' })
  }

  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'ArrowRight' && phase === 'shown' && !explore) { e.preventDefault(); step(walk, target) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ---- Stockfish ----------------------------------------------------------------------
  const engineRef = useRef<Engine | null>(null)
  useEffect(() => () => { engineRef.current?.terminate(); engineRef.current = null }, [])
  const fenBefore = walk.length > 1 ? walkMoves[walk.length - 2].after : START_FEN
  const jobs: Job[] = []
  if (explore) jobs.push({ kind: 'eval', fen })
  else {
    if (walk.length && phase !== 'guess') jobs.push({ kind: 'alts', fen: fenBefore })
    if (phase === 'split' && childUcis.length) jobs.push({ kind: 'split', fen: fenWalk, moves: childUcis })
    if (new Chess(fenWalk).turn() !== side && childUcis.length && phase !== 'done') jobs.push({ kind: 'traps', fen: fenWalk, moves: childUcis })
  }
  const jobsKey = jobs.map(jobKey).join(' ')
  useEffect(() => {
    if (!active || !jobs.length) return
    let off = false
    void (async () => {
      engineRef.current ??= new Engine()
      const engine = engineRef.current
      for (const j of jobs) {
        const key = jobKey(j)
        if (cache.has(key)) continue
        const r = j.kind === 'traps'
          ? await findTraps(engine, j.fen, j.moves!)
          : await engine.analyze(j.fen, j.kind === 'alts' ? { depth: 14, multiPv: 3 } : j.kind === 'split' ? { depth: 12, multiPv: j.moves!.length, moves: j.moves } : { depth: 13 })
        if (off || r === null) return
        cache.set(key, r)
        setTick((t) => t + 1)
      }
    })()
    return () => { off = true; engineRef.current?.stop() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobsKey, active])

  const alts = cache.get(jobKey({ kind: 'alts', fen: fenBefore })) as EngineLine[] | undefined
  const splitLines = phase === 'split' ? cache.get(jobKey({ kind: 'split', fen: fenWalk, moves: childUcis })) as EngineLine[] | undefined : undefined
  const traps = !explore && phase !== 'done' ? cache.get(jobKey({ kind: 'traps', fen: fenWalk, moves: childUcis })) as Trap[] | undefined : undefined
  const evalLines = explore ? cache.get(jobKey({ kind: 'eval', fen })) as EngineLine[] | undefined : undefined
  const trapsPending = !explore && phase !== 'done' && new Chess(fenWalk).turn() !== side && childUcis.length > 0 && !traps

  // A wrong guess or a new idea: explain it once Stockfish has looked.
  const firstExplore = explore?.moves.length === 1 && !explore.expect ? explore.moves[0] : null
  const ideaText = firstExplore && evalLines ? explainWrong(fenWalk, sanToUci(fenWalk, firstExplore)!, evalLines) : null
  const ideaScore = evalLines?.[0] ? formatScore(evalLines[0], winPercent(evalLines[0])) : null

  // ---- Board decoration --------------------------------------------------------------
  const lastMove = exploreMoves.at(-1) ?? walkMoves.at(-1)
  const squareStyles = useMemo(() => {
    const s: Record<string, CSSProperties> = {}
    if (!lastMove) return s
    const bad = phase === 'wrong' && exploreMoves.length === 1
    if (!bad && !boardSettings.lastMove) return s
    const base = bad ? 'var(--cls-blunder)' : 'var(--sq-hi)'
    const overlay = (pct: number) => ({ backgroundImage: `linear-gradient(color-mix(in srgb, ${base} ${pct}%, transparent), color-mix(in srgb, ${base} ${pct}%, transparent))` })
    s[lastMove.from] = overlay(45)
    s[lastMove.to] = overlay(75)
    return s
  }, [lastMove, phase, exploreMoves.length, boardSettings.lastMove])
  const arrows: { startSquare: string; endSquare: string; color: string }[] = []
  if (hint && next && !explore) { const u = sanToUci(fenWalk, next)!; arrows.push({ startSquare: u.slice(0, 2), endSquare: u.slice(2, 4), color: token('--brass') }) }
  if (explore && !explore.expect && evalLines?.[0]?.pv[0] && phase === 'explore') {
    const u = evalLines[0].pv[0]
    arrows.push({ startSquare: u.slice(0, 2), endSquare: u.slice(2, 4), color: token('--arrow-engine') })
  }

  // ---- Report -------------------------------------------------------------------------
  const transposedName = (() => {
    const b = book[bookKey(fenWalk)]
    if (typeof b !== 'string') return null
    const n = nameFromBook(b)
    return nodeHere?.lines[0]?.name === n ? null : n
  })()
  const all = useMemo(() => namedBelow(node), [node])
  const learnedCount = all.filter((s) => isLearned(progress, side, s)).length
  const tree = useMemo(() => variationTree(node), [node])
  const splitItems = phase === 'split' && nodeHere ? variationTree(nodeHere) : []

  return (
    <main className="layout">
      <section className="center">
        <div className="board-wrap">
          <div className="board">
            <Board options={{ position: fen, boardOrientation: side === 'w' ? 'white' : 'black', onPieceDrop, squareStyles, arrows, allowDrawingArrows: true, clearArrowsOnPositionChange: true, id: 'learn-board' }} />
          </div>
        </div>
      </section>

      <aside className="report">
        <div className="report-top">
          <a className="link back-link" href="#/openings">← Openings</a>
          <div className="controls">
            <button className="ghost" onClick={() => begin(target, true)} aria-label="Restart this line" title="Restart this line"><RotateCcw size={16} strokeWidth={1.6} /></button>
          </div>
        </div>
        {tabs}

        <div className="note">
          <div className="label brass">{main.eco} · {main.family}</div>
          <p className="headline">{name}</p>
          <span className="mono muted tiny">{learnedCount} of {all.length} line{all.length === 1 ? '' : 's'} learned as {sideName(side)}</span>
        </div>

        <dl className="facts learn-settings">
          <dt>Side</dt>
          <dd className="text-tabs">
            {(['w', 'b'] as const).map((c) => <button key={c} className={side === c ? 'on' : ''} onClick={() => setSide(c)}>{sideName(c)}</button>)}
          </dd>
          <dt>Lines</dt>
          <dd className="text-tabs">
            <button className={mode === 'line' ? 'on' : ''} onClick={() => chooseMode('line')}>This line</button>
            <button className={mode === 'all' ? 'on' : ''} onClick={() => chooseMode('all')}>All variations</button>
            <button className={mode === 'random' ? 'on' : ''} onClick={() => chooseMode('random')}>Random</button>
          </dd>
        </dl>

        {msg && (
          <div className={`note learn-msg ${msg.tone}`}>
            <div className="label">{msg.label}</div>
            <p className="headline">{msg.headline}</p>
            {phase === 'wrong' && firstExplore ? (
              <p className="body">{ideaText ?? 'Stockfish is checking it…'}{ideaScore && <span className="mono muted small"> {ideaScore}</span>} {next && <>The book move is <strong>{next}</strong>.</>}</p>
            ) : phase === 'explore' && firstExplore ? (
              <p className="body">{ideaText ?? 'Stockfish is checking it…'}{ideaScore && <span className="mono muted small"> {ideaScore}</span>}</p>
            ) : msg.body && <p className="body">{msg.body}</p>}
            {phase === 'explore' && explore && explore.moves.length > 1 && ideaScore && <p className="body mono small">Stockfish: {ideaScore}</p>}
            {transposedName && !explore && (
              <p className="margin-note">This position is also reached from <a href={openingHref(transposedName)}>{transposedName}</a>.</p>
            )}
            <div className="actions">
              {phase === 'shown' && !explore && <button className="primary" onClick={() => step(walk, target)} title="Next (→)">Next</button>}
              {phase === 'guess' && !hint && <button onClick={() => setHint(true)}>Show the move</button>}
              {phase === 'guess' && hint && next && <button onClick={playBookMove}>Play {next}</button>}
              {phase === 'wrong' && next && <button className="primary" onClick={playBookMove}>Play {next}</button>}
              {phase === 'wrong' && <button onClick={() => setPhase('explore')}>Keep exploring</button>}
              {phase === 'explore' && <button className="primary" onClick={backToLine}>Back to the line</button>}
              {phase === 'done' && mode === 'all' && queue.length > 0 && <button className="primary" onClick={nextInQueue}>Next variation</button>}
              {phase === 'done' && mode === 'random' && <button className="primary" onClick={() => chooseMode('random')}>Another variation</button>}
              {(phase === 'done' || phase === 'split') && <button onClick={() => begin(target, true)}>Learn it again</button>}
              {(phase === 'done' || phase === 'split') && (
                <button onClick={() => {
                  const all = loadRepertoires()
                  const r = addLine(all[side], side, walk, true)
                  saveRepertoires({ ...all, [side]: r.rep })
                  say({ ...msg, body: `Added to your ${sideName(side)} repertoire.` })
                }}>Add to repertoire</button>
              )}
            </div>
          </div>
        )}

        {splitItems.length > 0 && (
          <section className="report-section">
            <div className="section-head">
              <span className="label">Continuations</span>
              <button className="link small" onClick={() => {
                const list = namedBelow(nodeHere!, false)
                setMode('all'); setQueue(list.slice(1)); begin(list[0], false, list.slice(1))
              }}>Go through them all</button>
            </div>
            <ul className="split-list">
              {splitItems.map((it) => {
                const u = sanToUci(fenWalk, it.sans[0])
                const l = splitLines?.find((x) => x.pv[0] === u)
                const line = it.node.lines[0]
                return (
                  <li key={it.node.sans.join(' ')}>
                    <button onClick={() => begin(line ? it.node.sans : namedBelow(it.node)[0] ?? it.node.sans)}>
                      <span className="split-name">{line ? line.name.replace(`${main.family}: `, '') : `Splits ${it.children.length} ways`}</span>
                      <span className="mono muted small">{numbered(it.sans, walk.length)}</span>
                      <span className="mono split-eval">{l ? formatScore(l, winPercent(l)) : '…'}</span>
                      <span className="mono muted tiny">{it.node.size} line{it.node.size === 1 ? '' : 's'}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        {(traps?.length || trapsPending) && (
          <section className="report-section">
            <div className="section-head"><span className="label">Traps &amp; punishments</span></div>
            {trapsPending ? <p className="muted small">Stockfish is looking for their natural mistakes…</p> : (
              <ul className="traps">
                {traps!.map((t) => (
                  <li key={t.uci} className="note">
                    <p className="body">
                      If they play <strong className="trap-bad mono">{t.san}</strong>, punish it with <strong className="trap-good mono">{t.punishSan}</strong>.
                    </p>
                    <p className="muted small">{t.text}</p>
                    <div className="actions">
                      <button className="link small" onClick={() => tryTrap(t)}>Try it</button>
                      {hasTrapCard(side, [...walk, t.san])
                        ? <span className="mono muted tiny">In your drills</span>
                        : <button className="link small" onClick={() => { addTrapCard(side, [...walk, t.san], t.punishSan); setTrapsTick((n) => n + 1) }}>Add to drills</button>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {alts && walk.length > 0 && !explore && phase !== 'guess' && (
          <section className="report-section">
            <div className="section-head"><span className="label">Stockfish · after {moveLabel(walk.length - 1)} {walk.at(-1)}</span></div>
            <table className="tally learn-alts">
              <thead><tr><th className="label">Instead of {walk.at(-1)}</th><th className="label">Eval</th><th className="label">Line</th></tr></thead>
              <tbody>
                {alts.map((l) => {
                  const sans = uciLineToSan(fenBefore, l.pv, 5)
                  const isBook = sans[0] === walk.at(-1)
                  return (
                    <tr key={l.multipv}>
                      <td className="mono">{sans[0]}{isBook && <span className="muted tiny"> book</span>}</td>
                      <td className="mono">{formatScore(l, winPercent(l))}</td>
                      <td className="mono muted">{sans.slice(1).join(' ')}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </section>
        )}

        <section className="report-section">
          <div className="section-head"><span className="label">Scoresheet</span></div>
          <MoveList moves={[...walkMoves, ...exploreMoves]} ply={walkMoves.length + exploreMoves.length} review={null} onSelect={() => {}} dimmed={false} />
        </section>

        <section className="report-section">
          <div className="section-head"><span className="label">Choose a line</span></div>
          <VariationTree data={data} items={tree} family={main.family} current={target} onPreview={(s) => begin(s)} onPick={(s) => { setMode('line'); setQueue([]); begin(s) }} progress={progress} depth={0} />
        </section>
      </aside>
    </main>
  )
}
