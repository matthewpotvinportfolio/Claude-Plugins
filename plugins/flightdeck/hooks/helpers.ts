// The helper beacons other mods leave around their hidden model calls
// (<claude folder>/mods-logs/helpers.jsonl, docs/brief.md). Pure: no `$`, so it can be tested and drawn from.

import type { BeaconCall, BeaconLog } from '../types'
import { redact, shorten } from './core'

export const EMPTY_BEACONS: BeaconLog = { stamp: '', since: 0, calls: [] }

/** A start with no end this long after it is Stale. */
export const STALE_MS = 2 * 60_000
/** The most of this chat's calls kept in session state. */
const CALLS_MAX = 500

const str = (x: unknown) => (typeof x === 'string' ? x : '')
const num = (x: unknown, or: number) => (typeof x === 'number' && Number.isFinite(x) ? x : or)

/** This chat's calls, a start and its end as one, oldest first. A line that is not a beacon is skipped. */
export function foldBeacons(text: string, session: string): BeaconCall[] {
  const calls = new Map<string, BeaconCall>()
  for (const line of text.split('\n')) {
    let o: Record<string, unknown>
    try {
      o = JSON.parse(line) ?? {}
    } catch {
      continue
    }
    const at = Date.parse(str(o.ts))
    const mod = shorten(redact(str(o.mod)), 32)
    const id = str(o.id)
    if (o.session !== session || !mod || !id || Number.isNaN(at) || (o.phase !== 'start' && o.phase !== 'end')) continue
    const key = `${mod} ${id}`
    const had = calls.get(key)
    const isEnd = o.phase === 'end'
    calls.set(key, {
      id,
      mod,
      agentId: str(o.agentId) || (had?.agentId ?? null),
      label: shorten(redact(str(o.label)), 60) || (had?.label ?? ''),
      model: str(o.model) || (had?.model ?? ''),
      // An end whose start fell before the part of the log that was read counts from its own time.
      startedAt: isEnd ? (had?.startedAt ?? at) : at,
      endedAt: isEnd ? at : (had?.endedAt ?? null),
      in: num(o.in, had?.in ?? 0),
      out: num(o.out, had?.out ?? 0),
      isStale: false,
    })
  }
  return [...calls.values()].slice(-CALLS_MAX)
}

export const markStale = (calls: BeaconCall[], now: number): BeaconCall[] =>
  calls.map(c => ({ ...c, isStale: c.endedAt === null && now - c.startedAt >= STALE_MS }))

/** One mod's card, under the lead (`owner` null) or a subagent. */
export type BeaconCard = {
  owner: string | null
  mod: string
  state: 'working' | 'done' | 'stale'
  label: string
  model: string
  count: number
  in: number
  out: number
  startedAt: number
  endedAt: number | null
}

/** One card per mod and owner. A call by an agent with no card of its own is shown under the lead. */
export function beaconCards(calls: BeaconCall[], hasCard: (agentId: string) => boolean): BeaconCard[] {
  const groups = new Map<string, { owner: string | null; calls: BeaconCall[] }>()
  for (const c of calls) {
    const owner = c.agentId !== null && hasCard(c.agentId) ? c.agentId : null
    const key = `${owner ?? ''} ${c.mod}`
    const g = groups.get(key) ?? { owner, calls: [] }
    g.calls.push(c)
    groups.set(key, g)
  }
  return [...groups.values()].map(g => {
    const last = g.calls[g.calls.length - 1]!
    const open = g.calls.filter(c => c.endedAt === null && !c.isStale).pop()
    const timed = open ?? last
    return {
      owner: g.owner,
      mod: last.mod,
      state: open ? 'working' : last.endedAt === null ? 'stale' : 'done',
      label: last.label,
      model: last.model,
      count: g.calls.length,
      in: g.calls.reduce((n, c) => n + c.in, 0),
      out: g.calls.reduce((n, c) => n + c.out, 0),
      startedAt: timed.startedAt,
      endedAt: timed.endedAt,
    }
  })
}
