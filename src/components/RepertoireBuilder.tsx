import { useEffect, useMemo, useState } from 'react'
import { Chess, type Color } from 'chess.js'
import { ChevronFirst, ChevronLeft, ChevronDown, ChevronRight } from 'lucide-react'
import { Board } from './Board'
import { MoveList } from './MoveList'
import { START_FEN } from '../lib/game'
import { bookKey, loadBook } from '../lib/review'
import { sanToUci, namedBelow } from '../lib/learn'
import { loadPopularity } from '../lib/practice'
import { nameFromBook, nodeAt, numbered, playSans, type GameOpening, type Openings } from '../lib/openings'
import {
  addLine, loadRepertoires, movesAt, removeMove, repLines, saveRepertoires, suggestFromGames, type Conflict, type Repertoires,
} from '../lib/repertoire'

type Props = { data: Openings; side: Color; mine: GameOpening[]; active: boolean; at?: string[] }
type Note = { tone: 'ok' | 'bad' | 'info'; text: string; conflict?: { sans: string[]; c: Conflict }; undo?: Repertoires }

const sideName = (c: Color) => (c === 'w' ? 'White' : 'Black')
const moveLabel = (ply: number) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '…' : '.'}`
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

/**
 * Build a repertoire on the board: on your turn pick the one move you play, on theirs add every
 * reply you want to be ready for. Book moves (with names and how often masters play them) are
 * offered at each step; anything else is allowed and marked off book.
 */
export function RepertoireBuilder({ data, side, mine, active, at }: Props) {
  const [reps, setReps] = useState<Repertoires>(loadRepertoires)
  const [path, setPath] = useState<string[]>(at ?? [])
  const [note, setNote] = useState<Note | null>(null)
  const [skipped, setSkipped] = useState<Set<string>>(new Set())
  const [book, setBook] = useState<Record<string, string | 1>>({})
  const [pop, setPop] = useState<Record<string, Record<string, number>>>({})
  useEffect(() => { void loadBook().then(setBook); void loadPopularity().then(setPop) }, [])
  const [firstSide] = useState(side)
  useEffect(() => { if (side !== firstSide) { setPath([]); setNote(null) } }, [side, firstSide])

  const rep = reps[side]
  const moves = useMemo(() => playSans(path), [path])
  const fen = moves.length ? moves.at(-1)!.after : START_FEN
  const turn = new Chess(fen).turn()
  const mineHere = movesAt(rep, path)
  const bookNode = useMemo(() => nodeAt(data, path), [data, path])
  const counts = pop[path.join(' ')]
  const bookMoves = bookNode
    ? [...bookNode.children.entries()]
        .map(([san, n]) => ({ san, name: n.lines[0]?.name ?? (namedBelow(n)[0] ? nodeAt(data, namedBelow(n)[0])?.lines[0]?.name : null) ?? null, n, games: counts?.[san] ?? 0 }))
        .sort((a, b) => b.games - a.games || b.n.size - a.n.size)
    : []
  const totalGames = bookMoves.reduce((a, m) => a + m.games, 0)
  const lines = useMemo(() => repLines(rep), [rep])
  const positionName = (() => {
    let n: string | null = null
    const c = new Chess()
    for (const s of path) {
      c.move(s)
      const b = book[bookKey(c.fen())]
      if (typeof b === 'string') n = nameFromBook(b)
      else if (!b) return n ? `${n} (left the book)` : null
    }
    return n
  })()
  const offBook = path.length > 0 && !bookNode

  function commit(next: Repertoires['w'], n: Note | null) {
    const all = { ...reps, [side]: next }
    setReps(all)
    saveRepertoires(all)
    setNote(n)
  }

  /** Play a move here: it goes into the repertoire, and the board moves on. */
  function play(san: string) {
    const before = reps
    const r = addLine(rep, side, [...path, san], true)
    const replaced = turn === side && mineHere[0] && mineHere[0] !== san ? mineHere[0] : null
    commit(r.rep, replaced ? { tone: 'info', text: `Replaced ${replaced} with ${san} here.`, undo: before } : null)
    setPath([...path, san])
  }

  /** Add a whole line from the start; stop at a conflict with your own move and offer to replace it. */
  function addWhole(sans: string[], label: string) {
    const before = reps
    const r = addLine(rep, side, sans)
    if (r.conflict) commit(r.rep, { tone: 'bad', text: `Added up to move ${moveLabel(r.conflict.ply)} Your repertoire plays ${r.conflict.existing} there, not ${r.conflict.wanted}.`, conflict: { sans, c: r.conflict }, undo: before })
    else commit(r.rep, { tone: 'ok', text: `Added ${label}.`, undo: before })
  }

  const onPieceDrop = ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) => {
    if (!targetSquare) return false
    const c = new Chess(fen)
    try { play(c.move({ from: sourceSquare, to: targetSquare, promotion: 'q' }).san) } catch { return false }
    return true
  }

  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'ArrowLeft') setPath((p) => p.slice(0, -1))
      else if (e.key === 'Home') setPath([])
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active])

  // Book replies as brass arrows (most played first, at most six).
  const arrows = bookMoves.slice(0, 6).map((m) => {
    const u = sanToUci(fen, m.san)!
    return { startSquare: u.slice(0, 2), endSquare: u.slice(2, 4), color: token('--brass') }
  })
  const suggestions = useMemo(() => suggestFromGames(mine, side, rep).filter((s) => !skipped.has(s.sans.join(' '))), [mine, side, rep, skipped])

  return (
    <main className="layout">
      <section className="center">
        <div className="board-wrap">
          <div className="board">
            <Board options={{ position: fen, boardOrientation: side === 'w' ? 'white' : 'black', onPieceDrop, arrows, allowDrawingArrows: true, clearArrowsOnPositionChange: true, id: 'repertoire-board' }} />
          </div>
        </div>
      </section>

      <aside className="report">
        <div className="report-top">
          <a className="link back-link" href="#/openings">← Openings</a>
          <div className="controls">
            <button className="ghost" onClick={() => setPath([])} aria-label="Start" title="Start (Home)"><ChevronFirst size={18} strokeWidth={1.6} /></button>
            <button className="ghost" onClick={() => setPath(path.slice(0, -1))} aria-label="Back" title="Back (←)"><ChevronLeft size={18} strokeWidth={1.6} /></button>
          </div>
        </div>
        <div className="text-tabs" role="group" aria-label="Repertoire">
          <a className={`tab-link ${side === 'w' ? 'on' : ''}`} href="#/openings/repertoire-white">White</a>
          <a className={`tab-link ${side === 'b' ? 'on' : ''}`} href="#/openings/repertoire-black">Black</a>
        </div>

        <div className="note">
          <div className="label brass">Repertoire</div>
          <p className="headline">Your {sideName(side)} repertoire</p>
          <span className="mono muted tiny">{lines.length} line{lines.length === 1 ? '' : 's'} · {Object.keys(rep).length} position{Object.keys(rep).length === 1 ? '' : 's'}</span>
        </div>

        <div className={`note learn-msg ${note?.tone === 'bad' ? 'bad' : ''}`}>
          <div className="label">
            {path.length ? `After ${moveLabel(path.length - 1)} ${path.at(-1)}` : 'Starting position'} · {turn === side ? 'Your move' : 'Their move'}
            {offBook && <span className="casual-tag">Off book</span>}
          </div>
          <p className="body">
            {turn === side
              ? mineHere.length ? <>You play <strong>{mineHere[0]}</strong> here.</> : 'Nothing chosen here yet. Play your move on the board, or pick a book move below.'
              : mineHere.length ? <>You’re prepared for <strong>{mineHere.join(', ')}</strong>.</> : 'Add the replies you want to be ready for: play them on the board, or pick from the book below.'}
          </p>
          {positionName && <p className="margin-note">{positionName}</p>}
          {note && <p className={`small ${note.tone === 'bad' ? 'loss' : note.tone === 'ok' ? 'brass-text' : 'muted'}`}>{note.text}</p>}
          <div className="actions">
            {note?.conflict && <button className="primary" onClick={() => { const r = addLine(rep, side, note.conflict!.sans, true); commit(r.rep, { tone: 'ok', text: `Replaced ${note.conflict!.c.existing} with ${note.conflict!.c.wanted}.`, undo: note.undo }) }}>Replace {note.conflict.c.existing}</button>}
            {note?.undo && <button onClick={() => { setReps(note.undo!); saveRepertoires(note.undo!); setNote(null) }}>Undo</button>}
            {path.length > 0 && movesAt(rep, path.slice(0, -1)).includes(path.at(-1)!) && (
              <button onClick={() => { const before = reps; commit(removeMove(rep, path), { tone: 'info', text: `Removed ${path.at(-1)} and what followed it.`, undo: before }); setPath(path.slice(0, -1)) }}>Remove {path.at(-1)}</button>
            )}
          </div>
        </div>

        {mineHere.length > 0 && (
          <section className="report-section">
            <div className="section-head"><span className="label">{turn === side ? 'Your move' : 'Prepared replies'}</span></div>
            <ul className="split-list">
              {mineHere.map((san) => (
                <li key={san}>
                  <button onClick={() => setPath([...path, san])}>
                    <span className="split-name mono">{numbered([san], path.length)}{bookNode && !bookNode.children.has(san) && <span className="casual-tag">Off book</span>}</span>
                    <span className="mono muted tiny">{movesAt(rep, [...path, san]).length ? 'continues' : 'ends here'}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {bookMoves.length > 0 && (
          <section className="report-section">
            <div className="section-head">
              <span className="label">Book moves</span>
              {turn !== side && bookMoves.some((m) => !mineHere.includes(m.san)) && (
                <button className="link small" onClick={() => { const before = reps; let r = rep; for (const m of bookMoves) r = addLine(r, side, [...path, m.san]).rep; commit(r, { tone: 'ok', text: `Added all ${bookMoves.length} book replies.`, undo: before }) }}>Add all</button>
              )}
            </div>
            <ul className="split-list">
              {bookMoves.map((m) => {
                const target = m.n.lines.length ? m.n.sans : namedBelow(m.n)[0]
                return (
                  <li key={m.san} className={mineHere.includes(m.san) ? 'in-rep' : ''}>
                    <button onClick={() => play(m.san)} title={turn === side ? `Play ${m.san} here` : `Prepare for ${m.san}`}>
                      <span className="split-name"><span className="mono">{numbered([m.san], path.length)}</span> {m.name && <span className="muted small">{m.name}</span>}</span>
                      <span className="mono split-eval">{totalGames ? `${Math.round((m.games / totalGames) * 100)}%` : ''}</span>
                      <span className="mono muted tiny">{mineHere.includes(m.san) ? 'in repertoire' : `${m.n.size} line${m.n.size === 1 ? '' : 's'}`}</span>
                    </button>
                    {target && target.length > path.length + 1 && m.name && (
                      <button className="link small add-line" onClick={() => addWhole(target, `the line to ${m.name}`)}>Add the line to {m.name.replace(/^[^:]+: /, '')}</button>
                    )}
                  </li>
                )
              })}
            </ul>
            {totalGames > 0 && <p className="muted tiny">Percentages: how often masters chose each move here.</p>}
          </section>
        )}

        {suggestions.length > 0 && (
          <section className="report-section">
            <div className="section-head"><span className="label">From your games</span></div>
            <ul className="traps">
              {suggestions.map((s) => (
                <li key={s.sans.join(' ')} className="note">
                  <p className="body"><strong>{s.name ?? 'Unnamed line'}</strong> <span className="mono muted small">{s.games} game{s.games === 1 ? '' : 's'} · {s.score}%</span></p>
                  <p className="mono muted small">{numbered(s.sans)}</p>
                  <div className="actions">
                    <button className="link small" onClick={() => addWhole(s.sans, s.name ?? 'the line')}>Add</button>
                    <button className="link small" onClick={() => setPath(s.sans)}>Show</button>
                    <button className="link small" onClick={() => setSkipped(new Set(skipped).add(s.sans.join(' ')))}>Skip</button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="report-section">
          <div className="section-head"><span className="label">Scoresheet</span></div>
          <MoveList moves={moves} ply={moves.length} review={null} onSelect={(p) => setPath(path.slice(0, p))} dimmed={false} />
        </section>

        <section className="report-section">
          <div className="section-head"><span className="label">The whole repertoire</span><span className="mono muted tiny">{lines.length} line{lines.length === 1 ? '' : 's'}</span></div>
          {lines.length ? <RepTree rep={reps[side]} path={[]} current={path} onGo={setPath} depth={0} /> : <p className="muted small">Empty so far. Start from the position above, or add an opening from its page.</p>}
        </section>
      </aside>
    </main>
  )
}

/** The repertoire as nested moves; single-move runs are folded onto one row. Click to go there. */
function RepTree({ rep, path, current, onGo, depth }: { rep: Repertoires['w']; path: string[]; current: string[]; onGo: (p: string[]) => void; depth: number }) {
  const [open, setOpen] = useState<Set<string>>(new Set())
  const items = movesAt(rep, path).map((san) => {
    let run = [...path, san]
    const seen = new Set<string>()
    while (movesAt(rep, run).length === 1 && run.length < 80 && !seen.has(run.join(' '))) { seen.add(run.join(' ')); run = [...run, movesAt(rep, run)[0]] }
    return run
  })
  const cur = current.join(' ')
  return (
    <ul className={`vtree ${depth ? 'nested' : ''}`}>
      {items.map((run) => {
        const key = run.join(' ')
        const kids = movesAt(rep, run).length
        const isOpen = open.has(key) || depth === 0
        return (
          <li key={key}>
            <div className={`vtree-row ${cur === key ? 'on' : ''}`}>
              {kids && depth > 0 ? (
                <button className="ghost vtree-toggle" onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n })} aria-expanded={isOpen} aria-label={isOpen ? 'Hide' : 'Show'}>
                  {isOpen ? <ChevronDown size={14} strokeWidth={1.6} /> : <ChevronRight size={14} strokeWidth={1.6} />}
                </button>
              ) : <span className="vtree-toggle" aria-hidden="true" />}
              <button className="ghost vtree-moves mono" onClick={() => onGo(run)}>{numbered(run.slice(path.length), path.length)}</button>
              {kids > 1 && <span className="mono muted tiny vtree-end">{kids} replies</span>}
            </div>
            {kids > 0 && isOpen && <RepTree rep={rep} path={run} current={current} onGo={onGo} depth={depth + 1} />}
          </li>
        )
      })}
    </ul>
  )
}
