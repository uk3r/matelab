import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { numbered, openingHref, type Openings, type TreeItem } from '../lib/openings'
import { learnedAny, type Progress } from '../lib/learn'
import { practicedAny } from '../lib/practice'
import { drilledLine, loadCards } from '../lib/drill'
import { loadRepertoires } from '../lib/repertoire'

/** Nested variations with hairline guides; named entries link to their page, split points preview on the board. */
export function VariationTree(props: {
  data: Openings
  items: TreeItem[]
  family: string
  current: string[] | null
  onPreview: (s: string[]) => void
  onPick?: (s: string[]) => void // Learn: named entries choose the line instead of linking to its page
  progress: Progress
  depth: number
}) {
  const { data, items, family, current, onPreview, onPick, progress, depth } = props
  const [open, setOpen] = useState<Set<string>>(new Set())
  const toggle = (key: string) => setOpen((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n })
  const cur = current?.join(' ')
  const cards = loadCards()
  const reps = loadRepertoires()
  return (
    <ul className={`vtree ${depth ? 'nested' : ''}`}>
      {items.map((it) => {
        const key = it.node.sans.join(' ')
        const line = it.node.lines[0]
        const moves = numbered(it.sans, it.node.sans.length - it.sans.length)
        const isOpen = open.has(key)
        const label = line ? (line.family === family && line.name.includes(': ') ? line.name.slice(family.length + 2) : line.name) : null
        return (
          <li key={key}>
            <div className={`vtree-row ${cur === key ? 'on' : ''}`}>
              {it.children.length ? (
                <button className="ghost vtree-toggle" onClick={() => toggle(key)} aria-expanded={isOpen} aria-label={isOpen ? 'Hide variations' : 'Show variations'}>
                  {isOpen ? <ChevronDown size={14} strokeWidth={1.6} /> : <ChevronRight size={14} strokeWidth={1.6} />}
                </button>
              ) : <span className="vtree-toggle" aria-hidden="true" />}
              {line ? (
                onPick
                  ? <button className="link vtree-name" onClick={() => onPick(it.node.sans)} title="Learn this line">{label}</button>
                  : <a href={openingHref(line.name, data.byName.get(line.name)!.indexOf(line))} className="vtree-name">{label}</a>
              ) : (
                <button className="link vtree-split" onClick={() => onPreview(it.node.sans)} title="Show this position on the board">
                  Splits {it.children.length} ways
                </button>
              )}
              <button className="ghost vtree-moves mono" onClick={() => onPreview(it.node.sans)} title="Show on the board">{moves}</button>
              <span className="vtree-end">
                {it.node.size > 1 && <span className="mono muted tiny">{it.node.size - (line ? 1 : 0)}</span>}
                {line && <span className={`vtree-mark mono ${learnedAny(progress, it.node.sans) ? 'done' : ''}`} title={learnedAny(progress, it.node.sans) ? 'Learned' : 'Not learned yet'}>L</span>}
                {line && <span className={`vtree-mark mono ${practicedAny(progress.practice ?? {}, it.node.sans) ? 'done' : ''}`} title={practicedAny(progress.practice ?? {}, it.node.sans) ? 'Practiced' : 'Not practiced yet'}>P</span>}
                {line && <span className={`vtree-mark mono ${drilledLine(cards, reps, it.node.sans) ? 'done' : ''}`} title={drilledLine(cards, reps, it.node.sans) ? 'Drilled' : 'Not drilled yet'}>D</span>}
              </span>
            </div>
            {isOpen && <VariationTree {...props} items={it.children} depth={depth + 1} />}
          </li>
        )
      })}
    </ul>
  )
}
