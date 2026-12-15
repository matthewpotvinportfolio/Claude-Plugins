// Our addition: the Mods tab. Every installed mod (a plugin whose hooks.json has "modules"), switched on or
// off with the plugin CLI.
// The pure parts take plain values so they can be tested; the rest never throws: a failure is a note.

import type { EngineInterface } from 'claude-code'

import type { ModRow, ModsView } from '../types'
import { modTitle } from './core'

export const EMPTY_MODS: ModsView = { rows: [], note: '', busy: null, needsReload: false, at: 0 }

/** A mod that draws this tab: switching it off here would take the switch away with it. */
export const SELF = 'flightdeck'

const obj = (x: unknown) => (x !== null && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {})
const str = (x: unknown) => (typeof x === 'string' ? x : '')

export function parseJson(text: string): Record<string, unknown> {
  try {
    return obj(JSON.parse(text))
  } catch {
    return {}
  }
}

/** One install of a plugin, as installed_plugins.json keeps it: user scope first. */
export function installsOf(installed: Record<string, unknown>): { id: string; scope: string; path: string }[] {
  const out: { id: string; scope: string; path: string }[] = []
  for (const [id, entries] of Object.entries(obj(installed.plugins))) {
    const list = (Array.isArray(entries) ? entries : []).map(obj)
    const e = list.find(x => x.scope === 'user') ?? list[0]
    if (!e || !str(e.installPath)) continue
    out.push({ id, scope: str(e.scope) || 'user', path: str(e.installPath).replace(/\\/g, '/') })
  }
  return out
}

/** On first, then A to Z; on is the CLI's enabledPlugins (absent counts as on) and no `false` switch. */
export function modRows(
  found: readonly { id: string; scope: string }[],
  enabledPlugins: Record<string, unknown>,
  switches: Record<string, unknown>,
): ModRow[] {
  return found
    .map(f => {
      const at = f.id.lastIndexOf('@')
      const name = at > 0 ? f.id.slice(0, at) : f.id
      return { id: f.id, name, scope: f.scope, enabled: enabledPlugins[f.id] !== false && switches[name] !== false }
    })
    .sort((a, b) => Number(b.enabled) - Number(a.enabled) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
}

// ---------------------------------------------------------------- reading and changing, with `$`

async function claudeDir($: EngineInterface) {
  const home = (await $.env.get('USERPROFILE')) || (await $.env.get('HOME'))
  return ((await $.env.get('CLAUDE_CONFIG_DIR')) || (home ? `${home}/.claude` : '')).replace(/\\/g, '/')
}

async function readJson($: EngineInterface, path: string) {
  try {
    return (await $.fs.exists(path)) ? parseJson(String(await $.fs.read(path))) : {}
  } catch {
    return {}
  }
}

const switchesPath = (dir: string) => `${dir}/mods/switches.json`

/** Every installed mod, on or off. */
export async function readMods($: EngineInterface): Promise<ModRow[]> {
  const dir = await claudeDir($)
  if (!dir) return []
  const [installed, settings, switches] = await Promise.all([
    readJson($, `${dir}/plugins/installed_plugins.json`),
    readJson($, `${dir}/settings.json`),
    readJson($, switchesPath(dir)),
  ])
  const found: { id: string; scope: string }[] = []
  for (const i of installsOf(installed)) {
    const hooks = await readJson($, `${i.path}/hooks/hooks.json`)
    if ('modules' in hooks) found.push({ id: i.id, scope: i.scope })
  }
  return modRows(found, obj(settings.enabledPlugins), switches)
}

/**
 * Changes one key of switches.json and keeps every other. A file that is there but cannot be read, or is not
 * a JSON object, is never overwritten: that would wipe the other mods' switches. Throws instead.
 */
async function writeSwitch($: EngineInterface, key: string, value: boolean | null) {
  const dir = await claudeDir($)
  if (!dir) throw new Error('no Claude folder')
  const path = switchesPath(dir)
  let json: Record<string, unknown> = {}
  if (await $.fs.exists(path)) {
    const text = String(await $.fs.read(path))
    if (text.trim() !== '') {
      let parsed: unknown
      try {
        parsed = JSON.parse(text)
      } catch {
        throw new Error('switches.json is not valid JSON; fix it by hand first')
      }
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('switches.json is not a JSON object')
      json = parsed as Record<string, unknown>
    }
  }
  if (value === null) delete json[key]
  else json[key] = value
  await $.fs.write(path, `${JSON.stringify(json, null, 2)}\n`)
}

/**
 * Turns a mod on or off for every chat: `claude plugin enable|disable <id> --scope <scope>`, then its
 * switches.json key (`false` when off, gone when on) for the mods that read it without a reload.
 * Returns the note to show; a failed call changes nothing else and never says it worked.
 */
export async function switchMod($: EngineInterface, row: ModRow, on: boolean): Promise<{ note: string; ok: boolean }> {
  // A project or local install belongs to its own folder: switched there, not from any chat.
  if (row.scope !== 'user') return { ok: false, note: `Could Not Turn ${modTitle(row.name)} ${on ? 'On' : 'Off'}: it is installed for one project; switch it with /plugin there` }
  const exe = (await $.env.get('CLAUDE_CODE_EXECPATH')) || 'claude'
  try {
    const r = await $.process.run([exe, 'plugin', on ? 'enable' : 'disable', row.id, '--scope', row.scope || 'user'], { timeoutMs: 60_000 })
    const said = `${r.stderr || r.stdout}`.trim().split('\n').pop() ?? ''
    // Already in the asked state is not a failure: the switch below still lines up with it.
    if (r.exitCode !== 0 && !/already (enabled|disabled)/i.test(said)) return { ok: false, note: `Could Not Turn ${modTitle(row.name)} ${on ? 'On' : 'Off'}: ${said || `exit ${r.exitCode}`}` }
  } catch (err) {
    return { ok: false, note: `Could Not Turn ${modTitle(row.name)} ${on ? 'On' : 'Off'}: ${err instanceof Error ? err.message : String(err)}` }
  }
  try {
    await writeSwitch($, row.name, on ? null : false)
  } catch (err) {
    // The CLI did the real work; the switch only makes some mods stop before a reload.
    return { ok: true, note: `${modTitle(row.name)} Turned ${on ? 'On' : 'Off'}, but its switch was not saved (${err instanceof Error ? err.message : String(err)}). Reload to apply it.` }
  }
  return { ok: true, note: `${modTitle(row.name)} Turned ${on ? 'On' : 'Off'}. Reload to apply it here; other chats need their own reload.` }
}

/** Runs /reload-plugins for this chat; where a mod cannot, it says to type it. */
export async function reloadPlugins($: EngineInterface): Promise<string> {
  try {
    await $.command.run({ command: 'reload-plugins' })
    return 'Reloading Mods…'
  } catch {
    return 'Type /reload-plugins to Apply It Here'
  }
}
