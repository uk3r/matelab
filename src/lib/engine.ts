// Thin wrapper around the Stockfish web worker (UCI protocol over postMessage).
// All scores are converted to White's point of view.

export type Score = { cp?: number; mate?: number }

export type EngineLine = Score & {
  multipv: number
  depth: number
  pv: string[] // UCI moves, e.g. "e2e4"
}

export type AnalyzeOptions = { depth: number; multiPv?: number; moves?: string[] } // moves: only search these (UCI)

type Job = {
  fen: string
  opts: AnalyzeOptions
  onUpdate?: (lines: EngineLine[]) => void
  resolve: (lines: EngineLine[] | null) => void
  lines: EngineLine[]
  cancelled: boolean
}

// Single-threaded build. Measured in this browser: the multi-threaded WASM build reached
// a given depth *slower* (1 thread 7.5s, 4 threads 11.8s, 13 threads 16.8s at depth 22),
// so parallelism comes from running one single-threaded engine per core instead.
const ENGINE_URL = '/engine/stockfish-19-lite-single.js'

/** CPU cores available, leaving one free for the page itself. */
export const CORES = Math.max(1, (navigator.hardwareConcurrency || 2) - 1)

export class Engine {
  private worker: Worker
  private ready: Promise<void>
  private running: Job | null = null
  private pending: Job | null = null
  private multiPv = 1

  constructor() {
    this.worker = new Worker(ENGINE_URL)
    let markReady: () => void = () => {}
    this.ready = new Promise((r) => (markReady = r))
    this.worker.onmessage = (e: MessageEvent) => {
      const line = String(e.data)
      if (line === 'readyok') markReady()
      else this.handle(line)
    }
    this.worker.postMessage('uci')
    this.worker.postMessage('setoption name Hash value 32')
    this.worker.postMessage('isready')
  }

  /** Analyze a position. A newer call cancels an older one still waiting or running (resolves null). */
  analyze(fen: string, opts: AnalyzeOptions, onUpdate?: (lines: EngineLine[]) => void) {
    return new Promise<EngineLine[] | null>((resolve) => {
      if (this.pending) this.pending.resolve(null)
      this.pending = { fen, opts, onUpdate, resolve, lines: [], cancelled: false }
      if (this.running) {
        if (!this.running.cancelled) {
          this.running.cancelled = true
          this.worker.postMessage('stop')
        }
      } else {
        void this.startNext()
      }
    })
  }

  /** Set a UCI option (e.g. UCI_LimitStrength, UCI_Elo); applies to the next search. */
  setOption(name: string, value: string | number | boolean) {
    void this.ready.then(() => this.worker.postMessage(`setoption name ${name} value ${value}`))
  }

  stop() {
    if (this.pending) {
      this.pending.resolve(null)
      this.pending = null
    }
    if (this.running && !this.running.cancelled) {
      this.running.cancelled = true
      this.worker.postMessage('stop')
    }
  }

  terminate() {
    this.stop()
    this.worker.terminate()
  }

  private async startNext() {
    const job = this.pending
    if (!job || this.running) return
    this.pending = null
    this.running = job
    await this.ready
    const mpv = job.opts.multiPv ?? 1
    if (mpv !== this.multiPv) {
      this.worker.postMessage(`setoption name MultiPV value ${mpv}`)
      this.multiPv = mpv
    }
    this.worker.postMessage(`position fen ${job.fen}`)
    this.worker.postMessage(`go depth ${job.opts.depth}${job.opts.moves?.length ? ` searchmoves ${job.opts.moves.join(' ')}` : ''}`)
  }

  private handle(line: string) {
    const job = this.running
    if (!job) return
    if (line.startsWith('bestmove')) {
      this.running = null
      job.resolve(job.cancelled ? null : job.lines.slice().sort((a, b) => a.multipv - b.multipv))
      void this.startNext()
      return
    }
    if (!line.startsWith('info') || job.cancelled) return
    const parsed = parseInfo(line, job.fen)
    if (!parsed) return
    job.lines[parsed.multipv - 1] = parsed
    job.onUpdate?.(job.lines.filter(Boolean).slice().sort((a, b) => a.multipv - b.multipv))
  }
}

function parseInfo(line: string, fen: string): EngineLine | null {
  const t = line.split(' ')
  if (!t.includes('pv') || !t.includes('score')) return null
  if (t.includes('lowerbound') || t.includes('upperbound')) return null
  const get = (k: string) => t[t.indexOf(k) + 1]
  const flip = fen.split(' ')[1] === 'b' ? -1 : 1
  const kind = get('score')
  const val = Number(t[t.indexOf('score') + 2])
  const out: EngineLine = {
    multipv: t.includes('multipv') ? Number(get('multipv')) : 1,
    depth: Number(get('depth')),
    pv: t.slice(t.indexOf('pv') + 1),
  }
  if (kind === 'mate') out.mate = val * flip
  else out.cp = val * flip
  return out
}

/** A pool of engines for analyzing many positions in parallel (used by game review). */
export async function analyzeMany(
  fens: string[],
  opts: AnalyzeOptions,
  onProgress: (done: number) => void,
  signal: { cancelled: boolean },
): Promise<(EngineLine[] | null)[]> {
  // One single-threaded engine per core (13 positions: 5.7s this way vs 47.6s with 2×6 threads).
  const size = Math.min(CORES, fens.length, 16)
  const engines = Array.from({ length: size }, () => new Engine())
  const results: (EngineLine[] | null)[] = new Array(fens.length).fill(null)
  let next = 0
  let done = 0
  try {
    await Promise.all(
      engines.map(async (eng) => {
        while (next < fens.length && !signal.cancelled) {
          const i = next++
          results[i] = await eng.analyze(fens[i], opts)
          onProgress(++done)
        }
      }),
    )
  } finally {
    engines.forEach((e) => e.terminate())
  }
  return results
}
