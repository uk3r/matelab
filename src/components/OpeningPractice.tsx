import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Chess, type Color } from 'chess.js'
import { Board } from './Board'
import { MoveList } from './MoveList'
import { VariationTree } from './VariationTree'
import { Engine } from '../lib/engine'
import { START_FEN, moveToUci } from '../lib/game'
import { bookKey, loadBook } from '../lib/review'
import { useBoardSettings } from '../lib/boardSettings'
import { findTraps, loadProgress, namedBelow, sanToUci, type Progress } from '../lib/learn'
import {
  BOOK_DEPTHS, LEVELS, OPPONENTS, levelMove, loadPopularity, loadPractice, pickBookMove, realisticBookPlies, recordResult,
  resultsBelow, saveLevel, toPgn, type Opponent, type PracticeData,
} from '../lib/practice'
import { nameFromBook, nodeAt, numbered, playSans, variationTree, type Line, type Openings, type TrieNode } from '../lib/openings'

type Props = {
  data: Openings; main: Line; node: TrieNode; name: string; tabs: ReactNode; active: boolean; initialSide?: Color
  onProgress: (p: Progress) => void
  onReview: (pgn: string, perspective: string) => void
}
type Event = { ply: number; tone: 'ok' | 'bad' | 'info'; text: string }
type Game = {
  sans: string[]; status: 'idle' | 'playing' | 'over'; result?: 'w' | 'd' | 'l'; reason?: string
  bookLimit: number; youLeft: boolean; botLeft: boolean
  trap?: { ply: number; punishUci: string; punishSan: string; san: string; text: string }
  events: Event[]
}

const sideName = (c: Color) => (c === 'w' ? 'White' : 'Black')
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const fenOf = (sans: string[]) => (sans.length ? playSans(sans).at(-1)!.after : START_FEN)

/** Play the opening against Stockfish: book moves while the bot knows them, then its level. */
export function OpeningPractice({ data, main, node, name, tabs, active, initialSide, onProgress, onReview }: Props) {
  const boardSettings = useBoardSettings()
  const [side, setSide] = useState<Color>(initialSide ?? (/Defen[cs]e|Countergambit/.test(main.name) ? 'b' : 'w'))
  const [opponent, setOpponent] = useState<Opponent>('popular')
  const [bookDepth, setBookDepth] = useState(0)
  const [startAt, setStartAt] = useState<'start' | 'end'>('start')
  const [level, setLevel] = useState(() => loadPractice().level ?? 1200)
  const [target, setTarget] = useState<string[]>(main.sans)
  const [practice, setPractice] = useState<PracticeData>(loadPractice)
  const [game, setGame] = useState<Game>({ sans: [], status: 'idle', bookLimit: Infinity, youLeft: false, botLeft: false, events: [] })
  const [thinking, setThinking] = useState(false)
  const [book, setBook] = useState<Record<string, string | 1>>({})
  const [pop, setPop] = useState<Record<string, Record<string, number>>>({})
  useEffect(() => { void loadBook().then(setBook); void loadPopularity().then(setPop) }, [])

  const moves = useMemo(() => playSans(game.sans), [game.sans])
  const fen = moves.length ? moves.at(-1)!.after : START_FEN
  const turn = new Chess(fen).turn()
  const openingName = useMemo(() => {
    let n: string | null = null
    const c = new Chess()
    for (const s of game.sans) {
      c.move(s)
      const b = book[bookKey(c.fen())]
      if (typeof b === 'string') n = nameFromBook(b)
      else if (!b) break
    }
    return n
  }, [game.sans, book])

  // ---- Engines: one plays at your level, one at full strength looks for traps ------------------
  const botRef = useRef<Engine | null>(null)
  const fullRef = useRef<Engine | null>(null)
  useEffect(() => () => {
    botRef.current?.terminate(); fullRef.current?.terminate()
    botRef.current = null; fullRef.current = null
  }, [])

  function newGame() {
    const sans = startAt === 'end' ? target : []
    const depthLimit = bookDepth ? bookDepth * 2 : Infinity
    const bookLimit = Math.min(depthLimit, opponent === 'realistic' ? realisticBookPlies(level) : Infinity)
    setGame({ sans, status: 'playing', bookLimit, youLeft: false, botLeft: false, events: [] })
  }

  /** The game ended (or you resigned): record it for this line and level. */
  function finish(g: Game, result: 'w' | 'd' | 'l', reason: string): Game {
    // Filed under the deepest named line the game reached (the variation you actually played).
    let reached = target
    for (let i = 1; i <= g.sans.length; i++) {
      const n = nodeAt(data, g.sans.slice(0, i))
      if (!n) break
      if (n.lines.length) reached = g.sans.slice(0, i)
    }
    const p = recordResult(side, reached, level, result)
    setPractice(p)
    onProgress(loadProgress())
    return { ...g, status: 'over', result, reason }
  }
  function checkEnd(g: Game): Game {
    const c = new Chess(fenOf(g.sans))
    if (c.isCheckmate()) return finish(g, c.turn() === side ? 'l' : 'w', 'Checkmate')
    if (c.isStalemate()) return finish(g, 'd', 'Stalemate')
    if (c.isInsufficientMaterial()) return finish(g, 'd', 'Insufficient material')
    if (c.isThreefoldRepetition()) return finish(g, 'd', 'Threefold repetition')
    if (c.isDraw()) return finish(g, 'd', 'Fifty-move rule')
    return g
  }

  // ---- The bot's move -------------------------------------------------------------------
  useEffect(() => {
    if (!active || game.status !== 'playing' || turn === side || thinking) return
    let off = false
    setThinking(true)
    void (async () => {
      const started = Date.now()
      const g = game
      const here = nodeAt(data, g.sans)
      const children = here ? [...here.children.keys()] : []
      const ply = g.sans.length
      let san: string | null = null
      let trap: Game['trap']
      const events: Event[] = []

      // Until this page's opening is reached, every mode plays toward it.
      const trunk = opponent === 'line' ? target : main.sans
      if (ply < trunk.length && trunk.slice(0, ply).join(' ') === g.sans.join(' ') && ply < g.bookLimit) san = trunk[ply]
      else if (children.length && ply < g.bookLimit) {
        if (opponent === 'traps') {
          fullRef.current ??= new Engine()
          const traps = await findTraps(fullRef.current, fen, children.map((s) => sanToUci(fen, s)!))
          if (off) return
          if (traps?.length) {
            const t = traps[0]
            san = t.san
            trap = { ply, punishUci: t.punishUci, punishSan: t.punishSan, san: t.san, text: t.text }
            events.push({ ply, tone: 'info', text: `${numbered([t.san], ply)}: they walked into a trap. Find the punishment.` })
          }
        }
        if (!san && opponent === 'line' && ply < target.length && target.slice(0, ply).join(' ') === g.sans.join(' ')) san = target[ply]
        if (!san) san = pickBookMove(children, pop[g.sans.join(' ')], opponent !== 'any')
      } else {
        botRef.current ??= new Engine()
        const uci = await levelMove(botRef.current, fen, level)
        if (off || !uci) return
        san = new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san
        if (children.length && !g.botLeft && !g.youLeft) {
          events.push({ ply, tone: 'info', text: `${numbered([san], ply)}: Stockfish leaves the book here.${children.length ? ` Theory goes ${children.slice(0, 3).join(', ')}.` : ''}` })
        }
      }
      await sleep(Math.max(0, 450 - (Date.now() - started)))
      if (off) return
      const leftBook = !children.includes(san)
      const next: Game = { ...g, sans: [...g.sans, san], trap: trap ?? g.trap, botLeft: g.botLeft || (leftBook && children.length > 0), events: [...g.events, ...events] }
      setGame(checkEnd(next))
      setThinking(false)
    })()
    return () => { off = true; setThinking(false); botRef.current?.stop(); fullRef.current?.stop() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, active])

  // ---- Your move ------------------------------------------------------------------------
  const onPieceDrop = ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) => {
    if (!targetSquare || game.status !== 'playing' || turn !== side || thinking) return false
    const c = new Chess(fen)
    let mv
    try { mv = c.move({ from: sourceSquare, to: targetSquare, promotion: 'q' }) } catch { return false }
    const ply = game.sans.length
    const here = nodeAt(data, game.sans)
    const children = here ? [...here.children.keys()] : []
    const events: Event[] = []
    let youLeft = game.youLeft
    if (children.length && !children.includes(mv.san) && !game.youLeft && !game.botLeft) {
      youLeft = true
      events.push({ ply, tone: 'bad', text: `${numbered([mv.san], ply)}: you left the book. Theory here: ${children.slice(0, 4).join(', ')}.` })
    }
    let trap = game.trap
    if (trap && ply === trap.ply + 1) {
      events.push(moveToUci(mv) === trap.punishUci
        ? { ply, tone: 'ok', text: `${numbered([mv.san], ply)}: punished. ${trap.text}` }
        : { ply, tone: 'bad', text: `${numbered([mv.san], ply)}: missed it. The punishment was ${trap.punishSan}. ${trap.text}` })
      trap = undefined
    }
    setGame(checkEnd({ ...game, sans: [...game.sans, mv.san], youLeft, trap, events: [...game.events, ...events] }))
    return true
  }

  function resign() { setGame(finish(game, 'l', 'You resigned')) }

  function pickLevel(l: number) { setLevel(l); saveLevel(l); onProgress(loadProgress()) }

  // ---- Board decoration --------------------------------------------------------------
  const last = moves.at(-1)
  const squareStyles = useMemo(() => {
    const s: Record<string, CSSProperties> = {}
    if (!last || !boardSettings.lastMove) return s
    const o = (pct: number) => ({ backgroundImage: `linear-gradient(color-mix(in srgb, var(--sq-hi) ${pct}%, transparent), color-mix(in srgb, var(--sq-hi) ${pct}%, transparent))` })
    s[last.from] = o(45)
    s[last.to] = o(75)
    return s
  }, [last, boardSettings.lastMove])

  const results = useMemo(() => [...resultsBelow(practice, main.sans)].sort((a, b) => a[0] - b[0]), [practice, main])
  const tree = useMemo(() => variationTree(node), [node])
  const progress = useMemo(() => ({ ...loadProgress(), practice }), [practice])
  const playing = game.status === 'playing'
  const resultStr = game.result === 'd' ? '1/2-1/2' : (game.result === 'w') === (side === 'w') ? '1-0' : '0-1'
  const targetName = nodeAt(data, target)?.lines[0]?.name ?? numbered(target)

  return (
    <main className="layout">
      <section className="center">
        <div className="board-wrap">
          <div className="board">
            <Board options={{ position: game.status === 'idle' ? fenOf(startAt === 'end' ? target : []) : fen, boardOrientation: side === 'w' ? 'white' : 'black', onPieceDrop, squareStyles, allowDrawingArrows: true, id: 'practice-board' }} />
          </div>
        </div>
      </section>

      <aside className="report">
        <div className="report-top">
          <a className="link back-link" href="#/openings">← Openings</a>
        </div>
        {tabs}

        <div className="note">
          <div className="label brass">{main.eco} · {main.family}</div>
          <p className="headline">{name}</p>
        </div>

        <dl className="facts learn-settings">
          <dt>Side</dt>
          <dd className="text-tabs">
            {(['w', 'b'] as const).map((c) => <button key={c} disabled={playing} className={side === c ? 'on' : ''} onClick={() => setSide(c)}>{sideName(c)}</button>)}
          </dd>
          <dt>Line</dt>
          <dd className="text-tabs">
            <button disabled={playing} className={target.join(' ') === main.sans.join(' ') ? 'on' : ''} onClick={() => setTarget(main.sans)}>This line</button>
            <button disabled={playing} onClick={() => { const all = namedBelow(node); setTarget(all[Math.floor(Math.random() * all.length)]) }}>Random variation</button>
          </dd>
          <dt>Opponent</dt>
          <dd className="text-tabs">
            {OPPONENTS.map((o) => <button key={o.key} disabled={playing} className={opponent === o.key ? 'on' : ''} onClick={() => setOpponent(o.key)}>{o.label}</button>)}
          </dd>
          <dt>Book depth</dt>
          <dd className="text-tabs">
            {BOOK_DEPTHS.map((d) => <button key={d} disabled={playing} className={bookDepth === d ? 'on' : ''} onClick={() => setBookDepth(d)}>{d ? `Move ${d}` : 'Whole line'}</button>)}
          </dd>
          <dt>Start</dt>
          <dd className="text-tabs">
            <button disabled={playing} className={startAt === 'start' ? 'on' : ''} onClick={() => setStartAt('start')}>Move 1</button>
            <button disabled={playing} className={startAt === 'end' ? 'on' : ''} onClick={() => setStartAt('end')}>End of the line</button>
          </dd>
          <dt>Level</dt>
          <dd className="level-picker" role="group" aria-label="Stockfish level">
            {LEVELS.map((l) => <button key={l} disabled={playing} className={`mono ${level === l ? 'on' : ''}`} onClick={() => pickLevel(l)}>{l}</button>)}
          </dd>
        </dl>
        {opponent === 'line' && <p className="muted small">Line: {targetName}. Pick another under “Choose a line”.</p>}

        <div className={`note learn-msg ${game.result === 'l' ? 'bad' : ''}`}>
          <div className="label">
            {game.status === 'idle' ? `Stockfish ${level}` : game.status === 'over' ? (game.reason ?? 'Game over') : `Move ${Math.floor(game.sans.length / 2) + 1}${!game.youLeft && !game.botLeft && (openingName || !game.sans.length) ? ' · In book' : ' · Out of book'}`}
          </div>
          <p className="headline">
            {game.status === 'idle' ? `Play the ${name} as ${sideName(side)}.`
              : game.status === 'over' ? (game.result === 'w' ? 'You won.' : game.result === 'd' ? 'A draw.' : 'Stockfish won.')
              : turn === side ? 'Your move.' : 'Stockfish is thinking…'}
          </p>
          {openingName && game.status !== 'idle' && <p className="margin-note">{openingName}</p>}
          <div className="actions">
            {!playing && <button className="primary" onClick={newGame}>{game.status === 'over' ? 'Play again' : 'Start game'}</button>}
            {game.status === 'over' && game.sans.length > 0 && <button onClick={() => onReview(toPgn(game.sans, side, level, resultStr, openingName ?? name), 'You')}>Review this game</button>}
            {playing && <button onClick={resign}>Resign</button>}
            {playing && <button onClick={() => setGame({ ...game, status: 'idle', sans: [] })}>Stop</button>}
          </div>
        </div>

        {game.events.length > 0 && (
          <ul className="practice-events">
            {game.events.map((e, i) => <li key={i} className={e.tone}>{e.text}</li>)}
          </ul>
        )}

        <section className="report-section">
          <div className="section-head"><span className="label">Scoresheet</span></div>
          <MoveList moves={moves} ply={moves.length} review={null} onSelect={() => {}} dimmed={false} />
        </section>

        <section className="report-section">
          <div className="section-head"><span className="label">Your results</span></div>
          {results.length ? (
            <table className="tally learn-alts">
              <thead><tr><th className="label">Level</th><th className="label">Won</th><th className="label">Drawn</th><th className="label">Lost</th></tr></thead>
              <tbody>
                {results.map(([l, t]) => (
                  <tr key={l}><td className="mono">{l}</td><td className="mono">{t.w}</td><td className="mono">{t.d}</td><td className="mono">{t.l}</td></tr>
                ))}
              </tbody>
            </table>
          ) : <p className="muted small">No practice games in this opening yet.</p>}
        </section>

        <section className="report-section">
          <div className="section-head"><span className="label">Choose a line</span></div>
          <VariationTree data={data} items={tree} family={main.family} current={target} onPreview={(s) => !playing && setTarget(s)} onPick={(s) => { if (!playing) { setTarget(s); setOpponent('line') } }} progress={progress} depth={0} />
        </section>
      </aside>
    </main>
  )
}
