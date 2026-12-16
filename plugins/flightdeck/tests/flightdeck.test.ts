import type { On, RenderElement } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Plugin, TestBody } from 'claude-code/testing'

import {
  DEFAULT_ARCHITECT,
  DEFAULT_GATE,
  DEFAULT_TURN,
  DEFAULT_USAGE,
  COMPACT_TRIES,
  addCard,
  cardsFit,
  cellWidth,
  piecesThatFit,
  afterCompactRead,
  claimCompactRead,
  faultKey,
  forgetCompactRead,
  knowsMono,
  resumeCard,
  afterCall,
  applyStep,
  compactWindowOf,
  consultTimeline,
  contextFill,
  describeInput,
  endConsult,
  fitLegend,
  fmtResetIn,
  fmtSpeed,
  gateSummary,
  cardRow,
  treeSegments,
  titleCase,
  limitLabel,
  limitOf,
  logRows,
  marksIn,
  momentOf,
  normalizeCard,
  normalizeGate,
  normalizeLog,
  titleLines,
  parseConfig,
  prettyModel,
  promptLine,
  engineText,
  nestedOf,
  handbackOf,
  adviceLine,
  receiptOf,
  recordCheck,
  redact,
  settleCheck,
  shorten,
  stripControl,
  trimRecent,
  startConsult,
  stepSpeed,
} from '../hooks/core'
import { CHAT_PREFIX, taskOf } from '../hooks/chats'
import { netUsd, ownerOf, parseSavings, savedText } from '../hooks/savings'
import type { Check } from '../types'

// ---------------------------------------------------------------- pure behaviour

test('redaction masks credentials before anything is stored', () => {
  expect(redact('curl -H "Authorization: Bearer abc.def.ghi123" x')).not.toContain('abc.def')
  expect(redact('export OPENAI_API_KEY=sk-proj-1234567890abcdef')).not.toContain('1234567890')
  expect(redact('gh auth --token ghp_abcdefghijklmnop')).not.toContain('abcdefghijklmnop')
  expect(redact('psql postgres://bob:hunter2@db/x')).not.toContain('hunter2')
  expect(redact('password=hunter2 ls')).not.toContain('hunter2')
  expect(redact('ls -la src/')).toBe('ls -la src/')
  expect(describeInput('Read', { file_path: 'C:\\Users\\me\\proj\\src\\main.ts' })).toBe('Read → src/main.ts')
})

// From #35, thanks @ai94iq.
test('redaction masks quoted values, JSON keys, PEM keys and more token shapes', () => {
  expect(redact('login --password "two words" next')).toBe('login --password ••• next')
  expect(redact("login --token 'a b' next")).not.toContain(' b')
  expect(redact(`curl -d '{"password":"hunter2"}' x`)).not.toContain('hunter2')
  expect(redact(`{"api_key": "abc123def456ghi", "n": 1}`)).toBe(`{"api_key": •••, "n": 1}`)
  expect(redact(`{'token':'s3cr3tvalue'}`)).not.toContain('s3cr3tvalue')
  // An unquoted value is masked up to the next space, commas and braces with it.
  expect(redact('password=ab,cd next')).toBe('password=••• next')
  expect(redact('secret: p,ss}w0rd')).toBe('secret: •••')
  expect(redact('echo "-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEAsecret\n-----END RSA PRIVATE KEY-----" > k')).toBe('echo "•••" > k')
  expect(redact('-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXk cut off here')).toBe('•••')
  expect(redact('id AKIAIOSFODNN7EXAMPLE x')).toBe('id ••• x')
  expect(redact('id ASIAIOSFODNN7EXAMPLE x')).not.toContain('IOSFODNN7')
  expect(redact('url?k=AIzaSyA1234567890abcdefghijklmnopqrstuv')).not.toContain('1234567890')
  expect(redact('t eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl x')).toBe('t ••• x')
  expect(redact('gh ghu_abcdefghijklmnop ghr_abcdefghijklmnop')).toBe('gh ••• •••')
  expect(redact('gh github_pat_11ABCDEFG0123456789_abcdefXYZ')).not.toContain('0123456789')
  expect(redact('slack xoxb-1234-5678-abcdEFGH')).not.toContain('abcdEFGH')
  expect(redact('jira ATATT3xFfGF0abcdefghijklmnop12345=AB12CD34')).not.toContain('abcdefghij')
  // A URL's password, whatever the scheme; a URL with no password in it is left alone.
  expect(redact('git clone https://bob:p:a$s@host/r.git')).toBe('git clone https://bob:•••@host/r.git')
  expect(redact('s3://reader:wJalrXUtnFEMI/K7MDENG/bPxRfiCY@bucket/x')).toBe('s3://reader:•••@bucket/x')
  expect(redact('two https://u:p1@a and ftp://v:p2@b')).toBe('two https://u:•••@a and ftp://v:•••@b')
  const plain = 'see https://example.com/a:b@c and git+ssh://git@host:repo'
  expect(redact(plain)).toBe(plain)
})

// Each of these took seconds once, from a pattern that started at every `.`, `-` or `://` of a run and scanned
// to its end: the URL pattern on main, and the first forms of the JWT and URL patterns in #35.
test('redaction stays fast on long runs that would make a pattern quadratic', () => {
  for (const s of ['a.'.repeat(200_000), 'eyJ-'.repeat(100_000), 'a://a:'.repeat(70_000), `x://u:${'p/'.repeat(200_000)}`, 'password="'.repeat(40_000), 'sk-'.repeat(130_000)]) {
    const t0 = Date.now()
    redact(s)
    expect(Date.now() - t0).toBeLessThan(500)
  }
})

test('text drawn from tools and agents loses its control bytes, and advice its credentials', () => {
  expect(shorten('a\u001b[2Jb\u009bc\u0007d', 20)).toBe('a[2Jbcd')
  expect(shorten('one\ttwo\r\nthree', 20)).toBe('one two three')
  expect(stripControl('x\u001b]0;title\u0007y\nz')).toBe('x]0;titley\nz')
  expect(stripControl('a\r\nb\rc\u000bd\u000ce\tf')).toBe('a\nb\nc d e\tf')
  expect(adviceLine('Use password=hunter2 for the db')).toBe('Use password=••• for the db')
})

const check = (id: string, verdict: Check['verdict'], bucket: Check['bucket'] = 'shell'): Check => ({
  id,
  tool: 'Bash',
  bucket,
  verdict,
  inSubagent: false,
  detail: 'Bash → ls',
  at: 1,
})

test('an ask is settled by the call that follows: cleared if it ran, deny if refused', () => {
  let g = recordCheck(DEFAULT_GATE, check('a', 'ask'))
  g = recordCheck(g, check('b', 'ask'))
  g = recordCheck(g, check('c', 'rule', 'file'))
  g = settleCheck(g, 'a', true)
  g = settleCheck(g, 'b', false)
  g = settleCheck(g, 'zzz', true) // not an ask: unchanged
  const s = gateSummary(g)
  expect([s.rule, s.ask, s.cleared, s.deny, s.total]).toEqual([1, 0, 1, 1, 3])
  expect(g.recent.map(c => c.verdict)).toEqual(['cleared', 'deny', 'rule'])
})

test('the gate tallies a mixed run of verdicts per family', () => {
  let g = DEFAULT_GATE
  g = recordCheck(g, check('r1', 'rule', 'file'))
  g = recordCheck(g, check('a1', 'ask', 'shell'))
  g = recordCheck(g, check('a2', 'ask', 'shell'))
  g = recordCheck(g, check('d1', 'deny', 'other'))
  g = settleCheck(g, 'a1', true)
  g = settleCheck(g, 'a2', false)
  expect(g.totals.file).toEqual({ rule: 1, ask: 0, cleared: 0, deny: 0 })
  expect(g.totals.shell).toEqual({ rule: 0, ask: 0, cleared: 1, deny: 1 })
  expect(g.totals.other.deny).toBe(1)
  expect(gateSummary(g)).toEqual({ rule: 1, ask: 0, cleared: 1, deny: 2, total: 4 })
  expect(gateSummary(DEFAULT_GATE).total).toBe(0)
})

test('a v1-shaped gate reads as empty, then records normally', () => {
  const g = normalizeGate({ file: { allow: 3, ask: 1, deny: 0, cleared: 2 }, shell: null })
  expect(gateSummary(g).total).toBe(0)
  const next = recordCheck(g, check('n1', 'rule', 'file'))
  expect(next.totals.file.rule).toBe(1)
  expect(next.recent.length).toBe(1)
})

test('a pending ask is never trimmed out before it settles', () => {
  let g = recordCheck(DEFAULT_GATE, check('old-ask', 'ask'))
  for (let i = 0; i < 120; i += 1) g = recordCheck(g, check(`r${i}`, 'rule', 'file'))
  expect(g.recent.length).toBe(80)
  expect(g.recent.some(c => c.id === 'old-ask')).toBe(true)
  g = settleCheck(g, 'old-ask', true)
  expect(gateSummary(g).ask).toBe(0)
  expect(trimRecent([check('a', 'rule'), check('b', 'rule')], 5).length).toBe(2)
})

test('edits count from every loop; errors only from the main loop', () => {
  const t = { ...DEFAULT_TURN, errorStreak: 1 }
  expect(afterCall(t, { inSubagent: true, hasFailed: false, isEdit: true }).edits).toBe(1)
  expect(afterCall(t, { inSubagent: true, hasFailed: true, isEdit: false }).errorStreak).toBe(1)
  expect(afterCall(t, { inSubagent: false, hasFailed: true, isEdit: false })).toEqual({ ...t, errorStreak: 2, errors: 1 })
  expect(momentOf(afterCall(DEFAULT_TURN, { inSubagent: true, hasFailed: false, isEdit: true }))).toBe('before done')
  expect(momentOf({ edits: 0, errorStreak: 2 })).toBe('error repeats')
})

test("a card's context is its latest step's whole input; output adds up", () => {
  let c = normalizeCard({ id: 'x' })
  c = applyStep(c, { model: 'claude-sonnet-5-5', usage: { input_tokens: 10, cache_read_input_tokens: 30_000, cache_creation_input_tokens: 2_000, output_tokens: 500 }, stopReason: 'tool_use' })
  c = applyStep(c, { model: 'claude-sonnet-5-5', usage: { input_tokens: 5, cache_read_input_tokens: 40_000, output_tokens: 700 }, stopReason: 'max_tokens' })
  expect([c.ctx, c.out, c.steps, c.lastStop, c.model]).toEqual([40_005, 1200, 2, 'max_tokens', 'claude-sonnet-5-5'])
})

test('a resumed agent runs again on its own card instead of adding a second', () => {
  const a = { ...normalizeCard({ id: 'a', description: 'first', spawnedAt: 5, model: 'claude-sonnet-5-5' }), status: 'done' as const, endedAt: 100, steps: 4, out: 900 }
  const b = normalizeCard({ id: 'b' })
  const cards = addCard(addCard(addCard([], a), b), { ...normalizeCard({ id: 'a', description: 'again', spawnedAt: 200 }) })
  expect(cards.map(c => `${c.id}:${c.description}`)).toEqual(['a:again', 'b:'])
  expect(cards[0] && [cards[0].status, cards[0].endedAt, cards[0].steps, cards[0].out, cards[0].spawnedAt]).toEqual(['running', null, 4, 900, 5])
  expect([resumeCard(a).status, resumeCard(a).endedAt]).toEqual(['running', null])
  // Spawned again on another model, the card names it; a spawn that names none keeps the card's.
  expect(addCard([a], normalizeCard({ id: 'a', model: 'claude-opus-5-5' }))[0]?.model).toBe('claude-opus-5-5')
  expect(addCard([a], normalizeCard({ id: 'a' }))[0]?.model).toBe('claude-sonnet-5-5')
})

test('consults open, close by id, and draw on a shared timeline', () => {
  let a = startConsult(DEFAULT_ARCHITECT, { id: 's1', at: 0, moment: 'before a plan', via: 'advisor tool' })
  a = startConsult(a, { id: 's1', at: 5, moment: 'before a plan', via: 'again' }) // same id: ignored
  a = endConsult(a, 10, null, 's1')
  a = startConsult(a, { id: 's2', at: 90, moment: 'before done', via: 'advisor tool' })
  expect(a.consults.length).toBe(2)
  expect(a.consults[0]?.endAt).toBe(10)
  const tl = consultTimeline(a, 100, 11)
  expect(tl.length).toBe(11)
  expect(tl.startsWith('◆━')).toBe(true)
  expect(tl.split('◆').length - 1).toBe(2)
})

test('config is read leniently: bad values fall back to defaults', () => {
  const d = parseConfig({})
  expect([d.maxCards, d.paneColumns, d.layout, d.motion, d.moments, d.panels.length]).toEqual([6, 66, 'auto', true, true, 7])
  expect(d.architect.test('fable-advisor:fable-advisor')).toBe(true)
  const c = parseConfig({ architectPattern: '([', maxCards: 99, layout: 'diagonal', panels: 'log, gate ,nope,gate', motion: 'off' })
  expect(c.architect.test('advisor')).toBe(true) // invalid regex → default
  expect([c.maxCards, c.layout, c.motion]).toEqual([6, 'auto', false])
  expect([46.4, 12, Number.NaN, '90'].map(n => parseConfig({ paneColumns: n }).paneColumns)).toEqual([46, 40, 66, 66])
  expect(c.panels).toEqual(['log', 'gate'])
})

test('state saved under an older shape still reads', () => {
  expect(normalizeLog([{ at: '08:00:00', who: 'jev', text: 'x' }])[0]).toEqual({ at: 0, who: 'jev', text: 'x', agentId: null, kind: 'info' })
  const g = normalizeGate({ file: { allow: 1 } }) // v1 gate shape
  expect(g.recent).toEqual([])
  expect(g.totals.shell.rule).toBe(0)
  expect(normalizeCard({ id: 'a', status: 'done' }).tools).toEqual([])
})

test('layout math: tree junctions land on card centres, the log gets 4-8 rows, the legend never wraps', () => {
  const row = cardRow(101, 3)
  expect(row).toEqual([
    { left: 0, width: 33, center: 16 },
    { left: 34, width: 33, center: 50 },
    { left: 68, width: 33, center: 84 },
  ])
  // Each segment is a run of cells and then its glyph: the glyphs' columns are the centres.
  const glyphsAt = (segs: ReturnType<typeof treeSegments>) => {
    let col = 0
    const out: [number, string][] = []
    for (const s of segs) {
      col += s.width
      if (s.glyph) out.push([col, s.glyph]), (col += 1)
    }
    return { out, col }
  }
  const fan = glyphsAt(treeSegments(101, 29, row.map(r => r.center)))
  expect(fan.out).toEqual([[16, '┌'], [29, '┴'], [50, '┬'], [84, '┐']])
  expect(fan.col).toBe(101)
  expect(glyphsAt(treeSegments(40, 20, [20])).out).toEqual([[20, '│']])
  expect(glyphsAt(treeSegments(40, 20, [0])).out).toEqual([[0, '┌'], [20, '┘']])
  expect(glyphsAt(treeSegments(40, 20, [])).col).toBe(40)
  expect(titleCase('waiting on you')).toBe('Waiting on You')
  expect(titleCase('in subagents')).toBe('In Subagents')
  expect([logRows(10, 40), logRows(50, 40), logRows(200, 40)]).toEqual([4, 7, 8])
  expect(fitLegend([{ label: 'main' }, { label: 'agents' }, { label: 'architect' }], 20).map(x => x.label)).toEqual(['main', 'agents'])
  expect([marksIn(64, true), marksIn(64, false), marksIn(6, false)]).toEqual([64, 42, 4])
  expect(limitLabel('five_hour')).toBe('5h')
  expect(prettyModel('claude-opus-5-5[1m]')).toBe('Opus 5.5 1M')
  expect(prettyModel('us.anthropic.claude-sonnet-4-5-20250929-v1:0')).toBe('Sonnet 4.5')
  expect(prettyModel('claude-3-5-haiku-20241022')).toBe('Haiku 3.5')
  expect(prettyModel('claude-opus-4-20250514')).toBe('Opus 4')
  expect(prettyModel('claude-3-opus-20240229')).toBe('Opus 3')
  expect(prettyModel('z-ai/glm-5.3-flash-with-a-long-name')).toBe('z-ai/glm-5.3-flash-wi…')
  expect(prettyModel('')).toBe('—')
  expect(promptLine('fix the parser')).toEqual({ who: 'you', text: 'fix the parser' })
  const hb = '<agent-message from="a1940a83d593229d5">\n[Subagent hand-back] The text below is the final report. The report follows:\n  Add gate tests: redaction edge cases.\n  - more\n</agent-message>'
  expect(handbackOf(hb)).toEqual({ from: 'a1940a83d593229d5', body: 'Add gate tests: redaction edge cases.' })
  expect(handbackOf('<agent-message from="x">\nPlain report line\n</agent-message>')).toEqual({ from: 'x', body: 'Plain report line' })
  expect(handbackOf('fix the parser')).toBe(null)
  expect(adviceLine('## Ship it after one more gate test.\n- details')).toBe('Ship it after one more gate test.')
  expect(adviceLine('[Subagent hand-back] header\n\n**Fix card overflow first**')).toBe('Fix card overflow first')
  expect(adviceLine('')).toBe('')
  expect(promptLine('<agent-message from="a1492260715f3be7b"> [Subagent hand-back]')).toEqual({ who: 'engine', text: 'agent message from a1492260' }) // stored as before
  expect(engineText('agent message from a1492260')).toBe('Agent Message from a1492260') // drawn in Title Case, the id as stored
  expect(promptLine('fix the loader please').text).toBe('fix the loader please') // what the user typed is never title-cased
  // A parent loop or a missing parent leaves the agent a card of its own; what hangs off a loop is nested.
  const nc = (id: string, parent: string | null) => ({ id, parent })
  expect([...nestedOf([nc('x1', 'x2'), nc('x2', 'x1'), nc('x3', 'x3'), nc('x4', 'ghost'), nc('x5', 'x1'), nc('x6', null), nc('x7', 'x6')])].sort()).toEqual(['x5', 'x7'])
  expect(receiptOf({ ...DEFAULT_TURN, costAtStart: 5 }, { durationMs: 1, agentsSince: 0, costNow: 5, reason: 'answer' }).costDelta).toBe(null)
  expect(titleLines('Write tinyqueue test suite', 13, 16)).toEqual(['Write', 'tinyqueue test…'])
  expect(titleLines('Short', 13, 16)).toEqual(['Short', ''])
  expect(receiptOf({ ...DEFAULT_TURN, costAtStart: 1, edits: 2 }, { durationMs: 1000, agentsSince: 3, costNow: 1.5, reason: 'answer' }).costDelta).toBe(0.5)
})

test('a request\'s speed is its time to the first piece of response, and no output rate', () => {
  expect(stepSpeed(1000, 1800)).toEqual({ ttftMs: 800 })
  expect(stepSpeed(1000, null)).toBe(null) // no response arrived
  expect(fmtSpeed({ ttftMs: 1250 })).toBe('First Token 1.3s')
  // State saved by 0.5.0 still carries a rate: it is not drawn.
  expect(fmtSpeed({ ttftMs: 800, tokPerS: 9844 } as { ttftMs: number })).toBe('First Token 0.8s')
})

test('a window keeps its reset time, drawn as the time left', () => {
  expect(limitOf({ kind: 'five_hour', percentUsed: 19, resetsAt: '1970-01-01T03:10:00.000Z' })).toEqual({ kind: 'five_hour', pct: 19, resetsAt: 11_400_000 })
  expect(limitOf({ kind: 'seven_day', percentUsed: 3 }).resetsAt).toBe(null)
  expect(limitOf({ kind: 'spend_limit', percentUsed: 1, resetsAt: 'soon' }).resetsAt).toBe(null)
  expect([fmtResetIn(11_400_000, 0), fmtResetIn(25 * 60_000 + 5_000, 0), fmtResetIn(4 * 86_400_000 + 2 * 3_600_000, 0)]).toEqual(['3h10m', '25m', '4d2h'])
  expect([fmtResetIn(null, 0), fmtResetIn(undefined, 0), fmtResetIn(5, 10)]).toEqual(['', '', ''])
})

// ---------------------------------------------------------------- drawing

const engine = (on: On) => {
  const clock = mock.clock(on)
  on('ui.status', () => ({ value: undefined }))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  return clock
}

const pane = (bodyColumns: number) => ({
  plugin: 'flightdeck',
  component: 'Pane' as const,
  requestId: 'flightdeck',
  props: {
    title: 'Flightdeck',
    isFocused: true,
    bodyColumns,
    placement: 'dock' as const,
    scroll: { offset: 0, bodyRows: 70 },
    view: {},
  },
})

let spawnN = 0
const spawn = (subagentType: string, description: string) => ({
  prompt: description,
  description,
  subagentType,
  tool_use_id: `tu${++spawnN}`,
  provider: { plugin: 'engine', tier: 'core' as const },
  parentModel: 'claude-opus-5-5',
  background: true,
  fork: false,
})

test('a fresh session draws on every surface and width, empty panels hidden', async ($, on) => {
  engine(on)
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    for (const cols of [40, 60, 86, 120]) {
      const ui = await $.ui.mount({ ...pane(cols), surface })
      expect(await ui.find({ text: /· Main$/ })).toBeDefined()
      expect(await ui.find({ text: /Session Log/ })).toBeDefined()
      expect(await ui.find({ text: /Agents ·/ })).toBeUndefined() // no subagents: no agents panel
      expect(await ui.find({ text: /Permissions/ })).toBeUndefined() // no checks yet: no gate panel
      await ui.unmount()
    }
  }
})

test('inline above the prompt, the pane is a summary of at most 8 rows', async ($, on) => {
  engine(on)
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: `m${++n}` }))
  on('tool.check', () => ({ decision: 'allow' }))
  await $.turn.start({ text: 'go', turnId: 'M1' })
  for (const d of ['one', 'two', 'three', 'four', 'five']) await $.agent.spawn(spawn('general-purpose', `task ${d}`))
  await $.tool.check({ tool: 'Read', input: { file_path: '/a' }, tool_use_id: 'm-k1' })
  for (const surface of ['terminal', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...pane(80), props: { ...pane(80).props, placement: 'inline' as const }, surface })
    const root = (await ui.drawn()) as { children?: unknown[] }
    expect((root.children ?? []).filter(Boolean).length <= 8).toBe(true)
    expect(await ui.find({ text: /\+2 More Agents/ })).toBeDefined()
    expect(await ui.find({ text: /1 Allowed/ })).toBeDefined()
    expect(await ui.find({ text: /Session Log/ })).toBeUndefined()
    await ui.unmount()
  }
})

test('/clear starts the pane fresh', async ($, on) => {
  engine(on)
  on('session.end', (_$, e) => ({ sessionId: e.sessionId }))
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'c1' }))
  await $.turn.start({ text: 'go', turnId: 'C1' })
  await $.agent.spawn(spawn('Explore', 'look around'))
  await $.session.end({ reason: 'clear', sessionId: 's' } as never)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /look around/ })).toBeUndefined()
  await ui.unmount()
})

test('colours come from the theme by default, raw hex only when asked', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  const title = await ui.find({ text: /· Main$/ })
  expect(title?.props.color).toBe('claude')
  await ui.unmount()
})

test('pastel keeps the fixed dark-terminal colours', { options: { palette: 'pastel' } }, async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect((await ui.find({ text: /· Main$/ }))?.props.color).toBe('#7dd3fc')
  await ui.unmount()
})

test('subagents become cards, a row each at one per row, then a one-line list past three rows; a card expands on its hotkey', { options: { maxCards: 1 } }, async ($, on) => {
  engine(on)
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: `ag${++n}` }))
  await $.turn.start({ text: 'fan out', turnId: 'T1' })
  await $.agent.spawn(spawn('general-purpose', 'Write the parser tests'))
  await $.agent.spawn(spawn('Explore', 'Map the call sites'))

  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /Write the parser/ })).toBeDefined()
  expect(await ui.find({ text: /Sonnet 5\.5/ })).toBeDefined() // differs from main: shown
  expect(await ui.find({ text: /^General-purpose · Sonnet 5\.5$/ })).toBeDefined()
  expect(await ui.find({ text: /^├─$/ })).toBeUndefined() // cards, not the list
  await ui.press({ key: 'card-ag1' })
  expect(await ui.find({ text: /^Write the parser tests$/ })).toBeDefined() // the expanded panel, full title
  await ui.unmount()

  await $.agent.spawn(spawn('general-purpose', 'Implement the parser'))
  await $.agent.spawn(spawn('general-purpose', 'Review the parser'))
  for (const surface of ['terminal', 'desktop'] as const) {
    const listUi = await $.ui.mount({ ...pane(64), surface })
    expect(await listUi.find({ text: /4 Total/ })).toBeDefined()
    expect((await listUi.findAll({ text: /^├─$/ })).length).toBeGreaterThanOrEqual(3) // one row per agent
    expect(await listUi.find({ text: /^└─$/ })).toBeDefined()
    for (const id of ['ag1', 'ag2', 'ag3', 'ag4']) expect(await listUi.find({ key: `card-${id}` })).toBeDefined()
    expect(await listUi.find({ text: /^General-purpose · Sonnet 5\.5$/ })).toBeUndefined() // no card titles
    expect(await listUi.find({ text: /━/ })).toBeUndefined() // no swimlanes
    expect(await listUi.find({ type: 'Svg' })).toBeUndefined() // and no SVG bars
    await listUi.press({ key: 'card-ag3' })
    expect(await listUi.find({ text: /^Implement the parser$/ })).toBeDefined() // a list row still expands
    await listUi.unmount()
  }
})

test('cards fit 15 columns and a gap each, between one and the limit per row', () => {
  expect([cardsFit(24, 6), cardsFit(31, 6), cardsFit(41, 6), cardsFit(64, 6), cardsFit(64, 3), cardsFit(120, 6)]).toEqual([1, 2, 2, 4, 3, 6])
})

// #32: the receipt sat flush against the agents, or against an expanded card, with no connector between.
test('the agents panel draws its tree down from the lead, and the panel below always gets a connector', { options: { maxCards: 1 } }, async ($, on) => {
  engine(on)
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: `gp${++n}` }))
  await $.turn.start({ text: 'fan out', turnId: 'GP1' }) // a turn running: the receipt shows below the agents
  await $.agent.spawn(spawn('general-purpose', 'Write the parser tests'))
  await $.agent.spawn(spawn('Explore', 'Map the call sites'))

  const cardsUi = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await cardsUi.find({ key: 'tree-agents' })).toBeDefined()
  expect(await cardsUi.find({ key: 'merge' })).toBeUndefined() // no merge rail any more
  expect(await cardsUi.find({ key: 'link-receipt' })).toBeDefined()
  await cardsUi.press({ key: 'card-gp1' })
  expect(await cardsUi.find({ text: /^Write the parser tests$/ })).toBeDefined() // expanded below the cards
  expect(await cardsUi.find({ key: 'link-receipt' })).toBeDefined()
  await cardsUi.unmount()

  await $.agent.spawn(spawn('general-purpose', 'Implement the parser'))
  await $.agent.spawn(spawn('general-purpose', 'Review the parser'))
  for (const cols of [40, 64, 120]) {
    const listUi = await $.ui.mount({ ...pane(cols), surface: 'terminal' })
    expect(await listUi.find({ key: 'tree-agents' })).toBeDefined()
    expect(await listUi.find({ text: /^└─$/ })).toBeDefined() // the list
    expect(await listUi.find({ key: 'link-receipt' })).toBeDefined()
    await listUi.unmount()
  }
})
test('the server-side advisor is read from assistant rows: consulting, then on call', async ($, on) => {
  engine(on)
  await $.turn.start({ text: 'plan it', turnId: 'T2' })
  const row = (content: unknown[]) =>
    $.session
      .append({
        message: { type: 'assistant', role: 'assistant', content: content as never },
        door: 'response',
        origin: { kind: 'model', model: 'claude-opus-5-5' } as never,
        uuid: `u${++spawnN}`,
      })
      .catch(() => undefined) // the test has no transcript to store rows in
  await row([{ type: 'server_tool_use', id: 'srv1', name: 'advisor', input: {} }])
  const mid = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await mid.find({ text: /ARCHITECT · Advising/ })).toBeDefined()
  expect(await mid.find({ text: /◆ Before a Plan/ })).toBeDefined()
  await mid.unmount()

  await row([{ type: 'advisor_tool_result', tool_use_id: 'srv1', content: { type: 'advisor_redacted_result' } }])
  const after = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await after.find({ text: /ARCHITECT · On Call/ })).toBeDefined()
  expect(await after.find({ text: /^1$/ })).toBeDefined()
  await after.unmount()
})

// The built-in guard passes user plugins over on the attachment, hook-context and compaction doors,
// so the hook subscribes to the response door alone, which is where the assistant's rows come in.
test('the server-side advisor is read only from rows that come in by the response door', async ($, on) => {
  engine(on)
  await $.turn.start({ text: 'plan it', turnId: 'T5' })
  const row = (door: 'response' | 'hook-context', id: string) =>
    $.session
      .append({
        message: { type: 'assistant', role: 'assistant', content: [{ type: 'server_tool_use', id, name: 'advisor', input: {} }] as never },
        door,
        origin: { kind: 'model', model: 'claude-opus-5-5' } as never,
        uuid: `u${++spawnN}`,
      })
      .catch(() => undefined) // the test has no transcript to store rows in
  await row('hook-context', 'srvH')
  const before = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await before.find({ text: /ARCHITECT · Advising/ })).toBeUndefined()
  await before.unmount()

  await row('response', 'srvR')
  const after = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await after.find({ text: /ARCHITECT · Advising/ })).toBeDefined()
  await after.unmount()
})

test('the gate strip fills from checks and a row opens its redacted drill-down', async ($, on) => {
  engine(on)
  on('tool.check', (_$, e) => ({ decision: e.tool === 'Read' ? 'allow' : 'ask' }))
  await $.tool.check({ tool: 'Read', input: { file_path: '/a/b.ts' }, tool_use_id: 'k1' })
  await $.tool.check({ tool: 'Bash', input: { command: 'curl -H "Authorization: Bearer abcdefgh12345" api' }, tool_use_id: 'k2' })
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /2 Checks/ })).toBeDefined()
  expect(await ui.find({ text: /1 Pending/ })).toBeDefined()
  await ui.press({ key: 'gate-shell' })
  expect(await ui.find({ text: /Authorization: Bearer •••/ })).toBeDefined()
  expect(await ui.find({ text: /abcdefgh12345/ })).toBeUndefined()
  await ui.unmount()
})

test('config changes labels, hides panels and turns the moments off', { options: { architectLabel: 'REVIEWER', panels: 'main,architect,agents,log', moments: false } }, async ($, on) => {
  engine(on)
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-fable-5-1', agentId: `r${++n}` }))
  await $.turn.start({ text: 'review it', turnId: 'T3' })
  await $.agent.spawn(spawn('fable-advisor:fable-advisor', 'final review'))
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /REVIEWER · Advising/ })).toBeDefined()
  expect(await ui.find({ text: /Permissions/ })).toBeUndefined()
  expect(await ui.find({ text: /Before a Plan/ })).toBeUndefined()
  await ui.unmount()
})

test('a consult whose start and result share one row closes, and its review flag with it', async ($, on) => {
  engine(on)
  on('tool.call', () => ({ result: {}, text: 'ok' }))
  await $.turn.start({ text: 'go', turnId: 'T4' })
  // An edit first, so the consult is inferred as "before done" and sets the review flag.
  await $.tool.call({ tool: 'Edit', file_path: '/x.ts', old_string: 'a', new_string: 'b' } as never)
  await $.session
    .append({
      message: {
        type: 'assistant',
        role: 'assistant',
        content: [
          { type: 'server_tool_use', id: 'srv9', name: 'advisor', input: {} },
          { type: 'advisor_tool_result', tool_use_id: 'srv9', content: { type: 'advisor_redacted_result' } },
        ] as never,
      },
      door: 'response',
      origin: { kind: 'model', model: 'claude-opus-5-5' } as never,
      uuid: 'one-row',
    })
    .catch(() => undefined)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /ARCHITECT · On Call/ })).toBeDefined()
  expect(await ui.find({ text: /◆ Before Done/ })).toBeDefined()
  expect(await ui.find({ text: /Reviewing Before Done/ })).toBeUndefined()
  await ui.unmount()
})

test('with no architect anywhere, the panel, legend entry and status field stay hidden', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /ARCHITECT/ })).toBeUndefined()
  expect(await ui.find({ text: /^ Architect$/ })).toBeUndefined()
  await ui.unmount()
})

test('cards wrap to new rows, and more than three rows of them fall back to a one-line list', async ($, on) => {
  engine(on)
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-opus-5-5', agentId: `w${++n}` }))
  await $.turn.start({ text: 'go', turnId: 'W1' })
  for (const d of ['alpha', 'beta', 'delta', 'epsilon', 'zeta', 'eta', 'gamma']) await $.agent.spawn(spawn('Explore', `task ${d}`))
  const narrow = await $.ui.mount({ ...pane(40), surface: 'terminal' })
  expect(await narrow.find({ text: /^└─$/ })).toBeDefined() // the one-line list
  expect(await narrow.find({ text: /task gamma/ })).toBeDefined()
  expect(await narrow.find({ text: /━/ })).toBeUndefined() // never swimlanes
  await narrow.unmount()
  const wide = await $.ui.mount({ ...pane(70), surface: 'terminal' })
  expect(await wide.find({ text: /^└─$/ })).toBeUndefined() // four to a row in 70: two rows of cards
  expect(await wide.find({ key: 'card-w7' })).toBeDefined()
  expect(await wide.find({ text: /task gamma/ })).toBeDefined()
  await wide.unmount()
})

test("a background architect's advice is read from its hand-back", async ($, on) => {
  engine(on)
  on('agent.spawn', () => ({ model: 'claude-fable-5-1', agentId: 'fab1' }))
  await $.turn.start({ text: 'review it', turnId: 'H1' })
  await $.agent.spawn(spawn('fable-advisor:fable-advisor', 'final review'))
  await $.turn.complete({ answer: '', durationMs: 10, isAborted: false, turnId: 'H1', agentId: 'fab1', reason: 'answer' })
  await $.turn.start({
    text: '<agent-message from="fab1">\n[Subagent hand-back] The report follows:\n  Ship it after one more gate test.\n</agent-message>',
    turnId: 'H2',
  })
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /» Ship it after one more gate test\./ })).toBeDefined()
  await ui.unmount()
})

// From #35, thanks @ai94iq: the prompt line, an agent's task and answer, and advice were stored as they came.
test('prompts, agent tasks and answers, and advice reach the pane masked and without control bytes', async ($, on) => {
  engine(on)
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: `rd${++n}` }))
  await $.turn.start({ text: 'use AKIAIOSFODNN7EXAMPLE now', turnId: 'RD1' })
  await $.agent.spawn(spawn('general-purpose', 'deploy with AKIAIOSFODNN7EXAMPLF\u001b[2J'))
  await $.turn.complete({ answer: 'key AKIAIOSFODNN7EXAMPLG done', durationMs: 10, isAborted: false, turnId: 'RD2', agentId: 'rd1', reason: 'answer' })
  await $.agent.spawn(spawn('fable-advisor:fable-advisor', 'final review'))
  await $.turn.complete({ answer: 'Rotate password=hunter2 before shipping.', durationMs: 10, isAborted: false, turnId: 'RD3', agentId: 'rd2', reason: 'answer' })
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  await ui.press({ key: 'card-rd1' }) // the expanded card: the whole task and the answer
  for (const text of [/^use ••• now$/, /^deploy with •••\[2J$/, /» key ••• done/, /» Rotate password=••• before shipping\./]) {
    expect(await ui.find({ text })).toBeDefined()
  }
  expect(await ui.find({ text: /IOSFODNN7|hunter2|\u001b/ })).toBeUndefined()
  await ui.unmount()
})

test('each rate-limit window shows the time to its reset where the main panel has room', async ($, on) => {
  engine(on)
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  const at = (ms: number) => new Date(ms).toISOString()
  await $.session.measure({
    context: { window: 200_000 },
    rateLimits: [
      { kind: 'five_hour', percentUsed: 19, resetsAt: at(3 * 3_600_000 + 10 * 60_000) },
      { kind: 'seven_day', percentUsed: 3, resetsAt: at(4 * 86_400_000 + 2 * 3_600_000) },
    ],
    changed: ['rateLimits'],
  })
  for (const cols of [64, 120]) {
    const ui = await $.ui.mount({ ...pane(cols), surface: 'terminal' })
    expect(await ui.find({ text: /19% ↻3h10m/ })).toBeDefined()
    expect(await ui.find({ text: /3% ↻4d2h/ })).toBeDefined()
    await ui.unmount()
  }
  const narrow = await $.ui.mount({ ...pane(40), surface: 'terminal' })
  expect(await narrow.find({ text: /19%/ })).toBeDefined()
  expect(await narrow.find({ text: /↻/ })).toBeUndefined() // no room: the gauges stay whole
  await narrow.unmount()
})

test("the main box shows the last request's time to first token, and no tokens per second", async ($, on) => {
  const clock = engine(on)
  // The model beneath: 800 ms to its first words, then 2 s more to stop after 120 tokens.
  on('turn.step', async function* () {
    await clock.sleep(800)
    yield { kind: 'text' as const, index: 0, text: 'hello' }
    await clock.sleep(2000)
    const usage = { input_tokens: 10, output_tokens: 120, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'claude-opus-5-5' }
    yield { kind: 'stop' as const, stopReason: 'end_turn' as const, usage }
    return { turnId: 'S1', index: 0, answer: 'hello', toolUses: [], stopReason: 'end_turn' as const, usage }
  })
  const before = await $.ui.mount({ ...pane(40), surface: 'terminal' })
  expect(await before.find({ text: /First Token/ })).toBeUndefined() // nothing measured yet: no line
  await before.unmount()
  const s = $.turn.step({ turnId: 'S1', index: 0, model: 'claude-opus-5-5', messageCount: 1 })
  const first = s.next()
  await clock.advance(800)
  expect((await first).value).toEqual({ kind: 'text', index: 0, text: 'hello' })
  const stop = s.next()
  await clock.advance(2000)
  await stop
  for await (const _ of s) void _
  await s.result
  for (const cols of [40, 64, 120]) {
    const ui = await $.ui.mount({ ...pane(cols), surface: 'terminal' })
    expect(await ui.find({ text: /First Token 0\.8s$/ })).toBeDefined()
    expect(await ui.find({ text: /Tokens\/s|tok\/s/ })).toBeUndefined()
    await ui.unmount()
  }
})

test('on a graphical surface, rows of marks hold fewer marks, keep the newest and clip at their box', async ($, on) => {
  engine(on)
  // The newest check is the one refused: its ✗ must stay in sight.
  on('tool.check', (_$, e) => ({ decision: e.tool_use_id === 'g29' ? 'deny' : 'allow' }))
  const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'claude-opus-5-5' }
  on('turn.step', async function* () {
    return { turnId: 'G1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage }
  })
  for (let i = 0; i < 30; i += 1) await $.tool.check({ tool: 'Read', input: { file_path: `/f${i}.ts` }, tool_use_id: `g${i}` })
  // A loop that is no card and no architect: a dot on the "other loops" row.
  const s = $.turn.step({ turnId: 'G1', index: 0, model: 'claude-opus-5-5', messageCount: 1, agentId: 'wf1' })
  for await (const _ of s) void _
  await s.result
  await $.session
    .append({
      message: { type: 'assistant', role: 'assistant', content: [{ type: 'server_tool_use', id: 'srvG', name: 'advisor', input: {} }] as never },
      door: 'response',
      origin: { kind: 'model', model: 'claude-opus-5-5' } as never,
      uuid: 'marks-row',
    })
    .catch(() => undefined)
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    for (const cols of [40, 64, 120]) {
      const ui = await $.ui.mount({ ...pane(cols), surface })
      // The strip runs over up to two rows; a narrow graphical pane keeps fewer marks, always
      // ending on the newest, and each row clips from its start.
      const rows = await ui.findAll({ type: 'Text', text: /^[■✗]{2,}$/ })
      expect(rows.length).toBeGreaterThan(0)
      expect(rows.length).toBeLessThanOrEqual(2)
      for (const r of rows) expect(r.props.wrap).toBe('truncate-start')
      const joined = rows.map((r) => r.text).join('')
      expect(joined.length).toBeLessThanOrEqual(30)
      if (surface === 'terminal' || cols >= 64) expect(joined.length).toBe(30)
      expect(joined.endsWith('✗')).toBe(true)
      expect((await ui.find({ type: 'Text', text: /^●$/ }))?.props.wrap).toBe('truncate-start')
      expect((await ui.find({ type: 'Text', text: /^[─━◆]+$/ }))?.props.wrap).toBe('truncate-middle')
      expect((await ui.find({ key: 'legend' }))?.props.marginBottom).toBe(surface === 'terminal' ? 0 : 1)
      await ui.unmount()
    }
  }
})

test("the inline summary's strip holds fewer marks on a graphical surface and keeps the newest", async ($, on) => {
  engine(on)
  on('tool.check', (_$, e) => ({ decision: e.tool_use_id === 'n59' ? 'deny' : 'allow' }))
  for (let i = 0; i < 60; i += 1) await $.tool.check({ tool: 'Bash', input: { command: `ls ${i}` }, tool_use_id: `n${i}` })
  for (const surface of ['terminal', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...pane(80), props: { ...pane(80).props, placement: 'inline' as const }, surface })
    // 80 columns less "gate " and " 59 allowed · 0 you · 1 denied" leave 45: 45 marks in a terminal, 30 elsewhere.
    const strip = await ui.find({ type: 'Text', text: /^[■✗]{2,}$/ })
    expect(strip?.props.wrap).toBe('truncate-start')
    expect(strip?.text.length).toBe(surface === 'terminal' ? 45 : 30)
    expect(strip?.text.endsWith('✗')).toBe(true)
    expect(await ui.find({ text: /59 Allowed/ })).toBeDefined()
    await ui.unmount()
  }
})

test('a draw that fails says why instead of leaving the pane empty', async ($, on) => {
  on('ui.status', () => ({ value: undefined }))
  on('clock.now', () => {
    throw new Error('boom')
  })
  for (const cols of [40, 64, 120]) {
    const ui = await $.ui.mount({ ...pane(cols), surface: 'terminal' })
    expect(await ui.find({ text: /^Draw Failed \(throw\)/ })).toBeDefined()
    await ui.unmount()
  }
})

test('a finished agent that takes another step (resumed by SendMessage) runs again, in the pane and the status line', async ($, on) => {
  // engine(on), with a status line that keeps what it was told
  mock.clock(on)
  const status: (string | undefined)[] = []
  on('ui.status', (_$, e) => (status.push(e.text), { value: undefined }))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'r1' }))
  const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'claude-sonnet-5-5' }
  on('turn.step', async function* () {
    return { turnId: 'R1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage }
  })
  const step = async () => {
    const s = $.turn.step({ turnId: 'R1', index: 0, model: 'claude-sonnet-5-5', messageCount: 1, agentId: 'r1' })
    for await (const _ of s) void _
    await s.result
  }
  await $.turn.start({ text: 'go', turnId: 'T1' })
  await $.agent.spawn(spawn('general-purpose', 'Audit the parser'))
  await step()
  await $.turn.complete({ answer: 'ok', durationMs: 10, isAborted: false, turnId: 'R1', agentId: 'r1', reason: 'answer' })
  expect(status[status.length - 1]).toMatch(/agents 0\/1/)
  await step()
  expect(status[status.length - 1]).toMatch(/agents 1\/1/)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /◐ Running/ })).toBeDefined()
  expect(await ui.find({ text: /✓ Done/ })).toBeUndefined()
  expect(await ui.find({ text: /^Resumed$/ })).toBeDefined()
  expect(await ui.find({ text: /Context 10 · Out 10 · 2 Steps/ })).toBeDefined()
  await ui.unmount()
})

test('the docked pane asks for the width set in paneColumns', { options: { paneColumns: 46 } }, async ($, on) => {
  engine(on)
  const asked: (number | undefined)[] = []
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.open', (_$, e) => (asked.push(e.columns), { value: { isPlaced: true as const } }))
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  expect(asked).toEqual([46])
})

test('the context gauge measures against a compaction window set below the model window', () => {
  const u = { ...DEFAULT_USAGE, tokens: 200_000, window: 1_000_000, compactWindow: 400_000 }
  // From the real reading, not the model's percentage: 200k of 400k.
  expect(contextFill(u)).toEqual({ pct: 50, window: 400_000 })
  expect(contextFill({ ...u, tokens: 100_000 })).toEqual({ pct: 25, window: 400_000 })
  // None set, or not below the model's window: the model's window.
  expect(contextFill({ ...u, compactWindow: null })).toEqual({ pct: 20, window: 1_000_000 })
  expect(contextFill({ ...u, compactWindow: 1_000_000 })).toEqual({ pct: 20, window: 1_000_000 })
  expect(contextFill({ ...u, compactWindow: 1_500_000 })).toEqual({ pct: 20, window: 1_000_000 })
  expect(contextFill({ ...u, compactWindow: 0 })).toEqual({ pct: 20, window: 1_000_000 })
  // No reading yet, no gauge; and none from a window not yet known.
  expect(contextFill({ ...u, tokens: null })).toEqual({ pct: null, window: 400_000 })
  expect(contextFill(DEFAULT_USAGE)).toEqual({ pct: null, window: 0 })
  expect(contextFill({ ...DEFAULT_USAGE, tokens: 5 }).pct).toBeNull()
})

test('a breakdown names a compaction window only when auto-compaction is on and it is below the model window', () => {
  const on = { rawMaxTokens: 400_000, isAutoCompactEnabled: true }
  expect(compactWindowOf(on, 1_000_000)).toBe(400_000)
  expect(compactWindowOf({ ...on, isAutoCompactEnabled: false }, 1_000_000)).toBeNull()
  expect(compactWindowOf({ ...on, rawMaxTokens: 1_000_000 }, 1_000_000)).toBeNull() // the model's own limit
  expect(compactWindowOf(on, 200_000)).toBeNull() // a model switch to a smaller window
  expect(compactWindowOf({ ...on, rawMaxTokens: 0 }, 1_000_000)).toBeNull()
  expect(compactWindowOf(undefined, 1_000_000)).toBeNull() // no breakdown: unknown
  expect(compactWindowOf(null, 1_000_000)).toBeNull()
})

/** A session whose `session.usage` answers as a host does: the breakdown only to a call that asks for one. */
const compactHost = (on: On, o: { window: () => number; compact: number | null; isEnabled?: boolean; tokens?: number }) => {
  const asked: (string | undefined)[] = []
  on('session.usage', (_$, e) => {
    asked.push(e.breakdown)
    const window = o.window()
    const breakdown =
      e.breakdown && o.compact !== null
        ? { rawMaxTokens: o.compact, isAutoCompactEnabled: o.isEnabled ?? true, totalTokens: 123, percentage: 99 }
        : undefined
    return { value: { startedAt: 0, rateLimits: [], context: { window, ...(o.tokens !== undefined ? { tokens: o.tokens } : {}), ...(breakdown ? { breakdown: breakdown as never } : {}) } } }
  })
  return asked
}

test('the gauge, status and inline summary measure against the compaction window, read once per model window', async ($, on) => {
  mock.clock(on)
  let status: string | undefined
  on('ui.status', (_$, e) => {
    status = e.text
    return { value: undefined }
  })
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  let window = 1_000_000
  const asked = compactHost(on, { window: () => window, compact: 400_000 })
  const measure = (tokens: number) =>
    $.session.measure({ context: { window, tokens, percent: tokens / (window / 100) }, rateLimits: [], changed: ['context'] })
  await measure(100_000)
  await measure(150_000)
  await measure(200_000)
  // Three measurements, one summary breakdown: never `full`, which would send token-count requests.
  expect(asked.filter(Boolean)).toEqual(['summary'])
  expect(status).toBeUndefined() // the status line no longer shows the context percentage
  for (const cols of [40, 64, 120]) {
    const ui = await $.ui.mount({ ...pane(cols), surface: 'terminal' })
    expect(await ui.find({ text: /200k\/400k/ })).toBeDefined()
    expect(await ui.find({ text: / 50%/ })).toBeDefined()
    expect(await ui.find({ text: /1\.0M/ })).toBeUndefined()
    await ui.unmount()
    const mini = await $.ui.mount({ ...pane(cols), props: { ...pane(cols).props, placement: 'inline' as const }, surface: 'terminal' })
    expect(await mini.find({ text: / 50%/ })).toBeDefined()
    await mini.unmount()
  }
  // Past 80% of the compaction window the gauge warns, though the model's window has room.
  await measure(340_000)
  const warn = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect((await warn.find({ type: 'Text', text: /^▰+$/ }))?.props.color).toBe('error')
  expect(await warn.find({ text: / 85%/ })).toBeDefined()
  await warn.unmount()
  // A model with a smaller window: read again, and a compaction window above it no longer counts.
  window = 200_000
  await measure(100_000)
  expect(asked.filter(Boolean)).toEqual(['summary', 'summary'])
  const small = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await small.find({ text: /100k\/200k/ })).toBeDefined()
  await small.unmount()
})

const keepsModelWindow = (name: string, host: { compact: number | null; isEnabled?: boolean }, asks: number) =>
  test(name, async ($, on) => {
    mock.clock(on)
    on('ui.status', () => ({ value: undefined }))
    on('session.measure', (_$, e) => ({ changed: e.changed }))
    const asked = compactHost(on, { window: () => 1_000_000, ...host })
    for (const tokens of [50_000, 100_000, 200_000, 250_000, 300_000]) {
      await $.session.measure({ context: { window: 1_000_000, tokens, percent: tokens / 10_000 }, rateLimits: [], changed: ['context'] })
    }
    // An answer is asked for once; no breakdown (no session bound yet) is asked again, COMPACT_TRIES in all.
    expect(asked.filter(Boolean).length).toBe(asks)
    for (const cols of [40, 64, 120]) {
      const ui = await $.ui.mount({ ...pane(cols), surface: 'terminal' })
      expect(await ui.find({ text: /300k\/1\.0M/ })).toBeDefined()
      expect(await ui.find({ text: / 30%/ })).toBeDefined()
      await ui.unmount()
    }
  })

keepsModelWindow('a host that gives no breakdown keeps the model window and stops asking after 3 tries', { compact: null }, 3)
keepsModelWindow('with auto-compaction off the gauge keeps the model window and is asked once', { compact: 400_000, isEnabled: false }, 1)

test('a resumed session reads its compaction window at start, and /clear leaves the reading alone', async ($, on) => {
  mock.clock(on)
  on('ui.status', () => ({ value: undefined }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.end', (_$, e) => ({ sessionId: e.sessionId }))
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  on('command.register', () => ({ value: { command: 'flightdeck' } }))
  on('ui.open', () => ({ value: { isPlaced: true as const } }))
  // Resumed with 200k already in context.
  const asked = compactHost(on, { window: () => 1_000_000, compact: 400_000, tokens: 200_000 })
  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  expect(asked).toEqual([undefined, 'summary'])
  const resumed = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await resumed.find({ text: /200k\/400k/ })).toBeDefined()
  expect(await resumed.find({ text: / 50%/ })).toBeDefined()
  await resumed.unmount()
  // The gauge waits for the next measurement after a /clear; the compaction window is not asked again.
  await $.session.end({ reason: 'clear', sessionId: 's' } as never)
  await $.session.measure({ context: { window: 1_000_000, tokens: 100_000, percent: 10 }, rateLimits: [], changed: ['context'] })
  expect(asked).toEqual([undefined, 'summary'])
  const cleared = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await cleared.find({ text: /100k\/400k/ })).toBeDefined()
  expect(await cleared.find({ text: / 25%/ })).toBeDefined()
  await cleared.unmount()
})

test('a compaction-window read that fails is asked again at the next measurement', async ($, on) => {
  mock.clock(on)
  on('ui.status', () => ({ value: undefined }))
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  let reads = 0
  on('session.usage', (_$, e) => {
    if (e.breakdown && ++reads === 1) return { deny: 'not bound yet' }
    const breakdown = e.breakdown ? { rawMaxTokens: 400_000, isAutoCompactEnabled: true } : undefined
    return { value: { startedAt: 0, rateLimits: [], context: { window: 1_000_000, ...(breakdown ? { breakdown: breakdown as never } : {}) } } }
  })
  const measure = (tokens: number) =>
    $.session.measure({ context: { window: 1_000_000, tokens, percent: tokens / 10_000 }, rateLimits: [], changed: ['context'] })
  await measure(100_000)
  const failed = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await failed.find({ text: /100k\/1\.0M/ })).toBeDefined()
  await failed.unmount()
  await measure(200_000)
  await measure(300_000)
  expect(reads).toBe(2) // the failed read once more, then not again
  const read = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await read.find({ text: /300k\/400k/ })).toBeDefined()
  expect(await read.find({ text: / 75%/ })).toBeDefined()
  await read.unmount()
})

test('a compaction-window read is claimed once per model window, missed reads retried up to a cap, stale ones dropped', () => {
  const b = { rawMaxTokens: 400_000, isAutoCompactEnabled: true }
  const fresh = { ...DEFAULT_USAGE, window: 1_000_000 }
  const first = claimCompactRead(fresh, 1_000_000)
  expect([first.isClaimed, first.usage.compactFor]).toEqual([true, 1_000_000])
  expect(claimCompactRead(first.usage, 1_000_000).isClaimed).toBe(false) // already claimed
  expect(afterCompactRead(first.usage, 1_000_000, b).compactWindow).toBe(400_000)
  // A read for a window no longer claimed (the model switched while it ran) changes nothing.
  const switched = claimCompactRead({ ...first.usage, window: 1_000_000 }, 200_000).usage
  expect(afterCompactRead(switched, 1_000_000, b)).toBe(switched)
  // A miss (no breakdown, or a failed call) gives the claim back and counts; COMPACT_TRIES misses stop asking.
  let u = first.usage
  for (let i = 0; i < COMPACT_TRIES; i += 1) {
    const c = claimCompactRead(u, 1_000_000)
    expect(c.isClaimed || i === 0).toBe(true)
    u = afterCompactRead(c.isClaimed ? c.usage : u, 1_000_000, i % 2 ? null : undefined)
  }
  expect([u.compactFor, u.compactMisses, u.compactWindow]).toEqual([0, COMPACT_TRIES, null])
  expect(claimCompactRead(u, 1_000_000).isClaimed).toBe(false)
  // Another model window, or another model, starts afresh.
  expect(claimCompactRead(u, 200_000).isClaimed).toBe(true)
  expect(claimCompactRead(forgetCompactRead({ ...u, compactWindow: 400_000 }), 1_000_000).isClaimed).toBe(true)
  expect(forgetCompactRead({ ...u, compactWindow: 400_000 }).compactWindow).toBe(null)
})

// Claude Code's built-in guard keeps session.compact from user plugins. Claude Code reports no fill
// until the first response after a new session, a /clear or a compaction, so a main-loop request that
// finds none after a response came back follows a compaction: counted, marked as an estimate.
const fillHost = ($: Parameters<TestBody>[0], on: On) => {
  engine(on)
  on('session.end', (_$, e) => ({ sessionId: e.sessionId }))
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  let veto: string | undefined
  on('session.compact', (_$, e) => (veto ? { skip: veto } : { messages: e.messages }))
  let fill: number | undefined
  on('session.usage', () => ({ value: { startedAt: 0, rateLimits: [], context: { window: 1_000_000, ...(fill !== undefined ? { tokens: fill } : {}) } } }))
  const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 60_000, cache_creation_input_tokens: 0, model: 'x' }
  on('turn.step', async function* () {
    return { turnId: 'C1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage }
  })
  return {
    /** One model request: the fill Claude Code reports as it goes out, then its response. */
    request: async (tokens: number | undefined, agentId?: string) => {
      fill = tokens
      const s = $.turn.step({ turnId: 'C1', index: 0, model: 'claude-opus-5-5', messageCount: 1, ...(agentId ? { agentId } : {}) })
      for await (const _ of s) void _
      await s.result
    },
    measure: (tokens: number) => $.session.measure({ context: { window: 1_000_000, tokens, percent: tokens / 10_000 }, rateLimits: [], changed: ['context'] }),
    /** Compactions from here on come back skipped with this reason, as a blocking PreCompact hook's do; undefined lets them run. */
    vetoCompactions: (why: string | undefined) => {
      veto = why
    },
    /** The compaction mark the main box shows, whether it says `(estimated)`, and how many log lines say compacted. */
    shown: async () => {
      const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
      const mark = (await ui.find({ type: 'Text', text: /^⟲/ }))?.text ?? null
      const isEstimated = (await ui.find({ type: 'Text', text: /^\(Estimated\)$/ })) !== undefined
      const logged = (await ui.findAll({ type: 'Text', text: /^Context Compacted/ })).map(n => n.text)
      await ui.unmount()
      return { mark, isEstimated, logged }
    },
  }
}

test('under the built-in guard a request that finds the context emptied counts an estimated compaction', async ($, on) => {
  const h = fillHost($, on)
  await h.measure(60_000)
  await h.request(undefined) // a new session's first request: nothing to have emptied
  await h.request(60_000)
  expect(await h.shown()).toEqual({ mark: null, isEstimated: false, logged: [] })
  await h.request(undefined)
  expect(await h.shown()).toEqual({ mark: '⟲~1', isEstimated: true, logged: ['Context Compacted (Estimated)'] })
  // Compacted again after one response, as auto-compaction can within a turn; a subagent's own window is not the main one.
  await h.request(undefined)
  await h.request(undefined, 'sub1')
  expect((await h.shown()).mark).toBe('⟲~2')
  // The label is left out where the line is short; nothing spills.
  const spills: string[] = []
  for (const surface of ['terminal', 'desktop'] as const) {
    for (const cols of [24, 28, 32, 36, 40, 64, 120]) {
      for (const placement of ['dock', 'inline'] as const) {
        const ui = await $.ui.mount({ ...pane(cols), props: { ...pane(cols).props, placement }, surface })
        for (const s of spillsOf(await ui.drawn(), cols)) spills.push(`${surface} ${placement} ${cols}: ${s}`)
        await ui.unmount()
      }
    }
  }
  expect(spills).toEqual([])
  // A /clear empties the context too, and isn't a compaction.
  await $.session.end({ reason: 'clear', sessionId: 's' } as never)
  await h.request(undefined)
  await h.measure(30_000)
  expect((await h.shown()).mark).toBe('⟲~2')
  // So can a /resume into another conversation, before its first response.
  await $.session.end({ reason: 'resume', sessionId: 's' } as never)
  await h.request(undefined)
  expect((await h.shown()).mark).toBe('⟲~2')
})

test('once session.compact reaches Flightdeck its count is the real one: estimates before it are dropped, none after', async ($, on) => {
  const h = fillHost($, on)
  await h.measure(60_000)
  await h.request(60_000)
  await h.request(undefined) // a rewind to the first prompt reads like a compaction
  expect((await h.shown()).mark).toBe('⟲~1')
  await $.session.compact({ trigger: 'auto', messages: [{ role: 'user', text: 'the summary', toolUses: [] }] })
  await h.request(undefined)
  await h.request(60_000)
  await h.request(undefined)
  expect(await h.shown()).toEqual({ mark: '⟲1', isEstimated: false, logged: ['Context Compacted (Estimated)', 'Context Compacted (Auto)'] })
})

test('a compaction that comes back skipped is neither counted nor logged', async ($, on) => {
  const h = fillHost($, on)
  await h.measure(60_000)
  const compact = () => $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: 'the summary', toolUses: [] }] })
  h.vetoCompactions('a PreCompact hook blocked it')
  await compact()
  expect(await h.shown()).toEqual({ mark: null, isEstimated: false, logged: [] })
  h.vetoCompactions(undefined)
  await compact()
  expect(await h.shown()).toEqual({ mark: '⟲1', isEstimated: false, logged: ['Context Compacted (Manual)'] })
})

test("a surface module's fault key is the same for the hook's path, either separator, and the drawing's name", () => {
  expect(faultKey('desktop', 'hooks/rail.tsx')).toBe('desktop:rail.tsx')
  expect(faultKey('desktop', 'hooks\\rail.tsx')).toBe(faultKey('desktop', 'rail.tsx'))
  expect(faultKey('terminal', 'hooks/elapsed.tsx')).not.toBe(faultKey('desktop', 'hooks/elapsed.tsx'))
})

test("Text's monospaced face is asked of 2.1.299 and later only, read from the release", () => {
  const at = (version: string, base?: string) => knowsMono({ version, ...(base !== undefined ? { base } : {}) })
  expect([at('2.1.287', '2.1.287'), at('2.1.295', '2.1.295'), at('2.1.298', '2.1.298')]).toEqual([false, false, false])
  expect([at('2.1.299', '2.1.299'), at('2.1.309', '2.1.309'), at('2.2.0', '2.2.0'), at('3.0.0', '3.0.0')]).toEqual([true, true, true, true])
  expect([at('2.0.999', '2.0.999'), at('1.9.400', '1.9.400')]).toEqual([false, false])
  // A development build: its base names the release, its version the build.
  expect(at('2.1.300-dev.20261001.t101500.sha1a2b3c4', '2.1.300-dev')).toBe(true)
  expect(at('2.1.296-dev.20260920.t101500.sha1a2b3c4', '2.1.296-dev')).toBe(false)
  // No base: the version itself, when it is spelled as a release.
  expect([at('2.1.310'), at('2.1.290')]).toEqual([true, false])
  // Nothing to read: no face.
  expect([at('local'), at(''), knowsMono(null), knowsMono(undefined)]).toEqual([false, false, false, false])
})

test('switching to another model with the same window reads its compaction window afresh', async ($, on) => {
  mock.clock(on)
  on('ui.status', () => ({ value: undefined }))
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  let compact = 400_000
  let reads = 0
  on('session.usage', (_$, e) => {
    if (e.breakdown) reads += 1
    const breakdown = e.breakdown ? { rawMaxTokens: compact, isAutoCompactEnabled: true } : undefined
    return { value: { startedAt: 0, rateLimits: [], context: { window: 1_000_000, ...(breakdown ? { breakdown: breakdown as never } : {}) } } }
  })
  const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'x' }
  on('turn.step', async function* () {
    return { turnId: 'M1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage }
  })
  const step = async (model: string) => {
    const s = $.turn.step({ turnId: 'M1', index: 0, model, messageCount: 1 })
    for await (const _ of s) void _
    await s.result
  }
  const measure = (tokens: number) =>
    $.session.measure({ context: { window: 1_000_000, tokens, percent: tokens / 10_000 }, rateLimits: [], changed: ['context'] })
  await step('claude-opus-5-5[1m]')
  await measure(300_000)
  await step('claude-opus-5-5[1m]')
  await measure(360_000)
  expect(reads).toBe(1) // the same model: not asked again
  // Another 1M model whose own autoCompactWindow (modelSettings) is 700k.
  compact = 700_000
  await step('claude-sonnet-5-5[1m]')
  await measure(360_000)
  expect(reads).toBe(2)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /360k\/700k/ })).toBeDefined()
  expect(await ui.find({ text: / 51%/ })).toBeDefined()
  await ui.unmount()
})

test('a resume through agent.spawn logs once, whether its spawn or its first step lands first; "done" times the run', async ($, on) => {
  const clock = mock.clock(on)
  on('ui.status', () => ({ value: undefined }))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'claude-sonnet-5-5' }
  on('turn.step', async function* () {
    return { turnId: 'R1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage }
  })
  const step = async () => {
    const s = $.turn.step({ turnId: 'R1', index: 0, model: 'claude-sonnet-5-5', messageCount: 1, agentId: 'r1' })
    for await (const _ of s) void _
    await s.result
  }
  // A resumed agent may take its first step before its spawn's own hooks have finished.
  let isStepFirst = false
  on('agent.spawn', async (_$, e) => {
    if (e.resume && isStepFirst) await step()
    return { model: 'claude-sonnet-5-5', agentId: e.resume?.agentId ?? 'r1' }
  })
  const complete = (durationMs: number) =>
    $.turn.complete({ answer: 'ok', durationMs, isAborted: false, turnId: 'R1', agentId: 'r1', reason: 'answer' })
  const lines = async (re: RegExp) => {
    const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
    const n = (await ui.findAll({ text: re })).length
    await ui.unmount()
    return n
  }
  await $.turn.start({ text: 'go', turnId: 'T1' })
  await $.agent.spawn(spawn('general-purpose', 'Audit the parser'))
  await step()
  await clock.advance(60_000)
  await complete(60_000)
  // Idle half an hour, then resumed: the spawn first, then its step.
  await clock.advance(30 * 60_000)
  await $.agent.spawn({ ...spawn('general-purpose', 'Audit it again'), resume: { agentId: 'r1' } })
  await step()
  expect(await lines(/^Resumed$/)).toBe(1)
  await clock.advance(90_000)
  await complete(90_000)
  // Resumed again, its first step landing inside the spawn.
  isStepFirst = true
  await $.agent.spawn({ ...spawn('general-purpose', 'And once more'), resume: { agentId: 'r1' } })
  expect(await lines(/^Resumed$/)).toBe(2)
  expect(await lines(/^Audit the parser$/)).toBe(0) // one card, the latest task
  // Each run timed on its own, not from the first spawn.
  expect(await lines(/^Done · 1m00s$/)).toBe(1)
  expect(await lines(/^Done · 1m30s$/)).toBe(1)
})

test("a subagent's turn start is its own: no prompt line, and the main turn keeps its count", async ($, on) => {
  engine(on)
  on('tool.call', () => ({ result: {}, text: 'ok' }))
  await $.turn.start({ text: 'refactor it', turnId: 'T1' })
  await $.tool.call({ tool: 'Edit', file_path: '/x.ts', old_string: 'a', new_string: 'b' } as never)
  await $.turn.start({ text: 'Look at the parser again', turnId: 'A1', agentId: 'sub1' })
  await $.turn.complete({ answer: '', durationMs: 1000, isAborted: false, turnId: 'T1', reason: 'answer' })
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /Look at the parser again/ })).toBeUndefined()
  expect(await ui.find({ text: /refactor it/ })).toBeDefined()
  expect(await ui.find({ text: /· 1 Edit ·/ })).toBeDefined()
  await ui.unmount()
})

test('a line keeps the pieces that fit, in order, counting each lead and the gaps between them', () => {
  const pieces = [{ width: 5 }, { width: 5, lead: 2 }, { width: 3 }]
  expect([piecesThatFit(pieces, 13, 1), piecesThatFit(pieces, 12, 1), piecesThatFit(pieces, 17, 1), piecesThatFit(pieces, 4, 1)]).toEqual([2, 1, 3, 0])
  expect([cellWidth('■ ▰▱ 48%'), cellWidth('')]).toEqual([8, 0])
})

// ---------------------------------------------------------------- width check

// The kit lays nothing out, so this measures the drawn tree as a row layout would: the fewest cells
// each element needs without spilling (a truncating Text or a clipping Box needs none, a Text that
// asks to wrap its longest word, any other Text its whole length, a plain Button with a hotkey `1: `
// more than its label), and checks that every Box given a width holds what it contains.
type Drawn = { type: string; props?: Record<string, unknown>; children?: unknown[] }
const isDrawn = (n: unknown): n is Drawn => typeof n === 'object' && n !== null && typeof (n as Drawn).type === 'string'
const cellsOf = (s: string) => [...s].length
const textOf = (n: unknown): string =>
  typeof n === 'string' || typeof n === 'number' ? String(n) : isDrawn(n) ? (n.children ?? []).map(textOf).join('') : ''
const spaceOf = (v: unknown) => (typeof v === 'number' ? v : v === undefined ? 0 : 1)
const longestWord = (s: string) => Math.max(0, ...s.split(/\s+/).map(cellsOf))
const needs = (n: unknown, out: string[], path: string): number => {
  if (typeof n === 'string') return longestWord(n)
  if (!isDrawn(n)) return 0
  const p = n.props ?? {}
  const here = `${path}/${String(p.key ?? n.type)}`
  if (n.type === 'Text') return p.wrap === undefined ? cellsOf(textOf(n)) : p.wrap === 'wrap' ? longestWord(textOf(n)) : 1
  if (n.type === 'Button') return cellsOf(String(p.label ?? '')) + (p.plain ? (p.hotkey ? 3 : 0) : 4)
  if (n.type === 'Client') return typeof p.width === 'number' ? p.width : 5
  if (n.type !== 'Box') return 0
  const kids = (n.children ?? []).filter(c => c !== null && c !== undefined && c !== false && c !== '')
  const inner = kids.map((c, i) => needs(c, out, `${here}[${i}]`))
  const isColumn = p.flexDirection === 'column' || p.flexDirection === 'column-reverse'
  const content =
    isColumn || p.flexWrap === 'wrap'
      ? Math.max(0, ...inner)
      : inner.reduce((a, b) => a + b, 0) + spaceOf(p.columnGap ?? p.gap) * Math.max(0, inner.length - 1)
  const need = content + (p.borderStyle ? 2 : 0) + 2 * spaceOf(p.paddingX ?? p.padding)
  const margin = spaceOf(p.marginLeft) + spaceOf(p.marginRight) + 2 * spaceOf(p.marginX)
  // A Box with a width must hold its contents, clipping or not; one without clips to nothing if it may.
  if (typeof p.width === 'number') {
    if (need > p.width) out.push(`${here}: needs ${need} in ${p.width}`)
    return p.width + margin
  }
  return (p.overflow === 'hidden' ? 0 : need) + margin
}

/**
 * What a graphical surface needs of a line of text: no `truncate` Text nests Texts (the desktop app wraps the
 * nested pieces, or lays truncating ones out as blocks of their own), and no Text placed in a Box starts or
 * ends with a space (it collapses spaces, so a gap between pieces is the Box's, not the text's).
 */
const desktopFaults = (n: unknown, out: string[], path = '', parent = ''): string[] => {
  if (!isDrawn(n)) return out
  const p = n.props ?? {}
  const here = `${path}/${String(p.key ?? n.type)}`
  const kids = (n.children ?? []).filter(isDrawn)
  if (n.type === 'Text') {
    const text = textOf(n)
    if (p.wrap === 'truncate' && kids.some(k => k.type === 'Text')) out.push(`${here}: truncates nested Texts "${text}"`)
    if (parent === 'Box' && text !== text.trim()) out.push(`${here}: edge spaces "${text}"`)
    return out
  }
  kids.forEach((k, i) => desktopFaults(k, out, `${here}[${i}]`, n.type))
  return out
}
const spillsOf = (tree: unknown, columns: number) => {
  const out: string[] = []
  const need = needs(tree, out, '')
  if (need > columns) out.push(`root: needs ${need} in ${columns}`)
  return out
}

/** A session with every panel busy: a compaction window, limits, consults with advice, checks of every kind, agents, a loop. */
const busySession = async ($: Parameters<TestBody>[0], on: On) => {
  const clock = engine(on)
  await clock.advance(3_600_000) // clocks draw as m:ss, as in a session, not as the '—' of an unknown start
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  on('tool.check', (_$, e) => ({ decision: (e.tool_use_id ?? '').endsWith('7') ? 'deny' : 'allow' }))
  on('tool.call', () => ({ result: {}, text: 'ok' }))
  let n = 0
  on('agent.spawn', (_$, e) => ({ model: 'claude-sonnet-5-5', agentId: e.subagentType.includes('advisor') ? 'adv1' : `b${++n}` }))
  const usage = { input_tokens: 4000, output_tokens: 900, cache_read_input_tokens: 120_000, cache_creation_input_tokens: 0, model: 'claude-opus-5-5' }
  on('turn.step', async function* () {
    yield { kind: 'text' as const, index: 0, text: 'ok' }
    yield { kind: 'stop' as const, stopReason: 'end_turn' as const, usage }
    return { turnId: 'B1', index: 0, answer: 'ok', toolUses: [], stopReason: 'end_turn' as const, usage }
  })
  const step = async (agentId?: string) => {
    const s = $.turn.step({ turnId: 'B1', index: 0, model: 'claude-opus-5-5[1m]', messageCount: 1, ...(agentId ? { agentId } : {}) })
    for await (const _ of s) void _
    await s.result
  }
  await $.session.measure({
    context: { window: 1_000_000, tokens: 360_000, percent: 36 },
    rateLimits: [
      { kind: 'five_hour', percentUsed: 82, resetsAt: new Date(3 * 3_600_000).toISOString() },
      { kind: 'seven_day_opus', percentUsed: 40, resetsAt: new Date(4 * 86_400_000).toISOString() },
    ],
    cost: { usd: 123.45 },
    changed: ['context', 'rateLimits', 'cost'],
  } as never)
  await $.turn.start({ text: 'Refactor the configuration loader and keep every public name stable please', turnId: 'B1' })
  await step()
  const tools = [
    { tool: 'Bash', input: { command: 'npm run test -- --reporter=verbose --coverage packages/configuration-loader' } },
    { tool: 'Read', input: { file_path: '/Users/someone/projects/a-very-long-repository-name/src/configuration/loader.ts' } },
    { tool: 'WebFetch', input: { url: 'https://example.com/a/very/long/documentation/path/for/the/loader' } },
  ]
  for (let i = 0; i < 60; i += 1) await $.tool.check({ ...tools[i % 3]!, tool_use_id: `k${i}` })
  await $.tool.call({ tool: 'Edit', file_path: '/x/loader.ts', old_string: 'a', new_string: 'b', tool_use_id: 'edit1' } as never)
  await $.agent.spawn(spawn('fable-advisor:fable-advisor', 'final review of the loader'))
  await $.turn.complete({
    answer: 'Ship it once the configuration loader keeps its public names and the migration test covers the old shape',
    durationMs: 9000, isAborted: false, turnId: 'A1', agentId: 'adv1', reason: 'answer',
  })
  for (const d of ['Write the configuration loader regression tests', 'Map every call site of the old loader', 'Review the migration path for saved state']) {
    await $.agent.spawn(spawn('general-purpose', d))
  }
  await step('b1')
  await step('wf-unclaimed-loop')
  await clock.advance(95_000)
  await $.turn.complete({ answer: '', durationMs: 95_000, isAborted: false, turnId: 'B1', reason: 'answer' })
  return clock
}

test('every panel fits the pane at every width from 24 columns, on every surface and placement, in lines a graphical surface keeps whole', { timeoutMs: 60_000 }, async ($, on) => {
  await busySession($, on)
  const failures: string[] = []
  const check = async (label: string) => {
    for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
      for (let cols = 24; cols <= 40; cols += 1) {
        for (const placement of ['dock', 'inline'] as const) {
          const ui = await $.ui.mount({ ...pane(cols), props: { ...pane(cols).props, placement }, surface })
          for (const s of spillsOf(await ui.drawn(), cols)) failures.push(`${label} ${surface} ${placement} ${cols}: ${s}`)
          await ui.unmount()
        }
      }
      for (const cols of [64, 70, 101, 120, 200]) {
        const ui = await $.ui.mount({ ...pane(cols), surface })
        for (const s of spillsOf(await ui.drawn(), cols)) failures.push(`${label} ${surface} dock ${cols}: ${s}`)
        await ui.unmount()
      }
    }
  }
  await check('lanes, finished')
  // The gate drill-down and an expanded card open, and a turn running.
  const opener = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  await opener.press({ key: 'gate-shell' })
  await opener.press({ key: 'card-b1' })
  await opener.unmount()
  await $.turn.start({ text: 'and once more', turnId: 'B2' })
  await check('drill-down, expanded, running')
  for (const surface of ['terminal', 'desktop'] as const) {
    for (const cols of [24, 32, 40, 64, 120]) {
      for (const placement of ['dock', 'inline'] as const) {
        const ui = await $.ui.mount({ ...pane(cols), props: { ...pane(cols).props, placement }, surface })
        for (const f of desktopFaults(await ui.drawn(), [])) failures.push(`${surface} ${placement} ${cols}: ${f}`)
        await ui.unmount()
      }
    }
  }
  // One line per panel and width that spills, the surface left out (they draw the same boxes).
  expect([...new Set(failures.map(f => f.replace(/ (terminal|desktop|vscode|mobile) /, ' ')))]).toEqual([])
})

test('a single agent card fits from 24 columns and draws no SVG bars', async ($, on) => {
  const clock = engine(on)
  await clock.advance(3_600_000)
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'one' }))
  await $.turn.start({ text: 'go', turnId: 'O1' })
  await $.agent.spawn(spawn('general-purpose', 'Write the configuration loader regression tests'))
  const failures: string[] = []
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    for (let cols = 24; cols <= 40; cols += 1) {
      const ui = await $.ui.mount({ ...pane(cols), surface })
      for (const s of spillsOf(await ui.drawn(), cols)) failures.push(`${surface} ${cols}: ${s}`)
      if (surface !== 'terminal') {
        expect(await ui.find({ type: 'Svg' })).toBeUndefined() // the time bars are gone
      }
      await ui.unmount()
    }
  }
  expect(failures).toEqual([])
})

/** The engine's answer to `$.session.version()`: a release, or a refusal; a function is asked at each call. */
const engineAt = (on: On, version: string | null | (() => string | null)) =>
  on('session.version', () => {
    const v = typeof version === 'function' ? version() : version
    return v === null ? { deny: 'no version here' } : { value: { version: v, base: v } }
  })

/** A plugin whose pane is one Text in the monospaced face, for `kitHasMono`. */
const monoProbe: Plugin = {
  name: 'mono-probe',
  register(on) {
    on('ui.render', { component: 'Pane', requestId: 'mono-probe' }, ($, e) => {
      const { Text } = $.ui.resolve(e)
      return h(Text, { mono: true }, '─') as RenderElement
    })
  },
}

/**
 * Whether the engine `claude plugin test` runs on draws `Text`'s `mono` (2.1.299 and later), as CI runs the
 * tests on the oldest Claude Code the README names as well as a newer one. Nothing in the kit answers
 * `$.session.version()` (a test pins it with engineAt), so a drawing is asked instead: `monoProbe`'s, which
 * the test loads in `plugins`. False when the engine refuses the prop. It is a call on `$`, so the test's
 * hooks go in before it.
 */
const kitHasMono = async ($: Parameters<TestBody>[0]): Promise<boolean> => {
  try {
    const ui = await $.ui.mount({ ...pane(24), plugin: 'mono-probe', requestId: 'mono-probe', surface: 'terminal' })
    await ui.drawn()
    await ui.unmount()
    return true
  } catch (err) {
    if (/Text prop "mono" is not allowed/.test(String(err))) return false
    throw err
  }
}

test('a running connector keeps its length every frame: one face, clipped at its width, the dot still moving', { plugins: [monoProbe] }, async ($, on) => {
  engine(on)
  // The monospaced face where the engine running the tests has it; before 2.1.299 an engine of that age, and none.
  let hasMono = false
  engineAt(on, () => (hasMono ? '2.1.309' : '2.1.295'))
  on('tool.check', () => ({ decision: 'allow' }))
  hasMono = await kitHasMono($)
  await $.tool.check({ tool: 'Read', input: { file_path: '/a' }, tool_use_id: 'r1' })
  await $.turn.start({ text: 'go', turnId: 'R1' }) // a turn running: the connectors animate
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...pane(64), surface })
    expect((await ui.find({ key: 'link-gate' }))?.type).toBe('Client')
    const heads = new Set<number>()
    for (let frame = 0; frame < 30; frame += 1) {
      const tree = (await ui.drawn({ in: 'link-gate' })) as Drawn
      const texts: Drawn[] = []
      const walk = (n: unknown) => {
        if (!isDrawn(n)) return
        if (n.type === 'Text') texts.push(n)
        else (n.children ?? []).forEach(walk)
      }
      walk(tree)
      const line = texts.map(textOf).join('')
      // The box is the line's width and clips; its text is that width and four spare cells, every frame.
      expect([tree.type, tree.props?.width, tree.props?.overflow]).toEqual(['Box', 64, 'hidden'])
      expect(cellsOf(line)).toBe(64 + 4)
      expect(texts.every(t => t.props?.mono === (hasMono ? true : undefined))).toBe(true)
      expect(/^[─●•┬┴]+$/.test(line)).toBe(true)
      const head = [...line].slice(0, 64).indexOf('●')
      if (head >= 0) heads.add(head)
      await ui.advance(110)
    }
    expect(heads.size > 5).toBe(true) // the dot travels along the line
    await ui.unmount()
  }
})

/** Every Text in a drawing that names `mono`, true or false: an engine before 2.1.299 has no such prop. */
const monoTexts = (n: unknown, out: string[], path: string): string[] => {
  if (!isDrawn(n)) return out
  const here = `${path}/${String(n.props?.key ?? n.type)}`
  if (n.type === 'Text' && n.props !== undefined && 'mono' in n.props) out.push(here)
  ;(n.children ?? []).forEach((c, i) => monoTexts(c, out, `${here}[${i}]`))
  return out
}

/**
 * A turn running with a check in the gate, on an engine at `version` (null: one that won't say; a function:
 * the release to pin, told whether the engine running the tests draws the face, with `monoProbe` loaded),
 * drawn at 64 columns on the terminal and the desktop app for a few frames: the Texts that name `mono`, in
 * the pane and in its animated connectors, the connectors' lines (each a Client, or a still Text with motion
 * off), and what kitHasMono said when it was asked.
 */
const facesAt = async ($: Parameters<TestBody>[0], on: On, version: string | null | ((hasMono: boolean) => string)) => {
  engine(on)
  let pinned = typeof version === 'function' ? null : version
  engineAt(on, () => pinned)
  on('tool.check', () => ({ decision: 'allow' }))
  let hasMono: boolean | undefined
  if (typeof version === 'function') {
    hasMono = await kitHasMono($)
    pinned = version(hasMono)
  }
  await $.tool.check({ tool: 'Read', input: { file_path: '/a' }, tool_use_id: 'r1' })
  await $.turn.start({ text: 'go', turnId: 'R1' })
  const named: string[] = []
  const lines: string[] = []
  const walkLines = (n: unknown) => {
    if (!isDrawn(n)) return
    if (n.type === 'Text' && /^─{64}$/.test(textOf(n))) lines.push(textOf(n))
    else (n.children ?? []).forEach(walkLines)
  }
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...pane(64), surface })
    for (let frame = 0; frame < 3; frame += 1) {
      const tree = await ui.drawn()
      monoTexts(tree, named, surface)
      walkLines(tree)
      for (const key of ['link-gate', 'link-receipt']) {
        if ((await ui.find({ key }))?.type !== 'Client') continue
        const rail = await ui.drawn({ in: key })
        monoTexts(rail, named, `${surface}:${key}`)
        lines.push(textOf(rail))
      }
      await ui.advance(110)
    }
    await ui.unmount()
  }
  return { named, lines, hasMono }
}

// #28: on 2.1.295 the pane went empty at the first prompt, when the first connector was drawn with `mono`.
test('on an engine before 2.1.299 nothing asks for the monospaced face, and the connectors still run', async ($, on) => {
  const { named, lines } = await facesAt($, on, '2.1.295')
  expect(named).toEqual([])
  // Both connectors, on both surfaces, every frame: still animated, still clipped at 64 from 68 cells.
  expect(lines.length).toBe(2 * 2 * 3)
  expect(lines.every(l => cellsOf(l) === 64 + 4 && /^[─●•┬┴]+$/.test(l))).toBe(true)
  expect(lines.some(l => /[●•]/.test(l))).toBe(true)
})

test('an engine that will not say its version gets no monospaced face either', async ($, on) => {
  expect((await facesAt($, on, null)).named).toEqual([])
})

test('with motion off, the still connector is drawn without the face before 2.1.299', { options: { motion: 'off' } }, async ($, on) => {
  const { named, lines } = await facesAt($, on, '2.1.295')
  expect(named).toEqual([])
  expect(lines.length).toBe(2 * 2 * 3)
})

test('with motion off, the still connector keeps the face from 2.1.299', { plugins: [monoProbe], options: { motion: 'off' } }, async ($, on) => {
  // An engine running the tests that predates the face refuses it: there, one of that age, and no face.
  const { named, lines, hasMono } = await facesAt($, on, kit => (kit ? '2.1.299' : '2.1.295'))
  expect(lines.length).toBe(2 * 2 * 3)
  expect(named.length).toBe(hasMono ? lines.length : 0)
})

// ---------------------------------------------------------------- savings and chats (our additions)

const NOW = Date.parse('2026-12-12T12:00:00Z')

/** One line of the shared log, in the shapes the mods write. */
const record = (o: Record<string, unknown>) =>
  JSON.stringify({ ts: '2026-12-12T11:00:00.000Z', session: 'sess-1', helper: null, measured: 'estimated', ...o })
/** input-router: the source is named in `action`; `detail` is the path of its notes file. */
const notes = (id: string, what: string, before: number, after: number, o: Record<string, unknown> = {}) =>
  record({
    mod: 'input-router',
    part: 'file',
    tool: 'Read',
    tool_use_id: id,
    action: `notes for ${what}`,
    before,
    after,
    helper: { model: 'claude-haiku-5-5', in: 9000, out: 500, calls: [] },
    detail: 'C:/Users/me/.claude/mods-logs/input-router/2026-12-12-110000-ab12cd34.md',
    ...o,
  })
/** model-router: the tokens do not move, only the price. */
const swap = (id: string, usd: number, o: Record<string, unknown> = {}) =>
  record({
    mod: 'model-router',
    tool_use_id: id,
    action: 'picked a model',
    before: 5000,
    after: 5000,
    model: 'claude-haiku-5-5',
    replaced: 'claude-opus-5-5',
    changed: true,
    cost_usd: { before: 1, after: 1 - usd, saved: usd },
    ...o,
  })

/** A chat whose savings log holds `log` (null: no log yet), with a store to look into. */
const logHost = (on: On, log: string | null, entries: Record<string, unknown> = {}, beacons: string | null = null) => {
  const store = new Map<string, unknown>(Object.entries(entries))
  const clock = mock.clock(on, { now: NOW })
  mock.env(on, { USERPROFILE: 'C:\\Users\\me' })
  on('store.get', (_$, e) => ({ value: store.get(e.key) }) as never)
  on('store.set', (_$, e) => {
    store.set(e.key, e.value)
    return { value: undefined } as never
  })
  on('store.delete', (_$, e) => {
    store.delete(e.key)
    return { value: undefined }
  })
  on('store.keys', () => ({ value: [...store.keys()] }))
  on('ui.status', () => ({ value: undefined }))
  on('turn.complete', () => ({ text: '' }))
  on('tool.call', () => ({ result: {}, text: 'ok' }))
  on('session.id', () => ({ value: 'sess-1' }))
  on('session.cwd', () => ({ value: 'C:\\work\\demo' }))
  const textOf = (path: string) => (path.endsWith('helpers.jsonl') ? beacons : log)
  on('fs.exists', (_$, e) => ({ value: textOf(e.path) !== null }))
  on('fs.stat', (_$, e) => ({ value: { size: textOf(e.path)?.length ?? 0, kind: 'file' as const, mtimeMs: 1, isLink: false } }))
  on('fs.read', (_$, e) => ({ value: textOf(e.path) ?? '' }) as never)
  return Object.assign(store, { clock })
}

const endTurn = ($: Parameters<TestBody>[0]) => $.turn.complete({ answer: '', durationMs: 10, isAborted: false, turnId: 'S1', reason: 'answer' })

test('real record shapes read: the file is named from the action, a dearer swap shows as extra, bad lines are skipped', () => {
  const log = [
    notes('t1', 'register.tsx (kept notes, no helper call)', 12_000, 1200),
    notes('t2', 'the output of cd /c/x; cat notes.md', 8000, 800, { tool: 'Bash' }),
    'not json',
    '{"ts":"2026-12-12T11:00:00Z","mod":"x","bef',
    '[1,2]',
    record({ mod: 'input-router', tool_use_id: 't9', action: 'notes for a.ts', after: 1 }),
    swap('t3', -0.148313),
  ].join('\n')
  const rows = parseSavings(log)
  expect(rows.map(r => r.change)).toEqual(['File register.tsx -> Haiku Notes', 'Command Output -> Haiku Notes', 'Opus 5.5 -> Haiku 5.5'])
  expect(savedText(rows[2]?.saved ?? 1, rows[2]?.usd ?? null)).toBe('~$0.15 Extra')
  // A workflow agent's id is the Agent call's id and an index; a call never seen is the lead's.
  const [first] = rows
  expect(first && ownerOf({ ...first, toolUseId: 'w1#2' }, { w1: 'ag1' })).toBe('ag1')
  expect(first && ownerOf(first, {})).toBeNull()
  expect(taskOf([{ state: 'running', stages: [{ steps: [{ status: 'done' }, { status: 'running' }, { status: 'pending' }] }] }])).toBe('2/3')
})

test('This chat: a record goes to the lead or to the subagent whose call it was; other chats stay out', async ($, on) => {
  logHost(
    on,
    [
      notes('lead-read', 'lead.ts', 12_000, 1200),
      notes('sub-read', 'sub.ts', 6000, 600),
      swap('agent-call', 0.5),
      notes('far-read', 'far.ts', 90_000, 100, { session: 'sess-2' }),
    ].join('\n'),
  )
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'ag1' }))
  await $.agent.spawn({ ...spawn('Explore', 'look around'), tool_use_id: 'agent-call' })
  await $.tool.call({ tool: 'Read', file_path: '/x/sub.ts', tool_use_id: 'sub-read', agentId: 'ag1' } as never)
  await endTurn($)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /^Mods ×1 · ~11k Tokens Saved \(Est\.\)$/ })).toBeDefined()
  expect(await ui.find({ text: /^Input-router: File lead\.ts -> Haiku Notes/ })).toBeDefined()
  // The card: its own read on Sonnet (5.4k tokens kept out, one cache write, less the Haiku notes' bill) and the swap.
  expect(await ui.find({ text: /^Net \+\$0\.52$/ })).toBeDefined()
  expect(await ui.find({ text: /^Mini Reader$/ })).toBeDefined() // the lead's helper, beside the subagent
  expect(await ui.find({ text: /^Haiku · ×1$/ })).toBeDefined()
  expect(await ui.find({ text: /far\.ts/ })).toBeUndefined()
  await ui.press({ key: 'card-ag1' })
  expect(await ui.find({ text: /^Input-router: File sub\.ts -> Haiku Notes/ })).toBeDefined()
  expect(await ui.find({ text: /^Model-router: Opus 5\.5 -> Haiku 5\.5\s+~\$0\.50 Saved/ })).toBeDefined()
  await ui.unmount()
})

test('All chats: open chats with task and tokens, waiting first; records a day old are deleted', async ($, on) => {
  const other = (id: string, o: Record<string, unknown>) => ({ id, name: id, status: 'running', doing: 'Bash run tests', task: null, saved: 0, at: NOW, ended: false, ...o })
  const store = logHost(on, notes('lead-read', 'lead.ts', 12_000, 1200), {
    [`${CHAT_PREFIX}alpha`]: other('alpha', { task: '2/5', saved: 3000 }),
    [`${CHAT_PREFIX}beta`]: other('beta', { status: 'waiting' }),
    [`${CHAT_PREFIX}gone`]: other('gone', { ended: true }),
    [`${CHAT_PREFIX}old`]: other('old', { at: NOW - 25 * 60 * 60_000 }),
  })
  await endTurn($)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  await ui.press({ key: 'tab-all' })
  // A summary card on top, a tree down to one card per chat, waiting first.
  expect(await ui.find({ text: /^Open Chats · 3 · 1 Running · 1 Waiting$/ })).toBeDefined()
  expect(await ui.find({ key: 'tree-chats' })).toBeDefined()
  const titles = (await ui.findAll({ text: /^(alpha|beta|demo|gone|old)$/ })).map((t) => t.text)
  expect(titles).toEqual(['beta', 'alpha', 'demo']) // demo is this chat's own record
  expect(await ui.find({ text: /^◆ Waiting on You$/ })).toBeDefined()
  expect(await ui.find({ text: /^● Running · Task 2\/5$/ })).toBeDefined()
  expect(await ui.find({ text: /^~3k Tokens Saved \(Est\.\)$/ })).toBeDefined()
  expect(await ui.find({ text: /^○ Idle$/ })).toBeDefined()
  expect(store.has(`${CHAT_PREFIX}old`)).toBe(false)
  expect((store.get(`${CHAT_PREFIX}sess-1`) as { saved: number }).saved).toBe(10_800)
  await ui.unmount()
  // Too narrow for three cards: one line per chat under the same tree.
  const narrow = await $.ui.mount({ ...pane(40), surface: 'terminal' })
  await narrow.press({ key: 'tab-all' })
  expect(await narrow.find({ text: /^◆ Waiting on You · beta · Bash run tests/ })).toBeDefined()
  expect(await narrow.find({ text: /^● Running · alpha · Task 2\/5 · Bash run tests · ~3k Tokens Saved/ })).toBeDefined()
  expect(await narrow.find({ text: /^└─$/ })).toBeDefined()
  await narrow.unmount()
})

test('Today: estimates by mod and by chat, yesterday left out', async ($, on) => {
  logHost(
    on,
    [
      notes('a', 'a.ts', 12_000, 2000),
      notes('b', 'b.ts', 6000, 1000, { session: 'sess-2' }),
      swap('c', -0.15, { session: 'sess-2' }),
      notes('d', 'd.ts', 400_000, 1000, { ts: '2026-12-10T11:00:00.000Z' }),
    ].join('\n'),
  )
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  await ui.press({ key: 'tab-today' })
  expect(await ui.find({ text: /^Today · Estimated Savings$/ })).toBeDefined()
  expect(await ui.find({ text: /^~15k Tokens Saved · ~\$0\.15 Extra \(Est\.\)$/ })).toBeDefined()
  expect(await ui.find({ text: /^Haiku Helpers Used 18k In · 1k Out · ~\$0\.002$/ })).toBeDefined()
  expect(await ui.find({ text: /^Input-router ×2$/ })).toBeDefined()
  expect(await ui.find({ text: /^Model-router ×1$/ })).toBeDefined()
  expect(await ui.find({ text: /^~\$0\.15 Extra$/ })).toBeDefined()
  expect(await ui.find({ text: /^sess-2 ×2$/ })).toBeDefined()
  await ui.unmount()
})

test('a missing savings log is not an error: Today says so and the other tabs still draw', async ($, on) => {
  logHost(on, null)
  await endTurn($)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /^Mods ×/ })).toBeUndefined()
  await ui.press({ key: 'tab-today' })
  expect(await ui.find({ text: /^No Savings Log Yet$/ })).toBeDefined()
  await ui.press({ key: 'tab-all' })
  expect(await ui.find({ text: /^Open Chats · 1 · 0 Running · 0 Waiting$/ })).toBeDefined()
  await ui.unmount()
})

test('a bad line in the log is skipped and the rest still counts', async ($, on) => {
  logHost(on, ['{broken', notes('a', 'a.ts', 12_000, 2000), 'null', '"text"'].join('\n'))
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  await ui.press({ key: 'tab-today' })
  expect(await ui.find({ text: /^Input-router ×1$/ })).toBeDefined()
  expect(await ui.find({ text: /Could Not Be Read/ })).toBeUndefined()
  await ui.unmount()
})

// ---------------------------------------------------------------- the 0.8.0 layout

/** A rough text picture of a drawn tree: columns stack, rows sit side by side at their widths. */
const paint = (n: unknown, avail: number): string[] => {
  const clip = (s: string, w: number) => [...s].slice(0, Math.max(0, w)).join('')
  if (typeof n === 'string' || typeof n === 'number') return [clip(String(n), avail)]
  if (!isDrawn(n)) return []
  const p = n.props ?? {}
  if (n.type === 'Text') return [clip(textOf(n), avail)]
  if (n.type === 'Button') return [clip(String(p.label ?? ''), avail)]
  if (n.type === 'Client') return [clip('┄'.repeat(typeof p.width === 'number' ? p.width : avail), avail)]
  if (n.type !== 'Box') return []
  const w = Math.min(avail, typeof p.width === 'number' ? p.width : avail)
  const border = p.borderStyle ? 1 : 0
  const inner = w - 2 * border - 2 * spaceOf(p.paddingX ?? p.padding)
  const kids = (n.children ?? []).filter(c => c !== null && c !== undefined && c !== false && c !== '')
  let lines: string[] = []
  if (p.flexDirection === 'column') {
    for (const k of kids) lines.push(...paint(k, inner))
  } else {
    const gap = spaceOf(p.columnGap ?? p.gap)
    let left = inner
    const cols: { lines: string[]; w: number }[] = []
    for (const k of kids) {
      const kl = paint(k, left)
      const kw = isDrawn(k) && typeof k.props?.width === 'number' ? Math.min(left, k.props.width as number) : Math.max(0, ...kl.map(cellsOf))
      cols.push({ lines: kl, w: kw })
      left = Math.max(0, left - kw - gap)
    }
    const h = Math.max(0, ...cols.map(c => c.lines.length))
    for (let i = 0; i < h; i += 1) lines.push(cols.map(c => (c.lines[i] ?? '').padEnd(c.w)).join(' '.repeat(gap)).trimEnd())
  }
  lines = [...Array(spaceOf(p.marginTop)).fill(''), ...lines, ...Array(spaceOf(p.marginBottom)).fill('')]
  if (!border) return lines.map(l => clip(l, w))
  return [`┌${'─'.repeat(w - 2)}┐`, ...lines.map(l => `│${clip(l, w - 2).padEnd(w - 2)}│`), `└${'─'.repeat(w - 2)}┘`]
}

test('the effort gauge has five boxes, all filled at max', async ($, on) => {
  engine(on)
  on('turn.step', async function* () {
    return { turnId: 'E1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'claude-opus-5-5' } }
  })
  for (const [effort, gauge] of [['max', '▮▮▮▮▮'], ['low', '▮▯▯▯▯'], ['xhigh', '▮▮▮▮▯']] as const) {
    const s = $.turn.step({ turnId: 'E1', index: 0, model: 'claude-opus-5-5', messageCount: 1, effort } as never)
    for await (const _ of s) void _
    await s.result
    const ui = await $.ui.mount({ ...pane(101), surface: 'terminal' })
    expect(textOf(await ui.drawn())).toContain(gauge)
    await ui.unmount()
  }
})

test('at 101 columns the lead sits beside the gate, then the agent tree, last turn and log; at 70 they stack', async ($, on) => {
  await busySession($, on)
  const order = ['· Main', '· Permissions', 'Agents ·', 'Last Turn ', 'Session Log']
  const wide = await $.ui.mount({ ...pane(101), surface: 'terminal' })
  const pic = paint(await wide.drawn(), 101)
  const rowOf = (s: string) => pic.findIndex(l => l.includes(s))
  const rows = order.map(rowOf)
  expect(rows.every(r => r >= 0)).toBe(true)
  expect(rows[0]).toBe(rows[1]) // lead and gate headings share a line
  expect(rows[2]! > rows[1]! && rows[3]! > rows[2]! && rows[4]! > rows[3]!).toBe(true)
  const boxes = (await wide.findAll({ type: 'Box' })).map(b => b.props.width)
  expect(boxes).toContain(58) // the lead: max(58, 58% of 101)
  expect(boxes).toContain(42) // the gate: the rest less a 1-column gap
  expect(await wide.find({ key: 'tree-agents' })).toBeDefined()
  await wide.unmount()
  const narrow = await $.ui.mount({ ...pane(70), surface: 'terminal' })
  const pic70 = paint(await narrow.drawn(), 70)
  const at = (s: string) => pic70.findIndex(l => l.includes(s))
  expect(at(order[1]!)).toBeGreaterThan(at(order[0]!)) // the gate is under the lead
  await narrow.unmount()
})

test('a nested agent shows as a row in its parent card, not as a card of its own', async ($, on) => {
  engine(on)
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: `nest${++n}` }))
  await $.turn.start({ text: 'go', turnId: 'N1' })
  await $.agent.spawn(spawn('general-purpose', 'Plan the migration'))
  await $.agent.spawn({ ...spawn('Explore', 'Find the old callers'), parentAgentId: 'nest1' } as never)
  const ui = await $.ui.mount({ ...pane(101), surface: 'terminal' })
  expect(await ui.find({ key: 'card-nest2' })).toBeDefined() // a row with its own hotkey
  expect(await ui.find({ text: /^└─$/ })).toBeDefined()
  expect(await ui.find({ text: /^Explore · Sonnet 5\.5$/ })).toBeUndefined() // no card title of its own
  expect(await ui.find({ text: /^General-purpose · Sonnet 5\.5$/ })).toBeDefined()
  await ui.unmount()
})

test('agents whose parents loop or are missing still get cards, each drawn once', async ($, on) => {
  engine(on)
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: `x${++n}` }))
  await $.turn.start({ text: 'go', turnId: 'C1' })
  await $.agent.spawn({ ...spawn('general-purpose', 'Alpha cycle agent'), parentAgentId: 'x2' } as never)
  await $.agent.spawn({ ...spawn('general-purpose', 'Bravo cycle agent'), parentAgentId: 'x1' } as never)
  await $.agent.spawn({ ...spawn('general-purpose', 'Charlie self parent'), parentAgentId: 'x3' } as never)
  await $.agent.spawn({ ...spawn('general-purpose', 'Delta ghost parent'), parentAgentId: 'ghost' } as never)
  const ui = await $.ui.mount({ ...pane(101), surface: 'terminal' })
  for (const id of ['x1', 'x2', 'x3', 'x4']) expect((await ui.findAll({ key: `card-${id}` })).length).toBe(1)
  await ui.unmount()
})

test('a long list is cut by whole agents before hotkeys are given out, every cut row counted, the last child closed with └─', { options: { maxCards: 1 } }, async ($, on) => {
  engine(on)
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: `m${++n}` }))
  await $.turn.start({ text: 'go', turnId: 'L1' })
  for (let i = 1; i <= 10; i += 1) {
    await $.agent.spawn(spawn('general-purpose', `Direct agent number ${i}`))
    await $.agent.spawn({ ...spawn('Explore', `Nested child of ${i}`), parentAgentId: `m${2 * i - 1}` } as never)
  }
  const ui = await $.ui.mount({ ...pane(101), surface: 'terminal' })
  expect(await ui.find({ text: /^\+8 Earlier$/ })).toBeDefined() // 4 agents and their 4 children
  expect(await ui.find({ key: 'card-m8' })).toBeUndefined()
  expect((await ui.find({ key: 'card-m9' }))?.props.hotkey).toBe('1') // keys start at the first drawn row
  expect((await ui.find({ key: 'card-m17' }))?.props.hotkey).toBe('9')
  expect((await ui.find({ key: 'card-m18' }))?.props.hotkey).toBeUndefined()
  expect(await ui.find({ text: /^1-9 Expand$/ })).toBeDefined()
  const pic = paint(await ui.drawn(), 101)
  const line = (s: string) => pic.find(l => l.includes(s)) ?? ''
  for (let i = 5; i <= 10; i += 1) expect(line(`Nested child of ${i}`)).toContain('└─')
  expect(line('Direct agent number 5')).toContain('├─')
  expect(line('Direct agent number 10')).toContain('└─')
  await ui.unmount()
})

test("beside the lead, an open gate row wraps its command instead of cutting it short", async ($, on) => {
  engine(on)
  on('tool.check', () => ({ decision: 'allow' }))
  const cmd = 'git log --format=%H --author=someone --since=yesterday --stat -- packages/loader/src tests/fixtures docs'
  await $.tool.check({ tool: 'Bash', input: { command: cmd }, tool_use_id: 'w1' })
  const ui = await $.ui.mount({ ...pane(101), surface: 'terminal' })
  await ui.press({ key: 'gate-shell' })
  expect(await ui.find({ text: cmd })).toBeDefined() // the whole command, not cut to the gate's width
  await ui.unmount()
})

test('Today draws a total card with a tree down to By Mod and By Chat; All Chats with none says so', async ($, on) => {
  logHost(on, [notes('a', 'a.ts', 12_000, 2000), swap('c', -2.17)].join('\n'))
  const ui = await $.ui.mount({ ...pane(101), surface: 'terminal' })
  await ui.press({ key: 'tab-today' })
  expect(await ui.find({ key: 'tree-today' })).toBeDefined()
  expect(await ui.find({ text: /^By Mod/ })).toBeDefined()
  expect(await ui.find({ text: /^By Chat/ })).toBeDefined()
  expect(await ui.find({ text: /~\$2\.17 Extra/ })).toBeDefined() // a dearer model is extra, never a negative saving
  expect(await ui.find({ text: /-\$|Saved -|~-/ })).toBeUndefined()
  await ui.unmount()
})


test("a saving is priced at the helped agent's model for each later request until a compaction, less the helper's bill", () => {
  const [s] = parseSavings(notes('n1', 'a.ts', 101_000, 1000, { helper: { model: 'claude-haiku-5-5', in: 20_000, out: 2000, calls: [{ in: 20_000, out: 2000 }] } }))
  if (!s) throw new Error('no record')
  const later = Array.from({ length: 10 }, (_, i) => s.at + i + 1)
  const helper = 20_000 * 0.1e-6 + 2000 * 0.5e-6
  const near = (x: number | null, y: number) => expect(Math.abs((x ?? NaN) - y)).toBeLessThan(1e-9)
  // Opus 5.5: one cache write (2x of $4/M), then nine reads at 0.05x.
  near(netUsd(s, { model: 'claude-opus-5-5', stepAt: later }), 100_000 * 4e-6 * (2 + 0.05 * 9) - helper)
  // A compaction three requests in: the rest never read it.
  near(netUsd(s, { model: 'claude-opus-5-5', stepAt: later, clearedAt: s.at + 3 }), 100_000 * 4e-6 * (2 + 0.05 * 2) - helper)
  near(netUsd(s, { model: 'claude-haiku-5-5', stepAt: [] }), 100_000 * 0.1e-6 * 2 - helper)
  expect(netUsd(s, { model: 'jev-1', stepAt: [] })).toBeNull()
})

test("savings-proof's rules: a helper total with no call list is priced at Haiku's short tier, and Stably's saved output tokens at the output price once", () => {
  const near = (x: number | null | undefined, y: number) => expect(Math.abs((x ?? NaN) - y)).toBeLessThan(1e-9)
  const [h] = parseSavings(notes('n2', 'b.ts', 50_000, 1000, { helper: { model: 'claude-haiku-5-5', in: 150_000, out: 4000 } }))
  if (!h) throw new Error('no record')
  near(h.helperUsd, 150_000 * 0.1e-6 + 4000 * 0.5e-6)
  const line = JSON.stringify({ ts: new Date().toISOString(), session: 'c1', tool_use_id: 'st1', mod: 'stably', action: 'shorter answer', before: 3000, after: 1000, stably: { effort: 'low' } })
  const [o] = parseSavings(line)
  if (!o) throw new Error('no record')
  near(netUsd(o, { model: 'claude-opus-5-5', stepAt: [o.at + 1, o.at + 2, o.at + 3] }), 2000 * 20e-6)
})

test('a Haiku verifier pays more for input-router notes than they save it: its card shows the net extra', async ($, on) => {
  logHost(on, notes('v-read', 'v.ts', 9430, 1240, { helper: { model: 'claude-haiku-5-5', in: 19_952, out: 3548, calls: [{ in: 19_952, out: 3548 }] } }))
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'v1' }))
  await $.agent.spawn({ ...spawn('verifier', 'Check the build'), tool_use_id: 'spawn-v' })
  await $.tool.call({ tool: 'Read', file_path: '/x/v.ts', tool_use_id: 'v-read', agentId: 'v1' } as never)
  await endTurn($)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  // 8.2k Haiku tokens kept out are worth $0.0016; the Haiku notes cost $0.0038.
  expect(await ui.find({ text: /^Net -\$0\.002$/ })).toBeDefined()
  expect(await ui.find({ text: /Tokens Saved/ })).toBeUndefined()
  await ui.press({ key: 'card-v1' })
  expect(await ui.find({ text: /^Input-router: File v\.ts -> Haiku Notes .* · Net -\$0\.002 \(Est\.\)$/ })).toBeDefined()
  await ui.unmount()
})

test("input-router's hand-offs for the lead draw as a helper card under it: reading, then done; a subagent's stay off it", async ($, on) => {
  logHost(on, null)
  const card = (id: string, phase: string, o: Record<string, unknown> = {}) => ({
    id, session: 'sess-1', part: 'file', tool: 'Read', label: 'core.ts', where: 'C:\\x\\core.ts', before: 9430, after: phase === 'working' ? null : 1240,
    requests: 1, answered: 0, usd: null, startedAt: NOW - 5000, endedAt: NOW, phase, state: '', notes: '', detail: null, full: null, ...o,
  })
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 's1' }))
  // input-router's own state, as its pane keeps it.
  let irCards: unknown[] = [card('c1', 'working'), card('c9', 'done', { session: 'sess-2', label: 'other.ts' })]
  on('state.get', (_$, e, next) => (e.plugin === 'input-router' ? ({ value: { value: irCards } } as never) : next(e)))
  await endTurn($)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /^Mini Reader$/ })).toBeDefined()
  expect(await ui.find({ text: /^core\.ts$/ })).toBeDefined()
  expect(await ui.find({ text: /^◐ Reading$/ })).toBeDefined()
  expect(await ui.find({ text: /other\.ts/ })).toBeUndefined()
  expect(await ui.find({ text: /1 Helper/ })).toBeDefined()
  await ui.unmount()

  irCards = [card('c1', 'done')]
  await endTurn($)
  const done = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await done.find({ text: /^✓ Done$/ })).toBeDefined()
  await done.unmount()

  // A file a subagent read is that subagent's hand-off, not the lead's.
  await $.agent.spawn(spawn('Explore', 'look'))
  await $.tool.call({ tool: 'Read', file_path: 'C:/x/core.ts', tool_use_id: 'sr', agentId: 's1' } as never)
  await endTurn($)
  const sub = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await sub.find({ text: /^Mini Reader$/ })).toBeUndefined()
  await sub.unmount()
})

test("research-router's Haiku work for the lead draws as a Mini Researcher card beside Mini Reader; another chat's and free searches stay off it", async ($, on) => {
  logHost(on, null)
  const irCards = [{ id: 'c1', session: 'sess-1', part: 'file', tool: 'Read', label: 'core.ts', where: 'C:\\x\\core.ts', before: 9430, after: 1240, requests: 1, answered: 1, usd: null, startedAt: NOW - 9000, endedAt: NOW - 8000, phase: 'done', state: '', notes: '', detail: null, full: null }]
  let runs: unknown[] = [{ id: 1, session: 'sess-1', at: NOW - 4000, question: 'best ssd 2026', mode: 'quick', status: 'working', step: 'Searching', tools: [], sources: [], agents: [] }]
  const autos = [
    { at: NOW - 7000, session: 'sess-1', query: 'free one', status: 'kept', before: 900, after: 900, note: 'small already' },
    { at: NOW - 6000, session: 'sess-2', query: 'other chat', status: 'shortened', before: 3000, after: 800, cost: 0.001 },
  ]
  // research-router keeps runs and auto in atoms with a shape: stored as { shape, value }.
  on('state.get', (_$, e, next) => {
    if (e.plugin === 'input-router') return { value: { value: irCards } } as never
    if (e.plugin === 'research-router' && e.key === 'runs') return { value: { value: { shape: 'runs-2', value: runs } } } as never
    if (e.plugin === 'research-router' && e.key === 'auto') return { value: { value: { shape: 'auto-1', value: autos } } } as never
    return next(e)
  })
  await endTurn($)
  const ui = await $.ui.mount({ ...pane(80), surface: 'terminal' })
  expect(await ui.find({ text: /^Mini Reader$/ })).toBeDefined()
  expect(await ui.find({ text: /^Mini Researcher$/ })).toBeDefined()
  expect(await ui.find({ text: /^best ssd 2026$/ })).toBeDefined()
  expect(await ui.find({ text: /^◐ Researching$/ })).toBeDefined()
  expect(await ui.find({ text: /2 Helpers/ })).toBeDefined()
  expect(await ui.find({ text: /other chat|free one/ })).toBeUndefined()
  await ui.unmount()

  runs = [{ ...(runs[0] as object), status: 'done', secs: 3, before: 20000, after: 900, cost: 0.004 }]
  await endTurn($)
  const done = await $.ui.mount({ ...pane(80), surface: 'terminal' })
  expect(await done.find({ text: /^◐ Researching$/ })).toBeUndefined()
  expect(await done.find({ text: /^Mini Researcher$/ })).toBeDefined()
  await done.unmount()
})

test('Mods: one row per mod with its Title Case name and switch fits every width on every surface', async ($, on) => {
  const D = 'C:/Users/me/.claude'
  const about = 'Reads each prompt, picks the effort level it needs, and offers to switch to that level or sets it by itself in auto mode. /effort-optimizer off stops it for this chat.'
  const names = ['efficient-browser-use', 'effortless', 'flightdeck', 'input-router', 'task-budget']
  const files: Record<string, string> = {
    [`${D}/plugins/installed_plugins.json`]: JSON.stringify({ plugins: Object.fromEntries(names.map(n => [`${n}@tsm`, [{ scope: n === 'task-budget' ? 'project' : 'user', installPath: `C:/p/${n}` }]])) }),
    [`${D}/settings.json`]: JSON.stringify({ enabledPlugins: { 'effortless@tsm': false } }),
    ...Object.fromEntries(names.map(n => [`C:/p/${n}/hooks/hooks.json`, '{"modules":[]}'])),
    ...Object.fromEntries(names.map(n => [`C:/p/${n}/.claude-plugin/plugin.json`, JSON.stringify({ name: n, description: about })])),
  }
  mock.clock(on, { now: NOW })
  mock.env(on, { USERPROFILE: 'C:\\Users\\me' })
  on('session.id', () => ({ value: 'sess-1' }))
  on('session.cwd', () => ({ value: 'C:\\work' }))
  on('ui.status', () => ({ value: undefined }))
  on('store.get', () => ({ value: undefined }) as never)
  on('store.set', () => ({ value: undefined }) as never)
  on('store.keys', () => ({ value: [] }))
  on('fs.exists', (_$, e) => ({ value: slash(e.path) in files }))
  on('fs.stat', () => ({ value: { size: 0, kind: 'file' as const, mtimeMs: 1, isLink: false } }))
  on('fs.read', (_$, e) => ({ value: files[slash(e.path)] ?? '' }) as never)

  const faults: string[] = []
  for (const surface of ['terminal', 'desktop'] as const) {
    for (const columns of [24, 33, 50, 64, 72, 100, 120]) {
      const ui = await $.ui.mount({ ...pane(columns), surface })
      await ui.press({ key: 'tab-mods' })
      const tree = await ui.drawn()
      for (const f of [...spillsOf(tree, columns), ...desktopFaults(tree, [])]) faults.push(`${surface} ${columns}: ${f}`)
      expect(await ui.find({ text: /^Efficient Browser Use$/ })).toBeDefined()
      expect(await ui.find({ text: /^Mini Reader$/ })).toBeDefined()
      expect(await ui.find({ key: 'mod-switch-effortless@tsm' })).toBeDefined()
      // The terminal writes the switch in words; the desktop draws it, inside the button that takes the click.
      const drawn = JSON.stringify(tree)
      if (surface === 'terminal') expect(await ui.find({ text: /^○ Off$/ })).toBeDefined()
      else {
        expect(drawn).toContain('fill=\\"#34C759')
        expect(drawn).toContain('"alt":"○ Off"')
      }
      expect(await ui.find({ text: /^Always On$/ })).toBeDefined()
      await ui.unmount()
    }
  }
  expect(faults).toEqual([])
})

/** A path as the Mods tests key their files: the engine hands Windows paths over with backslashes. */
const slash = (p: string) => p.replace(/\\/g, '/')

test('Mods: every installed mod with its switch; off runs the plugin CLI and the switch file', async ($, on) => {
  const D = 'C:/Users/me/.claude'
  const files: Record<string, string> = {
    [`${D}/plugins/installed_plugins.json`]: JSON.stringify({
      version: 2,
      plugins: {
        'input-router@tsm': [{ scope: 'user', installPath: 'C:\\p\\ir', version: '0.4.1' }],
        'flightdeck@tsm': [{ scope: 'user', installPath: 'C:\\p\\fd', version: '0.9.0' }],
        'cache-clock@tsm': [{ scope: 'user', installPath: 'C:\\p\\cc', version: '0.3.1' }],
        'skills-only@tsm': [{ scope: 'user', installPath: 'C:\\p\\sk', version: '1.0.0' }],
      },
    }),
    [`${D}/settings.json`]: JSON.stringify({ enabledPlugins: { 'cache-clock@tsm': false, 'input-router@tsm': true } }),
    'C:/p/ir/hooks/hooks.json': '{"modules":["./register.tsx"]}',
    'C:/p/ir/.claude-plugin/plugin.json': '{"name":"input-router","version":"0.4.1","description":"Haiku reads big files for Claude"}',
    'C:/p/fd/hooks/hooks.json': '{"modules":["./register.tsx"]}',
    'C:/p/fd/.claude-plugin/plugin.json': '{"name":"flightdeck","version":"0.9.0"}',
    'C:/p/cc/hooks/hooks.json': '{"modules":["./register.tsx"]}',
    'C:/p/cc/.claude-plugin/plugin.json': '{"name":"cache-clock"}',
    'C:/p/sk/.claude-plugin/plugin.json': '{"name":"skills-only"}',
  }
  mock.clock(on, { now: NOW })
  mock.env(on, { USERPROFILE: 'C:\\Users\\me', CLAUDE_CODE_EXECPATH: 'C:\\bin\\claude.exe' })
  on('session.id', () => ({ value: 'sess-1' }))
  on('session.cwd', () => ({ value: 'C:\\work' }))
  on('ui.status', () => ({ value: undefined }))
  on('store.get', () => ({ value: undefined }) as never)
  on('store.set', () => ({ value: undefined }) as never)
  on('store.keys', () => ({ value: [] }))
  on('fs.exists', (_$, e) => ({ value: slash(e.path) in files }))
  on('fs.stat', () => ({ value: { size: 0, kind: 'file' as const, mtimeMs: 1, isLink: false } }))
  on('fs.read', (_$, e) => ({ value: files[slash(e.path)] ?? '' }) as never)
  on('fs.write', (_$, e) => ((files[slash(e.path)] = e.text), { value: undefined }))
  const runs: string[][] = []
  on('process.run', (_$, e) => (runs.push([...e.argv]), { value: { exitCode: 0, stdout: 'ok', stderr: '' } }) as never)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  await ui.press({ key: 'tab-mods' })
  expect(await ui.find({ text: /^Mods · 2 On · 1 Off$/ })).toBeDefined() // skills-only has no hooks module
  expect(await ui.find({ text: /^Always On$/ })).toBeDefined() // flightdeck itself
  expect(await ui.find({ key: 'mod-switch-cache-clock@tsm' })).toBeDefined()

  await ui.press({ key: 'mod-switch-input-router@tsm' })
  expect(runs).toEqual([['C:\\bin\\claude.exe', 'plugin', 'disable', 'input-router@tsm', '--scope', 'user']])
  expect(JSON.parse(files[`${D}/mods/switches.json`] ?? '{}')).toEqual({ 'input-router': false })
  expect(await ui.find({ text: /Mini Reader Turned Off/ })).toBeDefined()
  expect(await ui.find({ key: 'mods-reload' })).toBeDefined()
  expect(await ui.find({ text: /^Mods · 1 On · 2 Off$/ })).toBeDefined()
  expect(await ui.find({ key: 'mod-switch-input-router@tsm' })).toBeDefined() // an off row stays listed
  await ui.unmount()

  // A click on the drawn switch turns the mod back on.
  const desk = await $.ui.mount({ ...pane(64), surface: 'desktop' })
  await desk.press({ key: 'tab-mods' })
  await desk.press({ key: 'mod-switch-input-router@tsm' })
  expect(runs[1]).toEqual(['C:\\bin\\claude.exe', 'plugin', 'enable', 'input-router@tsm', '--scope', 'user'])
  expect(await desk.find({ text: /^Mods · 2 On · 1 Off$/ })).toBeDefined()
  await desk.unmount()
})

test('Mods: a failed switch says what the CLI said and changes nothing', async ($, on) => {
  const D = 'C:/Users/me/.claude'
  const files: Record<string, string> = {
    [`${D}/plugins/installed_plugins.json`]: JSON.stringify({ plugins: { 'cache-clock@tsm': [{ scope: 'user', installPath: 'C:/p/cc' }] } }),
    'C:/p/cc/hooks/hooks.json': '{"modules":[]}',
  }
  mock.clock(on, { now: NOW })
  mock.env(on, { USERPROFILE: 'C:\\Users\\me' })
  on('session.id', () => ({ value: 'sess-1' }))
  on('session.cwd', () => ({ value: 'C:\\work' }))
  on('ui.status', () => ({ value: undefined }))
  on('store.get', () => ({ value: undefined }) as never)
  on('store.set', () => ({ value: undefined }) as never)
  on('store.keys', () => ({ value: [] }))
  on('fs.exists', (_$, e) => ({ value: slash(e.path) in files }))
  on('fs.stat', () => ({ value: { size: 0, kind: 'file' as const, mtimeMs: 1, isLink: false } }))
  on('fs.read', (_$, e) => ({ value: files[slash(e.path)] ?? '' }) as never)
  on('fs.write', (_$, e) => ((files[slash(e.path)] = e.text), { value: undefined }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: 'Plugin not found' } }) as never)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  await ui.press({ key: 'tab-mods' })
  await ui.press({ key: 'mod-switch-cache-clock@tsm' })
  expect(await ui.find({ text: /^Could Not Turn Cache Clock Off: Plugin not found$/ })).toBeDefined()
  expect(files[`${D}/mods/switches.json`]).toBeUndefined()
  expect(await ui.find({ key: 'mods-reload' })).toBeUndefined()
  await ui.unmount()
})

test('Mods: a switches file that cannot be parsed is never overwritten, and a project-scope mod gets no switch', async ($, on) => {
  const D = 'C:/Users/me/.claude'
  const broken = '{"model-router": false, "plan-progress:hidden": true,}'
  const files: Record<string, string> = {
    [`${D}/plugins/installed_plugins.json`]: JSON.stringify({
      plugins: {
        'input-router@tsm': [{ scope: 'user', installPath: 'C:/p/ir' }],
        'cache-clock@tsm': [{ scope: 'project', installPath: 'C:/p/cc' }],
      },
    }),
    [`${D}/mods/switches.json`]: broken,
    'C:/p/ir/hooks/hooks.json': '{"modules":[]}',
    'C:/p/cc/hooks/hooks.json': '{"modules":[]}',
  }
  mock.clock(on, { now: NOW })
  mock.env(on, { USERPROFILE: 'C:\\Users\\me' })
  on('session.id', () => ({ value: 'sess-1' }))
  on('session.cwd', () => ({ value: 'C:\\work' }))
  on('ui.status', () => ({ value: undefined }))
  on('store.get', () => ({ value: undefined }) as never)
  on('store.set', () => ({ value: undefined }) as never)
  on('store.keys', () => ({ value: [] }))
  on('fs.exists', (_$, e) => ({ value: slash(e.path) in files }))
  on('fs.stat', () => ({ value: { size: 0, kind: 'file' as const, mtimeMs: 1, isLink: false } }))
  on('fs.read', (_$, e) => ({ value: files[slash(e.path)] ?? '' }) as never)
  on('fs.write', (_$, e) => ((files[slash(e.path)] = e.text), { value: undefined }))
  const runs: string[][] = []
  on('process.run', (_$, e) => (runs.push([...e.argv]), { value: { exitCode: 0, stdout: '', stderr: '' } }) as never)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  await ui.press({ key: 'tab-mods' })
  expect(await ui.find({ key: 'mod-switch-cache-clock@tsm' })).toBeUndefined()
  expect(await ui.find({ text: /^Project Scope$/ })).toBeDefined()
  await ui.press({ key: 'mod-switch-input-router@tsm' })
  expect(runs.length).toBe(1) // the CLI still switched it
  expect(files[`${D}/mods/switches.json`]).toBe(broken)
  expect(await ui.find({ text: /its switch was not saved/ })).toBeDefined()
  await ui.unmount()
})

// ---------------------------------------------------------------- helper beacons (helpers.jsonl)

const beacon = (o: Record<string, unknown> = {}) =>
  JSON.stringify({
    ts: new Date(NOW - 30_000).toISOString(),
    session: 'sess-1',
    agentId: null,
    mod: 'smart-gate',
    id: 'b1',
    phase: 'start',
    label: 'Judging a command',
    model: 'claude-haiku-5-5',
    in: null,
    out: null,
    ...o,
  })
const beaconEnd = (o: Record<string, unknown> = {}) => beacon({ phase: 'end', in: 1200, out: 300, ok: true, ...o })

test('a helper beacon draws one card per mod under the lead: status, label, model, calls and tokens', async ($, on) => {
  logHost(on, null, {}, [beacon(), beaconEnd(), beacon({ id: 'b2', label: 'Judging an edit' })].join('\n'))
  await endTurn($)
  const ui = await $.ui.mount({ ...pane(101), surface: 'terminal' })
  expect(await ui.find({ text: /^smart-gate$/ })).toBeDefined()
  expect(await ui.find({ text: /^Haiku 5\.5 · ×2$/ })).toBeDefined()
  expect(await ui.find({ text: /^Judging an edit$/ })).toBeDefined()
  expect(await ui.find({ text: /^◐ Working$/ })).toBeDefined()
  expect(await ui.find({ text: /^In 1k · Out 300$/ })).toBeDefined()
  expect(await ui.find({ text: /1 Helper/ })).toBeDefined()
  await ui.unmount()
})

test('a helper beacon with a subagent\'s agentId draws under that subagent\'s card', async ($, on) => {
  logHost(on, null, {}, [beacon({ agentId: 'ag1' }), beaconEnd({ agentId: 'ag1' })].join('\n'))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'ag1' }))
  await $.turn.start({ text: 'go', turnId: 'B1' })
  await $.agent.spawn(spawn('general-purpose', 'Plan the migration'))
  await endTurn($)
  const ui = await $.ui.mount({ ...pane(101), surface: 'terminal' })
  expect(await ui.find({ text: /^smart-gate$/ })).toBeDefined()
  expect(await ui.find({ text: /^✓ Done$/ })).toBeDefined()
  const order = (await ui.findAll({ text: /^(General-purpose · Sonnet 5\.5|smart-gate)$/ })).map(n => n.text)
  expect(order).toEqual(['General-purpose · Sonnet 5.5', 'smart-gate'])
  await ui.unmount()
})

test('a start with no end turns Stale after 2 minutes, the file unchanged', async ($, on) => {
  const host = logHost(on, null, {}, beacon())
  await endTurn($)
  const early = await $.ui.mount({ ...pane(101), surface: 'terminal' })
  expect(await early.find({ text: /^◐ Working$/ })).toBeDefined()
  await early.unmount()
  await host.clock.advance(2 * 60_000)
  await endTurn($)
  const late = await $.ui.mount({ ...pane(101), surface: 'terminal' })
  expect(await late.find({ text: /^◌ Stale$/ })).toBeDefined()
  expect(await late.find({ text: /^◐ Working$/ })).toBeUndefined()
  await late.unmount()
})

test('a malformed beacon line is skipped and the good ones still draw', async ($, on) => {
  logHost(on, null, {}, ['{"ts": "2026-', 'null', '7', '', beacon({ phase: 'middle', mod: 'bad-phase' }), beacon({ ts: 'soon', mod: 'bad-time' }), beacon()].join('\n'))
  await endTurn($)
  const ui = await $.ui.mount({ ...pane(101), surface: 'terminal' })
  expect(await ui.find({ text: /^smart-gate$/ })).toBeDefined()
  expect(await ui.find({ text: /^bad-/ })).toBeUndefined()
  expect(await ui.find({ text: /1 Helper/ })).toBeDefined()
  await ui.unmount()
})

test('beacons written by other chats are ignored', async ($, on) => {
  logHost(on, null, {}, [beacon({ session: 'sess-2', mod: 'other-chat' }), beaconEnd({ session: 'sess-2', mod: 'other-chat' })].join('\n'))
  await endTurn($)
  const ui = await $.ui.mount({ ...pane(101), surface: 'terminal' })
  expect(await ui.find({ text: /other-chat/ })).toBeUndefined()
  expect(await ui.find({ text: /Helper/ })).toBeUndefined()
  await ui.unmount()
})

import { textView } from '../hooks/textview'

test('text view: idle chat prints every section', () => {
  const t = textView(
    {
      main: { model: 'claude-sonnet-5-5', effort: 'high', mode: 'default', steps: 3, isRunning: false },
      usage: { ...DEFAULT_USAGE, pct: 42, tokens: 84000, window: 200000, costUsd: 1.5 },
      architect: DEFAULT_ARCHITECT,
      gate: DEFAULT_GATE,
      agents: [],
      log: [{ at: 1000, who: 'You', text: 'hello', agentId: null, kind: 'info' }],
      turn: DEFAULT_TURN,
      receipt: null,
    },
    5000,
  )
  expect(t).toContain('Sonnet 5.5 · Main')
  expect(t).toContain('Effort High')
  expect(t).toContain('42%')
  expect(t).toContain('No consults yet.')
  expect(t).toContain('None yet.')
  expect(t).toContain('You: hello')
})

import { liveChanged, liveFile, liveOf } from '../hooks/live'

test('live record: metrics only, safe file name, change test ignores the time', () => {
  const chat = { id: 'a/b c', name: 'repo', status: 'running', doing: 'Edit x.ts', task: null, saved: 5, at: 100, ended: false } as const
  const main = { model: 'Sonnet', effort: 'Medium', mode: 'Auto', steps: 1, isRunning: true }
  const usage = { pct: 9, tokens: 86000, window: 1_000_000, costUsd: 0.17, limits: [{ kind: '5h', pct: 18 }] }
  const rec = liveOf(chat as never, main as never, usage as never, [{ endedAt: null }, { endedAt: 5 }] as never)
  expect(rec.agentsRunning).toBe(1)
  expect(rec.agentsTotal).toBe(2)
  expect(rec.limits[0].resetsAt).toBeNull()
  expect(liveFile('a/b c')).toBe('/mnt/project-files/flightdeck-live/a_b_c.json')
  expect(liveChanged(rec, { ...rec, at: 999 })).toBe(false)
  expect(liveChanged(rec, { ...rec, ctxPct: 10 })).toBe(true)
})
