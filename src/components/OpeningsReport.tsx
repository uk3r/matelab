import { useMemo, useState } from 'react'
import type { Color } from 'chess.js'
import { TallyText } from '../pages/OpeningsPage'
import { loadRepertoires, suggestFromGames } from '../lib/repertoire'
import { linesByScore, repertoireReport, atQuery, type Exit } from '../lib/report'
import { numbered, openingHref, scorePct, tally, type GameOpening } from '../lib/openings'

const sideName = (c: Color) => (c === 'w' ? 'White' : 'Black')
const repHref = (c: Color, sans: string[]) => `#/openings/repertoire-${c === 'w' ? 'white' : 'black'}${atQuery(sans)}`
const withTab = (href: string, tab: string, side: Color) => `${href}?tab=${tab}&side=${side}`

/** Your openings report: where your games leave your repertoire, and which lines cost you points. */
export function OpeningsReport({ mine }: { mine: GameOpening[] }) {
  const [side, setSide] = useState<Color>('w')
  const rep = useMemo(() => loadRepertoires()[side], [side])
  const hasRep = Object.keys(rep).length > 0
  const report = useMemo(() => repertoireReport(mine, side, rep), [mine, side, rep])
  const lines = useMemo(() => linesByScore(mine, side), [mine, side])
  const suggestions = useMemo(() => (hasRep ? [] : suggestFromGames(mine, side, rep)), [hasRep, mine, side, rep])
  const n = report.games.length

  return (
    <main className="home">
      <a className="link back-link" href="#/openings">← Openings</a>
      <h1 className="home-greeting">Your openings report.</h1>
      <div className="text-tabs" role="group" aria-label="Side">
        {(['w', 'b'] as const).map((c) => <button key={c} className={side === c ? 'on' : ''} onClick={() => setSide(c)}>{sideName(c)}</button>)}
      </div>

      {!mine.length ? (
        <p className="muted small">Add your Chess.com username on Home to see a report of your games.</p>
      ) : (
        <>
          <div className="note report-summary">
            <div className="label brass">As {sideName(side)} · {n} game{n === 1 ? '' : 's'}</div>
            {hasRep ? (
              <>
                <p className="headline">
                  {n ? `${Math.round((report.stayed.length / n) * 100)}% stayed in your repertoire to its end.` : `No recent games as ${sideName(side)}.`}
                </p>
                {n > 0 && (
                  <dl className="facts">
                    <dt>In it</dt><dd>{report.stayed.length ? <TallyText t={tally(report.stayed)} /> : <span className="muted small">none</span>}</dd>
                    <dt>Left it</dt><dd>{report.left.length ? <TallyText t={tally(report.left)} /> : <span className="muted small">none</span>}</dd>
                  </dl>
                )}
              </>
            ) : (
              <p className="headline">You have no repertoire as {sideName(side)} yet.</p>
            )}
          </div>

          <section className="tc-section">
            <div className="tc-head">
              <span className="tc-title">{hasRep ? 'Where you leave your repertoire' : 'The lines you play most'}</span>
              {hasRep && <span className="mono muted small">{report.exits.length}</span>}
            </div>
            {hasRep ? (
              report.exits.length ? (
                <ul className="opening-rows">
                  {report.exits.slice(0, 20).map((e) => <li key={`${e.sans.join(' ')}|${e.played}`}><ExitRow e={e} side={side} /></li>)}
                </ul>
              ) : <p className="muted small">Every game followed your repertoire until it ran out.</p>
            ) : suggestions.length ? (
              <ul className="opening-rows">
                {suggestions.map((s) => (
                  <li key={s.sans.join(' ')} className="report-row">
                    <span className="opening-row-name">{s.name ?? numbered(s.sans)}</span>
                    <span className="mono small opening-tally">{s.games} game{s.games === 1 ? '' : 's'} · {s.score}%</span>
                    <span className="opening-row-moves mono muted small">{numbered(s.sans)}</span>
                    <span className="report-links"><a className="small" href={repHref(side, s.sans)}>Add to repertoire</a></span>
                  </li>
                ))}
              </ul>
            ) : <p className="muted small">No book lines from your recent games as {sideName(side)}.</p>}
          </section>

          <section className="tc-section">
            <div className="tc-head">
              <span className="tc-title">Lines that cost you points</span>
              <span className="mono muted small">3+ games</span>
            </div>
            {lines.length ? (
              <ul className="opening-rows">
                {lines.slice(0, 15).map(({ name, games }) => {
                  const t = tally(games)
                  const pct = scorePct(t)
                  const href = openingHref(name)
                  return (
                    <li key={name} className="report-row">
                      <a className="opening-row-name" href={href}>{name}</a>
                      <span className={`mono small opening-tally ${pct < 40 ? 'score-low' : pct >= 60 ? 'score-high' : ''}`}>
                        {t.games} games · <span className="win">+{t.win}</span> ={t.draw} <span className="loss">−{t.loss}</span> · {pct}%
                      </span>
                      <span className="report-links">
                        <a className="small" href={withTab(href, 'practice', side)}>Practice</a>
                        <a className="small" href={withTab(href, 'drill', side)}>Drill</a>
                      </span>
                    </li>
                  )
                })}
              </ul>
            ) : <p className="muted small">No named line with three or more of your recent games as {sideName(side)}.</p>}
          </section>
        </>
      )}
    </main>
  )
}

function ExitRow({ e, side }: { e: Exit; side: Color }) {
  const t = tally(e.games)
  const at = e.sans.length
  const moveNo = numbered([e.played], at)
  return (
    <div className="report-row">
      <span className="opening-row-name">
        {e.who === 'you'
          ? <>You played <span className="mono trap-bad">{e.played}</span>; your repertoire has <span className="mono brass-text">{e.expected[0]}</span>.</>
          : <>Unprepared: <span className="mono trap-bad">{moveNo}</span></>}
      </span>
      <TallyText t={t} />
      <span className="opening-row-moves mono muted small">{at ? `After ${numbered(e.sans)}` : 'From the first move'}</span>
      <span className="report-links">
        <a className="small" href={repHref(side, e.sans)}>Show</a>
        {e.who === 'them' && <a className="small" href={repHref(side, [...e.sans, e.played])}>Add a reply</a>}
        <a className="small" href={`#/openings/drill${atQuery(e.sans)}`}>Drill</a>
      </span>
    </div>
  )
}
