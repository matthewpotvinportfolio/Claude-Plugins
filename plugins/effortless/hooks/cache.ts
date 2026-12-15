// The code-built handover and keep warm, ported from our cache-saver mod (MIT; ideas and
// the secret patterns from cache-clock, cache-tax and handoff by Ben AI and Karan Bansal). Pure functions only:
// register.tsx makes every engine call.
import type { SessionMessage } from 'claude-code'

const HOUR = 60 * 60_000

/** Cuts out anything shaped like a secret. The pattern list can miss some. */
export function redact(text: string): string {
  return text
    .replace(
      /\b(sk-[A-Za-z0-9_-]{16,}|(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{10,}|pk_live_[A-Za-z0-9]{10,}|whsec_[A-Za-z0-9]{10,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|glpat-[A-Za-z0-9_-]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{30,}|AKIA[0-9A-Z]{16})\b/g,
      '<secret removed>',
    )
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, '<secret removed>')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g, '<secret removed>')
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:)[^\s/@]+@/gi, '$1<secret removed>@')
    .replace(/((?:password|passwd|secret|token|api[_-]?key)["']?\s*:\s*)(["']?)[^\s"',]{4,}\2/gi, '$1$2<secret removed>$2')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{20,}/g, '$1<secret removed>')
    .replace(/\b([A-Za-z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD)[A-Za-z0-9_]*\s*=\s*)(["']?)(?![$<])(?![0-9]+\2(?:\s|$))[^\s"']{4,}\2/gi, '$1$2<secret removed>$2')
}

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max).trimEnd()} [...]` : text)
const slashed = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '')

/** A handover made from the transcript by code alone: no model call, no tokens. */
export function buildHandoff(cwd: string, messages: readonly SessionMessage[]): string {
  const changed = new Map<string, number>()
  const read = new Map<string, number>()
  const skills = new Set<string>()
  for (const m of messages) {
    for (const u of m.toolUses ?? []) {
      const input = (u.input ?? {}) as { file_path?: unknown; notebook_path?: unknown; skill?: unknown }
      const p = input.file_path ?? input.notebook_path
      if (typeof p === 'string' && !/[\\/](\.claude[\\/]projects|tool-results|AppData[\\/]Local[\\/]Temp)[\\/]/i.test(p)) {
        const into = u.tool === 'Read' ? read : changed
        into.set(slashed(p), (into.get(slashed(p)) ?? 0) + 1)
      }
      if (u.tool === 'Skill' && typeof input.skill === 'string') skills.add(input.skill)
    }
  }
  const top = (files: Map<string, number>, max: number) =>
    [...files].sort((a, b) => b[1] - a[1]).slice(0, max).map(([p]) => `- \`${p}\``).join('\n') || '- none'
  const oneLine = (text: string) => text.trim().replace(/\s+/g, ' ')
  const asks = messages.filter(m => m.role === 'user' && m.text.trim() && !m.text.trim().startsWith('<')).map(m => oneLine(m.text))
  const answers = messages.filter(m => m.role === 'assistant' && m.text.trim()).map(m => m.text.trim())
  const first = asks[0]
  const recent = asks.slice(1).slice(-12)
  const onlyRead = new Map([...read].filter(([p]) => !changed.has(p)))
  const body = `# Handoff

Continue work in \`${slashed(cwd)}\`. Code built this from the old chat without a summary, so check the files before relying on it.

## First request
${first ? clip(first, 1_200) : 'none found'}

## Later requests, newest last
${recent.map(a => `- ${clip(a, 250)}`).join('\n') || '- none'}

## Where it stopped (Claude's last reply)
${clip(answers[answers.length - 1] ?? 'none found', 2_000)}

## Files changed
${top(changed, 15)}

## Files read most
${top(onlyRead, 8)}

## Skills used
${[...skills].map(k => `- ${k}`).join('\n') || '- none'}`
  return clip(redact(body), 9_000)
}

/** Where one handover is saved, under the Claude folder: its date, time and chat. */
export function handoffFile(claudeDir: string, at: number, chat: string): string {
  const d = new Date(at)
  const two = (n: number) => String(n).padStart(2, '0')
  const stamp = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`
  const name = `${stamp}-${chat.slice(0, 8) || 'chat'}`
  return `${claudeDir}/handoffs/effortless-${name}.md`
}

export const WARM_PING = 'Reply with the single word: ok'
/** How long before the cache goes cold a ping goes out. */
const WARM_LEAD_MS = 45_000
const WARM_MAX_PINGS = 30
const WARM_MAX_MS = 2 * HOUR
const WARM_MAX_FAILS = 3
const WARM_RETRY_MS = 20_000

export type Warm = { chat: string; startedAt: number; pings: number; failures: number; retryAt: number }

/** What keep warm does now: nothing, a ping, or stop (with why). `expires` is when the cache goes cold, 0 unknown. */
export function warmStep(warm: Warm, now: number, expires: number): 'wait' | 'ping' | { stop: string } {
  if (now - warm.startedAt >= WARM_MAX_MS) return { stop: 'after 2 hours' }
  if (expires === 0 || now < warm.retryAt || expires - now > WARM_LEAD_MS) return 'wait'
  if (now >= expires) return { stop: 'the cache had already gone cold, for example while the PC slept' }
  return 'ping'
}

/** Counts one ping. `stop` says why keep warm ends here. */
export function warmAfter(warm: Warm, ok: boolean, now: number): { warm: Warm; stop?: string } {
  const next = { ...warm, pings: warm.pings + 1, failures: ok ? 0 : warm.failures + 1, retryAt: ok ? 0 : now + WARM_RETRY_MS }
  if (next.failures >= WARM_MAX_FAILS) return { warm: next, stop: `${WARM_MAX_FAILS} pings in a row failed` }
  if (next.pings >= WARM_MAX_PINGS) return { warm: next, stop: `after ${WARM_MAX_PINGS} pings` }
  return { warm: next }
}
