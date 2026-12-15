// Our addition: what the token-saving mods changed, read from their shared log
// (<claude folder>/mods-logs/savings.jsonl). Pure: no `$`, so it can be tested and drawn from.
// Every number here is an estimate: the mods write their own guesses.

import type { HelperCall, Saving, Savings, SavingTally } from '../types'
import { kTokens, prettyModel, redact, shorten } from './core'

export const EMPTY_SAVINGS: Savings = { stamp: '', since: 0, lines: [], chats: [], mods: [], status: 'ok', isPartial: false }

/** The most bytes read: a longer log is read from its end. */
export const READ_LIMIT = 4 * 1024 * 1024
/** The most of this chat's records kept in session state. */
const KEEP_LINES = 500

const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null)
const str = (x: unknown) => (typeof x === 'string' && x !== '' ? x : null)
const obj = (x: unknown) => (x !== null && typeof x === 'object' ? (x as Record<string, unknown>) : {})

/** `File`, `Command Output`, ... as input-router names what it sent to the helper. */
function routed(r: Record<string, unknown>) {
  if (r.part === 'connector') return 'Connector Result'
  if (r.part === 'web') return 'Web Page'
  // The action reads `notes for <file>` or `notes for the output of <command>`, with an optional
  // `(... no helper call)`. `detail` is no help: it is the path of the notes file, not of the source.
  const what = str(r.action)?.match(/^notes for (.+?)(?: \([^()]*no helper call\))?$/)?.[1]
  if (r.tool === 'Bash' || r.tool === 'PowerShell' || what?.startsWith('the output of ')) return 'Command Output'
  const name = what?.split(/[\\/]/).pop()
  return name ? `File ${shorten(redact(name), 28)}` : 'File'
}

function changeOf(r: Record<string, unknown>, mod: string): string {
  if (mod === 'input-router') return `${routed(r)} -> Haiku Notes`
  if (mod === 'research-router') return str(r.action)?.startsWith('auto:') ? 'Web Search -> Haiku Summary' : 'Research -> Haiku Brief'
  const model = str(r.model)
  const replaced = str(r.replaced)
  if (model && replaced) return r.changed === false || model === replaced ? `Kept ${prettyModel(replaced)}` : `${prettyModel(replaced)} -> ${prettyModel(model)}`
  return shorten(redact(str(r.action) ?? mod), 60)
}

type Parsed = Saving & { isReal: boolean }

/** One line of the log; null for a line that is not a record, or one whose figures cannot be true. */
export function toSaving(line: string): Parsed | null {
  let raw: unknown
  try {
    raw = JSON.parse(line)
  } catch {
    return null
  }
  const r = obj(raw)
  const at = typeof r.ts === 'string' ? Date.parse(r.ts) : NaN
  const before = num(r.before)
  const after = num(r.after)
  const mod = str(r.mod)
  if (!Number.isFinite(at) || before === null || after === null || !mod) return null
  const usd = num(obj(r.cost_usd).saved)
  // savings-proof's rule: a huge figure with no price behind it is not believed.
  if (usd === null && (before > 500_000 || (after > 0 && before > 100_000 && before / after > 1000))) return null
  const session = str(r.session)
  const helper = obj(r.helper)
  const helperIn = num(helper.in) ?? 0
  const helperOut = num(helper.out) ?? 0
  const calls = Array.isArray(helper.calls) ? helper.calls.map(obj).map(c => ({ in: num(c.in) ?? 0, out: num(c.out) ?? 0 })) : []
  const model = str(helper.model) ?? ''
  // savings-proof's rule: with no list, the total is several requests that were each most likely on the
  // short tier, so it gets the short rate (exact while the total itself is on that tier).
  const total = () => {
    const p = priceOf(model || 'haiku', 0)
    return p ? helperIn * p.in + helperOut * p.out : null
  }
  return {
    at,
    session: session === 'unknown' ? null : session,
    toolUseId: str(r.tool_use_id),
    mod: shorten(mod, 24),
    change: changeOf(r, mod),
    before,
    after,
    saved: before - after,
    usd,
    helperIn,
    helperOut,
    helperUsd: helperIn + helperOut > 0 ? (calls.length > 0 ? helperCost(model, calls) : total()) : 0,
    ...(r.stably !== null && typeof r.stably === 'object' ? { isOutput: true } : {}),
    isReal: r.measured === 'real',
  }
}

/**
 * Every record in `text`, oldest first; bad lines are skipped. A tool call's id counts once (a later
 * `real` figure replaces an estimate); a record with no id is dropped only when its line repeats exactly.
 */
export function parseSavings(text: string): Saving[] {
  const found = new Map<string, Parsed>()
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    const s = toSaving(line)
    if (!s) continue
    const key = s.toolUseId ?? line.trim()
    const had = found.get(key)
    if (!had || (s.isReal && !had.isReal)) found.set(key, s)
  }
  return [...found.values()].map(({ isReal: _, ...s }) => s).sort((a, b) => a.at - b.at)
}

/** The subagent that made the call a record is about; null for the lead, or a call not seen here. */
export function ownerOf(s: Saving, owners: Readonly<Record<string, string>>): string | null {
  // A workflow's agents write `<id>#<index>`: the id before it is the call that was seen.
  return s.toolUseId ? (owners[s.toolUseId.split('#')[0] ?? ''] ?? null) : null
}

export function tally(list: readonly Saving[], nameOf: (s: Saving) => string): SavingTally[] {
  const rows = new Map<string, SavingTally>()
  for (const s of list) {
    const name = nameOf(s)
    const row = rows.get(name) ?? { name, count: 0, saved: 0, usd: 0, helperIn: 0, helperOut: 0, helperUsd: 0 }
    rows.set(name, {
      name,
      count: row.count + 1,
      saved: row.saved + s.saved,
      usd: row.usd + (s.usd ?? 0),
      helperIn: row.helperIn + s.helperIn,
      helperOut: row.helperOut + s.helperOut,
      helperUsd: (row.helperUsd ?? 0) + (s.helperUsd ?? 0),
    })
  }
  return [...rows.values()].sort((a, b) => b.saved - a.saved || b.count - a.count)
}

export const sumOf = (rows: readonly SavingTally[]): SavingTally =>
  rows.reduce(
    (t, r) => ({
      name: 'total',
      count: t.count + r.count,
      saved: t.saved + r.saved,
      usd: t.usd + r.usd,
      helperIn: t.helperIn + r.helperIn,
      helperOut: t.helperOut + r.helperOut,
      helperUsd: (t.helperUsd ?? 0) + (r.helperUsd ?? 0),
    }),
    { name: 'total', count: 0, saved: 0, usd: 0, helperIn: 0, helperOut: 0, helperUsd: 0 },
  )

/** What this chat and today's tables hold, from every record read. */
export function summarize(
  all: readonly Saving[],
  opts: { session: string; owners: Readonly<Record<string, string>>; now: number },
): Pick<Savings, 'lines' | 'chats' | 'mods'> {
  const day = new Date(opts.now).toDateString()
  const today = all.filter(s => new Date(s.at).toDateString() === day)
  return {
    // A record with no chat id is this chat's only when its call is one of this chat's subagents'.
    lines: all.filter(s => s.session === opts.session || (s.session === null && ownerOf(s, opts.owners) !== null)).slice(-KEEP_LINES),
    chats: tally(today, s => s.session ?? ''),
    mods: tally(today, s => s.mod),
  }
}

/** `$0.15`, or three places under a cent so a small figure is not drawn as $0.00. */
export const usdText = (usd: number) => `$${Math.abs(usd) < 0.01 && usd !== 0 ? Math.abs(usd).toFixed(3) : Math.abs(usd).toFixed(2)}`

/** `~$0.15 Saved`, or `~$2.17 Extra` where the swap cost more than it saved: never a negative saving. */
export const dollars = (usd: number) => `~${usdText(usd)} ${usd < 0 ? 'Extra' : 'Saved'}`

// ---------------------------------------------------------------- what a saving is worth

const PER_M = 1e-6

/**
 * List prices per token, the table Savings Proof uses (claude-api skill, model-migration.md, read 2026-11-02).
 * Haiku 5.5 prices a request over 100k input tokens at its higher tier. Unknown models have no price.
 */
export function priceOf(model: string, prompt = 0): { in: number; out: number } | null {
  const m = model.toLowerCase()
  if (/fable|mythos/.test(m)) return { in: 10 * PER_M, out: 50 * PER_M }
  if (/opus-5[-.]5/.test(m) || /^opus(\[|$)/.test(m)) return { in: 4 * PER_M, out: 20 * PER_M }
  if (/opus-5(?![-.]\d)/.test(m)) return { in: 5 * PER_M, out: 25 * PER_M }
  if (/sonnet-5/.test(m) || /^sonnet(\[|$)/.test(m)) return { in: 2 * PER_M, out: 10 * PER_M }
  if (/haiku-5[-.]5/.test(m) || /^haiku(\[|$)/.test(m)) return prompt <= 100_000 ? { in: 0.1 * PER_M, out: 0.5 * PER_M } : { in: 0.5 * PER_M, out: 2.5 * PER_M }
  if (/haiku-4[-.]5/.test(m)) return { in: 1 * PER_M, out: 5 * PER_M }
  return null
}

/** A cache read's share of the input price (prompt-caching.md): 0.05 on Opus 5.5, 0.025 on Fable/Mythos 5.1, else 0.1. */
const readShare = (model: string) => {
  const m = model.toLowerCase()
  return /(fable|mythos)-5[-.]1/.test(m) || /^(fable|mythos)(\[|$)/.test(m) ? 0.025 : /opus-5[-.]5/.test(m) || /^opus(\[|$)/.test(m) ? 0.05 : 0.1
}

/** The helper's requests at list price, each on its own tier; null when the model has no price. */
export function helperCost(model: string, calls: readonly { in: number; out: number }[]): number | null {
  let usd = 0
  for (const c of calls) {
    const p = priceOf(model || 'haiku', c.in)
    if (!p) return null
    usd += c.in * p.in + c.out * p.out
  }
  return usd
}

/** Who read the context a saving kept small: its model, and when it sent each request. */
export type Reader = { model: string; stepAt: readonly number[]; clearedAt?: number | null }

/**
 * What one record is worth to the agent it helped, net of the helper's own bill, in dollars.
 * A mod that priced itself (a model swap) keeps its own figure. Otherwise each token kept out of the
 * context would have been written to the prompt cache once (2x input, the 1-hour TTL) and read again
 * by every later request of that agent until a compaction cleared it. Null when the reader's model
 * has no price. So input-router on a Haiku agent usually costs more than it saves: its own Haiku
 * read of the whole file is dearer than the notes it kept out of a Haiku context.
 */
export function netUsd(s: Saving, reader: Reader): number | null {
  if (s.usd !== null) return s.usd
  const p = priceOf(reader.model)
  if (!p) return null
  // A saved output token (Stably) is the output price, once; later cache reads of it are not counted.
  if (s.isOutput) return s.saved * p.out - (s.helperUsd ?? 0)
  const end = reader.clearedAt && reader.clearedAt > s.at ? reader.clearedAt : Infinity
  const later = reader.stepAt.filter(t => t > s.at && t <= end).length
  const worth = s.saved * p.in * (2 + readShare(reader.model) * Math.max(0, later - 1))
  return worth - (s.helperUsd ?? 0)
}

/** The net of several records; null when none could be priced. */
export function netOf(list: readonly Saving[], reader: Reader): number | null {
  const priced = list.map(s => netUsd(s, reader)).filter((x): x is number => x !== null)
  return priced.length === 0 ? null : priced.reduce((n, x) => n + x, 0)
}

/** `~$0.004 Net Saved`, `~$0.002 Net Extra`. */
export const netText = (usd: number) => `~${usdText(usd)} Net ${usd < 0 ? 'Extra' : 'Saved'}`

/** A card's short form: `Net +$0.004`, `Net -$0.002`. */
export const netShort = (usd: number) => `Net ${usd < 0 ? '-' : '+'}${usdText(usd)}`

/** `~12k Tokens Saved`, `~3k Tokens Extra`, or the dollars where a model swap moved no tokens. */
export function savedText(saved: number, usd: number | null) {
  if (saved === 0 && usd !== null && usd !== 0) return dollars(usd)
  return `~${kTokens(Math.abs(saved))} Tokens ${saved < 0 ? 'Extra' : 'Saved'}`
}

/** A record as one row: what changed, then the tokens before and after. */
export function recordText(s: Saving) {
  const figures = s.before === s.after ? savedText(s.saved, s.usd) : `${kTokens(s.before)}->${kTokens(s.after)} Tokens`
  return `${s.change}  ${figures} (Est.)`
}

// ---------------------------------------------------------------- input-router's live hand-offs

/** A path or command as both sides spell it: forward slashes, no case. */
export const whereKey = (s: string) => s.replace(/\\/g, '/').toLowerCase().trim()

/** One of input-router's pane cards (its `cards` state) as a helper call of this chat; null for another chat's or a bad one. */
export function toHelper(raw: unknown, session: string): HelperCall | null {
  const c = obj(raw)
  const id = str(c.id)
  if (!id || c.session !== session) return null
  const phase = c.phase === 'working' || c.phase === 'done' || c.phase === 'failed' || c.phase === 'kept' ? c.phase : null
  const startedAt = num(c.startedAt)
  if (!phase || startedAt === null) return null
  return {
    id,
    label: shorten(redact(str(c.label) ?? 'File'), 40),
    phase,
    before: num(c.before) ?? 0,
    after: num(c.after),
    usd: num(c.usd),
    startedAt,
    endedAt: num(c.endedAt) ?? startedAt,
    state: shorten(redact(str(c.state) ?? ''), 80),
    where: str(c.where) ?? '',
  }
}

// ---------------------------------------------------------------- research-router's Haiku work

/**
 * research-router's runs and auto-mode searches of this chat as helper calls, oldest first. Only rows where
 * Haiku ran: a search kept as it was cost nothing. `searching` adds a live row while the lead's own
 * WebSearch is in flight and research-router says Haiku is busy.
 */
export function toResearchHelpers(runs: unknown, autos: unknown, session: string, searching: { at: number } | null): HelperCall[] {
  const out: HelperCall[] = []
  for (const raw of Array.isArray(runs) ? runs : []) {
    const r = obj(raw)
    const id = num(r.id)
    const at = num(r.at)
    if (id === null || at === null || r.session !== session) continue
    const phase = r.status === 'working' || r.status === 'done' || r.status === 'failed' ? r.status : null
    if (!phase) continue
    const secs = num(r.secs)
    out.push({
      id: `run-${id}`,
      label: shorten(redact(str(r.question) ?? 'Research'), 40),
      phase,
      before: num(r.before) ?? 0,
      after: num(r.after),
      usd: num(r.cost),
      startedAt: at,
      endedAt: secs === null ? at : at + secs * 1000,
      state: shorten(redact(str(r.step) ?? ''), 80),
      where: '',
      kind: 'researcher',
    })
  }
  for (const raw of Array.isArray(autos) ? autos : []) {
    const a = obj(raw)
    const at = num(a.at)
    const usd = num(a.cost)
    if (at === null || usd === null || a.session !== session) continue
    const before = num(a.before) ?? 0
    out.push({
      id: `auto-${at}`,
      label: shorten(redact(str(a.query) ?? 'Web Search'), 40),
      phase: a.status === 'failed' ? 'failed' : 'done',
      before,
      after: num(a.after) ?? before,
      usd,
      startedAt: at,
      endedAt: num(a.endedAt) ?? at,
      state: shorten(redact(str(a.note) ?? ''), 80),
      where: '',
      kind: 'researcher',
    })
  }
  if (searching) out.push({ id: `search-${searching.at}`, label: 'Web Search', phase: 'working', before: 0, after: null, usd: null, startedAt: searching.at, endedAt: searching.at, state: 'Haiku is shortening a search', where: '', kind: 'researcher' })
  return out.sort((x, y) => x.startedAt - y.startedAt)
}
