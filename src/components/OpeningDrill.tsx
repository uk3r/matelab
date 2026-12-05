import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { Chess, type Color, type Square } from 'chess.js'
import { Board } from './Board'
import { START_FEN } from '../lib/game'
import { useBoardSettings } from '../lib/boardSettings'
import { sanToUci } from '../lib/learn'
import { loadRepertoires } from '../lib/repertoire'
import { numbered, playSans } from '../lib/openings'
import { allItems, buildQueue, dueIn, grade, loadCards, newLeftToday, Rating, type DrillItem } from '../lib/drill'
import type { Grade } from 'ts-fsrs'

type Props = {
  scope: string[] | null // an opening's moves, or null for the whole repertoire
  title: string
  label: string
  tabs?: ReactNode
  active: boolean
  onProgress?: () => void
}
type Phase = 'intro' | 'guess' | 'right' | 'wrong' | 'shown' | 'done'

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
const sideName = (c: Color) => (c === 'w' ? 'White' : 'Black')
const fenAfter = (sans: string[]) => (sans.length ? playSans(sans).at(-1)!.after : START_FEN)
const AGAIN_SOON = 20 * 60000 // cards due again within this come back later in the same session

/** Drill: each of your repertoire moves as a card. Their move plays, you find yours. */
export function OpeningDrill({ scope, title, label, tabs, active, onProgress }: Props) {
  const boardSettings = useBoardSettings()
  const [queue, setQueue] = useState<DrillItem[]>([])
  const [newCount, setNewCount] = useState(0)
  const [total, setTotal] = useState(0)
  const [phase, setPhase] = useState<Phase>('done')
  const [wrong, setWrong] = useState<{ from: string; to: string; san: string } | null>(null)
  const [stats, setStats] = useState({ seen: new Set<string>(), missed: new Set<string>() })
  const [nextDue, setNextDue] = useState<Date | null>(null)

  const start = () => {
    const store = loadCards()
    const items = allItems(loadRepertoires(), store, scope ?? undefined)
    const { due, fresh } = buildQueue(items, store)
    setTotal(items.length)
    setNewCount(fresh.length)
    setQueue([...due, ...fresh])
    setStats({ seen: new Set(), missed: new Set() })
    const later = items.filter((it) => it.card).map((it) => it.card!.due).sort((a, b) => +a - +b)[0]
    setNextDue(later ?? null)
    setPhase(due.length + fresh.length ? 'intro' : 'done')
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(start, [scope?.join(' ')])

  const it = queue[0] as DrillItem | undefined
  const before = useMemo(() => (it ? fenAfter(it.path.slice(0, -1)) : START_FEN), [it])
  const at = useMemo(() => (it ? fenAfter(it.path) : START_FEN), [it])
  const answerUci = it ? sanToUci(at, it.move) : null

  // Their move plays a moment after the card comes up.
  useEffect(() => {
    if (phase !== 'intro' || !it) return
    setWrong(null)
    const t = setTimeout(() => setPhase('guess'), it.path.length ? 450 : 0)
    return () => clearTimeout(t)
  }, [phase, it])

  const fen = phase === 'intro' ? before : phase === 'right' || phase === 'shown' ? fenAfter([...it!.path, it!.move]) : at

  const advance = (rating: Grade, graded = false) => {
    if (!it) return
    let rest = queue.slice(1)
    if (!graded) {
      const due = grade(it, rating)
      if (+due - Date.now() < AGAIN_SOON) rest = [...rest, { ...it, card: loadCards().cards[it.key].card }]
      setStats((s) => ({ seen: new Set(s.seen).add(it.key), missed: rating === Rating.Again ? new Set(s.missed).add(it.key) : s.missed }))
      onProgress?.()
    }
    setQueue(rest)
    setPhase(rest.length ? 'intro' : 'done')
    if (!rest.length) {
      const later = allItems(loadRepertoires(), loadCards(), scope ?? undefined).filter((i) => i.card).map((i) => i.card!.due).sort((a, b) => +a - +b)[0]
      setNextDue(later ?? null)
    }
  }

  const onPieceDrop = ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) => {
    if (!targetSquare || !it || (phase !== 'guess' && phase !== 'wrong')) return false
    const c = new Chess(at)
    let mv
    try { mv = c.move({ from: sourceSquare, to: targetSquare, promotion: 'q' }) } catch { return false }
    if (mv.san === it.move) {
      setPhase(phase === 'wrong' ? 'shown' : 'right')
      return true
    }
    if (phase === 'guess') {
      // A wrong answer counts as Again straight away; the right move is then shown.
      const due = grade(it, Rating.Again)
      setQueue([it, ...queue.slice(1), ...(+due - Date.now() < AGAIN_SOON ? [{ ...it, card: loadCards().cards[it.key].card }] : [])])
      setStats((s) => ({ seen: new Set(s.seen).add(it.key), missed: new Set(s.missed).add(it.key) }))
      onProgress?.()
    }
    setWrong({ from: mv.from, to: mv.to, san: mv.san })
    setPhase('wrong')
    return false
  }

  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key !== 'Enter' && e.key !== 'ArrowRight') return
      if (phase === 'right') advance(Rating.Good)
      else if (phase === 'shown' || phase === 'wrong') advance(Rating.Again, true)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ---- Board decoration ---------------------------------------------------------------
  const squareStyles = useMemo(() => {
    const s: Record<string, CSSProperties> = {}
    const overlay = (base: string, pct: number) => ({ backgroundImage: `linear-gradient(color-mix(in srgb, ${base} ${pct}%, transparent), color-mix(in srgb, ${base} ${pct}%, transparent))` })
    if (phase === 'wrong' && wrong) {
      s[wrong.from] = overlay('var(--cls-blunder)', 45)
      s[wrong.to] = overlay('var(--cls-blunder)', 75)
      return s
    }
    if (!boardSettings.lastMove || !it) return s
    const shown = phase === 'right' || phase === 'shown' ? [...it.path, it.move] : phase === 'intro' ? [] : it.path
    const last = shown.length ? playSans(shown).at(-1) : null
    if (last) { s[last.from] = overlay('var(--sq-hi)', 45); s[last.to] = overlay('var(--sq-hi)', 75) }
    return s
  }, [phase, wrong, it, boardSettings.lastMove])
  const arrows = phase === 'wrong' && answerUci
    ? [{ startSquare: answerUci.slice(0, 2) as Square, endSquare: answerUci.slice(2, 4) as Square, color: token('--brass') }]
    : []

  const remaining = queue.length
  const theirMove = it?.path.length ? numbered(it.path.slice(-1), it.path.length - 1) : null

  return (
    <main className="layout">
      <section className="center">
        <div className="board-wrap">
          <div className="board">
            <Board options={{ position: fen, boardOrientation: (it?.side ?? 'w') === 'w' ? 'white' : 'black', onPieceDrop, squareStyles, arrows, id: 'drill-board' }} />
          </div>
        </div>
      </section>

      <aside className="report">
        <div className="report-top">
          <a className="link back-link" href="#/openings">← Openings</a>
          {phase !== 'done' && <span className="mono muted small">{remaining} left</span>}
        </div>
        {tabs}

        <div className="note">
          <div className="label brass">{label}</div>
          <p className="headline">{title}</p>
          <span className="mono muted tiny">
            {total} card{total === 1 ? '' : 's'} · {phase !== 'done' && newCount ? `${newCount} new today` : `${newLeftToday(loadCards())} new left today`}
          </span>
        </div>

        {phase === 'done' ? (
          <div className="note learn-msg info">
            {total === 0 ? (
              <>
                <div className="label">No cards yet</div>
                <p className="headline">Your repertoire has no moves {scope ? 'in this opening' : ''} to drill.</p>
                <p className="body">Each move you add to a repertoire becomes a card. Build one, or add this opening from its Overview.</p>
                <div className="actions">
                  <a className="small" href="#/openings/repertoire-white">Repertoire as White →</a>
                  <a className="small" href="#/openings/repertoire-black">Repertoire as Black →</a>
                </div>
              </>
            ) : stats.seen.size ? (
              <>
                <div className="label">Done for now</div>
                <p className="headline">{stats.seen.size} card{stats.seen.size === 1 ? '' : 's'} drilled, {stats.seen.size - stats.missed.size} right first time.</p>
                {nextDue && <p className="body">The next card is due {dueIn(nextDue)}.</p>}
                <div className="actions"><a className="small" href="#/openings">Back to openings</a></div>
              </>
            ) : (
              <>
                <div className="label">Nothing due</div>
                <p className="headline">You’re up to date.</p>
                {nextDue && <p className="body">The next card is due {dueIn(nextDue)}.</p>}
              </>
            )}
          </div>
        ) : it && (
          <div className={`note learn-msg ${phase === 'wrong' || phase === 'shown' ? 'bad' : phase === 'right' ? 'ok' : 'info'}`}>
            <div className="label">
              {it.trap ? 'Trap' : !it.card ? 'New card' : 'Review'} · {sideName(it.side)}
            </div>
            {phase === 'right' ? (
              <>
                <p className="headline">{it.move} is right.</p>
                <p className="body">How was it?</p>
                <div className="actions">
                  <button onClick={() => advance(Rating.Hard)} title="Hard: you had to think">Hard</button>
                  <button className="primary" onClick={() => advance(Rating.Good)} title="Good (Enter)">Good</button>
                  <button onClick={() => advance(Rating.Easy)} title="Easy: you knew it at once">Easy</button>
                </div>
              </>
            ) : phase === 'wrong' || phase === 'shown' ? (
              <>
                <p className="headline">{phase === 'shown' ? `${it.move}. It comes back soon.` : `Not ${wrong?.san}. Your move is ${it.move}.`}</p>
                <p className="body">{phase === 'wrong' ? 'Play it on the board to go on.' : 'Missed cards are repeated until they stick.'}</p>
                <div className="actions">
                  <button className="primary" onClick={() => advance(Rating.Again, true)} title="Next (Enter)">Next</button>
                </div>
              </>
            ) : (
              <>
                <p className="headline">{it.trap ? `${theirMove}? How do you punish it?` : theirMove ? `After ${theirMove}, your move.` : 'Your first move.'}</p>
                {it.path.length > 1 && <p className="body mono small">{numbered(it.path, 0)}</p>}
              </>
            )}
          </div>
        )}
      </aside>
    </main>
  )
}
