import type { On } from 'claude-code'
import { describe, expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

const USAGE = { input_tokens: 20000, output_tokens: 400 }
const lines = (n: number) => Array.from({ length: n }, (_, i) => `line ${i + 1}: the quick brown fox jumps over the lazy dog again`).join('\n')
const BIG = lines(2000) // about 28,000 tokens
const FILE = 'C:/work/big.log'

/** A fake engine: Read and Bash return `text`, Haiku returns `notes` (null: no answer). Keeps what Haiku was asked. */
function engine(on: On, text = BIG, notes: string | null = 'NOTES: 2000 fox lines (L1-L2000).') {
  mock.clock(on)
  mock.store(on)
  mock.env(on, { OS: 'Windows_NT', USERPROFILE: 'C:/Users/x' })
  const asked: string[] = []
  on('session.id', () => ({ value: 's1' }) as never)
  on('session.messages', () => ({ value: [{ role: 'user', text: 'count the foxes' }] }) as never)
  on('fs.write', () => ({ value: undefined }) as never)
  on('fs.exists', () => ({ value: false }) as never)
  on('fs.stat', () => ({ value: { mtimeMs: 1, size: text.length, isFile: true, isDirectory: false } }) as never)
  on('fs.read', () => ({ value: text }) as never)
  on('process.run', () => ({ value: { code: 0, exitCode: 0, stdout: '', stderr: '' } }) as never)
  on('tool.check', () => ({ decision: 'allow' }) as never)
  on('ui.toast', () => ({ value: undefined }) as never)
  on('tool.call', { tool: 'Read' }, (_$, e) => {
    const all = text.split('\n')
    const from = e.offset ?? 1
    const part = all.slice(from - 1, from - 1 + (e.limit ?? all.length))
    return { result: { type: 'text', file: { filePath: e.file_path, content: part.join('\n'), numLines: part.length, startLine: from, totalLines: all.length } }, text: part.join('\n') } as never
  })
  on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: text, stderr: '', interrupted: false, isImage: false }, text }) as never)
  on('model.complete', (_$, e) => {
    asked.push(String((e as { prompt?: string }).prompt ?? ''))
    return { value: notes === null ? { isAnswered: false, reason: 'timeout' } : { isAnswered: true, text: notes, usage: USAGE } } as never
  })
  on('turn.step', async function* (_$, e) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  return asked
}
const PAGE = 'The `maxTurns` setting caps the turns of a run. '.repeat(1000) // about 12,000 tokens
const fetches = (on: On, page = PAGE) => on('tool.call', { tool: 'WebFetch' }, () => ({ result: { bytes: page.length, code: 200, codeText: 'OK', result: page, durationMs: 5, url: 'https://docs.example.com/a' } }) as never)
const fetchPage = async ($: Engine, more: Record<string, unknown> = {}) =>
  String(((await $.tool.call({ tool: 'WebFetch', url: 'https://docs.example.com/a', prompt: 'How do I cap the turns?', ...more } as never)) as unknown as { result: { result: string } }).result.result)
const stepAs = async ($: Engine, model: string, agentId: string) => {
  for await (const _ of $.turn.step({ turnId: 't1', index: 0, model, effort: 'low', messageCount: 1, agentId } as never)) {
    // drain
  }
}
const call = async ($: Engine, input: Record<string, unknown>) => JSON.stringify(await $.tool.call(input as never))

describe('what goes to Haiku', () => {
  test('a big file comes back as notes', async ($, on) => {
    const asked = engine(on)
    const got = await call($, { tool: 'Read', file_path: FILE })
    expect(asked.length).toBeGreaterThan(0)
    expect(got).toContain('NOTES: 2000 fox lines')
    expect(got).not.toContain('line 1500:')
  })

  test('a file under the limit is passed word for word', async ($, on) => {
    const asked = engine(on, lines(300))
    expect(await call($, { tool: 'Read', file_path: FILE })).toContain('line 250:')
    expect(asked).toHaveLength(0)
  })

  test('a short range of a big file is exact text, so an edit still works', async ($, on) => {
    const asked = engine(on)
    expect(await call($, { tool: 'Read', file_path: FILE, offset: 100, limit: 20 })).toContain('line 110:')
    expect(asked).toHaveLength(0)
  })

  test('instruction files are never shortened', async ($, on) => {
    const asked = engine(on)
    expect(await call($, { tool: 'Read', file_path: 'C:/work/CLAUDE.md' })).toContain('line 1500:')
    expect(asked).toHaveLength(0)
  })

  test('a reader already on Haiku gets the file itself', async ($, on) => {
    const asked = engine(on)
    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-haiku-5-5', effort: 'low', messageCount: 1, agentId: 'a1' } as never)) {
      // drain
    }
    expect(await call($, { tool: 'Read', file_path: FILE, agentId: 'a1' })).toContain('line 1500:')
    expect(asked).toHaveLength(0)
  })

  test('no answer from Haiku: the file itself, never nothing', async ($, on) => {
    engine(on, BIG, null)
    expect(await call($, { tool: 'Read', file_path: FILE })).toContain('line 1500:')
  })

  test('a command that prints a big file comes back as notes', async ($, on) => {
    engine(on)
    const got = await call($, { tool: 'Bash', command: `cat ${FILE}` })
    expect(got).toContain('NOTES: 2000 fox lines')
    expect(got).not.toContain('line 1500:')
  })
})

describe('web pages', () => {
  test('a big page becomes notes for what it was fetched for, with the full page saved; fetched again it comes whole', async ($, on) => {
    const asked = engine(on, BIG, 'Use `maxTurns`.')
    fetches(on)
    const got = await fetchPage($)
    expect(got).toContain('Use `maxTurns`.')
    expect(got).toContain('The full page is saved at')
    expect(got.length).toBeLessThan(PAGE.length / 10)
    expect(asked[0]).toContain('How do I cap the turns?')
    expect(await fetchPage($)).toBe(PAGE)
    expect(asked).toHaveLength(1)
  })

  test('a helper on Sonnet gets notes, one on Haiku the page', async ($, on) => {
    const asked = engine(on, BIG, 'Use `maxTurns`.')
    fetches(on)
    await stepAs($, 'claude-sonnet-5-5', 'a1')
    expect(await fetchPage($, { agentId: 'a1' })).toContain('Use `maxTurns`.')
    await stepAs($, 'claude-haiku-5-5', 'a2')
    expect(await fetchPage($, { agentId: 'a2' })).toBe(PAGE)
    expect(asked).toHaveLength(1)
  })

  test('a part asked for by offset is left alone', async ($, on) => {
    const asked = engine(on)
    fetches(on)
    expect(await fetchPage($, { offset: 9000 })).toBe(PAGE)
    expect(asked).toHaveLength(0)
  })

  test('a small page is left alone', async ($, on) => {
    const asked = engine(on)
    fetches(on, 'short page')
    expect(await fetchPage($)).toBe('short page')
    expect(asked).toHaveLength(0)
  })

  test('no answer from Haiku: the page itself', async ($, on) => {
    engine(on, BIG, null)
    fetches(on)
    expect(await fetchPage($)).toBe(PAGE)
  })
})
