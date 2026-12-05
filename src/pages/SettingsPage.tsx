import { useMemo, useState, type CSSProperties } from 'react'
import { Chess } from 'chess.js'
import { Board } from '../components/Board'
import { BOARD_THEMES, PIECE_SETS, updateBoardSettings, useBoardSettings, type BoardSettings } from '../lib/boardSettings'
import { useSession } from '../lib/account'

// A lively middlegame to preview pieces, colors, highlights and move dots on.
const PREVIEW_FEN = 'r1bq1rk1/pp2bppp/2n1pn2/3p4/2PP4/2N2N2/PP2BPPP/R1BQ1RK1 w - - 0 9'

/** Settings → Board & pieces: live preview on the left, options on the right. */
export default function SettingsPage() {
  const s = useBoardSettings()
  const session = useSession()
  const [fen, setFen] = useState(PREVIEW_FEN)
  const [last, setLast] = useState<{ from: string; to: string } | null>({ from: 'd7', to: 'd5' })

  const squareStyles = useMemo(() => {
    const st: Record<string, CSSProperties> = {}
    if (last && s.lastMove) {
      const tint = (pct: number) => `linear-gradient(color-mix(in srgb, var(--sq-hi) ${pct}%, transparent), color-mix(in srgb, var(--sq-hi) ${pct}%, transparent))`
      st[last.from] = { backgroundImage: tint(45) }
      st[last.to] = { backgroundImage: tint(75) }
    }
    return st
  }, [last, s.lastMove])

  const set = (patch: Partial<BoardSettings>) => updateBoardSettings(patch)
  const tabs = <K extends keyof BoardSettings>(key: K, options: [BoardSettings[K], string][]) => (
    <div className="text-tabs" role="group">
      {options.map(([v, label]) => (
        <button key={String(v)} className={s[key] === v ? 'on' : ''} onClick={() => set({ [key]: v } as Partial<BoardSettings>)}>{label}</button>
      ))}
    </div>
  )

  return (
    <main className="layout">
      <section className="center">
        <div className="puzzle-head">
          <span className="label brass">Preview · try a move</span>
          <p className="headline">Board &amp; pieces.</p>
        </div>
        <div className="board-wrap puzzle-board">
          <div className="board">
            <Board
              options={{
                position: fen,
                squareStyles,
                onPieceDrop: ({ sourceSquare, targetSquare }) => {
                  if (!targetSquare) return false
                  const c = new Chess(fen)
                  try {
                    const m = c.move({ from: sourceSquare, to: targetSquare, promotion: 'q' })
                    setFen(c.fen())
                    setLast({ from: m.from, to: m.to })
                    return true
                  } catch {
                    return false
                  }
                },
              }}
            />
          </div>
        </div>
      </section>

      <aside className="report settings-page">
        <section className="report-section">
          <div className="section-head"><span className="label">Board colors</span></div>
          <div className="swatches">
            {BOARD_THEMES.map((t) => (
              <button key={t.key} className={`swatch ${s.theme === t.key ? 'on' : ''}`} onClick={() => set({ theme: t.key })} aria-pressed={s.theme === t.key}>
                <span className="swatch-squares" aria-hidden="true">
                  <span style={{ background: t.light }} /><span style={{ background: t.dark }} />
                  <span style={{ background: t.dark }} /><span style={{ background: t.light }} />
                </span>
                <span className="swatch-label">{t.label}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="report-section">
          <div className="section-head"><span className="label">Pieces</span></div>
          <div className="piece-sets">
            {PIECE_SETS.map((p) => (
              <button key={p.key} className={`piece-set ${s.pieces === p.key ? 'on' : ''}`} onClick={() => set({ pieces: p.key })} aria-pressed={s.pieces === p.key}>
                <span className="piece-set-imgs" aria-hidden="true">
                  <img src={`/pieces/${p.key}/wN.svg`} alt="" />
                  <img src={`/pieces/${p.key}/bQ.svg`} alt="" />
                </span>
                <span className="swatch-label">{p.label}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="report-section settings">
          <div className="section-head"><span className="label">Display</span></div>
          <div className="setting-row"><span className="small muted setting-name">Coordinates</span>{tabs('coords', [['inside', 'Inside'], ['outside', 'Outside'], ['off', 'Off']])}</div>
          <div className="setting-row"><span className="small muted setting-name">Animation</span>{tabs('animation', [['fast', 'Fast'], ['normal', 'Normal'], ['off', 'Off']])}</div>
          <label className="switch"><input type="checkbox" checked={s.lastMove} onChange={(e) => set({ lastMove: e.target.checked })} /> Highlight the last move</label>
          <label className="switch"><input type="checkbox" checked={s.moveDots} onChange={(e) => set({ moveDots: e.target.checked })} /> Show legal-move dots</label>
        </section>

        <p className="label credit">
          {session ? 'Saved to your account' : 'Saved in this browser · sign in to keep them on every device'}
        </p>
        <p className="label credit">Piece sets: Lichess contributors · licenses in public/pieces/CREDITS.md</p>
      </aside>
    </main>
  )
}
