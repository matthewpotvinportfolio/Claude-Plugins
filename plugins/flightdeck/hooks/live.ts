// Our addition: the live status file a cloud thread leaves in the project's shared folder, for the dashboard page.
// Pure: no `$`. It holds metrics only (model, context, limits, counts, a short activity line); no prompts, answers or credentials.

import type { AgentCard, ChatRecord, Main, Usage } from '../types'

/** The shared folder a cloud thread can write to, and the folder the dashboard reads. */
export const LIVE_ROOT = '/mnt/project-files'
export const LIVE_DIR = `${LIVE_ROOT}/flightdeck-live`
/** An unchanged file is written again only after this long, to show the thread is still alive. */
export const LIVE_BEAT_MS = 10_000

export type LiveRecord = {
  v: 1
  id: string
  name: string
  status: ChatRecord['status']
  doing: string
  task: string | null
  model: string
  effort: string
  mode: string
  ctxPct: number | null
  ctxTokens: number | null
  ctxWindow: number
  costUsd: number | null
  limits: { kind: string; pct: number; resetsAt: number | null }[]
  agentsRunning: number
  agentsTotal: number
  saved: number
  at: number
  ended: boolean
}

export function liveOf(chat: ChatRecord, main: Main, usage: Usage, agents: readonly AgentCard[]): LiveRecord {
  return {
    v: 1,
    id: chat.id,
    name: chat.name,
    status: chat.status,
    doing: chat.doing,
    task: chat.task,
    model: main.model,
    effort: main.effort,
    mode: main.mode,
    ctxPct: usage.pct,
    ctxTokens: usage.tokens,
    ctxWindow: usage.window,
    costUsd: usage.costUsd,
    limits: usage.limits.map(l => ({ kind: l.kind, pct: l.pct, resetsAt: l.resetsAt ?? null })),
    agentsRunning: agents.filter(a => a.endedAt === null).length,
    agentsTotal: agents.length,
    saved: chat.saved,
    at: chat.at,
    ended: chat.ended,
  }
}

/** The file name for a session id, safe as a path part. */
export const liveFile = (id: string) => `${LIVE_DIR}/${id.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64)}.json`

/** Whether a record differs from the last written one in anything but its time. */
export const liveChanged = (a: LiveRecord | null, b: LiveRecord) => !a || JSON.stringify({ ...a, at: 0 }) !== JSON.stringify({ ...b, at: 0 })
