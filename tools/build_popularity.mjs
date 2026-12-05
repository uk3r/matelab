// Builds public/openings-popularity.json: how often masters chose each book move at every
// position where the Lichess opening lines branch, from the Lichess masters explorer
// (https://explorer.lichess.ovh/masters, no key needed). Practice uses it for "Popular first".
// Usage: node tools/build_popularity.mjs   (about 1,250 requests, one every 1.5 s; resumable)
// Output: { "<moves so far, space-separated>": { "<san>": games, … } }
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { Chess } from 'chess.js'

const OUT = new URL('../public/openings-popularity.json', import.meta.url)
const index = JSON.parse(readFileSync(new URL('../public/openings-index.json', import.meta.url), 'utf8'))
const kids = new Map()
for (const [, , sans] of index) {
  const m = sans.split(' ')
  for (let i = 0; i < m.length; i++) {
    const k = m.slice(0, i).join(' ')
    if (!kids.has(k)) kids.set(k, new Set())
    kids.get(k).add(m[i])
  }
}
const todo = [...kids].filter(([, v]) => v.size > 1)
const out = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let done = 0
for (const [prefix, moves] of todo) {
  done++
  if (prefix in out) continue
  const c = new Chess()
  for (const s of prefix ? prefix.split(' ') : []) c.move(s)
  const url = `https://explorer.lichess.ovh/masters?moves=30&topGames=0&fen=${encodeURIComponent(c.fen())}`
  let res
  for (;;) {
    res = await fetch(url, { headers: { 'User-Agent': 'MateLab opening-popularity builder (AGPL, github.com/uk3r/matelab)' } })
    if (res.status !== 429) break
    await sleep(60_000) // rate-limited: wait a minute, as Lichess asks
  }
  if (!res.ok) { console.warn('skip', res.status, prefix); continue }
  const data = await res.json()
  const counts = {}
  for (const m of data.moves) if (moves.has(m.san)) counts[m.san] = m.white + m.draws + m.black
  out[prefix] = counts
  if (done % 25 === 0) { writeFileSync(OUT, JSON.stringify(out)); console.log(done, '/', todo.length) }
  await sleep(1500)
}
writeFileSync(OUT, JSON.stringify(out))
console.log('done', Object.keys(out).length, 'positions')
