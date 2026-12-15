// The /mods On/Off switch: <claude dir>/mods/switches.json. `"effortless": false` there turns every hook into next(e).
import type { EngineInterface } from 'claude-code'

/** Whether the switch is off. A file that cannot be read or parsed leaves it as it was. */
export async function switchedOff($: EngineInterface, was: boolean): Promise<boolean> {
  try {
    const home = (await $.env.get('USERPROFILE')) || (await $.env.get('HOME')) || ''
    const path = `${(await $.env.get('CLAUDE_CONFIG_DIR')) || `${home}/.claude`}/mods/switches.json`
    if (!(await $.fs.exists(path))) return false
    return (JSON.parse(String(await $.fs.read(path))) as Record<string, unknown>)['effortless'] === false
  } catch {
    return was
  }
}
