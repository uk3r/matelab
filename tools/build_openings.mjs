// Builds public/openings.json from the Lichess chess-openings TSVs (CC0):
// https://github.com/lichess-org/chess-openings
// Usage: node tools/build_openings.mjs <folder with a.tsv … e.tsv>
// Output: { "<fen without move counters>": "ECO Name" | 1 } — 1 marks a position that is
// part of a named line but has no name of its own. Every key counts as "book".
// Also writes public/openings-index.json: [eco, name, "san san …", transpositions?][] — every
// named line once; transpositions are indexes of lines that reach this line's position by another
// move order, or whose position this line reaches by another move order.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Chess } from 'chess.js'

const dir = process.argv[2]
const book = {}
const lines = [] // [eco, name, sans, position keys after each move]
const key = (fen) => fen.split(' ').slice(0, 4).join(' ')

for (const f of ['a', 'b', 'c', 'd', 'e']) {
  const rows = readFileSync(join(dir, `${f}.tsv`), 'utf8').trim().split('\n').slice(1)
  for (const row of rows) {
    const [eco, name, pgn] = row.split('\t')
    const c = new Chess()
    const sans = pgn.replace(/\d+\.(\.\.)?/g, ' ').trim().split(/\s+/)
    let ok = true
    const path = []
    for (const san of sans) {
      try { c.move(san) } catch { ok = false; break }
      const k = key(c.fen())
      path.push(k)
      if (!(k in book)) book[k] = 1
    }
    if (!ok) continue
    book[key(c.fen())] = `${eco} ${name}`
    lines.push([eco, name, sans.join(' '), path])
  }
}

writeFileSync(new URL('../public/openings.json', import.meta.url), JSON.stringify(book))
console.log(Object.keys(book).length, 'positions')

// Where each named position is reached: [line, ply] for every line passing through it.
const named = new Map(lines.map((l, i) => [l[3].at(-1), i]))
const t = lines.map(() => new Set())
const prefix = (sans, n) => sans.split(' ').slice(0, n).join(' ')
lines.forEach(([, , sans, path], i) => {
  path.forEach((k, ply) => {
    const j = named.get(k)
    if (j === undefined || j === i) return
    // Same position, different moves to get there: a transposition both ways.
    if (prefix(sans, ply + 1) !== lines[j][2]) { t[i].add(j); t[j].add(i) }
  })
})
const index = lines.map(([eco, name, sans], i) => {
  const list = [...t[i]].sort((a, b) => lines[a][3].length - lines[b][3].length).slice(0, 8)
  return list.length ? [eco, name, sans, list] : [eco, name, sans]
})
writeFileSync(new URL('../public/openings-index.json', import.meta.url), JSON.stringify(index))
console.log(index.length, 'named lines')
