import { expect, test } from 'claude-code/testing'
import { statusText } from '../hooks/textview.ts'

const base = {
  model: 'claude-sonnet-5-5', pick: null, isAuto: true, isAutoModel: false, cacheMinutes: null, swamped: null, hot: null, suggestion: null,
  progress: null, agents: [], stats: 'nothing measured yet', settings: { bias: 0, floor: 'low', ceiling: 'max', hide: [], modelAuto: 'off', helpers: 'off' }, off: false,
}

test('status text: resting facts and no bands', () => {
  const t = statusText(base, 0)
  expect(t).toContain('Model: claude-sonnet-5-5')
  expect(t).toContain('Cache: no response seen yet')
  expect(t).not.toContain('**Bands**')
})

test('status text: bands, progress and a pick', () => {
  const t = statusText(
    { ...base, cacheMinutes: 42, swamped: 180000, pick: { model: 'sonnet', effort: 'high', why: 'a refactor', by: 'haiku' },
      progress: { phase: 'working', steps: [{ id: '1', label: 'Read', doing: 'Reading', status: 'completed' }, { id: '2', label: 'Edit', doing: 'Editing', status: 'in_progress' }] } },
    0,
  )
  expect(t).toContain('Effort: high (auto), a refactor')
  expect(t).not.toContain('next turn on')
  expect(t).toContain('warm, 42 min left')
  expect(t).toContain('Swamped: about 180k')
  expect(t).toContain('[x] Read')
  expect(t).toContain('[~] Editing')
})

test('status text: switched off', () => {
  expect(statusText({ ...base, off: true }, 0)).toContain('switched off')
})
