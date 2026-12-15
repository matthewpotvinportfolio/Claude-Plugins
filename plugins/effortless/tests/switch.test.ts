import { describe, expect, mock, test } from 'claude-code/testing'

describe('the /mods switch', () => {
  test('off: /effortless says so and does nothing else', async ($, on) => {
    mock.clock(on)
    mock.store(on)
    mock.env(on, { USERPROFILE: 'C:/u' })
    let off = true
    on('fs.exists', () => ({ value: true }) as never)
    on('fs.read', () => ({ value: JSON.stringify(off ? { 'effortless': false } : {}) }) as never)
    on('prompt.submit', (_$, e) => ({ text: e.text }))
    const say = () => $.prompt.submit({ text: '/x', wait: false, origin: { kind: 'composer' } } as never)
    const run = async () => String((await $.command.run({ command: 'effortless', args: 'keepwarm' })).text)
    await say()
    expect(await run()).toContain('switched off')
  })
})
