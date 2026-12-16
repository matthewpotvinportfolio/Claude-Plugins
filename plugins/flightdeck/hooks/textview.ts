import type { AgentCard, Architect, Check, Gate, LogLine, Main, Receipt, Turn, Usage } from '../types'
import { cap, fmtClock, fmtDuration, fmtResetIn, fmtUsd, gateSummary, gauge, kTokens, limitLabel, plural, prettyModel, shorten, stripControl, typeLabel } from './core'

/** What the text view reads: the same state the pane draws from. */
export type TextState = {
  main: Main
  usage: Usage
  architect: Architect
  gate: Gate
  agents: AgentCard[]
  log: LogLine[]
  turn: Turn
  receipt: Receipt | null
  /** Tokens the mods saved this chat, and how many records that is. */
  saved?: { tokens: number; records: number } | null
}

const bar = (pct: number, width = 10) => {
  const g = gauge(pct, width)
  return `${g.on}${g.off} ${Math.round(pct)}%`
}

/**
 * The pane as plain text, for a session with no terminal (headless, a cloud thread): the same figures in
 * the same order, as markdown a chat shows. No colour, no boxes, no live parts.
 */
export function textView(s: TextState, now: number): string {
  const m = s.main
  const u = s.usage
  const out: string[] = []
  out.push(`**Flightdeck** (text view, as of ${fmtClock(now)})`)
  out.push('')
  const model = prettyModel(m.model)
  out.push(`**${model} · Main** ${m.isRunning ? '● working' : '○ idle'}`)
  const bits = [`Effort ${m.effort ? cap(m.effort === 'xhigh' ? 'XHigh' : m.effort) : '—'}`]
  if (m.mode) bits.push(`Mode ${cap(m.mode)}`)
  bits.push(plural(m.steps, 'request'))
  out.push(bits.join(' · '))
  if (u.pct !== null || u.tokens !== null) {
    const fill = u.pct !== null ? bar(u.pct) : ''
    const tok = u.tokens !== null ? ` ${kTokens(u.tokens)}/${kTokens(u.window)}` : ''
    out.push(`Context ${fill}${tok}${u.compactions > 0 ? ` · ${plural(u.compactions, 'compaction')}${u.isCompactEstimate ? ' (estimated)' : ''}` : ''}`)
  } else {
    out.push('Context: not measured yet')
  }
  const money = [u.costUsd !== null ? fmtUsd(u.costUsd) : '']
  for (const l of u.limits.slice(0, 2)) {
    const reset = fmtResetIn(l.resetsAt, now)
    money.push(`${limitLabel(l.kind)} ${bar(l.pct, 5)}${reset ? ` resets in ${reset}` : ''}`)
  }
  if (money.some(Boolean)) out.push(money.filter(Boolean).join(' · '))
  if (m.speed) out.push(`First token ${(m.speed.ttftMs / 1000).toFixed(1)}s`)
  if (s.saved && s.saved.records > 0) out.push(`Saved by the mods this chat: ${kTokens(s.saved.tokens)} tokens in ${plural(s.saved.records, 'change')}`)

  out.push('')
  out.push('**Architect**')
  const a = s.architect
  const open = a.consults.filter(c => c.endAt === null).length
  out.push(
    a.consults.length === 0
      ? 'No consults yet.'
      : `${plural(a.consults.length, 'consult')}${open ? `, ${open} advising now` : ''}${a.lastAdvice ? `. Last advice: ${shorten(stripControl(a.lastAdvice), 160)}` : ''}`,
  )

  out.push('')
  out.push('**Permission checks**')
  const g = gateSummary(s.gate)
  if (g.total === 0) out.push('None yet.')
  else {
    out.push(`${g.total} in all: ${g.rule} by rule, ${g.cleared} cleared after asking, ${g.ask} waiting, ${g.deny} refused`)
    for (const c of s.gate.recent.slice(-5) as Check[]) out.push(`- ${c.verdict} · ${c.tool}${c.detail ? ` ${shorten(stripControl(c.detail), 70)}` : ''}${c.inSubagent ? ' (subagent)' : ''}`)
  }

  out.push('')
  out.push(`**Subagents** (${s.agents.length})`)
  if (s.agents.length === 0) out.push('None.')
  for (const c of s.agents.slice(-12)) {
    const end = c.endedAt ?? now
    const named = c.parent ? `  ↳ ${typeLabel(c)}` : `- ${typeLabel(c)}`
    out.push(`${named} · ${prettyModel(c.model)} · ${c.status} · ${fmtDuration(end - c.spawnedAt)} · ${plural(c.steps, 'step')} · ctx ${kTokens(c.ctx)}${c.description ? ` · ${shorten(stripControl(c.description), 60)}` : ''}`)
  }

  if (s.receipt) {
    const r = s.receipt
    out.push('')
    out.push('**Last turn**')
    out.push(`${fmtDuration(r.durationMs)} · ${plural(r.agents, 'agent')} · ${plural(r.edits, 'edit')} · ${plural(r.errors, 'error')}${r.costDelta !== null ? ` · ${fmtUsd(r.costDelta)}` : ''}${r.reason ? ` · ${r.reason}` : ''}`)
  }

  out.push('')
  out.push('**Log** (latest first)')
  const lines = s.log.slice(-8).reverse()
  if (lines.length === 0) out.push('Empty.')
  for (const l of lines) out.push(`- ${fmtClock(l.at)} ${l.who}: ${shorten(stripControl(l.text), 100)}`)
  return out.join('\n')
}
