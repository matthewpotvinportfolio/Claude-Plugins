// Our addition: the small record each open chat leaves in this mod's store for the "All chats" tab. Pure: no `$`.
// It holds no prompts, no commands and no answers: a tool name with a file name or the call's own short
// description, credentials masked.

import type { ChatRecord } from '../types'
import { redact, shorten } from './core'

export const CHAT_PREFIX = 'chat:'
/** A record older than this is deleted. */
export const KEEP_MS = 24 * 60 * 60_000
/** A chat that has not written for this long is taken for closed. */
export const OPEN_MS = 5 * 60_000
/** An unchanged record is written again only after this long, to show the chat is still open. */
export const BEAT_MS = 30_000

const WAITS = new Set(['AskUserQuestion', 'ExitPlanMode'])

/** Whether this tool stops to ask the person something. */
export const asksPerson = (tool: string) => WAITS.has(tool)

export function doingOf(tool: string, input: Readonly<Record<string, unknown>>): string {
  const path = input.file_path ?? input.notebook_path
  const what =
    typeof path === 'string' ? (path.split(/[\\/]/).pop() ?? '') : (tool === 'Bash' || tool === 'PowerShell') && typeof input.description === 'string' ? input.description : ''
  return shorten(redact(what ? `${tool} ${what}` : tool), 48)
}

/** `N/X`: which task of its plan this chat is on, counted over every stage; null with no plan under way. */
export function taskOf(plans: unknown): string | null {
  if (!Array.isArray(plans)) return null
  for (const p of [...plans].reverse()) {
    if (!p || p.byAgent || p.id === 'agents:auto' || (p.state !== 'running' && p.state !== 'needs_input')) continue
    const steps: { status?: string }[] = Array.isArray(p.stages) ? p.stages.flatMap((s: { steps?: unknown }) => (Array.isArray(s?.steps) ? s.steps : [])) : []
    if (steps.length === 0) continue
    const finished = steps.filter(s => s.status === 'done' || s.status === 'skipped').length
    return `${Math.min(finished + 1, steps.length)}/${steps.length}`
  }
  return null
}

/** Whether one of this chat's plans waits for the person. */
export const isPlanWaiting = (plans: unknown) => Array.isArray(plans) && plans.some(p => p && !p.byAgent && p.state === 'needs_input')

export function toChat(x: unknown): ChatRecord | null {
  if (!x || typeof x !== 'object') return null
  const r = x as Partial<ChatRecord>
  if (typeof r.id !== 'string' || typeof r.at !== 'number') return null
  return {
    id: r.id,
    name: typeof r.name === 'string' ? r.name : '',
    status: r.status === 'running' || r.status === 'waiting' ? r.status : 'idle',
    doing: typeof r.doing === 'string' ? r.doing : '',
    task: typeof r.task === 'string' ? r.task : null,
    saved: typeof r.saved === 'number' ? r.saved : 0,
    at: r.at,
    ended: r.ended === true,
  }
}

/** The chats still open, the ones needing a look first. */
export function openChats(list: readonly ChatRecord[], now: number): ChatRecord[] {
  const order = { waiting: 0, running: 1, idle: 2 }
  return list.filter(c => !c.ended && now - c.at < OPEN_MS).sort((a, b) => order[a.status] - order[b.status] || b.at - a.at)
}
