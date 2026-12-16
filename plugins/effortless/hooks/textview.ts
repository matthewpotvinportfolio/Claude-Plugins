import type { AgentRec, Pick, ProgressStep } from '../types'

/** What the text view reads: the figures the bands and the resting bar are drawn from. */
export type StatusInput = {
  model: string
  pick: Pick | null
  isAuto: boolean
  isAutoModel: boolean
  /** Minutes the prompt cache has left; null before a response was seen. */
  cacheMinutes: number | null
  /** Context tokens read per request once swamped, else null. */
  swamped: number | null
  hot: { kind: string; percent: number; resetsAt: string } | null
  suggestion: string | null
  progress: { phase: string; steps: ProgressStep[] } | null
  agents: AgentRec[]
  /** The text /effortless stats gives. */
  stats: string
  settings: { bias: number; floor: string; ceiling: string; hide: string[]; modelAuto: string; helpers: string }
  off: boolean
}

const mark = (s: ProgressStep) => (s.status === 'completed' ? '[x]' : s.status === 'in_progress' ? '[~]' : '[ ]')

/**
 * The resting bar and its bands as plain text, for a session with no terminal (headless, a cloud thread).
 * Same facts, same order; no buttons.
 */
export function statusText(i: StatusInput, now: number): string {
  if (i.off) return 'effortless is switched off. Turn it on in /mods.'
  const out = ['**effortless** (text view)', '']
  out.push(`Model: ${i.model || 'unknown'}${i.isAutoModel ? ' (cheaper model when it can)' : ''}`)
  out.push(
    i.pick
      ? `Effort: ${i.pick.effort}${i.pick.by === 'haiku' ? ' (auto)' : ` (${i.pick.by === 'named' ? 'you named it' : 'your pick'})`}${i.pick.why ? `, ${i.pick.why}` : ''}${i.pick.model && !i.model.toLowerCase().includes(i.pick.model) ? `, next turn on ${i.pick.model}` : ''}`
      : `Effort: ${i.isAuto ? 'auto, none picked yet' : 'yours (auto off)'}`,
  )
  out.push(`Auto: ${i.isAuto ? 'on' : 'off'}`)
  out.push(`Cache: ${i.cacheMinutes === null ? 'no response seen yet' : i.cacheMinutes > 0 ? `warm, ${i.cacheMinutes} min left` : 'cold'}`)
  const bands: string[] = []
  if (i.swamped !== null) bands.push(`Swamped: about ${Math.round(i.swamped / 1000)}k tokens read per request. A handoff or compact would cut it.`)
  if (i.hot) {
    const left = Date.parse(i.hot.resetsAt) - now
    bands.push(`Running hot: ${i.hot.kind.replace(/_/g, ' ')} window ${Math.round(i.hot.percent)}% used${left > 0 ? `, resets in ${Math.round(left / 60_000)} min` : ''}.`)
  }
  if (i.suggestion) bands.push(`Suggested model: ${i.suggestion}.`)
  if (bands.length) out.push('', '**Bands**', ...bands.map(b => `- ${b}`))
  if (i.progress && i.progress.steps.length) {
    const done = i.progress.steps.filter(s => s.status === 'completed').length
    out.push('', `**Progress** (${i.progress.phase}, ${done}/${i.progress.steps.length})`, ...i.progress.steps.map(s => `${mark(s)} ${s.status === 'in_progress' ? s.doing : s.label}`))
  }
  if (i.agents.length) {
    out.push('', `**Subagents** (${i.agents.length})`)
    for (const a of i.agents.slice(-10)) {
      const end = a.endedAt ?? now
      out.push(`- ${a.type} · ${a.state} · ${Math.max(0, Math.round((end - a.startedAt) / 1000))}s${a.model ? ` · ${a.model}` : ''}${a.effort ? ` · ${a.effort}` : ''}${a.task ? ` · ${a.task}` : ''}`)
    }
  }
  out.push('', '**Spend (Auto, this session)**', i.stats)
  const s = i.settings
  out.push('', `**Settings**: slider ${s.bias}, floor ${s.floor}, ceiling ${s.ceiling}, model auto ${s.modelAuto}, helpers ${s.helpers}, hidden ${s.hide.join(',') || 'nothing'}`)
  return out.join('\n')
}
