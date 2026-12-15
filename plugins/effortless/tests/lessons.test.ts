import { describe, expect, test } from 'claude-code/testing'
import { lessonsFor, parseLessons, readLessons, recordLesson, resetLessonCache, similarity, tally, withLesson, words, LESSON_FILE, type Lesson } from '../hooks/lessons'

const NOW = Date.UTC(2026, 11, 12)
const lesson = (text: string, judged: string, right: string, at = NOW, source: Lesson['source'] = 'manual'): Lesson => ({
  at,
  text,
  judged: { model: 'opus', effort: judged },
  right: { effort: right },
  source,
})

describe('lessons', () => {
  test('words drop filler and plurals; alike messages score higher than unlike ones', () => {
    expect([...words('Please update the mods and the skills')]).toEqual(['update', 'mod', 'skill'])
    const a = words('review the folder structure and suggest improvements')
    expect(similarity(a, words('look through the folder structure for improvements'))).toBeGreaterThan(0.4)
    expect(similarity(a, words('rename one variable'))).toBe(0)
  })

  test('a second correction of the same message replaces the first; a correction back to the pick undoes it', () => {
    const one = withLesson([], lesson('fix the band', 'high', 'low'))
    const two = withLesson(one, lesson('fix the band', 'high', 'medium', NOW + 1000))
    expect(two).toHaveLength(1)
    expect(two[0].right.effort).toBe('medium')
    expect(withLesson(two, lesson('fix the band', 'high', 'high', NOW + 2000))).toHaveLength(0)
  })

  test('the judge text lists alike corrections and the direction of all of them', () => {
    const log = [
      lesson('update the mods to fix the band issues', 'high', 'medium'),
      lesson('look through our folder structure and suggest improvements', 'high', 'medium'),
      lesson('what time is it in tokyo', 'medium', 'low'),
    ]
    const text = lessonsFor('fix the issues in the progress band mod', log, NOW)
    expect(text).toContain('update the mods to fix the band issues')
    expect(text).not.toContain('tokyo')
    expect(text).toContain('high to medium 2, medium to low 1')
    expect(lessonsFor('anything', [], NOW)).toBe('')
    expect(tally([lesson('x', 'low', 'medium', NOW, 'redo')])).toBe('low to medium 1')
  })

  test('recordLesson reads the file first, so another chat\'s lessons are kept', async () => {
    resetLessonCache()
    const files = new Map<string, string>()
    const fs = {
      exists: async (p: string) => files.has(p),
      read: async (p: string) => files.get(p) ?? '',
      write: async (p: string, t: string) => void files.set(p, t),
    }
    const path = `/home/.claude/${LESSON_FILE}`
    await readLessons(fs, '/home/.claude')
    files.set(path, JSON.stringify(lesson('other chat', 'high', 'medium')) + '\n')
    await recordLesson(fs, '/home/.claude', lesson('this chat', 'high', 'low'))
    expect(parseLessons(files.get(path)!).map(l => l.text)).toEqual(['other chat', 'this chat'])
  })
})
