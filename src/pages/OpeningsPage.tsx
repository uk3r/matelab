import { useEffect, useMemo, useState } from 'react'
import { ArrowDownUp, ChevronFirst, ChevronLast, ChevronLeft, ChevronRight } from 'lucide-react'
import { Board } from '../components/Board'
import { MoveList } from '../components/MoveList'
import { VariationTree } from '../components/VariationTree'
import { OpeningLearn } from '../components/OpeningLearn'
import { OpeningPractice } from '../components/OpeningPractice'
import { RepertoireBuilder } from '../components/RepertoireBuilder'
import { OpeningDrill } from '../components/OpeningDrill'
import { allItems, buildQueue, loadCards } from '../lib/drill'
import { OpeningsReport } from '../components/OpeningsReport'
import { parseAt } from '../lib/report'
import { addLine, loadRepertoires, repLines, saveRepertoires, type Conflict } from '../lib/repertoire'
import { loadProgress } from '../lib/learn'
import { formatTimeControl, timeClassLabel, useGames } from '../lib/games'
import { START_FEN } from '../lib/game'
import {
  familyOf, gameOpenings, linesFor, loadOpenings, nodeAt, numbered, openingHref, playSans, positionKey, scorePct, tally,
  variationTree, type GameOpening, type Line, type Openings, type Tally,
} from '../lib/openings'

export type OpeningRoute = { slug: string | null; k: number; q?: string }
type Props = { route: OpeningRoute; active: boolean; onLoadPgn: (pgn: string, perspective: string, url: string) => void }

/** Openings: the A–Z index with search, or one opening's page with its variation tree. */
export default function OpeningsPage({ route, active, onLoadPgn }: Props) {
  const [data, setData] = useState<Openings | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => { loadOpenings().then(setData, () => setError(true)) }, [])

  // Your games, each with the openings it went through (shared by the index and the pages).
  const { username, games } = useGames()
  const [mine, setMine] = useState<GameOpening[]>([])
  useEffect(() => { if (username && games.length) void gameOpenings(games, username).then(setMine) }, [games, username])

  if (error) return <main className="home"><p className="error">Could not load the openings.</p></main>
  if (!data) return <main className="home"><p className="muted small">Loading openings…</p></main>
  if (route.slug === 'repertoire-white' || route.slug === 'repertoire-black') {
    const side = route.slug === 'repertoire-white' ? 'w' : 'b'
    return <RepertoireBuilder key={route.q ?? ''} data={data} side={side} mine={mine} active={active} at={parseAt(route.q)} />
  }
  if (route.slug === 'drill') {
    const at = parseAt(route.q)
    return <OpeningDrill scope={at.length ? at : null} title={at.length ? `Your repertoire from ${numbered(at)}` : 'Your whole repertoire'} label="Drill" active={active} />
  }
  if (route.slug === 'report') return <OpeningsReport mine={mine} />
  const name = route.slug ? data.bySlug.get(route.slug) : null
  if (!name) return <OpeningsIndex data={data} mine={mine} missing={!!route.slug} />
  const params = new URLSearchParams(route.q ?? '')
  const tab = params.get('tab')
  const side = params.get('side') === 'w' ? 'w' : params.get('side') === 'b' ? 'b' : undefined
  return <OpeningView key={`${name}/${route.k}/${tab}`} data={data} name={name} k={route.k} tab={tab} side={side} mine={mine} active={active} onLoadPgn={onLoadPgn} />
}

/** "Drill now (n due)" beside Your repertoire, when there's anything to drill. */
function DrillLink() {
  const n = useMemo(() => {
    const store = loadCards()
    const { due, fresh } = buildQueue(allItems(loadRepertoires(), store), store)
    return due.length + fresh.length
  }, [])
  if (!n) return null
  return <a className="small brass-text" href="#/openings/drill">Drill now ({n} due)</a>
}

// ---- Index ----------------------------------------------------------------------------
function OpeningsIndex({ data, mine, missing }: { data: Openings; mine: GameOpening[]; missing: boolean }) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const results = useMemo(() => {
    if (q.length < 2) return []
    const words = q.split(/\s+/)
    return data.lines.filter((l) => words.every((w) => l.name.toLowerCase().includes(w) || l.eco.toLowerCase() === w)).slice(0, 40)
  }, [data, q])

  // Families you play, most games first.
  const yours = useMemo(() => {
    const by = new Map<string, GameOpening[]>()
    for (const g of mine) if (g.book) by.set(familyOf(g.book), [...(by.get(familyOf(g.book)) ?? []), g])
    return [...by].map(([family, list]) => ({ family, t: tally(list) })).sort((a, b) => b.t.games - a.t.games).slice(0, 8)
  }, [mine])

  const letters = useMemo(() => {
    const by = new Map<string, { name: string; count: number }[]>()
    for (const f of data.families) by.set(f.name[0], [...(by.get(f.name[0]) ?? []), f])
    return [...by]
  }, [data])

  return (
    <main className="home">
      <h1 className="home-greeting">Openings.</h1>
      {missing && <p className="error small">That opening wasn’t found. Search for it below.</p>}
      <p className="body muted">
        Every named opening from the Lichess database: {data.lines.length.toLocaleString()} lines in {data.families.length} families,
        each with its variations.
      </p>
      <input
        type="search"
        className="opening-search"
        placeholder="Search by name or ECO code, e.g. Najdorf or B90"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Search openings"
      />

      {q.length >= 2 ? (
        <section className="tc-section">
          <div className="tc-head">
            <span className="tc-title">Results</span>
            <span className="mono muted small">{results.length === 40 ? '40+' : results.length}</span>
          </div>
          {results.length ? (
            <ul className="opening-rows">
              {results.map((l) => <li key={l.i}><LineRow data={data} line={l} /></li>)}
            </ul>
          ) : <p className="muted small">No opening matches “{query.trim()}”.</p>}
        </section>
      ) : (
        <>
          <section className="tc-section">
            <div className="tc-head">
              <span className="tc-title">Your repertoire</span>
              <DrillLink />
            </div>
            <ul className="opening-rows">
              {(['w', 'b'] as const).map((c) => {
                const n = repLines(loadRepertoires()[c]).length
                return (
                  <li key={c}>
                    <a className="opening-row" href={`#/openings/repertoire-${c === 'w' ? 'white' : 'black'}`}>
                      <span className="opening-row-name">As {c === 'w' ? 'White' : 'Black'}</span>
                      <span className="mono small opening-tally">{n ? `${n} line${n === 1 ? '' : 's'}` : 'Start building →'}</span>
                    </a>
                  </li>
                )
              })}
              <li>
                <a className="opening-row" href="#/openings/report">
                  <span className="opening-row-name">Your openings report</span>
                  <span className="mono muted small opening-tally">Where you leave your repertoire →</span>
                </a>
              </li>
            </ul>
          </section>
          {yours.length > 0 && (
            <section className="tc-section">
              <div className="tc-head">
                <span className="tc-title">From your games</span>
                <span className="mono muted small">{mine.length} games</span>
              </div>
              <ul className="opening-rows">
                {yours.map(({ family, t }) => (
                  <li key={family}>
                    <a className="opening-row" href={openingHref(family)}>
                      <span className="opening-row-name">{family}</span>
                      <TallyText t={t} />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {letters.map(([letter, list]) => (
            <section key={letter} className="tc-section">
              <div className="tc-head">
                <span className="tc-title">{letter}</span>
                <span className="mono muted small">{list.length}</span>
              </div>
              <ul className="opening-families">
                {list.map((f) => (
                  <li key={f.name}>
                    <a href={openingHref(f.name)}>{f.name}</a> <span className="mono muted tiny">{f.count}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </main>
  )
}

/** A search result: name, ECO code and the moves. */
function LineRow({ data, line }: { data: Openings; line: Line }) {
  const k = data.byName.get(line.name)!.indexOf(line)
  return (
    <a className="opening-row" href={openingHref(line.name, k)}>
      <span className="opening-row-name">{line.name}</span>
      <span className="mono muted small">{line.eco}</span>
      <span className="opening-row-moves mono muted small">{numbered(line.sans)}</span>
    </a>
  )
}

export function TallyText({ t }: { t: Tally }) {
  return (
    <span className="mono small opening-tally">
      {t.games} game{t.games === 1 ? '' : 's'} · <span className="win">+{t.win}</span> ={t.draw} <span className="loss">−{t.loss}</span> · {scorePct(t)}%
    </span>
  )
}

// ---- One opening ----------------------------------------------------------------------
type ViewProps = { data: Openings; name: string; k: number; tab: string | null; side?: 'w' | 'b'; mine: GameOpening[]; active: boolean; onLoadPgn: Props['onLoadPgn'] }

function OpeningView({ data, name, k, tab, side, mine, active, onLoadPgn }: ViewProps) {
  const lines = useMemo(() => linesFor(data, name), [data, name])
  const main = lines[Math.min(k, lines.length - 1)]
  const node = useMemo(() => nodeAt(data, main.sans)!, [data, main])
  const tree = useMemo(() => variationTree(node), [node])
  const isFamilyOnly = !data.byName.has(name)
  const [mode, setMode] = useState<'overview' | 'learn' | 'practice' | 'drill'>(tab === 'learn' || tab === 'practice' || tab === 'drill' ? tab : 'overview')
  const [progress, setProgress] = useState(loadProgress)

  // The board shows the main line, or a split point you clicked in the tree ("preview").
  const [preview, setPreview] = useState<string[] | null>(null)
  const shown = preview ?? main.sans
  const moves = useMemo(() => playSans(shown), [shown])
  const [ply, setPly] = useState(main.sans.length)
  const [orientation, setOrientation] = useState<'white' | 'black'>('white')
  const fen = ply === 0 ? START_FEN : moves[ply - 1].after
  const goTo = (p: number) => setPly(Math.max(0, Math.min(moves.length, p)))
  const showPreview = (sans: string[] | null) => { setPreview(sans); setPly((sans ?? main.sans).length) }

  useEffect(() => {
    if (!active || mode !== 'overview') return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'ArrowLeft') setPly((p) => Math.max(0, p - 1))
      else if (e.key === 'ArrowRight') setPly((p) => Math.min(moves.length, p + 1))
      else if (e.key === 'Home') setPly(0)
      else if (e.key === 'End') setPly(moves.length)
      else if (e.key === 'f') setOrientation((o) => (o === 'white' ? 'black' : 'white'))
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, mode, moves.length])

  // Your games that reached this position, by any move order.
  const reached = useMemo(() => {
    const key = positionKey(main.sans)
    return mine.filter((g) => g.positions.has(key))
  }, [mine, main])
  const asWhite = reached.filter((g) => g.color === 'w')
  const asBlack = reached.filter((g) => g.color === 'b')

  const others = lines.filter((l) => l !== main)
  const transpositions = main.t.map((i) => data.lines[i])

  const tabs = (
    <div className="text-tabs" role="group" aria-label="Mode">
      <button className={mode === 'overview' ? 'on' : ''} onClick={() => setMode('overview')}>Overview</button>
      <button className={mode === 'learn' ? 'on' : ''} onClick={() => setMode('learn')}>Learn</button>
      <button className={mode === 'practice' ? 'on' : ''} onClick={() => setMode('practice')}>Practice</button>
      <button className={mode === 'drill' ? 'on' : ''} onClick={() => setMode('drill')}>Drill</button>
    </div>
  )
  if (mode === 'learn') {
    return <OpeningLearn data={data} main={main} node={node} name={name} tabs={tabs} active={active} onProgress={setProgress} />
  }
  if (mode === 'drill') {
    return <OpeningDrill scope={main.sans} title={name} label={`${main.eco} · Drill`} tabs={tabs} active={active} onProgress={() => setProgress(loadProgress())} />
  }
  if (mode === 'practice') {
    return <OpeningPractice initialSide={side} data={data} main={main} node={node} name={name} tabs={tabs} active={active} onProgress={setProgress} onReview={(pgn, who) => onLoadPgn(pgn, who, '')} />
  }

  return (
    <main className="layout">
      <section className="center">
        <div className="board-wrap">
          <div className="board">
            <Board options={{ position: fen, boardOrientation: orientation, allowDragging: false, id: 'opening-board' }} />
          </div>
        </div>
      </section>

      <aside className="report">
        <div className="report-top">
          <a className="link back-link" href="#/openings">← Openings</a>
          <div className="controls">
            <button className="ghost" onClick={() => goTo(0)} aria-label="Start" title="Start (Home)"><ChevronFirst size={18} strokeWidth={1.6} /></button>
            <button className="ghost" onClick={() => goTo(ply - 1)} aria-label="Previous move" title="Back (←)"><ChevronLeft size={18} strokeWidth={1.6} /></button>
            <button className="ghost" onClick={() => goTo(ply + 1)} aria-label="Next move" title="Forward (→)"><ChevronRight size={18} strokeWidth={1.6} /></button>
            <button className="ghost" onClick={() => goTo(moves.length)} aria-label="End" title="End (End)"><ChevronLast size={18} strokeWidth={1.6} /></button>
            <span className="controls-sep" aria-hidden="true" />
            <button className="ghost" onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))} aria-label="Flip board" title="Flip board (F)"><ArrowDownUp size={16} strokeWidth={1.6} /></button>
          </div>
        </div>
        {tabs}

        <div className="note">
          <div className="label brass">{main.eco} · {main.family}</div>
          <p className="headline">{name}</p>
          {isFamilyOnly && <p className="muted small">This family has no line of its own name; showing its shortest line, {main.name}.</p>}
          <AddToRepertoire sans={main.sans} label={main.name} />
          {preview && (
            <p className="margin-note">
              Previewing {numbered(preview.slice(main.sans.length), main.sans.length)}.{' '}
              <button className="link small" onClick={() => showPreview(null)}>Back to {main.sans.length ? 'the main line' : 'the start'}</button>
            </p>
          )}
        </div>

        <section className="report-section">
          <div className="section-head"><span className="label">Scoresheet</span></div>
          <MoveList moves={moves} ply={ply} review={null} onSelect={goTo} dimmed={false} />
        </section>

        <section className="report-section">
          <div className="section-head">
            <span className="label">Variations</span>
            <span className="mono muted tiny">{node.size - node.lines.length}</span>
          </div>
          {tree.length ? (
            <VariationTree data={data} items={tree} family={main.family} current={preview} onPreview={showPreview} progress={progress} depth={0} />
          ) : <p className="muted small">No named variations continue from here.</p>}
        </section>

        {transpositions.length > 0 && (
          <section className="report-section">
            <div className="section-head"><span className="label">Transpositions</span></div>
            <p className="muted small">The same position, reached by another move order:</p>
            <ul className="opening-rows compact">
              {transpositions.map((l) => <li key={l.i}><LineRow data={data} line={l} /></li>)}
            </ul>
          </section>
        )}

        {others.length > 0 && (
          <section className="report-section">
            <div className="section-head"><span className="label">{isFamilyOnly ? 'Other lines in this family' : 'Other lines with this name'}</span></div>
            <ul className="opening-rows compact">
              {others.slice(0, 12).map((l) => <li key={l.i}><LineRow data={data} line={l} /></li>)}
            </ul>
            {others.length > 12 && <p className="muted small">and {others.length - 12} more. Search for them on the Openings page.</p>}
          </section>
        )}

        <section className="report-section">
          <div className="section-head"><span className="label">Your games</span></div>
          {!mine.length ? (
            <p className="muted small">Link your Chess.com username on Review to see your record in this opening.</p>
          ) : !reached.length ? (
            <p className="muted small">None of your last {mine.length} games reached this position.</p>
          ) : (
            <>
              <dl className="facts">
                {asWhite.length > 0 && <><dt>As White</dt><dd><TallyText t={tally(asWhite)} /></dd></>}
                {asBlack.length > 0 && <><dt>As Black</dt><dd><TallyText t={tally(asBlack)} /></dd></>}
              </dl>
              <ul className="gamelist">
                {reached.slice(0, 6).map((g) => {
                  const opp = g.color === 'w' ? g.game.black : g.game.white
                  return (
                    <li key={g.game.url}>
                      <button className="game-row" onClick={() => onLoadPgn(g.game.pgn!, g.color === 'w' ? g.game.white.username : g.game.black.username, g.game.url)}>
                        <span className={`game-result ${g.result}`}>{g.result === 'win' ? 'W' : g.result === 'loss' ? 'L' : '½'}</span>
                        <span className="game-main">
                          <span className="game-opp">{opp.username} <span className="mono muted small">{opp.rating}</span></span>
                          <span className="game-meta mono">{timeClassLabel(g.game.time_class)} · {formatTimeControl(g.game.time_control)}</span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </section>
      </aside>
    </main>
  )
}

/** "Add to White / Black repertoire" for a line, with a Replace offer when it clashes with your own move. */
export function AddToRepertoire({ sans, label }: { sans: string[]; label: string }) {
  const [msg, setMsg] = useState<{ text: string; side?: 'w' | 'b'; conflict?: Conflict } | null>(null)
  const add = (side: 'w' | 'b', replace = false) => {
    const all = loadRepertoires()
    const r = addLine(all[side], side, sans, replace)
    saveRepertoires({ ...all, [side]: r.rep })
    const where = side === 'w' ? 'White' : 'Black'
    setMsg(r.conflict
      ? { text: `Added up to move ${Math.floor(r.conflict.ply / 2) + 1}: your ${where} repertoire plays ${r.conflict.existing} there, not ${r.conflict.wanted}.`, side, conflict: r.conflict }
      : { text: `${label} is in your ${where} repertoire.` })
  }
  return (
    <div className="add-rep">
      <span className="muted small">Add to repertoire:</span>
      <button className="link small" onClick={() => add('w')}>White</button>
      <button className="link small" onClick={() => add('b')}>Black</button>
      {msg && (
        <p className="small muted add-rep-msg">
          {msg.text}{' '}
          {msg.conflict && <button className="link small" onClick={() => add(msg.side!, true)}>Replace {msg.conflict.existing}</button>}{' '}
          <a className="small" href={`#/openings/repertoire-${(msg.side ?? 'w') === 'w' ? 'white' : 'black'}`}>Open the repertoire →</a>
        </p>
      )}
    </div>
  )
}
