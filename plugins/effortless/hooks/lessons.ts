// Self-learning for the judge. Each time the person overrules a judged pick (the effort row, the app's effort control,
// /model) or redoes an answer the judge put on low, one line goes to a log. Before each judgment the judge reads the
// past corrections most like the new message, and which way the person moves its calls, so each correction makes the
// next call closer. Pure helpers plus a few $.fs calls; nothing here throws.

export interface LessonFs {
  exists(path: string): Promise<boolean>
  read(path: string): Promise<unknown>
  write(path: string, text: string): Promise<unknown>
}

/** manual: the person set the effort; model: the person switched the model; redo: they redid an answer judged low;
 * review: the weekly self-review graded the pick with hindsight. The person's own corrections rank above review. */
export type LessonSource = 'manual' | 'model' | 'redo' | 'review'

export interface Lesson {
  at: number
  /** The start of the judged message. */
  text: string
  judged: { model: string; effort: string }
  right: { model?: string; effort?: string }
  source: LessonSource
  /** Review only: the judge's reason for the missed pick, and the review's reason against it. */
  why?: string
  note?: string
}

export const LESSON_FILE = 'mods-logs/effortless-lessons.jsonl'
const MAX_LINES = 300
const MAX_TEXT = 160
const SHOW = 5
const MIN_SIMILAR = 0.2
const TALLY_LAST = 40
// A correction more than this long after the judgment is about the next message, not this one.
export const LESSON_WINDOW_MS = 20 * 60 * 1000
// Two corrections of one judged message this close together: the second replaces the first.
const SAME_MS = 10 * 60 * 1000

const STOP = new Set(
  'the and for you that this with have from are was but not all can will your our out its into then than them they what when which who how why use make made want need just also some more any one two get got let like now please there here these those about after before over under each very much only own same such too been being were would could should does did done doing it\'s i\'m don\'t can\'t'.split(
    ' ',
  ),
)

/** The content words of a text: lowercase, three letters or more, no common filler. */
export function words(text: string): Set<string> {
  const out = new Set<string>()
  for (const w of text.toLowerCase().split(/[^\p{L}\p{N}']+/u)) {
    const t = w.replace(/^'+|'+$/g, '')
    if (t.length >= 3 && !STOP.has(t)) out.add(t.length > 3 && /[^s]s$/.test(t) ? t.slice(0, -1) : t)
  }
  return out
}

/** How alike two word sets are, 0 to 1: shared words over the geometric mean of the sizes. */
export function similarity(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0
  let shared = 0
  for (const w of a) if (b.has(w)) shared++
  return shared / Math.sqrt(a.size * b.size)
}

/** The lessons in a log's text; odd lines are skipped. */
export function parseLessons(text: string): Lesson[] {
  const out: Lesson[] = []
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    try {
      const j = JSON.parse(line) as Lesson
      if (typeof j.at !== 'number' || typeof j.text !== 'string' || !j.judged || !j.right) continue
      if (!j.right.effort && !j.right.model) continue
      out.push(j)
    } catch {
      // A half-written line is skipped.
    }
  }
  return out
}

/** The log with one lesson added: a correction of the same message soon after replaces the earlier one. */
export function withLesson(lessons: readonly Lesson[], lesson: Lesson): Lesson[] {
  const clean = { ...lesson, text: lesson.text.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT) }
  const last = lessons[lessons.length - 1]
  const same = last && last.text === clean.text && last.source === clean.source && clean.at - last.at < SAME_MS
  // A new review grade of a message replaces an older review grade of it.
  const kept = (same ? lessons.slice(0, -1) : [...lessons]).filter(l => !(clean.source === 'review' && l.source === 'review' && l.text === clean.text))
  // A correction back to what the judge picked undoes the lesson.
  const undone =
    (clean.right.effort === undefined || clean.right.effort === clean.judged.effort) &&
    (clean.right.model === undefined || clean.right.model === clean.judged.model)
  return (undone ? kept : [...kept, clean]).slice(-MAX_LINES)
}

function change(l: Lesson): string {
  const parts: string[] = []
  if (l.right.effort && l.right.effort !== l.judged.effort) parts.push(`${l.judged.effort} to ${l.right.effort} effort`)
  if (l.right.model && l.right.model !== l.judged.model) parts.push(`${l.judged.model} to ${l.right.model}`)
  return parts.join(', ')
}

function line(l: Lesson): string {
  const how = l.source === 'redo' ? 'the answer was redone, so it needed' : l.source === 'review' ? 'a hindsight review of how it went found it fit' : 'the person changed it'
  return `- "${l.text.slice(0, 110)}": judged ${l.judged.model}/${l.judged.effort}${l.why ? ` ("${l.why}")` : ''}; ${how}: ${change(l)}${l.note ? ` (${l.note})` : ''}.`
}

/** Which way the person moves the judge's effort, over the last corrections: "high to medium 6, low to medium 1". */
export function tally(lessons: readonly Lesson[]): string {
  const moves = new Map<string, number>()
  for (const l of lessons.filter(l => l.source !== 'review' && l.right.effort && l.right.effort !== l.judged.effort).slice(-TALLY_LAST)) {
    const key = `${l.judged.effort} to ${l.right.effort}`
    moves.set(key, (moves.get(key) ?? 0) + 1)
  }
  return [...moves].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')
}

/**
 * The lesson text for one new message: the past corrections most like it (newer ones first on a tie), and the
 * direction of the person's recent corrections. '' when there is nothing to learn from.
 */
export function lessonsFor(message: string, lessons: readonly Lesson[], now: number): string {
  if (!lessons.length) return ''
  const mine = words(message)
  const day = 24 * 60 * 60 * 1000
  const alike = lessons
    .map(l => ({ l, sim: similarity(mine, words(l.text)) }))
    .filter(x => x.sim >= MIN_SIMILAR)
    // The person's own corrections outrank the review's.
    .map(x => ({ ...x, score: x.sim + 0.1 * Math.exp(-(now - x.l.at) / (14 * day)) - (x.l.source === 'review' ? 0.15 : 0) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, SHOW)
    .map(x => line(x.l))
  const dir = tally(lessons)
  const out: string[] = []
  if (alike.length) out.push(`Corrections to past calls like this one (the person's own beat a review's):\n${alike.join('\n')}`)
  if (dir) out.push(`Direction of the person's last effort corrections: ${dir}.`)
  return out.join('\n')
}

// Other chats write the same log: a read is kept a minute, and a write always reads the file first.
const CACHE_MS = 60 * 1000
let cached: { path: string; at: number; lessons: Lesson[] } | null = null

/** The log (kept a minute between reads). */
export async function readLessons(fs: LessonFs, claudeDir: string, fresh = false): Promise<Lesson[]> {
  const path = `${claudeDir}/${LESSON_FILE}`
  if (!fresh && cached?.path === path && Date.now() - cached.at < CACHE_MS) return cached.lessons
  let lessons: Lesson[] = []
  try {
    if (await fs.exists(path)) lessons = parseLessons(String(await fs.read(path)))
  } catch {
    lessons = []
  }
  cached = { path, at: Date.now(), lessons }
  return lessons
}

/** Adds one lesson to the log. Returns the log as it now stands. */
export async function recordLesson(fs: LessonFs, claudeDir: string, lesson: Lesson): Promise<Lesson[]> {
  try {
    const path = `${claudeDir}/${LESSON_FILE}`
    const lessons = withLesson(await readLessons(fs, claudeDir, true), lesson)
    cached = { path, at: Date.now(), lessons }
    await fs.write(path, lessons.map(l => JSON.stringify(l)).join('\n') + '\n')
    return lessons
  } catch {
    return cached?.lessons ?? []
  }
}

/** For tests: forget the cached log. */
export function resetLessonCache(): void {
  cached = null
}
