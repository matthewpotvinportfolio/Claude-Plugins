import type { EngineInterface } from 'claude-code'

// Flightdeck cannot see a mod's own model calls, so each one writes a start and an end line to
// <claude>/mods-logs/helpers.jsonl (format: flightdeck/docs/brief.md). Never prompt text or answers.
// Fire-and-forget: the call it reports never waits for a line, and a failure to write one is ignored.

export type Call = { label: string; model: string | (() => Promise<string>); agentId?: string }
export type Outcome = { ok: boolean; in: number | null; out: number | null }

const PS_APPEND = "$p=$env:MODS_PATH; New-Item -ItemType Directory -Force -Path (Split-Path $p) | Out-Null; $t=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())); foreach($i in 1..20){try{[IO.File]::AppendAllText($p,$t);exit 0}catch{Start-Sleep -Milliseconds 50}}; exit 1"

// Other mods write the same file and $.fs has no append, so the shell appends. A failed append loses that line only:
// reading and rewriting the whole file would drop lines other mods added in between.
async function write($: EngineInterface, row: object) {
  const home = ((await $.env.get('USERPROFILE').catch(() => undefined)) ?? '') || ((await $.env.get('HOME').catch(() => undefined)) ?? '')
  const set = ((await $.env.get('CLAUDE_CONFIG_DIR').catch(() => undefined)) ?? '').trim()
  const dir = (set || (home ? `${home}/.claude` : '')).replace(/\\/g, '/')
  if (!dir) return
  const path = `${dir}/mods-logs/helpers.jsonl`
  const text = `${JSON.stringify(row)}\n`
  const windows = (await $.env.get('OS').catch(() => undefined)) === 'Windows_NT'
  const bytes = new TextEncoder().encode(text)
  await (windows
    ? $.process.run(['powershell', '-NoProfile', '-NonInteractive', '-Command', PS_APPEND], { env: { MODS_PATH: path }, stdin: btoa(String.fromCharCode(...bytes)), timeoutMs: 10_000 })
    : $.process.run(['/bin/sh', '-c', 'mkdir -p "$(dirname "$1")" && cat >> "$1"', 'sh', path], { stdin: text, timeoutMs: 5000 })
  ).catch(() => undefined)
}

/** A $.model.complete or $.model.fork reply. */
export function reply(r: unknown): Outcome {
  const o = (r ?? {}) as { isAnswered?: boolean; usage?: Record<string, number | undefined> }
  const u = o.usage
  return {
    ok: o.isAnswered === true,
    in: u ? (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) : null,
    out: u?.output_tokens ?? null,
  }
}

/** Runs one hidden model call between its two beacon lines. Returns or throws exactly what the call does. */
export async function beaconed<T>($: EngineInterface, mod: string, call: Call, run: () => Promise<T>, outcome: (r: T) => Outcome = reply): Promise<T> {
  const id = `${mod}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  const time = async () => new Date(await $.clock.now()).toISOString()
  const facts = (async () => ({
    session: await $.session.id().catch(() => ''),
    model: typeof call.model === 'string' ? call.model : await call.model().catch(() => 'session'),
  }))().catch(() => ({ session: '', model: 'session' }))
  const line = async (at: Promise<string>, phase: 'start' | 'end', done?: Outcome) => {
    const ts = await at.catch(() => new Date().toISOString())
    const { session, model } = await facts
    await write($, { ts, session, agentId: call.agentId ?? null, mod, id, phase, label: call.label.slice(0, 60), model, in: done?.in ?? null, out: done?.out ?? null, ...(done ? { ok: done.ok } : {}) })
  }
  const started = line(time(), 'start').catch(() => undefined)
  // The end line waits for the start line, so the two are never written out of order.
  const end = (done: () => Outcome) => {
    const at = time()
    at.catch(() => undefined)
    void started.then(() => line(at, 'end', done())).catch(() => undefined)
  }
  let result: T
  try {
    result = await run()
  } catch (error) {
    end(() => ({ ok: false, in: null, out: null }))
    throw error
  }
  end(() => outcome(result))
  return result
}
