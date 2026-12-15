// Budget history for the judge prompt. Reads the Task Budget mod's task log (read only, no network),
// boils it down to a few plain lines, and caches the answer for 10 minutes. It never throws: any
// problem gives '' and the judge runs as before.

/** The two $.fs calls this file needs. */
export interface HintFs {
  exists(path: string): Promise<boolean>
  read(path: string): Promise<unknown>
}

const MIN_TASKS = 5
const MAX_HISTORY = 600
const CACHE_MS = 10 * 60 * 1000

type Row = { kind: string; model: string; effort: string; cost: number; under: boolean }
type Cell = { model: string; effort: string; costs: number[]; over: number }

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

function shortModel(model: string): string {
  const m = /opus|sonnet|haiku/i.exec(model)
  return (m ? m[0] : model).toLowerCase().slice(0, 12)
}

const money = (n: number) => `$${n.toFixed(2)}`
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function parseRows(text: string): Row[] {
  const rows: Row[] = []
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    try {
      const j = JSON.parse(line) as Record<string, unknown>
      const cost = typeof j.cost === 'number' ? j.cost : NaN
      if (!Number.isFinite(cost) || cost < 0) continue
      if (typeof j.kind !== 'string' || !j.kind || typeof j.model !== 'string' || !j.model) continue
      if (j.outcome !== 'under' && j.outcome !== 'over') continue
      rows.push({
        kind: j.kind.toLowerCase().slice(0, 20),
        model: shortModel(j.model),
        effort: typeof j.effort === 'string' && j.effort ? j.effort.toLowerCase().slice(0, 8) : '-',
        cost,
        under: j.outcome === 'under',
      })
    } catch {
      // A half-written or odd line is skipped.
    }
  }
  return rows
}

/** One kind: the cheapest model+effort that was always on budget, and the busiest other one. */
function describeKind(kind: string, rows: Row[]): string {
  const cells = new Map<string, Cell>()
  for (const r of rows) {
    const key = `${r.model} ${r.effort}`
    const cell = cells.get(key) ?? { model: r.model, effort: r.effort, costs: [], over: 0 }
    cell.costs.push(r.cost)
    if (!r.under) cell.over++
    cells.set(key, cell)
  }
  const all = [...cells.values()]
  const onBudget = all.filter(c => c.over === 0).sort((a, b) => median(a.costs) - median(b.costs))[0]
  const busiest = all
    .filter(c => c !== onBudget)
    .sort((a, b) => b.costs.length - a.costs.length || median(b.costs) - median(a.costs))[0]
  const show = (c: Cell, tag: string) =>
    `${c.model} ${c.effort} ${plural(c.costs.length, 'run')} median ${money(median(c.costs))}${tag}`
  const parts: string[] = []
  if (onBudget) parts.push(show(onBudget, ' on budget'))
  if (busiest) parts.push(show(busiest, busiest.over ? ` ${busiest.over} over` : ''))
  return `${kind}: ${parts.join('; ')}.`
}

/**
 * The pure part: log text in, at most MAX_HISTORY characters of hints out. Needs MIN_TASKS finished tasks.
 */
export function hintsFrom(tasksText: string, kind?: string): string {
  try {
    const rows = parseRows(tasksText)
    if (rows.length < MIN_TASKS) return ''
    const byKind = new Map<string, Row[]>()
    for (const r of rows) byKind.set(r.kind, [...(byKind.get(r.kind) ?? []), r])
    const wanted = kind ? kind.toLowerCase() : ''
    const order = [...byKind.keys()].sort(
      (a, b) => Number(b === wanted) - Number(a === wanted) || byKind.get(b)!.length - byKind.get(a)!.length,
    )
    const lines = order.slice(0, 4).map(k => describeKind(k, byKind.get(k)!))
    const history = `Budget history (list prices, advisory): ${lines.join(' ')}`
    return history.length > MAX_HISTORY ? `${history.slice(0, MAX_HISTORY - 1)}…` : history
  } catch {
    return ''
  }
}

const cache = new Map<string, { at: number; text: string }>()

async function readIf(fs: HintFs, path: string): Promise<string> {
  try {
    return (await fs.exists(path)) ? String(await fs.read(path)) : ''
  } catch {
    return ''
  }
}

/**
 * The hint text for the judge prompt, or '' (nothing readable, any error; needs 5 finished tasks).
 * claudeDir is the user's .claude folder; kind is the task kind when it is known.
 */
export async function buildHints(fs: HintFs, claudeDir: string, kind?: string): Promise<string> {
  try {
    const key = `${claudeDir}|${kind ?? ''}`
    const hit = cache.get(key)
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.text
    const tasks = await readIf(fs, `${claudeDir}/mods-logs/task-budget-tasks.jsonl`)
    const text = hintsFrom(tasks, kind)
    cache.set(key, { at: Date.now(), text })
    return text
  } catch {
    return ''
  }
}
