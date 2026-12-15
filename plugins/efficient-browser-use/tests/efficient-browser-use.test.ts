import type { On } from 'claude-code'
import { describe, expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { imageTokens, ownSizes, relabel } from '../hooks/register'

const PIC = 'iVBORw0KGgo' + 'A'.repeat(200)

/** A fake browser: each call answers with a label and one picture. The shrinker answers `out`, or fails on null. */
function engine(on: On, out: string | null = 'IN 1600 1000\nOUT 800 500\nSMALL', label = 'Screenshot size: 1600x1000') {
  mock.clock(on)
  mock.store(on)
  mock.env(on, { OS: 'Windows_NT', USERPROFILE: 'C:/Users/x' })
  on('session.id', () => ({ value: 's1' }) as never)
  on('ui.toast', () => ({ value: undefined }) as never)
  on('ui.status', () => ({ value: undefined }) as never)
  on('ui.open', () => ({ value: undefined }) as never)
  on('fs.write', () => ({ value: undefined }) as never)
  on('fs.exists', () => ({ value: false }) as never)
  on('process.run', () => ({ value: out === null ? { code: 1, exitCode: 1, stdout: '', stderr: 'boom' } : { code: 0, exitCode: 0, stdout: out, stderr: '' } }) as never)
  on('tool.call', { tool: 'mcp__Claude_Browser__computer' }, () => ({ result: [{ type: 'text', text: label }, { type: 'image', data: PIC, mimeType: 'image/png' }] }) as never)
}
const shot = async ($: Engine, more: Record<string, unknown> = {}) =>
  JSON.stringify(await $.tool.call({ tool: 'mcp__Claude_Browser__computer', action: 'screenshot', ...more } as never))

describe('screenshots', () => {
  test('a big screenshot comes back smaller, and its coordinate frame stays', async ($, on) => {
    engine(on)
    const got = await shot($)
    expect(got).toContain('SMALL')
    expect(got).not.toContain(PIC)
    expect(got).toContain('Screenshot size: 800x500 0.5-scale view; coordinate frame: 1600x1000')
  })

  test('a zoom, and a screenshot Claude sized itself, are left alone', async ($, on) => {
    engine(on)
    expect(await shot($, { action: 'zoom' })).toContain(PIC)
    expect(await shot($, { scale: 0.8 })).toContain(PIC)
  })

  test('a small picture is left alone', async ($, on) => {
    engine(on, 'IN 400 300\nSKIP', 'Screenshot size: 400x300')
    expect(await shot($)).toContain(PIC)
  })

  test('a shrink that fails hands back the original picture', async ($, on) => {
    engine(on, null)
    expect(await shot($)).toContain(PIC)
  })
})

describe('parts', () => {
  test('a picture costs its pixels over 750', () => {
    expect(imageTokens(1600, 1000)).toBeGreaterThan(imageTokens(800, 500) * 3)
  })

  test('a batch matches each scale to its own picture', () => {
    const why = ownSizes({ actions: [{ input: { action: 'screenshot' } }, { input: { action: 'zoom' } }] }, ['', ''], '', 512, () => {})
    expect(why[0]).toBeNull()
    expect(why[1]).toContain('zoom')
  })

  test('relabel keeps the frame of an already scaled line', () => {
    const texts = [{ type: 'text', text: 'Screenshot size: 800x505 0.5-scale view; coordinate frame: 1600x1010' }]
    expect(relabel(texts, 800, 505, 512, 323)).toBe(true)
    expect(texts[0]!.text).toContain('coordinate frame: 1600x1010')
  })
})
