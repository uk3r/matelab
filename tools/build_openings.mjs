// Builds public/openings.json from the Lichess chess-openings TSVs (CC0):
// https://github.com/lichess-org/chess-openings
// Usage: node tools/build_openings.mjs <folder with a.tsv … e.tsv>
// Output: { "<fen without move counters>": "ECO Name" | 1 } — 1 marks a position that is
// part of a named line but has no name of its own. Every key counts as "book".
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Chess } from 'chess.js'

const dir = process.argv[2]
const book = {}
const key = (fen) => fen.split(' ').slice(0, 4).join(' ')

for (const f of ['a', 'b', 'c', 'd', 'e']) {
  const rows = readFileSync(join(dir, `${f}.tsv`), 'utf8').trim().split('\n').slice(1)
  for (const row of rows) {
    const [eco, name, pgn] = row.split('\t')
    const c = new Chess()
    const sans = pgn.replace(/\d+\.(\.\.)?/g, ' ').trim().split(/\s+/)
    let ok = true
    for (const san of sans) {
      try { c.move(san) } catch { ok = false; break }
      const k = key(c.fen())
      if (!(k in book)) book[k] = 1
    }
    if (ok) book[key(c.fen())] = `${eco} ${name}`
  }
}

writeFileSync(new URL('../public/openings.json', import.meta.url), JSON.stringify(book))
console.log(Object.keys(book).length, 'positions')
