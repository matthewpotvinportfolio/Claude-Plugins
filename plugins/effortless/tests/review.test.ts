import { describe, expect, test } from 'claude-code/testing'
import { parseOutcomes, withFixup, withOutcome, FIXUP_WINDOW_MS, type Outcome } from '../hooks/outcomes'
import { casesFromLessons, fromGrades, keepLessons, lessonLines, mergeCases, parseGrades, pickTasks, reviewPrompt, takeBack } from '../hooks/review'
import { lessonsFor, tally, withLesson, type Lesson } from '../hooks/lessons'

const NOW = Date.UTC(2026, 11, 12)
const outcome = (text: string, effort: string, extra: Partial<Outcome> = {}): Outcome => ({
  at: NOW - 1000,
  text,
  pick: { model: 'opus', effort, by: 'haiku' },
  tokens: 5000,
  ms: 60000,
  tools: 2,
  edits: 0,
  errors: 0,
  ...extra,
})

describe('outcome log', () => {
  test('a line round-trips, and a fix-up marks only a recent last line', () => {
    const list = withOutcome([], outcome('rename a variable', 'high'))
    expect(parseOutcomes(list.map(o => JSON.stringify(o)).join('\n') + '\nnot json')).toHaveLength(1)
    expect(withFixup(list, NOW)[0].fixup).toBe(true)
    expect(withFixup(list, NOW + FIXUP_WINDOW_MS + 5000)[0].fixup).toBeUndefined()
  })
})

describe('self-review', () => {
  const week = [
    outcome('rename one variable in auth.ts', 'high'),
    outcome('refactor the billing module', 'medium', { fixup: true, errors: 4 }),
    outcome('explain the grep recursive flag', 'low', { pick: { model: 'opus', effort: 'low', by: 'manual' } }),
  ]

  test('the prompt shows how each task went and the framework', () => {
    const p = reviewPrompt(week, '**Model.** rules')
    expect(p).toContain('**Model.** rules')
    expect(p).toContain('0. [opus/high by haiku]')
    expect(p).toContain('FIXUP')
  })

  test('the reply lists each lesson in one line', () => {
    const l: Lesson = { at: NOW, text: 'fetch the\n settings page', judged: { model: 'sonnet', effort: 'low' }, right: { model: 'haiku' }, source: 'review', note: 'single fetch' }
    expect(lessonLines([l])).toEqual(['- "fetch the settings page": model sonnet -> haiku (single fetch)'])
  })

  test("the judge's reason reaches the review and its lesson", () => {
    const judged = [outcome('rename one variable', 'high', { pick: { model: 'opus', effort: 'high', by: 'haiku', why: 'touches auth code', sure: 0.6 } })]
    expect(reviewPrompt(judged, '')).toContain(`judge's reason: "touches auth code", sure 0.6`)
    const { lessons } = fromGrades(judged, [{ i: 0, fit: 'medium', sure: 0.9, why: 'one line rename' }], NOW)
    const text = lessonsFor('rename one variable', lessons, NOW)
    expect(text).toContain('("touches auth code")')
    expect(text).toContain('(one line rename)')
  })

  test('a wrong model is a lesson even when the effort fit', () => {
    const judged = [outcome('explain the grep recursive flag', 'low', { pick: { model: 'opus', effort: 'low', by: 'haiku' } })]
    const g = parseGrades('{"grades":[{"i":0,"fit":"low","sure":0.9,"model":"haiku","msure":0.9,"why":"tiny"}]}', 1)
    const { lessons, cases } = fromGrades(judged, g, NOW)
    expect(lessons[0].right).toEqual({ model: 'haiku' })
    expect(cases[0].okModels).toEqual(['haiku'])
    expect(lessonsFor('explain the grep recursive flag', lessons, NOW)).toContain('opus to haiku')
  })

  test('the judge is held to the model it chose, not the one that ran', () => {
    const judged = [outcome('rename it', 'low', { pick: { model: 'opus', effort: 'low', by: 'haiku', wanted: 'sonnet' } })]
    expect(reviewPrompt(judged, '')).toContain('judge wanted sonnet')
    expect(fromGrades(judged, [{ i: 0, fit: 'low', sure: 0.9, why: '', model: 'sonnet', msure: 0.9 }], NOW).lessons).toEqual([])
  })

  test('the guard takes back only the part that made the judge worse', () => {
    const both: Lesson = { at: NOW, text: 'a task', judged: { model: 'opus', effort: 'high' }, right: { effort: 'low', model: 'haiku' }, source: 'review' }
    const old: Lesson = { ...both, at: NOW - 1 }
    expect(takeBack([old, both], NOW, false, true)).toEqual([old, { ...both, right: { effort: 'low' } }])
    expect(takeBack([both], NOW, true, false)[0].right).toEqual({ model: 'haiku' })
    expect(takeBack([both], NOW, true, true)).toEqual([])
  })

  test('grades are parsed and bad ones dropped', () => {
    const g = parseGrades('{"grades":[{"i":0,"fit":"medium","sure":0.9,"why":"tiny"},{"i":9,"fit":"low","sure":1},{"i":1,"fit":"huge","sure":1}]}', 3)
    expect(g).toEqual([{ i: 0, fit: 'medium', sure: 0.9, why: 'tiny' }])
    expect(parseGrades('no json', 3)).toEqual([])
  })

  test('only sure misses of the judge become lessons; sure grades become cases', () => {
    const grades = [
      { i: 0, fit: 'medium' as const, sure: 0.9, why: '' },
      { i: 1, fit: 'medium' as const, sure: 0.85, why: '' },
      { i: 2, fit: 'medium' as const, sure: 0.95, why: '' },
      { i: 1, fit: 'high' as const, sure: 0.5, why: '' },
    ]
    const { lessons, cases } = fromGrades(week, grades, NOW)
    // 0: high judged, fit medium. 1: medium fit medium, no lesson. 2: picked by the person, no lesson. 3: unsure.
    expect(lessons.map(l => [l.text, l.judged.effort, l.right.effort, l.source])).toEqual([['rename one variable in auth.ts', 'high', 'medium', 'review']])
    expect(cases).toHaveLength(3)
  })

  test("the person's own corrections outrank review lessons, and reviews stay out of the tally", () => {
    const own: Lesson = { at: NOW, text: 'rename the variable in auth', judged: { model: 'opus', effort: 'high' }, right: { effort: 'low' }, source: 'manual' }
    const rev: Lesson = { at: NOW, text: 'rename the variable in auth', judged: { model: 'opus', effort: 'high' }, right: { effort: 'medium' }, source: 'review' }
    const text = lessonsFor('rename the variable in auth', [rev, own], NOW)
    expect(text.indexOf('the person changed it')).toBeLessThan(text.indexOf('hindsight review'))
    expect(tally([rev, own])).toBe('high to low 1')
  })

  test('a newer review grade of a message replaces the older one', () => {
    const a: Lesson = { at: NOW - 86400000, text: 'x y z task', judged: { model: 'opus', effort: 'high' }, right: { effort: 'medium' }, source: 'review' }
    const b: Lesson = { ...a, at: NOW, right: { effort: 'low' } }
    expect(withLesson([a], b)).toEqual([b])
  })

  test('cases merge by id; corrections become cases; the guard allows small noise only', () => {
    const own: Lesson = { at: 5, text: 'm', judged: { model: 'opus', effort: 'high' }, right: { effort: 'medium' }, source: 'manual' }
    const c = casesFromLessons([own])
    expect(c[0]).toMatchObject({ id: 'mine-5', ok: ['medium'] })
    expect(mergeCases(c, [{ ...c[0], ok: ['low'] }])).toHaveLength(1)
    expect(keepLessons(60, 58)).toBe(true)
    expect(keepLessons(60, 57)).toBe(false)
  })
})

describe('which tasks the review grades', () => {
  const task = (at: number, extra: object = {}) => ({ at, text: `task number ${at}`, pick: { model: 'opus', effort: 'medium', by: 'judge' }, tokens: at, ms: 0, tools: 1, edits: 0, errors: 0, ...extra })

  test('an old task marked wrong stays among the 60, in time order', () => {
    const all = Array.from({ length: 100 }, (_, i) => task(i, i === 0 ? { fixup: true } : {}))
    const picked = pickTasks(all)
    expect(picked.length).toBe(60)
    expect(picked.map(o => o.at)).toEqual([0, ...Array.from({ length: 59 }, (_, i) => i + 41)])
    expect(reviewPrompt(all, '')).toContain('"task number 0"')
  })

  test('failed calls rank above high effort, high effort above tokens', () => {
    const all = [task(0, { errors: 1 }), task(1, { pick: { model: 'opus', effort: 'high', by: 'judge' } }), ...Array.from({ length: 60 }, (_, i) => task(i + 2))]
    const ats = pickTasks(all).map(o => o.at)
    expect(ats.slice(0, 3)).toEqual([0, 1, 4])
  })
})
