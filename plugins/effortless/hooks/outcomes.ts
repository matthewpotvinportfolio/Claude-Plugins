// What each typed task actually turned out to be, for the weekly self-review: the pick it ran on, what it cost, how
// many tools and file edits it took, how many tool calls failed, and whether the person's next message said it was
// wrong. One line per main-chat turn in ~/.claude/mods-logs/effortless-outcomes.jsonl. Nothing here throws.

import type { LessonFs } from './lessons.ts'

export interface Outcome {
  at: number
  /** The start of the typed message. */
  text: string
  /** why and sure are the judge's own reason and confidence; absent for the person's picks and older lines. */
  pick: { model: string; effort: string; by?: string; why?: string; sure?: number; wanted?: string }
  /** Weighted tokens of the main thread's requests in the turn. */
  tokens: number
  ms: number
  tools: number
  edits: number
  errors: number
  /** The next message said the answer was wrong or did not work. */
  fixup?: boolean
}

export const OUTCOME_FILE = 'mods-logs/effortless-outcomes.jsonl'
const MAX_LINES = 500
const MAX_TEXT = 200
// A fix-up later than this is about something else.
export const FIXUP_WINDOW_MS = 30 * 60 * 1000

export function parseOutcomes(text: string): Outcome[] {
  const out: Outcome[] = []
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    try {
      const j = JSON.parse(line) as Outcome
      if (typeof j.at === 'number' && typeof j.text === 'string' && j.pick && typeof j.pick.effort === 'string') out.push(j)
    } catch {
      // A half-written line is skipped.
    }
  }
  return out
}

export function withOutcome(list: readonly Outcome[], o: Outcome): Outcome[] {
  return [...list, { ...o, text: o.text.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT) }].slice(-MAX_LINES)
}

/** The log with its newest line marked as fixed up, when it is recent enough; unchanged otherwise. */
export function withFixup(list: readonly Outcome[], now: number): Outcome[] {
  const last = list[list.length - 1]
  if (!last || last.fixup || now - last.at > FIXUP_WINDOW_MS) return [...list]
  return [...list.slice(0, -1), { ...last, fixup: true }]
}

/** The outcomes since a time. */
export function since(list: readonly Outcome[], from: number): Outcome[] {
  return list.filter(o => o.at >= from)
}

async function readAll(fs: LessonFs, claudeDir: string): Promise<Outcome[]> {
  const path = `${claudeDir}/${OUTCOME_FILE}`
  try {
    return (await fs.exists(path)) ? parseOutcomes(String(await fs.read(path))) : []
  } catch {
    return []
  }
}

async function writeAll(fs: LessonFs, claudeDir: string, list: Outcome[]): Promise<void> {
  await fs.write(`${claudeDir}/${OUTCOME_FILE}`, list.map(o => JSON.stringify(o)).join('\n') + '\n')
}

/** Adds one outcome. Reads the file first, so other chats' lines are kept. */
export async function recordOutcome(fs: LessonFs, claudeDir: string, o: Outcome): Promise<void> {
  try {
    await writeAll(fs, claudeDir, withOutcome(await readAll(fs, claudeDir), o))
  } catch {
    // Logging never breaks a turn.
  }
}

/** Marks the newest outcome as fixed up. */
export async function flagFixup(fs: LessonFs, claudeDir: string, now: number): Promise<void> {
  try {
    const list = await readAll(fs, claudeDir)
    const next = withFixup(list, now)
    if (next[next.length - 1]?.fixup !== list[list.length - 1]?.fixup) await writeAll(fs, claudeDir, next)
  } catch {
    // As above.
  }
}

export async function readOutcomes(fs: LessonFs, claudeDir: string): Promise<Outcome[]> {
  return readAll(fs, claudeDir)
}

// A message the app sent by itself: nothing the person typed, so never logged. A reminder
// put in front of a typed message is not one: what is left after it is the person's.
export function isAppNotice(text: string): boolean {
  const rest = text.replace(/^(\s*<system-reminder>[\s\S]*?<\/system-reminder>)+/, '').trim()
  return rest === '' || /^<(system-reminder|side-sessions-event|ci-monitor-event|task-notification)>/.test(rest)
}
