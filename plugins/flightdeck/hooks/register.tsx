import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderChildren } from 'claude-code'

import type { AgentCard, Architect, Bucket, Check, Gate, HelperCall, Layout, LogLine, Loop, Main, ModRow, ModsView, Receipt, Roster, Turn, Usage, View, ChatRecord, Saving, Savings } from '../types'
import { textView } from './textview'
import { LIVE_DIR, LIVE_ROOT, LIVE_BEAT_MS, liveChanged, liveFile, liveOf } from './live'
import type { LiveRecord } from './live'
import { EMPTY_MODS, SELF, readMods, reloadPlugins, switchMod } from './mods'
import {
  DEFAULT_ARCHITECT,
  addCard,
  resumeCard,
  DEFAULT_GATE,
  DEFAULT_MAIN,
  DEFAULT_ROSTER,
  DEFAULT_TURN,
  DEFAULT_USAGE,
  DEFAULT_VIEW,
  EDIT_TOOLS,
  SCHEMA_VERSION,
  afterCall,
  applyStep,
  bucketOf,
  cellWidth,
  piecesThatFit,
  cardTitle,
  afterCompactHooked,
  afterCompactRead,
  afterFillRead,
  afterResponse,
  claimCompactRead,
  compactMark,
  contextFill,
  faultKey,
  forgetCompactRead,
  knowsMono,
  titleLines,
  consultTimeline,
  describeInput,
  redact,
  stripControl,
  endConsult,
  fitLegend,
  fmtClock,
  fmtDuration,
  fmtTimer,
  fmtUsd,
  plural,
  gateSummary,
  gauge,
  isAdvising,
  isLoopActive,
  kTokens,
  cardRow,
  treeSegments,
  titleCase,
  modLabel, modTitle,
  cap,
  typeLabel,
  cardsFit,
  limitLabel,
  limitOf,
  fmtResetIn,
  fmtSpeed,
  listOf,
  logRows,
  marksIn,
  momentOf,
  normalize,
  normalizeCard,
  normalizeGate,
  normalizeLog,
  noteTool,
  PALETTES,
  parseConfig,
  prettyModel,
  promptLine,
  nestedOf,
  engineText,
  handbackOf,
  adviceLine,
  receiptOf,
  recordCheck,
  settleCheck,
  shorten,
  startConsult,
  stepSpeed,
  stepLoop,
} from './core'
import type { Config, Panel } from './core'
// Our additions: the token-saving mods' log, and what the other open chats are doing.
import { BEAT_MS, CHAT_PREFIX, KEEP_MS, asksPerson, doingOf, isPlanWaiting, openChats, taskOf, toChat } from './chats'
import { EMPTY_SAVINGS, READ_LIMIT, dollars, netOf, netShort, netText, netUsd, ownerOf, parseSavings, recordText, savedText, sumOf, summarize, toHelper, toResearchHelpers, usdText, whereKey } from './savings'
import type { Reader } from './savings'
import { EMPTY_BEACONS, beaconCards, foldBeacons, markStale } from './helpers'
import type { BeaconCard } from './helpers'

const PANE = 'flightdeck'
const TITLE = 'Flightdeck'
/** Rows of agent cards before the agents panel turns into a one-line list. */
const CARD_ROWS = 3
// The Mods tab's switch, as iOS draws it: a green pill with the knob right when on, a grey one with it left when off.
const SWITCH_W = 40
const SWITCH_H = 24
const switchSvg = (isOn: boolean, isDimmed: boolean) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${SWITCH_W}" height="${SWITCH_H}" viewBox="0 0 40 24"><g opacity="${isDimmed ? 0.45 : 1}">` +
  `<rect width="40" height="24" rx="12" ${isOn ? 'fill="#34C759"' : 'fill="#787880" fill-opacity="0.45"'}/>` +
  `<circle cx="${isOn ? 28 : 12}" cy="12" r="10" fill="#fff" stroke="#000" stroke-opacity="0.12"/></g></svg>`
// Far wider than any pane, so it is drawn up to the list's own width.
const DIVIDER_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="1" viewBox="0 0 4000 1" preserveAspectRatio="none"><rect width="4000" height="1" fill="#787880" fill-opacity="0.4"/></svg>'


// ---------------------------------------------------------------- state

const meta = atom({ plugin: 'flightdeck', key: 'meta' } as const, { schemaVersion: SCHEMA_VERSION })
const main = atom({ plugin: 'flightdeck', key: 'main' } as const, DEFAULT_MAIN)
const usage = atom({ plugin: 'flightdeck', key: 'usage' } as const, DEFAULT_USAGE)
const architect = atom({ plugin: 'flightdeck', key: 'architect' } as const, DEFAULT_ARCHITECT)
const gate = atom({ plugin: 'flightdeck', key: 'gate' } as const, DEFAULT_GATE)
const agents = atom({ plugin: 'flightdeck', key: 'agents' } as const, [])
const loops = atom({ plugin: 'flightdeck', key: 'loops' } as const, [])
const log = atom({ plugin: 'flightdeck', key: 'log' } as const, [])
const turn = atom({ plugin: 'flightdeck', key: 'turn' } as const, DEFAULT_TURN)
const receipt = atom({ plugin: 'flightdeck', key: 'receipt' } as const, null)
const view = atom({ plugin: 'flightdeck', key: 'view' } as const, DEFAULT_VIEW)
const roster = atom({ plugin: 'flightdeck', key: 'roster' } as const, DEFAULT_ROSTER)
const savings = atom({ plugin: 'flightdeck', key: 'savings' } as const, EMPTY_SAVINGS)
const chats = atom({ plugin: 'flightdeck', key: 'chats' } as const, [])
/** Which subagent made a call, by the call's id: what a log record is matched with. */
const owners = atom({ plugin: 'flightdeck', key: 'owners' } as const, {})
const mods = atom({ plugin: 'flightdeck', key: 'mods' } as const, EMPTY_MODS)
/** input-router's hand-offs for the lead, read from its state: drawn as a helper in the lead's tree. */
const helpers = atom({ plugin: 'flightdeck', key: 'helpers' } as const, [])
/** The other mods' helper beacons for this chat (helpers.ts). */
const helperLog = atom({ plugin: 'flightdeck', key: 'helperLog' } as const, EMPTY_BEACONS)

type ServerBlock = { type: string; id?: string; name?: string; tool_use_id?: string }

// Every read goes through these, so a value saved under an older shape still reads.
async function getMain($: EngineInterface): Promise<Main> {
  return normalize(DEFAULT_MAIN, await read($, main))
}
async function getUsage($: EngineInterface): Promise<Usage> {
  return normalize(DEFAULT_USAGE, await read($, usage))
}
/** Whether this engine's Text takes `mono`; false when it can't say, or has no `$.session.version` to ask. */
async function readMono($: EngineInterface): Promise<boolean> {
  try {
    return knowsMono(await $.session.version())
  } catch {
    return false
  }
}
async function getArchitect($: EngineInterface): Promise<Architect> {
  const a = normalize(DEFAULT_ARCHITECT, await read($, architect))
  return { ...a, consults: listOf(a.consults), ids: listOf(a.ids), seen: listOf(a.seen) }
}
async function getGate($: EngineInterface): Promise<Gate> {
  return normalizeGate(await read($, gate))
}
async function getCards($: EngineInterface): Promise<AgentCard[]> {
  return listOf<unknown>(await read($, agents)).map(normalizeCard)
}
async function getLoops($: EngineInterface): Promise<Loop[]> {
  return listOf<Loop>(await read($, loops))
}
async function getLog($: EngineInterface): Promise<LogLine[]> {
  return normalizeLog(await read($, log))
}
async function getTurn($: EngineInterface): Promise<Turn> {
  return normalize(DEFAULT_TURN, await read($, turn))
}
async function getView($: EngineInterface): Promise<View> {
  return normalize(DEFAULT_VIEW, await read($, view))
}
async function getRoster($: EngineInterface): Promise<Roster> {
  const r = normalize(DEFAULT_ROSTER, await read($, roster))
  return { architectTypes: listOf(r.architectTypes) }
}

/** A stored shape older than this build's: drop what cannot be read, keep the rest. */
async function migrate($: EngineInterface) {
  const m = await read($, meta)
  if ((m?.schemaVersion ?? 0) >= SCHEMA_VERSION) return
  await update($, log, list => normalizeLog(list))
  await update($, agents, list => listOf<unknown>(list).map(normalizeCard))
  await update($, gate, g => normalizeGate(g))
  await update($, meta, () => ({ schemaVersion: SCHEMA_VERSION }))
}

async function say($: EngineInterface, who: string, text: string, kind: LogLine['kind'] = 'info', agentId: string | null = null) {
  const line: LogLine = { at: await $.clock.now(), who, text, kind, agentId }
  await update($, log, list => [...normalizeLog(list), line].slice(-60))
}

async function refreshStatus($: EngineInterface, cfg: Config) {
  if (!cfg.statusLine) return $.ui.status(undefined)
  const [u, a, g, cards] = await Promise.all([getUsage($), getArchitect($), getGate($), getCards($)])
  const running = cards.filter(c => c.status === 'running').length
  const s = gateSummary(g)
  const parts = [
    cards.length > 0 ? `agents ${running}/${cards.length}` : null,
    a.consults.length > 0 || a.ids.length > 0 ? `${cfg.architectLabel.toLowerCase()} ${isAdvising(a) ? 'advising' : a.consults.length}` : null,
    s.deny > 0 ? `denied ${s.deny}` : null,
  ]
  // Only fields with something to say; with none, no status entry at all.
  const shown = parts.filter(Boolean)
  $.ui.status(shown.length > 0 ? shown.join(' · ') : undefined)
}

async function whoIs($: EngineInterface, agentId: string | undefined) {
  if (!agentId) return 'main'
  const card = (await getCards($)).find(c => c.id === agentId)
  return card ? shorten(cardTitle(card), 14) : 'agent'
}

async function consultStarted($: EngineInterface, cfg: Config, id: string, via: string) {
  const t = await getTurn($)
  const moment = momentOf(t)
  const at = await $.clock.now()
  await update($, architect, a => startConsult(normalize(DEFAULT_ARCHITECT, a), { id, at, moment, via }))
  if (moment === 'before done') await update($, turn, x => ({ ...normalize(DEFAULT_TURN, x), isReviewing: true }))
  await say($, cfg.architectLabel.toLowerCase(), cfg.moments ? `${titleCase(moment)} · ${via}` : `Consulted · ${via}`, 'consult')
  await refreshStatus($, cfg)
}

async function consultEnded($: EngineInterface, cfg: Config, advice: string | null, id?: string) {
  const at = await $.clock.now()
  const first = advice ? (redact(advice).split('\n').find(l => l.trim()) ?? null) : null
  const text = first ? shorten(first.replace(/^[#>*\s-]+/, ''), 160) : null
  await update($, architect, a => endConsult(normalize(DEFAULT_ARCHITECT, a), at, text, id))
  await update($, turn, t => ({ ...normalize(DEFAULT_TURN, t), isReviewing: false }))
  await say($, cfg.architectLabel.toLowerCase(), text ? `Advice: ${shorten(text, 60)}` : 'Advice Returned', 'consult')
  await refreshStatus($, cfg)
}

async function noteAdvice($: EngineInterface, cfg: Config, advice: string) {
  await update($, architect, x => ({ ...normalize(DEFAULT_ARCHITECT, x), lastAdvice: advice }))
  await say($, cfg.architectLabel.toLowerCase(), `Advice: ${shorten(advice, 60)}`, 'consult')
}

async function isArchitectType($: EngineInterface, cfg: Config, type: string) {
  return cfg.architect.test(type) || (await getRoster($)).architectTypes.includes(type)
}

async function openPane($: EngineInterface, cfg: Config) {
  // columns apply when docked beside the transcript, rows when seated inline above the prompt.
  return $.ui.open({ id: PANE, title: TITLE, columns: cfg.paneColumns, rows: 8 })
}

async function resetAll($: EngineInterface) {
  await update($, main, m => ({ ...DEFAULT_MAIN, model: normalize(DEFAULT_MAIN, m).model, mode: normalize(DEFAULT_MAIN, m).mode }))
  await update($, architect, () => DEFAULT_ARCHITECT)
  await update($, gate, () => DEFAULT_GATE)
  await update($, agents, () => [])
  await update($, loops, () => [])
  await update($, log, () => [])
  await update($, turn, () => DEFAULT_TURN)
  await update($, receipt, () => null)
  await update($, view, () => DEFAULT_VIEW)
  await update($, owners, () => ({}))
  // Older records stay in the log: this chat's views show only what comes after the reset.
  const now = await $.clock.now()
  await update($, savings, x => ({ ...EMPTY_SAVINGS, chats: x?.chats ?? [], mods: x?.mods ?? [], since: now }))
  await update($, helperLog, () => ({ ...EMPTY_BEACONS, since: now }))
  // The context gauge waits for the next measurement rather than showing the pre-clear fill.
  await update($, usage, x => ({ ...normalize(DEFAULT_USAGE, x), pct: null, tokens: null }))
}

/**
 * Stores the compaction window for the model window `window`. A `summary` breakdown estimates locally
 * and sends no request; until the host gives one, the gauge stays on the model's window (afterCompactRead).
 */
async function readCompactWindow($: EngineInterface, window: number) {
  const r = await $.session.usage({ breakdown: 'summary' }).catch(() => null)
  await update($, usage, x => afterCompactRead(normalize(DEFAULT_USAGE, x), window, r?.context.breakdown))
}

/** The session's cost read fresh, not from the last measurement: the receipt subtracts two of these. */
async function costNow($: EngineInterface): Promise<number | null> {
  const u = await $.session.usage().catch(() => null)
  return u?.cost?.usd ?? null
}

async function noteMode($: EngineInterface, mode: string | undefined) {
  if (mode) await update($, main, m => (normalize(DEFAULT_MAIN, m).mode === mode ? normalize(DEFAULT_MAIN, m) : { ...normalize(DEFAULT_MAIN, m), mode }))
}

// ---------------------------------------------------------------- savings and chats

let ticking: unknown

async function getSavings($: EngineInterface): Promise<Savings> {
  return normalize(EMPTY_SAVINGS, await read($, savings))
}
async function getChats($: EngineInterface): Promise<ChatRecord[]> {
  return listOf<unknown>(await read($, chats)).flatMap(c => toChat(c) ?? [])
}
async function getOwners($: EngineInterface): Promise<Record<string, string>> {
  return (await read($, owners)) ?? {}
}

async function rememberOwner($: EngineInterface, toolUseId: string, agentId: string) {
  if (!toolUseId) return
  await update($, owners, o => Object.fromEntries([...Object.entries(o ?? {}), [toolUseId, agentId]].slice(-500)))
}

/** A file in the mods' log folder; a relative path, which finds nothing, where no home is known. */
async function modsLog($: EngineInterface, name: string) {
  const home = (await $.env.get('USERPROFILE')) || (await $.env.get('HOME'))
  const dir = (await $.env.get('CLAUDE_CONFIG_DIR')) || (home ? `${home}/.claude` : '')
  return dir ? `${dir}/mods-logs/${name}` : ''
}

/**
 * Reads the helper beacons, the file's tail as for the savings log, and marks calls that have gone stale.
 * State is written only when something changed, so a start turning Stale redraws an unchanged file.
 */
async function loadBeacons($: EngineInterface) {
  try {
    const path = await modsLog($, 'helpers.jsonl')
    const [now, session, had] = await Promise.all([$.clock.now(), $.session.id(), getBeacons($)])
    let stamp = `missing:${session}`
    let calls = had.calls
    try {
      if (path && (await $.fs.exists(path))) {
        const file = await $.fs.stat(path)
        stamp = `${file.size}:${file.mtimeMs}:${session}`
        if (stamp !== had.stamp) {
          const text = file.size > READ_LIMIT ? await $.fs.read(path, { offset: file.size - READ_LIMIT, length: READ_LIMIT }) : await $.fs.read(path)
          calls = foldBeacons(String(text), session).filter(c => c.startedAt >= had.since)
        }
      } else calls = []
    } catch {
      stamp = `unreadable:${session}`
      calls = []
    }
    const next = markStale(calls, now)
    if (stamp === had.stamp && JSON.stringify(next) === JSON.stringify(had.calls)) return
    await update($, helperLog, x => ({ ...normalize(EMPTY_BEACONS, x), stamp, calls: next }))
  } catch {
    // A host that cannot say where the log is, or what chat this is: no beacon cards.
  }
}

async function getBeacons($: EngineInterface) {
  return normalize(EMPTY_BEACONS, await read($, helperLog))
}

/**
 * Reads the token-saving mods' log again, unless neither it nor what it is read for has changed. Called at
 * the end of a turn, on a tab switch and on a timer, never from a draw. A bad or missing log is not an error.
 */
async function loadSavings($: EngineInterface) {
  try {
    const path = await modsLog($, 'savings.jsonl')
    const [now, session, own, had] = await Promise.all([$.clock.now(), $.session.id(), getOwners($), getSavings($)])
    let status: Savings['status'] = 'missing'
    let stamp = `missing:${session}`
    let text = ''
    let isPartial = false
    try {
      if (path && (await $.fs.exists(path))) {
        const file = await $.fs.stat(path)
        stamp = `${file.size}:${file.mtimeMs}:${session}:${new Date(now).toDateString()}:${Object.keys(own).length}`
        if (stamp === had.stamp) return
        isPartial = file.size > READ_LIMIT
        text = String(isPartial ? await $.fs.read(path, { offset: file.size - READ_LIMIT, length: READ_LIMIT }) : await $.fs.read(path))
        status = 'ok'
      }
    } catch {
      status = 'unreadable'
      stamp = `unreadable:${session}`
    }
    if (stamp === had.stamp) return
    const read_ = summarize(parseSavings(text), { session, owners: own, now })
    await update($, savings, x => ({ ...normalize(EMPTY_SAVINGS, x), ...read_, stamp, status, isPartial }))
  } catch {
    // A host that cannot say where the log is, or what chat this is: the pane goes without.
  }
}

let lastLive: LiveRecord | null = null

/** A cloud thread (the project's shared folder is there) leaves its status as a file the dashboard page reads. Metrics only. */
async function writeLive($: EngineInterface, chat: ChatRecord) {
  try {
    if (!(await $.fs.exists(LIVE_ROOT))) return
    const [m, u, ag] = await Promise.all([read($, main), read($, usage), read($, agents)])
    const rec = liveOf(chat, normalize(DEFAULT_MAIN, m), normalize(DEFAULT_USAGE, u), listOf<AgentCard>(ag).map(normalizeCard))
    if (lastLive && !liveChanged(lastLive, rec) && rec.at - lastLive.at < LIVE_BEAT_MS) return
    // fs.write may not create the folder.
    if (!(await $.fs.exists(LIVE_DIR))) await $.process.run(['/bin/sh', '-c', 'mkdir -p "$1"', 'sh', LIVE_DIR], { timeoutMs: 5000 }).catch(() => undefined)
    await $.fs.write(liveFile(rec.id), `${JSON.stringify(rec)}\n`)
    lastLive = rec
  } catch {
    // No shared folder or no write: the dashboard just doesn't see this thread.
  }
}

/** Leaves this chat's record in the store, when it says something new or has not been written for a while. */
async function publish($: EngineInterface, patch: Partial<Pick<ChatRecord, 'status' | 'doing' | 'ended'>>) {
  try {
    const [session, cwd, now, s] = await Promise.all([$.session.id(), $.session.cwd(), $.clock.now(), getSavings($)])
    const key = `${CHAT_PREFIX}${session}`
    const had = toChat(await $.store.get(key))
    // plan-progress's bars, read as it keeps them; a chat without that mod has no task count.
    const plans = await $.state
      .get({ plugin: 'plan-progress', key: 'plans' })
      .then(r => r.value)
      .catch(() => undefined)
    const rec: ChatRecord = {
      id: session,
      name: shorten(redact(cwd.split(/[\\/]/).filter(Boolean).pop() ?? ''), 32),
      status: patch.status ?? had?.status ?? 'idle',
      doing: patch.doing ?? had?.doing ?? '',
      task: taskOf(plans),
      saved: s.lines.reduce((n, l) => n + l.saved, 0),
      at: now,
      ended: patch.ended ?? false,
    }
    if (rec.status === 'idle' && isPlanWaiting(plans)) rec.status = 'waiting'
    if (had && now - had.at < BEAT_MS && JSON.stringify({ ...had, at: 0 }) === JSON.stringify({ ...rec, at: 0 })) return
    await $.store.set(key, rec)
    await writeLive($, rec)
  } catch {
    // No store or no chat id: the other chats just don't see this one.
  }
}

/** Every chat's record from the store; those a day old are deleted. */
async function loadChats($: EngineInterface) {
  try {
    const now = await $.clock.now()
    const found: ChatRecord[] = []
    for (const key of await $.store.keys()) {
      if (!key.startsWith(CHAT_PREFIX)) continue
      const c = toChat(await $.store.get(key))
      if (!c || now - c.at > KEEP_MS) await $.store.delete(key)
      else found.push(c)
    }
    if (JSON.stringify(found) !== JSON.stringify(await getChats($))) await update($, chats, () => found)
  } catch {
    // No store: the tab says no chats are known.
  }
}

async function tick($: EngineInterface) {
  await loadSavings($)
  await loadBeacons($)
  await loadHelpers($)
  await publish($, {})
  if ((await getView($)).tab !== 'this') await loadChats($)
}

async function showTab($: EngineInterface, tab: View['tab']) {
  await update($, view, x => ({ ...normalize(DEFAULT_VIEW, x), tab }))
  await loadSavings($)
  await loadBeacons($)
  await loadChats($)
  if (tab === 'mods') await loadMods($)
}

// ---------------------------------------------------------------- helpers (input-router's Haiku hand-offs)

/** Files and commands a subagent read: a hand-off for one of those is the subagent's, not the lead's. */
const subagentReads = new Set<string>()
let watching: { cancel: () => void } | null = null
let idleTicks = 0

async function getHelpers($: EngineInterface): Promise<HelperCall[]> {
  return listOf<HelperCall>(await read($, helpers))
}

/** The lead's own WebSearch calls in flight: research-router may be shortening one with Haiku. */
const leadSearches = new Map<string, number>()

// Other mods' state, read only. The engine wants each reference written out with literal plugin and key.
const IR_CARDS = { plugin: 'input-router', key: 'cards' } as const
const RR_RUNS = { plugin: 'research-router', key: 'runs' } as const
const RR_AUTO = { plugin: 'research-router', key: 'auto' } as const
const RR_BUSY = { plugin: 'research-router', key: 'busy' } as const

/** A state read's value; undefined when the mod is not installed or the read fails. */
const valueOf = (p: Promise<{ value?: unknown }>) => p.then(r => r.value).catch(() => undefined)

/** A value kept by an atom with a shape is stored as `{ shape, value }`; anything else is as stored. */
const shapedValue = (x: unknown) => (x !== null && typeof x === 'object' && 'shape' in x && 'value' in x ? (x as { value: unknown }).value : x)

/** Reads input-router's cards and research-router's runs and searches for this chat's lead; says whether one is still working. Never throws. */
async function loadHelpers($: EngineInterface): Promise<boolean> {
  try {
    const [raw, runs, autos, busy, session] = await Promise.all([
      valueOf($.state.get(IR_CARDS)),
      valueOf($.state.get(RR_RUNS)),
      valueOf($.state.get(RR_AUTO)),
      valueOf($.state.get(RR_BUSY)),
      $.session.id(),
    ])
    const firstSearch = Math.min(...leadSearches.values())
    const searching = typeof busy === 'number' && busy > 0 && leadSearches.size > 0 ? { at: firstSearch } : null
    const readerCalls = listOf<unknown>(raw)
      .flatMap(c => toHelper(c, session) ?? [])
      .filter(h => !subagentReads.has(whereKey(h.where)))
      .slice(-20)
    const list = [...readerCalls, ...toResearchHelpers(shapedValue(runs), shapedValue(autos), session, searching).slice(-20)]
    if (JSON.stringify(await getHelpers($)) !== JSON.stringify(list)) await update($, helpers, () => list)
    return list.some(h => h.phase === 'working')
  } catch {
    return false
  }
}

/** Reads the hand-offs every second while one may be running, stopping three quiet seconds after the last. */
function watchHelpers($: EngineInterface) {
  idleTicks = 0
  if (watching) return
  try {
    watching = $.clock.every(1000, () => {
      void loadHelpers($).then(busy => {
        idleTicks = busy ? 0 : idleTicks + 1
        if (idleTicks >= 3 && watching) {
          watching.cancel()
          watching = null
        }
      })
    })
  } catch {
    watching = null
  }
}

// ---------------------------------------------------------------- the Mods tab

async function getMods($: EngineInterface): Promise<ModsView> {
  return normalize(EMPTY_MODS, await read($, mods))
}

async function loadMods($: EngineInterface, patch: Partial<ModsView> = {}) {
  const had = await getMods($)
  let problem = ''
  const rows = await readMods($).catch((err: unknown) => {
    problem = `Could Not Read the Mods: ${err instanceof Error ? err.message : String(err)}`
    return had.rows
  })
  const now = await $.clock.now()
  await update($, mods, x => ({ ...normalize(EMPTY_MODS, x), rows, ...patch, ...(problem ? { note: problem } : {}), at: now }))
}

async function pressSwitch($: EngineInterface, row: ModRow) {
  const had = await getMods($)
  if (had.busy) return
  await update($, mods, x => ({ ...normalize(EMPTY_MODS, x), busy: row.id, note: `Turning ${modTitle(row.name)} ${row.enabled ? 'Off' : 'On'}…` }))
  const r = await switchMod($, row, !row.enabled)
  await loadMods($, { busy: null, note: r.note, needsReload: had.needsReload || r.ok })
}

// ---------------------------------------------------------------- hooks

/** The pane as text, for a session with no terminal: the status tool and a bare /flightdeck there. */
async function statusText($: EngineInterface): Promise<string> {
  const [m, u, ar, g, ag, lg, tn, rc, sv, now] = await Promise.all([
    read($, main), read($, usage), read($, architect), read($, gate), read($, agents), read($, log), read($, turn), read($, receipt), read($, savings), $.clock.now(),
  ])
  const lines = (sv as Savings | null)?.lines ?? []
  return textView(
    {
      main: normalize(DEFAULT_MAIN, m), usage: normalize(DEFAULT_USAGE, u), architect: normalize(DEFAULT_ARCHITECT, ar), gate: normalizeGate(g),
      agents: listOf<AgentCard>(ag).map(normalizeCard), log: normalizeLog(lg), turn: normalize(DEFAULT_TURN, tn), receipt: (rc as Receipt | null) ?? null,
      saved: { tokens: lines.reduce((n, l) => n + l.saved, 0), records: lines.length },
    },
    now,
  )
}

export const register: Register = (on, options) => {
  const cfg = parseConfig(options)
  const C = PALETTES[cfg.palette]
  // tool.check carries no loop id; the tool.call around it does, keyed by the call's id.
  const callLoop = new Map<string, string | null>()

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'flightdeck',
      description: 'Flightdeck, the live agent dashboard: open, close, reset, or set the layout',
      argumentHint: '[open|close|reset|layout auto|compact|wide|mini]',
    })
    // A session with no terminal (headless, a cloud thread) cannot draw the pane; this tool returns the same
    // figures as text, and commands/flightdeck.md tells the model to call it for /flightdeck.
    await $.tool.register({ name: 'status', description: 'Returns the Flightdeck dashboard as text (model, effort, context, limits, permission checks, subagents, last turn, log). Use when the person asks for /flightdeck or the status of this session.', inputSchema: { type: 'object', properties: {} } }).catch(() => undefined)
    await migrate($)
    // A host without usage (headless, an SDK host, a session not yet bound) just starts without it.
    const u = await $.session.usage().catch(() => null)
    // A resumed session has a fill to draw already: its compaction window is read now, not at its first
    // measurement. Any other start forgets the last reading (the setting may have changed) for that one to read.
    const resumedWindow = u && u.context.tokens !== undefined && u.context.window > 0 ? u.context.window : 0
    if (u) {
      await update($, usage, x => ({
        ...normalize(DEFAULT_USAGE, x),
        pct: u.context.percent ?? null,
        tokens: u.context.tokens ?? null,
        window: u.context.window,
        compactFor: resumedWindow,
        compactMisses: 0,
        hasFill: u.context.tokens !== undefined,
        costUsd: u.cost?.usd ?? null,
        limits: u.rateLimits.map(limitOf),
      }))
    }
    if (cfg.openOnStart) void openPane($, cfg).catch(() => undefined)
    await refreshStatus($, cfg)
    await loadSavings($)
    await loadBeacons($)
    await publish($, {})
    await loadChats($)
    try {
      // session.start fires again on /clear and resume: one timer per loaded module.
      if (!ticking) ticking = $.clock.every(15_000, () => void tick($).catch(() => undefined))
    } catch {
      // No timer: the figures are still read at each turn's end and tab switch.
    }
    const done = await next(e)
    if (resumedWindow > 0) {
      await readCompactWindow($, resumedWindow)
      await refreshStatus($, cfg)
    }
    return done
  })

  on('session.end', async ($, e, next) => {
    await publish($, { status: 'idle', ended: true })
    if (e.reason === 'clear') {
      await resetAll($)
      await refreshStatus($, cfg)
    }
    // The process goes on in another conversation, whose first request may find no fill: no compaction.
    if (e.reason === 'clear' || e.reason === 'resume') await update($, usage, x => ({ ...normalize(DEFAULT_USAGE, x), hasFill: false }))
    return next(e)
  })

  on('tool.run', { tool: 'mcp__flightdeck__status' }, async $ => ({ result: await statusText($) }))

  on('command.run', { command: 'flightdeck' }, async ($, e) => {
    const [verb = 'open', arg = ''] = e.args.trim().split(/\s+/)
    if (verb === 'close') {
      await $.ui.close({ id: PANE })
      return { text: 'Flightdeck closed.' }
    }
    if (verb === 'reset') {
      await resetAll($)
      await refreshStatus($, cfg)
      return { text: 'Flightdeck reset.' }
    }
    if (verb === 'layout') {
      const layout: Layout | null = arg === 'compact' || arg === 'wide' || arg === 'auto' || arg === 'mini' ? arg : null
      if (!layout) return { text: 'Usage: /flightdeck layout auto|compact|wide|mini' }
      await update($, view, v => ({ ...normalize(DEFAULT_VIEW, v), layout }))
      const opened = await openPane($, cfg)
      return { text: opened.isPlaced ? `Flightdeck layout: ${layout}.` : `Layout set to ${layout}; the pane is not shown yet: ${opened.reason}` }
    }
    const opened = await openPane($, cfg)
    // No surface to draw on (headless, a cloud thread): the same facts as text.
    if (!opened.isPlaced && /no-surface/.test(opened.reason)) return { text: await statusText($) }
    if (verb === 'status') return { text: await statusText($) }
    if (!opened.isPlaced) return { text: `Flightdeck is not shown yet: ${opened.reason}` }
    return { text: 'Flightdeck opened. Focus it with ctrl+x tab; 1-6 expand cards, f/s/o open the gate rows.' }
  })

  on('classic.UserPromptSubmit', async ($, e, next) => {
    await noteMode($, e.permission_mode)
    return next(e)
  })

  on('agent.offer', async ($, e, next) => {
    const offered = await next(e)
    if (cfg.architect.test(e.agent) || (cfg.matchDescriptions && cfg.architect.test(e.description))) {
      await update($, roster, r => {
        const x = normalize(DEFAULT_ROSTER, r)
        return x.architectTypes.includes(e.agent) ? x : { architectTypes: [...listOf<string>(x.architectTypes), e.agent].slice(-20) }
      })
    }
    return offered
  })

  on('turn.start', async ($, e, next) => {
    // A subagent's turn (its spawn, or a resume by SendMessage) is its card's, not the main turn's.
    if (e.agentId !== undefined) return next(e)
    const [now, cost] = await Promise.all([$.clock.now(), costNow($)])
    await update($, turn, () => ({ ...DEFAULT_TURN, startedAt: now, costAtStart: cost }))
    await update($, main, m => ({ ...normalize(DEFAULT_MAIN, m), isRunning: true }))
    await publish($, { status: 'running' })
    // A background architect's report reaches the main loop as the text opening this turn. The
    // SubagentHandback tool call (in tool.call) normally carries it first; this is the fallback.
    const back = e.text ? handbackOf(e.text) : null
    const a = back ? await getArchitect($) : null
    if (back && a && a.ids.includes(back.from)) {
      const advice = adviceLine(back.body)
      if (advice && advice !== a.lastAdvice) await noteAdvice($, cfg, advice)
    } else if (e.text) {
      // Masked before the cut, so a key the cut would split is masked whole.
      const p = promptLine(redact(e.text))
      await say($, p.who, p.text)
    }
    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    // The main loop's model is known when its request starts; a long first request shouldn't read "—".
    if (!e.agentId) {
      let isNewModel = false
      const stepAt = await $.clock.now()
      await update($, main, m => {
        const x = normalize(DEFAULT_MAIN, m)
        isNewModel = x.model !== '' && x.model !== e.model
        return { ...x, model: e.model, effort: String(e.effort ?? x.effort), steps: x.steps + 1, stepAt: [...listOf<number>(x.stepAt), stepAt].slice(-300) }
      })
      if (isNewModel) await update($, usage, x => forgetCompactRead(normalize(DEFAULT_USAGE, x)))
      // Under the built-in guard session.compact never runs here. A request that finds the context
      // emptied after a response came back follows a compaction: counted as an estimate (afterFillRead).
      const [u0, live, at] = await Promise.all([getUsage($), $.session.usage().catch(() => null), $.clock.now()])
      let hasFill = u0.hasFill
      if (live) {
        const read = afterFillRead(u0, live.context.tokens !== undefined, at)
        hasFill = read.usage.hasFill
        let isCompaction = false
        if (read.usage !== u0) {
          await update($, usage, x => {
            const r = afterFillRead(normalize(DEFAULT_USAGE, x), live.context.tokens !== undefined, at)
            isCompaction = r.isCompaction
            return r.usage
          })
        }
        if (isCompaction) await say($, 'main', 'Context Compacted (Estimated)')
      }
      // Time the response as it passes: its first piece that is neither the engine's envelope nor the
      // stop. One clock read in the stream and nothing stored until it has ended.
      const sentAt = await $.clock.now()
      let firstAt: number | null = null
      const s = next(e)
      for await (const c of s) {
        if (firstAt === null && c.kind !== 'engine' && c.kind !== 'stop') firstAt = await $.clock.now()
        yield c
      }
      const result = await s.result
      const speed = result.usage ? stepSpeed(sentAt, firstAt) : null
      if (speed) await update($, main, m => ({ ...normalize(DEFAULT_MAIN, m), speed }))
      // Marked here, not at the next request: two compactions can come with one response between them.
      if (result.usage && !hasFill) await update($, usage, x => afterResponse(normalize(DEFAULT_USAGE, x)))
      return result
    }
    const id = e.agentId
    // A step from an agent whose card finished means it was resumed (SendMessage): it runs again.
    const before = (await getCards($)).find(c => c.id === id)
    if (before && before.status !== 'running') {
      // Flipped in the write: a resume its agent.spawn already logged is not logged again.
      let isResumed = false
      await update($, agents, list =>
        listOf<unknown>(list)
          .map(normalizeCard)
          .map(c => {
            if (c.id !== id || c.status === 'running') return c
            isResumed = true
            return resumeCard(c)
          }),
      )
      if (isResumed) {
        await say($, await whoIs($, id), 'Resumed', 'info', id)
        await refreshStatus($, cfg)
      }
    }
    const result = yield* next(e)
    const [cards, a] = await Promise.all([getCards($), getArchitect($)])
    if (cards.some(c => c.id === id)) {
      const step = { model: e.model, usage: result.usage, stopReason: result.stopReason, at: await $.clock.now() }
      await update($, agents, list => listOf<unknown>(list).map(normalizeCard).map(c => (c.id === id ? applyStep(c, step) : c)))
      if (result.stopReason === 'max_tokens') await say($, await whoIs($, id), 'hit max_tokens', 'error', id)
    } else if (!a.ids.includes(id)) {
      const now = await $.clock.now()
      await update($, loops, l => stepLoop(listOf<Loop>(l), id, now))
    }
    return result
  })

  on('session.measure', async ($, e, next) => {
    // The compaction window is read once per model window, not on every measurement (a breakdown
    // estimates every category each time): claimed here, in the same write, so no two reads overlap.
    let isStale = false
    await update($, usage, x => {
      const claim = claimCompactRead(normalize(DEFAULT_USAGE, x), e.context.window)
      isStale = claim.isClaimed
      return {
        ...claim.usage,
        pct: e.context.percent ?? null,
        tokens: e.context.tokens ?? null,
        window: e.context.window,
        costUsd: e.cost?.usd ?? null,
        limits: e.rateLimits.map(limitOf),
      }
    })
    if (e.changed.includes('context')) await refreshStatus($, cfg)
    const done = await next(e)
    if (isStale) {
      await readCompactWindow($, e.context.window)
      await refreshStatus($, cfg)
    }
    return done
  })

  on('session.compact', async ($, e, next) => {
    // Any compaction reaching this hook, a subagent's or a precompute too, means the guard isn't in the way.
    if (!(await getUsage($)).isCompactHooked) await update($, usage, x => afterCompactHooked(normalize(DEFAULT_USAGE, x)))
    const done = await next(e)
    // A skip is a veto, by a plugin or a blocking PreCompact hook: the conversation stays as it was.
    if (!done.skip && !e.agentId && e.trigger !== 'precompute') {
      const now = await $.clock.now()
      await update($, usage, x => {
        const u = normalize(DEFAULT_USAGE, x)
        return { ...u, compactions: u.compactions + 1, lastCompactAt: now }
      })
      await say($, 'main', `Context Compacted (${titleCase(String(e.trigger))})`)
    }
    return done
  })

  on('tool.check', async ($, e, next) => {
    const verdict = await next(e)
    if (e.tool_use_id) {
      const check: Check = {
        id: e.tool_use_id,
        tool: e.tool,
        bucket: bucketOf(e.tool),
        verdict: verdict.decision === 'allow' ? 'rule' : verdict.decision,
        inSubagent: Boolean(callLoop.get(e.tool_use_id)),
        // Kept whole enough for an open gate row, which wraps it.
        detail: shorten(describeInput(e.tool, e.input), 500),
        at: await $.clock.now(),
      }
      await update($, gate, g => recordCheck(normalizeGate(g), check))
      // In auto mode an ask goes to the classifier, not to the person.
      if (verdict.decision === 'ask' && (await getMain($)).mode !== 'auto') await publish($, { status: 'waiting' })
      // The status line updates when the call settles; only a refusal ends here.
      if (verdict.decision === 'deny') {
        await say($, 'gate', `Denied by Rule · ${shorten(check.detail, 90)}`, 'error')
        await refreshStatus($, cfg)
      }
    }
    return verdict
  })

  on('tool.call', async ($, e, next) => {
    callLoop.set(e.tool_use_id, e.agentId ?? null)
    // input-router hands a read to Haiku inside this call or right after it: watch its cards meanwhile.
    if (e.agentId) {
      const input = e as unknown as { file_path?: unknown; command?: unknown }
      const where = typeof input.file_path === 'string' ? input.file_path : typeof input.command === 'string' ? input.command : ''
      if (where) subagentReads.add(whereKey(where))
      if (subagentReads.size > 400) subagentReads.delete(subagentReads.values().next().value ?? '')
    }
    // research-router shortens the lead's own WebSearch with Haiku inside this call.
    const isLeadSearch = !e.agentId && String(e.tool) === 'WebSearch'
    if (isLeadSearch) leadSearches.set(e.tool_use_id, await $.clock.now().catch(() => 0))
    watchHelpers($)
    if (e.agentId) await rememberOwner($, e.tool_use_id, e.agentId)
    await publish($, { status: asksPerson(e.tool) ? 'waiting' : 'running', doing: doingOf(e.tool, e) })
    const ran = await next(e).finally(() => {
      callLoop.delete(e.tool_use_id)
      if (isLeadSearch) leadSearches.delete(e.tool_use_id)
    })
    await publish($, { status: 'running' })
    const didRun = ran.deny === undefined
    // Settle this call's pending ask, if it had one; skip the write (and the redraw) otherwise.
    const g0 = await getGate($)
    const isSettled = settleCheck(g0, e.tool_use_id, didRun) !== g0
    if (isSettled) await update($, gate, g => settleCheck(normalizeGate(g), e.tool_use_id, didRun))
    // A background agent hands its report back through this tool; an architect's report is its advice.
    if (String(e.tool) === 'SubagentHandback') {
      const message = (e as unknown as { message?: unknown }).message
      const a = e.agentId ? await getArchitect($) : null
      if (a && e.agentId && a.ids.includes(e.agentId) && typeof message === 'string') {
        const advice = adviceLine(message)
        if (advice && advice !== a.lastAdvice) await noteAdvice($, cfg, advice)
      }
      return ran
    }
    if (e.tool === 'Agent') {
      if (isSettled) await refreshStatus($, cfg)
      return ran
    }
    const hasFailed = didRun && ran.isError === true
    const isEdit = !hasFailed && didRun && EDIT_TOOLS.has(e.tool)
    const t0 = await getTurn($)
    if (isEdit || hasFailed || (!e.agentId && t0.errorStreak > 0)) {
      await update($, turn, t => afterCall(normalize(DEFAULT_TURN, t), { inSubagent: Boolean(e.agentId), hasFailed, isEdit }))
    }
    const text = shorten(describeInput(e.tool, e), 64)
    if (e.agentId) {
      const id = e.agentId
      await update($, agents, list =>
        listOf<unknown>(list)
          .map(normalizeCard)
          .map(c => (c.id === id ? noteTool(c, { tool: e.tool, text, isError: hasFailed || ran.deny !== undefined }) : c)),
      )
    }
    // The log keeps what is worth a glance: refusals, errors and edits; the rest is on the cards.
    if (ran.deny !== undefined) await say($, await whoIs($, e.agentId), `${text}  Denied`, 'error', e.agentId ?? null)
    else if (hasFailed) await say($, await whoIs($, e.agentId), `${text}  ✗`, 'error', e.agentId ?? null)
    else if (isEdit) await say($, await whoIs($, e.agentId), text, 'info', e.agentId ?? null)
    if (isSettled || !didRun) await refreshStatus($, cfg)
    return ran
  })

  // A server-side review tool never reaches tool.call: it shows only in the assistant's rows.
  // Only response rows carry them. A managed plugin may pass user plugins over on other doors.
  on('session.append', { door: 'response' }, async ($, e, next) => {
    if (!e.agentId && e.message.type === 'assistant') {
      const a = await getArchitect($)
      // Consults this row opened: their result may be in the same row, after the stale read above.
      const opened = new Set<string>()
      for (const block of e.message.content as unknown as readonly ServerBlock[]) {
        if (block.type === 'server_tool_use' && block.name && block.id && cfg.architect.test(block.name)) {
          if (a.seen.includes(block.id)) continue
          const id = block.id
          await update($, architect, x => {
            const y = normalize(DEFAULT_ARCHITECT, x)
            return { ...y, seen: [...listOf<string>(y.seen), id].slice(-60) }
          })
          opened.add(id)
          await consultStarted($, cfg, id, `${block.name} tool`)
        } else if (block.type.endsWith('_tool_result') && block.tool_use_id) {
          const id = block.tool_use_id
          const isOpen = opened.has(id) || (await getArchitect($)).consults.some(c => c.id === id && c.endAt === null)
          if (isOpen) await consultEnded($, cfg, null, id)
        }
      }
    }
    return next(e)
  })

  on('agent.spawn', async ($, e, next) => {
    const started = await next(e)
    if (!e.parentAgentId) await noteMode($, e.permissionMode)
    if (started.deny !== undefined || !started.agentId) return started
    const id = started.agentId
    // A record about the Agent call itself (the helper it was moved to) belongs on that agent's card.
    await rememberOwner($, e.tool_use_id, id)
    if (await isArchitectType($, cfg, e.subagentType)) {
      await update($, architect, a => {
        const x = normalize(DEFAULT_ARCHITECT, a)
        return { ...x, ids: [...listOf<string>(x.ids), id].slice(-40) }
      })
      await update($, loops, l => listOf<Loop>(l).filter(x => x.id !== id))
      await consultStarted($, cfg, id, e.subagentType.split(':').pop() ?? 'agent')
      return started
    }
    const card: AgentCard = {
      ...normalizeCard({}),
      id,
      type: e.name ?? e.subagentType,
      isNamed: e.name !== undefined,
      model: started.model,
      // Kept whole for the expanded card, so masked and cleaned here rather than by a cut.
      description: stripControl(redact(e.description ?? '')),
      spawnedAt: await $.clock.now(),
      parent: e.parentAgentId ?? null,
    }
    // Decided in the write: a resume whose first step already put its card back to running is not logged again.
    let isNew = true
    let isResumed = false
    await update($, agents, list => {
      const cards = listOf<unknown>(list).map(normalizeCard)
      const known = cards.find(c => c.id === id)
      isNew = known === undefined
      isResumed = known !== undefined && known.status !== 'running'
      return addCard(cards, card)
    })
    await update($, loops, l => listOf<Loop>(l).filter(x => x.id !== id))
    if (isNew || isResumed) await say($, shorten(cardTitle(card), 12), isNew ? `Spawned · ${typeLabel(card)}` : 'Resumed', 'info', id)
    await refreshStatus($, cfg)
    return started
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    const id = e.agentId
    const now = await $.clock.now()
    await loadSavings($)
    await loadBeacons($)
    // A /research-router run works on after the turn that asked for it: keep watching it.
    if (await loadHelpers($)) watchHelpers($)
    if (!id) {
      await publish($, { status: 'idle' })
      await loadChats($)
      const [t, cards, cost] = await Promise.all([getTurn($), getCards($), costNow($)])
      const r = receiptOf(t, {
        durationMs: e.durationMs,
        agentsSince: cards.filter(c => c.spawnedAt >= t.startedAt).length,
        costNow: cost,
        reason: e.reason,
      })
      await update($, receipt, () => r)
      await update($, main, m => ({ ...normalize(DEFAULT_MAIN, m), isRunning: false }))
      await refreshStatus($, cfg)
      return done
    }
    if ((await getArchitect($)).ids.includes(id)) {
      await consultEnded($, cfg, e.answer, id)
      return done
    }
    const cards = await getCards($)
    if (cards.some(c => c.id === id)) {
      const status = e.reason === 'answer' ? 'done' : e.reason === 'aborted' ? 'stopped' : 'failed'
      await update($, agents, list =>
        listOf<unknown>(list)
          .map(normalizeCard)
          .map(c => (c.id === id ? { ...c, status, endedAt: now, answer: shorten(redact(e.answer), 400) } : c)),
      )
      // This run's own length: a resumed agent's card clock also spans the idle time between runs.
      const took = fmtDuration(e.durationMs)
      await say($, await whoIs($, id), status === 'done' ? `Done · ${took}` : cap(status), status === 'done' ? 'done' : 'error', id)
    } else {
      await update($, loops, l => listOf<Loop>(l).map(x => (x.id === id ? { ...x, isDone: true, lastAt: now } : x)))
    }
    await refreshStatus($, cfg)
    return done
  })

  // ---------------------------------------------------------------- drawing

  // After a surface module faults on a surface, this load draws it there as plain text; the other
  // module, and other surfaces, keep theirs. Keyed by faultKey: `desktop:rail.tsx`. `ui.fault` came in
  // Claude Code 2.1.289, and an older engine refuses to load a module that hooks it: the floor the README
  // states and CI's oldest leg tests.
  const faulted = new Set<string>()
  on('ui.fault', async ($, e, next) => {
    const key = faultKey(e.surface, e.module)
    if (e.requestId === PANE && !faulted.has(key)) {
      faulted.add(key)
      $.ui.log(`flightdeck: ${e.module} faulted on ${e.surface} (${e.phase}: ${e.reason}); drawing it without animation`)
      $.ui.invalidate('ui.render')
    }
    return next(e)
  })

  // Text's `mono` came in Claude Code 2.1.299, after the 2.1.289 Flightdeck supports. An older engine refuses
  // the prop ("Text prop "mono" is not allowed"): a connector drawn with it unmounts the pane, from the first
  // prompt on, when the first connector appears (#28). So the connectors ask for the face only where the
  // engine says it is that new, read once per load.
  let monoRead: Promise<boolean> | null = null

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const els = $.ui.resolve(e)
    const { Box, Text, Button } = els
    const hasClient = 'Client' in els
    const hasRail = hasClient && !faulted.has(faultKey(e.surface, 'rail.tsx'))
    const hasClock = hasClient && !faulted.has(faultKey(e.surface, 'elapsed.tsx'))
    const [m, u, a, g, cards, lp, lines, t, r, v, now, mono, sv, own, others, hs, md, bl] = await Promise.all([
      getMain($),
      getUsage($),
      getArchitect($),
      getGate($),
      getCards($),
      getLoops($),
      getLog($),
      getTurn($),
      read($, receipt),
      getView($),
      $.clock.now(),
      (monoRead ??= readMono($)),
      getSavings($),
      getOwners($),
      getChats($),
      getHelpers($),
      getMods($),
      getBeacons($),
    ])
    // What the token-saving mods changed in this chat, by whose call it was.
    const mine = sv.lines.filter(l => l.at >= sv.since)
    const leadMods = mine.filter(l => ownerOf(l, own) === null)
    const modsOf = (id: string) => mine.filter(l => ownerOf(l, own) === id)
    const hasCardMods = cards.some(c => modsOf(c.id).length > 0)
    // A saving is worth what the agent it helped would have paid to carry it, less the helper's own bill:
    // priced at that agent's model, for each of its requests after the record (savings.ts, netUsd).
    const leadReader: Reader = { model: m.model, stepAt: listOf<number>(m.stepAt), clearedAt: u.lastCompactAt }
    const readerOf = (id: string | null): Reader => {
      const c = id ? cards.find(x => x.id === id) : undefined
      return c ? { model: c.model || m.model, stepAt: listOf<number>(c.stepAt) } : leadReader
    }
    const tokensOf = (list: Saving[]) => savedText(list.reduce((n, l) => n + l.saved, 0), list.reduce((n, l) => n + (l.usd ?? 0), 0))
    const modsSummary = (list: Saving[], reader: Reader) => {
      const net = netOf(list, reader)
      return `Mods ×${list.length} · ${net === null ? tokensOf(list) : netText(net)} (Est.)`
    }
    const modsShort = (list: Saving[], reader: Reader) => {
      const net = netOf(list, reader)
      return net === null ? tokensOf(list) : netShort(net)
    }
    const lineOf = (l: Saving) => {
      // A model swap already says what it saved in dollars.
      const net = l.usd === null ? netUsd(l, readerOf(ownerOf(l, own))) : null
      return net === null ? recordText(l) : `${recordText(l).replace(/ \(Est\.\)$/, '')} · ${netShort(net)} (Est.)`
    }
    const latestMod = leadMods[leadMods.length - 1]
    // The body's own width, down to the narrowest dock Claude Code seats (24): a wider drawing is cut off at the frame.
    const W = Math.max(24, e.props.bodyColumns)
    const layout = v.layout ?? cfg.layout
    // Lead and gate side by side from 93 columns (70 when the layout is 'wide'); the lead keeps 58 for its reset times.
    const isSide = (layout === 'auto' && W >= 93) || (layout === 'wide' && W >= 70)
    const leadW = isSide ? Math.max(Math.min(58, W - 25), Math.floor(W * 0.58)) : W
    const gateW = W - leadW - 1
    const modelName = prettyModel(m.model)
    const viewed = e.props.view?.agentId ?? null
    const advising = isAdvising(a)
    const running = cards.filter(c => c.status === 'running')
    const showArchitect = a.consults.length > 0 || a.ids.length > 0
    const motion = cfg.motion && hasRail
    // A panel with nothing to show yet takes no room: most sessions never spawn an agent.
    const isEmpty: Record<Panel, boolean> = {
      main: false,
      architect: !showArchitect,
      gate: g.recent.length === 0 && gateSummary(g).total === 0,
      agents: cards.length === 0 && hs.length === 0 && bl.calls.length === 0 && !leadMods.some(l => l.mod === 'input-router' || l.mod === 'research-router'),
      loops: lp.length === 0,
      receipt: !m.isRunning && !r,
      log: false,
    }
    const panels = cfg.panels.filter(p => !isEmpty[p])
    const decider = m.mode === 'auto' ? 'classifier' : 'you'

    // A connector between panels: animated while its flow is live, a dim line otherwise.
    const rail = (key: string, active: boolean, color: string, width: number, marks: number[] = [], isMerge = false) =>
      motion ? (
        <els.Client
          key={key}
          module="./rail.tsx"
          width={width}
          height={1}
          props={{ active, width, color, dim: C.faint, marks, isMerge, mono }}
        />
      ) : (
        <Text color={C.faint} {...(mono ? { mono: true } : {})}>
          {'─'.repeat(Math.max(1, width))}
        </Text>
      )

    // A tree connector, shared by all three tabs: a drop from the parent card's centre at `from`, a bar,
    // and a branch down to each child card's centre. Every run and junction sits in a box of its own
    // width, never placed by spaces, so on a proportional face (where spaces collapse and box glyphs
    // run wider than a cell) each junction still lands over its card.
    const tree = (key: string, active: boolean, color: string, width: number, from: number, to: number[]) => {
      const segments = treeSegments(width, from, to)
      if (motion) {
        return <els.Client key={key} module="./rail.tsx" width={width} height={1} props={{ active, width, color, dim: C.faint, marks: [], isMerge: false, mono, segments }} />
      }
      const face = mono ? { mono: true } : {}
      return (
        <Box key={key} width={width} overflow="hidden">
          {segments.flatMap(s => [
            s.width > 0 ? (
              <Box width={s.width} flexShrink={0} overflow="hidden">
                {s.isLine ? (
                  <Box flexShrink={0}>
                    <Text color={C.faint} {...face}>
                      {'─'.repeat(s.width + 2)}
                    </Text>
                  </Box>
                ) : null}
              </Box>
            ) : null,
            s.glyph ? (
              <Box width={1} flexShrink={0} overflow="hidden">
                <Box flexShrink={0}>
                  <Text color={active ? color : C.faint} {...face}>
                    {s.glyph}
                  </Text>
                </Box>
              </Box>
            ) : null,
          ])}
        </Box>
      )
    }

    // A start time of 0 is unknown (state saved before it was recorded): no clock, not decades.
    const clock = (key: string, since: number, endAt: number | null, color: string) =>
      since <= 0 ? (
        <Text color={color}>—</Text>
      ) : hasClock ? (
        <els.Client key={key} module="./elapsed.tsx" props={{ since, now, endAt, color }} />
      ) : (
        <Text color={color}>{fmtTimer((endAt ?? now) - since)}</Text>
      )

    const isTerminal = e.surface === 'terminal'
    // A row of marks (gate checks, loop dots), sized by `marksIn`. Should a surface draw them wider
    // still, the row is cut at its box rather than running past it.
    const markRow = (marks: RenderChildren, lead = 0) => (
      <Box overflow="hidden" {...(lead ? { marginLeft: lead } : {})}>
        <Text wrap="truncate-start">{marks}</Text>
      </Box>
    )
    // A terminal's border row stands apart from the text above it; a graphical surface draws the
    // border flush against it, so the legend keeps one row of air there.
    const legendGap = isTerminal ? 0 : 1

    // A line of coloured pieces, drawn as a row of boxes the way the log draws its lines. A Text nesting
    // coloured Texts truncates as one line in a terminal, but the desktop app wraps each nested piece on its
    // own, lays truncating ones out as blocks of their own, and collapses runs of spaces. So pieces sit `gap`
    // cells apart (a piece's `lead` adds more), each keeps its width, and pieces that don't fit in `room` are
    // left out from the end; or a piece marked `fill` (one span) truncates to what the others leave.
    type Span = { text: string; color?: string; dim?: boolean; bold?: boolean }
    type Piece = { spans: Span[]; lead?: number; fill?: boolean }
    const styleOf = (s: Span) => ({ ...(s.color ? { color: s.color } : {}), ...(s.dim ? { dimColor: true } : {}), ...(s.bold ? { bold: true } : {}) })
    const widthOf = (p: Piece) => p.spans.reduce((n, s) => n + cellWidth(s.text), 0)
    const line = (pieces: (Piece | null)[], room: number, gap = 1, justify?: 'center') => {
      const all = pieces.filter((p): p is Piece => p !== null)
      const shown = all.some(p => p.fill) ? all : all.slice(0, piecesThatFit(all.map(p => ({ width: widthOf(p), lead: p.lead })), room, gap))
      return (
        <Box width={room} columnGap={gap} overflow="hidden" {...(justify ? { justifyContent: justify } : {})}>
          {shown.map(p => {
            const lead = p.lead ? { marginLeft: p.lead } : {}
            if (p.fill && p.spans[0]) {
              return (
                <Text {...styleOf(p.spans[0])} wrap="truncate">
                  {p.spans[0].text}
                </Text>
              )
            }
            return (
              <Box flexShrink={0} {...lead}>
                {p.spans.length === 1 && p.spans[0] ? <Text {...styleOf(p.spans[0])}>{p.spans[0].text}</Text> : <Text>{p.spans.map(s => <Text {...styleOf(s)}>{s.text}</Text>)}</Text>}
              </Box>
            )
          })}
        </Box>
      )
    }

    // ---- main
    const effortN = { low: 1, medium: 2, high: 3, xhigh: 4, max: 5 }[m.effort] ?? 0
    const effortLabel = m.effort === 'xhigh' ? 'XHigh' : cap(m.effort)
    const ctxFill = contextFill(u)
    const ctxGauge = ctxFill.pct !== null ? gauge(ctxFill.pct, 10) : null
    const mainPanel = (w: number) => (
      <Box flexDirection="column" borderStyle="round" borderColor={C.main} paddingX={1} width={w}>
        <Box justifyContent="space-between">
          <Text color={C.main} bold wrap="truncate">
            {modelName} · Main
          </Text>
          <Box flexShrink={0}>
            <Text color={m.isRunning ? C.main : C.dim}>{m.isRunning ? '● Working' : '○ Idle'}</Text>
          </Box>
        </Box>
        {line(
          [
            {
              spans: [
                { text: 'Effort ', dim: true },
                { text: `${'▮'.repeat(effortN) + '▯'.repeat(5 - effortN)} `, color: C.main },
                { text: effortLabel || '—', color: C.main, bold: true },
              ],
            },
            m.mode ? { spans: [{ text: `Mode ${cap(m.mode)}`, dim: true }] } : null,
            { spans: [{ text: plural(m.steps, 'Request'), dim: true }] },
          ],
          w - 4,
          3,
        )}
        {ctxGauge
          ? line(
              [
                {
                  spans: [
                    { text: 'Context ', dim: true },
                    { text: ctxGauge.on, color: ctxFill.pct !== null && ctxFill.pct >= 80 ? C.warn : C.main },
                    { text: ctxGauge.off, color: C.faint },
                    { text: ` ${Math.round(ctxFill.pct ?? 0)}%`, bold: true },
                  ],
                },
                u.tokens !== null ? { spans: [{ text: `${kTokens(u.tokens)}/${kTokens(ctxFill.window)}`, dim: true }] } : null,
                u.compactions > 0 ? { spans: [{ text: compactMark(u), color: C.amber }], lead: 1 } : null,
                // Left out first when the line is short; the ~ in the mark still says it.
                u.compactions > 0 && u.isCompactEstimate ? { spans: [{ text: '(Estimated)', color: C.faint }] } : null,
              ],
              w - 4,
            )
          : null}
        {u.costUsd !== null || u.limits.length > 0
          ? line(
              [
                u.costUsd !== null ? { spans: [{ text: fmtUsd(u.costUsd), color: C.text }] } : null,
                ...u.limits.slice(0, 2).map((l, i): Piece => {
                  const lg = gauge(l.pct, 5)
                  // The time to each reset where the line has room for it: both windows fit from 56 columns,
                  // so a wide pane's half column (59 at 120) has them; a window that doesn't fit is left out.
                  const resetIn = w >= 56 ? fmtResetIn(l.resetsAt, now) : ''
                  return {
                    lead: i > 0 ? 1 : u.costUsd !== null ? 2 : 0,
                    spans: [
                      { text: `${limitLabel(l.kind)} `, dim: true },
                      { text: lg.on, color: l.pct >= 80 ? C.warn : C.main },
                      { text: lg.off, color: C.faint },
                      { text: ` ${Math.round(l.pct)}%${resetIn ? ` ↻${resetIn}` : ''}`, dim: true },
                    ],
                  }
                }),
              ],
              w - 4,
            )
          : null}
        {latestMod ? (
          <Text color={C.dim} wrap="truncate">
            {modsSummary(leadMods, leadReader)}
          </Text>
        ) : null}
        {latestMod ? (
          <Text dimColor wrap="truncate">{`${cap(latestMod.mod)}: ${lineOf(latestMod)}`}</Text>
        ) : null}
        {m.speed ? <Text dimColor wrap="truncate">{`Last Request  ${fmtSpeed(m.speed)}`}</Text> : null}
      </Box>
    )

    // ---- architect
    const lastConsult = a.consults[a.consults.length - 1]
    const architectPanel = (w: number) => {
      // Both ends are anchors (the first consult, now): should it run past its box, it asks to lose the middle.
      const tl = consultTimeline(a, now, Math.max(8, w - 4))
      return (
        <Box flexDirection="column" borderStyle="round" borderColor={C.arch} paddingX={1} width={w}>
          <Box justifyContent="space-between">
            <Text color={C.arch} bold wrap="truncate">
              {cfg.architectLabel} · {advising ? 'Advising' : 'On Call'}
            </Text>
            <Box flexShrink={0}>
              <Text>
                <Text dimColor>Consults </Text>
                <Text color={C.arch} bold>
                  {a.consults.length}
                </Text>
              </Text>
            </Box>
          </Box>
          <Text color={C.arch} wrap="truncate-middle">
            {tl}
          </Text>
          {lastConsult ? (
            <Text dimColor wrap="truncate">
              {advising
                ? `Consulting Since ${fmtClock(lastConsult.at)}`
                : `Last ${fmtDuration(now - (lastConsult.endAt ?? lastConsult.at))} Ago · Took ${fmtDuration((lastConsult.endAt ?? now) - lastConsult.at)}`}
            </Text>
          ) : (
            <Text dimColor>Not Consulted Yet</Text>
          )}
          {cfg.moments ? (
            <Box flexWrap="wrap" columnGap={2}>
              {(['before a plan', 'error repeats', 'before done'] as const).map(mo => {
                const isOn = lastConsult?.moment === mo
                return (
                  <Text color={isOn ? C.arch : C.dim} bold={isOn}>
                    {isOn ? '◆' : '◇'} {titleCase(mo)}
                  </Text>
                )
              })}
              <Text color={C.faint}>(Inferred)</Text>
            </Box>
          ) : null}
          {a.lastAdvice ? (
            <Text color={C.arch} wrap="truncate">
              » {a.lastAdvice}
            </Text>
          ) : null}
        </Box>
      )
    }

    // ---- gate
    const s = gateSummary(g)
    const verdictColor = (c: Check) =>
      c.verdict === 'rule' ? C.gate : c.verdict === 'cleared' ? C.cleared : c.verdict === 'ask' ? C.amber : C.warn
    const checkMark = (c: Check) => (
      <Text color={verdictColor(c)} dimColor={c.inSubagent}>
        {c.verdict === 'deny' ? '✗' : '■'}
      </Text>
    )
    // An expanded check's command is shown whole, wrapped. A word longer than the row is broken, so it can't spill.
    const gateDetail = (w: number, detail: string) => {
      const room = Math.max(4, w - 17)
      return detail.replace(new RegExp(`\\S{${room + 1},}`, 'g'), word => (word.match(new RegExp(`.{1,${room}}`, 'g')) ?? []).join('\n'))
    }
    const gateDetailLines = (w: number, detail: string) => gateDetail(w, detail).split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / Math.max(1, w - 17))), 0)
    // The strip holds as many checks as one full-width row would (as 0.6.2 drew it): a narrow gate takes up to 4 rows.
    const gateStrip = (w: number) => {
      const perRow = Math.max(8, marksIn(w - 4, isTerminal))
      const want = Math.max(perRow * 2, marksIn(W - 4, isTerminal))
      const n = Math.min(4, Math.ceil(want / perRow))
      return { perRow, n }
    }
    const gatePanel = (w: number) => {
      const { perRow, n: nRows } = gateStrip(w)
      // The newest checks, the last row full and older ones above it.
      const strip = g.recent.slice(-perRow * nRows)
      const stripRows: Check[][] = []
      for (let end = strip.length; end > 0; end -= perRow) stripRows.unshift(strip.slice(Math.max(0, end - perRow), end))
      if (stripRows.length === 0) stripRows.push([])
      const open = v.gateOpen
      // The totals always in words: where one line won't hold them they wrap to a second.
      const totals: Piece[] = [
        { spans: [{ text: '■', color: C.gate }, { text: ` ${s.rule} Allowed`, dim: true }] },
        { spans: [{ text: '■', color: C.cleared }, { text: ` ${s.cleared} ${cap(decider)}`, dim: true }] },
        ...(s.ask > 0 ? [{ spans: [{ text: `■ ${s.ask} Pending`, color: C.amber }] }] : []),
        { spans: [{ text: `✗ ${s.deny} Denied`, color: s.deny > 0 ? C.warn : C.dim }] },
        ...(g.recent.some(c => c.inSubagent) ? [{ spans: [{ text: 'Dim: in Subagents', color: C.faint }] }] : []),
      ]
      return (
        <Box flexDirection="column" borderStyle="round" borderColor={C.gate} paddingX={1} width={w}>
          <Box justifyContent="space-between">
            <Text color={C.gate} bold wrap="truncate">
              {cfg.gateLabel} · Permissions
            </Text>
            <Box flexShrink={0}>
              <Text dimColor>{plural(s.total, 'Check')}</Text>
            </Box>
          </Box>
          {strip.length === 0 ? <Text color={C.faint}>No Checks Yet</Text> : stripRows.map(row => markRow(row.map(checkMark)))}
          <Box columnGap={2} flexWrap="wrap">
            {totals.map(p => (
              <Box flexShrink={0}>
                {p.spans.length === 1 && p.spans[0] ? <Text {...styleOf(p.spans[0])}>{p.spans[0].text}</Text> : <Text>{p.spans.map(sp => <Text {...styleOf(sp)}>{sp.text}</Text>)}</Text>}
              </Box>
            ))}
          </Box>
          {/* Below about 44 columns the three rows' buttons take two lines rather than run past the box. */}
          <Box columnGap={2} flexWrap="wrap">
            {(['file', 'shell', 'other'] as const).map((b: Bucket) => {
              const tl = g.totals[b]
              const n = tl.rule + tl.ask + tl.cleared + tl.deny
              return (
                <Button
                  key={`gate-${b}`}
                  plain
                  hotkey={b[0]}
                  label={`${cap(b)} ${n}${open === b ? ' ▾' : ''}`}
                  dimColor={n === 0}
                  onPress={() => update($, view, x => ({ ...normalize(DEFAULT_VIEW, x), gateOpen: normalize(DEFAULT_VIEW, x).gateOpen === b ? null : b }))}
                />
              )
            })}
          </Box>
          {open
            ? g.recent
                .filter(c => c.bucket === open)
                .slice(-5)
                .map(c => (
                  // The verdict sits in a box of its own width, not padded with spaces, which a graphical surface collapses.
                  <Box width={w - 4} columnGap={1}>
                    <Box width={12} flexShrink={0}>
                      <Text>
                        <Text color={verdictColor(c)}>{c.verdict === 'deny' ? '✗ ' : '■ '}</Text>
                        <Text color={C.dim}>{c.verdict === 'rule' ? 'Allowed' : c.verdict === 'cleared' ? cap(decider) : c.verdict === 'ask' ? 'Pending' : 'Denied'}</Text>
                      </Text>
                    </Box>
                    {/* A narrow gate wraps the command onto more lines rather than cut it short. */}
                    <Text dimColor={c.inSubagent} wrap="wrap">
                      {gateDetail(w, c.detail)}
                    </Text>
                  </Box>
                ))
            : null}
        </Box>
      )
    }

    // ---- agents: a tree from the lead, cards where they fit and a one-line list where they don't
    const statusColor = (c: AgentCard) => (c.status === 'failed' ? C.warn : c.status === 'done' ? C.gate : C.agent)
    const glyph = (c: AgentCard) => (c.status === 'running' ? '◐' : c.status === 'done' ? '✓' : c.status === 'failed' ? '✗' : '■')
    const statusWord = (c: AgentCard) => (c.lastStop === 'max_tokens' ? 'Max Tokens' : cap(c.status))
    const expandOnPress = (id: string) => () =>
      update($, view, x => ({ ...normalize(DEFAULT_VIEW, x), expanded: normalize(DEFAULT_VIEW, x).expanded === id ? null : id }))
    // An agent another agent spawned has no card of its own: it is listed in its parent's.
    // Every card is drawn once: one whose parent chain loops (x1 → x2 → x1) or ends at no card gets a card of its own.
    const nestedIds = nestedOf(cards)
    const direct = cards.filter(c => !nestedIds.has(c.id))
    const nestedUnder = (id: string, depth = 1, seen = new Set<string>()): { card: AgentCard; depth: number }[] =>
      seen.has(id)
        ? []
        : (seen.add(id),
          cards
            .filter(c => c.parent === id && c.id !== id && nestedIds.has(c.id))
            .flatMap(c => [{ card: c, depth }, ...nestedUnder(c.id, depth + 1, seen)]))
    // List mode: whole agents (each with what it spawned) from the newest back, at most 12 rows.
    const listRows = () => {
      const groups = direct.map(d => [{ card: d, depth: 0 }, ...nestedUnder(d.id)])
      const total = groups.reduce((n, g) => n + g.length, 0)
      let rows: { card: AgentCard; depth: number }[] = []
      for (let i = groups.length - 1; i >= 0; i -= 1) {
        const g = groups[i]!
        if (rows.length + g.length > 12) {
          if (rows.length === 0) rows = g.slice(0, 12)
          break
        }
        rows = [...g, ...rows]
      }
      return { rows, cut: total - rows.length }
    }
    // A nested row's title, with its status on the same line where both fit and on a second line where not.
    const nestFits = (k: AgentCard, cardW: number, depth: number) => cardTitle(k).length <= cardW - 18 - depth * 2
    const agentStats = (c: AgentCard, isWide = false) =>
      c.steps === 0 ? 'Starting…' : isWide ? `Context ${kTokens(c.ctx)} · Out ${kTokens(c.out)} · ${plural(c.steps, 'Step')}` : `Ctx ${kTokens(c.ctx)} · ${plural(c.steps, 'Step')}`

    // ---- the helpers: the token-saving mods' Haiku work for the lead, one card each under it beside the subagents.
    // Mini Reader is input-router's hand-offs; Mini Researcher is research-router's runs and shortened searches.
    const HELPER_KINDS = [
      { kind: 'reader', name: 'Mini Reader', mod: 'input-router', verb: 'Reading', idle: 'Notes' },
      { kind: 'researcher', name: 'Mini Researcher', mod: 'research-router', verb: 'Researching', idle: 'Web Search' },
    ] as const
    const shownHelpers = HELPER_KINDS.map(k => {
      const calls = hs.filter(h => (h.kind ?? 'reader') === k.kind)
      const records = leadMods.filter(l => l.mod === k.mod)
      return { ...k, calls, records, last: calls[calls.length - 1], isWorking: calls.some(h => h.phase === 'working'), count: Math.max(calls.length, records.length) }
    }).filter(k => k.calls.length > 0 || k.records.length > 0)
    type ShownHelper = (typeof shownHelpers)[number]
    const nHelpers = shownHelpers.length
    // The other mods' beacons: one card per mod under the lead, or under the subagent that made the calls.
    const beacons = beaconCards(bl.calls, id => cards.some(c => c.id === id))
    const leadBeacons = beacons.filter(b => b.owner === null)
    const beaconsOf = (id: string) => beacons.filter(b => b.owner === id)
    const nLead = nHelpers + leadBeacons.length
    const nAll = nHelpers + beacons.length
    const hasHelper = nAll > 0
    const isHelping = shownHelpers.some(k => k.isWorking) || beacons.some(b => b.state === 'working')
    const hasHelperMods = shownHelpers.some(k => k.records.length > 0)
    const helperStatus = (k: ShownHelper, wide: boolean) =>
      !k.last
        ? { text: wide ? '✓ Done' : '✓', color: C.gate }
        : k.last.phase === 'working'
          ? { text: wide ? `◐ ${k.verb}` : '◐', color: C.cleared }
          : k.last.phase === 'failed'
            ? { text: wide ? '✗ Failed' : '✗', color: C.warn }
            : { text: wide ? '✓ Done' : '✓', color: C.gate }
    const helperFigures = (k: ShownHelper) => {
      const net = netOf(k.records, leadReader)
      if (net !== null) return netShort(net)
      return k.last && k.last.after !== null ? `${kTokens(k.last.before)}->${kTokens(k.last.after)}` : ''
    }
    const helperCard = (k: ShownHelper, cardW: number) => (
      <Box flexDirection="column" borderStyle="round" borderColor={C.cleared} borderDimColor={!k.isWorking} width={cardW} flexShrink={0} paddingX={1}>
        <Text color={C.cleared} bold wrap="truncate">
          {k.name}
        </Text>
        <Text color={C.dim} wrap="truncate">{`Haiku · ×${k.count}`}</Text>
        <Text dimColor wrap="truncate">
          {k.last ? k.last.label : k.idle}
        </Text>
        <Box columnGap={1}>
          <Text color={helperStatus(k, cardW >= 22).color} wrap="truncate">
            {helperStatus(k, cardW >= 22).text}
          </Text>
          {k.last ? <Box flexShrink={0}>{clock(`helper-clock-${k.kind}`, k.last.startedAt, k.last.phase === 'working' ? null : k.last.endedAt, C.dim)}</Box> : null}
        </Box>
        {hasCardMods || hasHelperMods ? (
          <Text color={C.dim} wrap="truncate">
            {helperFigures(k) || ' '}
          </Text>
        ) : null}
      </Box>
    )
    const helperRow = (k: ShownHelper, w: number, isLast: boolean) => (
      <Box width={w} columnGap={1} overflow="hidden">
        <Box flexShrink={0}>
          <Text color={C.faint}>{isLast ? '└─' : '├─'}</Text>
        </Box>
        <Box flexShrink={0}>
          <Text color={helperStatus(k, false).color}>{helperStatus(k, false).text}</Text>
        </Box>
        <Text color={C.cleared} wrap="truncate">
          {`${k.name} · Haiku · ×${k.count}${k.last ? ` · ${k.last.label}` : ''}${helperFigures(k) ? ` · ${helperFigures(k)}` : ''}`}
        </Text>
      </Box>
    )

    const beaconStatus = (b: BeaconCard, wide: boolean) =>
      b.state === 'working'
        ? { text: wide ? '◐ Working' : '◐', color: C.cleared }
        : b.state === 'stale'
          ? { text: wide ? '◌ Stale' : '◌', color: C.warn }
          : { text: wide ? '✓ Done' : '✓', color: C.gate }
    const beaconFigures = (b: BeaconCard, wide: boolean) => (wide ? `In ${kTokens(b.in)} · Out ${kTokens(b.out)}` : `${kTokens(b.in)}/${kTokens(b.out)}`)
    const beaconCard = (b: BeaconCard, cardW: number) => (
      <Box flexDirection="column" borderStyle="round" borderColor={C.cleared} borderDimColor={b.state !== 'working'} width={cardW} flexShrink={0} paddingX={1}>
        <Text color={C.cleared} bold wrap="truncate">
          {modLabel(b.mod)}
        </Text>
        <Text color={C.dim} wrap="truncate">{`${prettyModel(b.model)} · ×${b.count}`}</Text>
        <Text dimColor wrap="truncate">
          {b.label || ' '}
        </Text>
        <Box columnGap={1}>
          <Text color={beaconStatus(b, cardW >= 22).color} wrap="truncate">
            {beaconStatus(b, cardW >= 22).text}
          </Text>
          {b.state === 'stale' ? null : <Box flexShrink={0}>{clock(`beacon-clock-${b.owner ?? 'lead'}-${b.mod}`, b.startedAt, b.endedAt, C.dim)}</Box>}
        </Box>
        <Text color={C.dim} wrap="truncate">
          {beaconFigures(b, cardW >= 22)}
        </Text>
      </Box>
    )
    const beaconRow = (b: BeaconCard, w: number, isLast: boolean, indent = 0) => (
      <Box width={w} columnGap={1} overflow="hidden">
        <Box flexShrink={0}>
          {indent > 0 ? <Box width={indent} flexShrink={0} /> : null}
          <Text color={C.faint}>{isLast ? '└─' : '├─'}</Text>
        </Box>
        <Box flexShrink={0}>
          <Text color={beaconStatus(b, false).color}>{beaconStatus(b, false).text}</Text>
        </Box>
        <Text color={C.cleared} wrap="truncate">
          {`${modLabel(b.mod)} · ${beaconStatus(b, true).text.slice(2)} · ${prettyModel(b.model)} · ×${b.count} · ${b.label} · ${beaconFigures(b, true)}`}
        </Text>
      </Box>
    )

    // Compact cards, as many to a row as fit and up to CARD_ROWS rows; past that, a one-line list.
    const slotsOf = (w: number) => {
      const perRow = cardsFit(w, cfg.maxCards)
      const n = direct.length + nLead
      return { perRow, n, useList: n > perRow * CARD_ROWS }
    }
    const chunk = <T,>(xs: T[], size: number): T[][] => Array.from({ length: Math.ceil(xs.length / size) }, (_, i) => xs.slice(i * size, i * size + size))

    const agentsPanel = (w: number, from: number) => {
      const { perRow, useList } = slotsOf(w)
      // Cards in hotkey order: each lead's subagent, then what it spawned. Rows are cut before keys are given out.
      const list = useList ? listRows() : null
      const shownDirect = useList ? [] : direct
      const order = list ? list.rows : shownDirect.flatMap(d => [{ card: d, depth: 0 }, ...nestedUnder(d.id)])
      const hotkeyOf = (id: string) => {
        const i = order.findIndex(o => o.card.id === id)
        return i >= 0 && i < 9 ? { hotkey: String(i + 1) } : {}
      }
      const keys = Math.min(order.length, 9)
      const isNarrow = w < 40
      const helperNote = hasHelper ? (isNarrow ? ` +${nAll}` : ` · ${nAll} Helper${nAll === 1 ? '' : 's'}`) : ''
      const header = (
        <Box justifyContent="space-between" width={w}>
          <Text bold wrap="truncate">
            {isNarrow ? `Agents · ${running.length}/${cards.length}${helperNote}` : `Agents · ${running.length} Running · ${cards.length} Total${helperNote}`}
          </Text>
          {keys > 0 ? (
            <Box flexShrink={0}>
              <Text color={C.faint}>{`${keys > 1 ? `1-${keys}` : '1'}${isNarrow ? '' : ' Expand'}`}</Text>
            </Box>
          ) : null}
        </Box>
      )
      if (cards.length === 0 && !hasHelper) return null
      const isLive = running.length > 0 || isHelping
      if (list) {
        const rows = list.rows
        // Last among its siblings: no later row at its depth before one shallower.
        const isLastAt = (i: number, depth: number) => {
          if (depth === 0 && nLead > 0) return false
          for (const r of rows.slice(i + 1)) {
            if (r.depth < depth) return true
            if (r.depth === depth) return false
          }
          return true
        }
        return (
          <Box flexDirection="column" width={w}>
            {header}
            {tree('tree-agents', isLive, C.agent, w, from, [0])}
            {list.cut > 0 ? <Text color={C.faint}>{`+${list.cut} Earlier`}</Text> : null}
            {rows.map(({ card: c, depth }, i) => {
              const isViewed = viewed === c.id
              const isLast = isLastAt(i, depth)
              // Capped, so a deep chain's row still fits a narrow pane.
              const indent = Math.min(depth, 2) * 3
              const labelW = Math.max(4, Math.min(30, w - 24 - indent))
              const theirs = beaconsOf(c.id)
              const agentRow = (
                <Box width={w} columnGap={1} overflow="hidden">
                  <Box width={2 + indent} flexShrink={0} overflow="hidden">
                    {indent > 0 ? <Box width={indent} flexShrink={0} /> : null}
                    <Box flexShrink={0}>
                      <Text color={C.faint}>{isLast ? '└─' : '├─'}</Text>
                    </Box>
                  </Box>
                  <Box flexShrink={0}>
                    <Text color={statusColor(c)} bold={isViewed}>
                      {isViewed ? '▶' : glyph(c)}
                    </Text>
                  </Box>
                  <Box flexShrink={0}>
                    <Button key={`card-${c.id}`} plain {...hotkeyOf(c.id)} label={shorten(cardTitle(c), labelW)} onPress={expandOnPress(c.id)} />
                  </Box>
                  <Text color={C.dim} wrap="truncate">
                    {`${typeLabel(c)}${c.steps > 0 ? ` · Context ${kTokens(c.ctx)}` : ''} · ${statusWord(c)}`}
                  </Text>
                  <Box flexShrink={0}>{clock(`list-clock-${c.id}`, c.spawnedAt, c.endedAt, C.dim)}</Box>
                </Box>
              )
              return theirs.length === 0 ? (
                agentRow
              ) : (
                <Box flexDirection="column">
                  {agentRow}
                  {theirs.map((b, j) => beaconRow(b, w, j === theirs.length - 1, indent + 3))}
                </Box>
              )
            })}
            {shownHelpers.map((k, i) => helperRow(k, w, i === nLead - 1))}
            {leadBeacons.map((b, i) => beaconRow(b, w, nHelpers + i === nLead - 1))}
          </Box>
        )
      }
      type Slot = { kind: 'agent'; card: AgentCard } | { kind: 'helper'; helper: ShownHelper } | { kind: 'beacon'; beacon: BeaconCard }
      const slots: Slot[] = [
        ...shownDirect.map((card): Slot => ({ kind: 'agent', card })),
        ...shownHelpers.map((helper): Slot => ({ kind: 'helper', helper })),
        ...leadBeacons.map((beacon): Slot => ({ kind: 'beacon', beacon })),
      ]
      const lines = chunk(slots, perRow)
      // Every row shares the first row's card widths, so the cards line up in columns.
      const row = cardRow(w, Math.min(perRow, slots.length))
      return (
        <Box flexDirection="column" width={w}>
          {header}
          {tree('tree-agents', isLive, C.agent, w, from, row.slice(0, lines[0]?.length ?? 1).map(r => r.center))}
          {lines.map(ln => (
            <Box columnGap={1} width={w} alignItems="flex-start">
              {ln.map((slot, i) => {
                const cardW = row[i]?.width ?? 15
                if (slot.kind === 'helper') return helperCard(slot.helper, cardW)
                if (slot.kind === 'beacon') return beaconCard(slot.beacon, cardW)
                const c = slot.card
                const isViewed = viewed === c.id
                const sameModel = !c.model || prettyModel(c.model) === modelName
                const kids = nestedUnder(c.id)
                const theirs = beaconsOf(c.id)
                const agentCard = (
                  <Box
                    flexDirection="column"
                    borderStyle={isViewed ? 'double' : 'round'}
                    borderColor={c.lastStop === 'max_tokens' ? C.warn : C.agent}
                    borderDimColor={c.status !== 'running' && !isViewed}
                    width={cardW}
                    flexShrink={0}
                    paddingX={1}
                  >
                    <Button key={`card-${c.id}`} plain {...hotkeyOf(c.id)} label={shorten(cardTitle(c), Math.max(4, cardW - 7))} onPress={expandOnPress(c.id)} />
                    <Text color={C.dim} wrap="truncate">
                      {sameModel ? typeLabel(c) : `${typeLabel(c)} · ${prettyModel(c.model)}`}
                    </Text>
                    <Text dimColor wrap="truncate">
                      {agentStats(c, cardW >= 36)}
                    </Text>
                    <Box columnGap={1}>
                      <Text color={c.lastStop === 'max_tokens' ? C.warn : statusColor(c)} wrap="truncate">
                        {cardW >= 24 ? `${glyph(c)} ${statusWord(c)}` : glyph(c)}
                      </Text>
                      <Box flexShrink={0}>{clock(`card-clock-${c.id}`, c.spawnedAt, c.endedAt, C.dim)}</Box>
                    </Box>
                    {hasCardMods || hasHelperMods ? (
                      <Text color={C.dim} wrap="truncate">
                        {modsOf(c.id).length > 0 ? modsShort(modsOf(c.id), readerOf(c.id)) : ' '}
                      </Text>
                    ) : null}
                    {kids.map(({ card: k, depth }) => {
                      const lead = 2 + (depth - 1) * 2
                      const oneLine = nestFits(k, cardW, depth)
                      const status = (
                        <>
                          <Text color={statusColor(k)} wrap="truncate">{oneLine ? `· ${statusWord(k)}` : `${glyph(k)} ${statusWord(k)}`}</Text>
                          <Box flexShrink={0}>{clock(`nest-clock-${k.id}`, k.spawnedAt, k.endedAt, C.dim)}</Box>
                        </>
                      )
                      return (
                        <Box flexDirection="column">
                          <Box columnGap={1} overflow="hidden">
                            <Box width={lead} flexShrink={0} overflow="hidden">
                              {depth > 1 ? <Box width={(depth - 1) * 2} flexShrink={0} /> : null}
                              <Box flexShrink={0}>
                                <Text color={C.faint}>└─</Text>
                              </Box>
                            </Box>
                            <Box flexShrink={0}>
                              <Button
                                key={`card-${k.id}`}
                                plain
                                {...hotkeyOf(k.id)}
                                label={oneLine ? cardTitle(k) : shorten(cardTitle(k), Math.max(4, cardW - 5 - lead))}
                                onPress={expandOnPress(k.id)}
                              />
                            </Box>
                            {oneLine ? status : null}
                          </Box>
                          {beaconsOf(k.id).map(b => beaconRow(b, cardW - 4, true, lead))}
                          {/* Too narrow for both: the status drops to a line of its own, under the title. */}
                          {oneLine ? null : (
                            <Box columnGap={1} overflow="hidden">
                              <Box width={lead} flexShrink={0} />
                              {status}
                            </Box>
                          )}
                        </Box>
                      )
                    })}
                  </Box>
                )
                // A subagent's helpers stand under its card, at its width.
                return theirs.length === 0 ? (
                  agentCard
                ) : (
                  <Box flexDirection="column" width={cardW} flexShrink={0}>
                    {agentCard}
                    {theirs.map(b => beaconCard(b, cardW))}
                  </Box>
                )
              })}
            </Box>
          ))}
        </Box>
      )
    }

    const expandedCard = cards.find(c => c.id === v.expanded)
    const expandedPanel = (w: number) =>
      expandedCard ? (
        <Box flexDirection="column" borderStyle="single" borderColor={C.agent} paddingX={1} width={w}>
          <Text bold wrap="wrap">
            {expandedCard.description || expandedCard.type}
          </Text>
          <Text dimColor wrap="truncate">{`${typeLabel(expandedCard)} · ${prettyModel(expandedCard.model)} · ${statusWord(expandedCard)} · ${plural(expandedCard.steps, 'Step')}`}</Text>
          {expandedCard.tools.length === 0 ? <Text color={C.faint}>No Tool Calls Yet</Text> : null}
          {expandedCard.tools.map(n => (
            <Text color={n.isError ? C.warn : C.text} wrap="truncate">
              {`${n.isError ? '✗' : '·'} ${n.text}`}
            </Text>
          ))}
          {modsOf(expandedCard.id)
            .slice(-4)
            .map(l => (
              <Text color={C.dim} wrap="truncate">{`${cap(l.mod)}: ${lineOf(l)}`}</Text>
            ))}
          {expandedCard.answer ? (
            <Text dimColor wrap="wrap">
              {`» ${shorten(expandedCard.answer, 240)}`}
            </Text>
          ) : null}
        </Box>
      ) : null

    // ---- other loops (workflow agents, forks): ids that match no card
    const loopsPanel = (w: number) => {
      if (lp.length === 0) return null
      const active = lp.filter(l => isLoopActive(l, now)).length
      const dots = lp.slice(-Math.max(4, marksIn(w - 38, isTerminal)))
      const isNarrow = w < 40
      return (
        <Box width={w} columnGap={1}>
          <Text bold>{isNarrow ? 'Loops' : 'Other Loops'}</Text>
          <Text dimColor>{isNarrow ? `${lp.length} · ${active} Active` : `${lp.length} Seen · ${active} Active`}</Text>
          {markRow(
            dots.map(l => (
              <Text color={isLoopActive(l, now) ? C.agent : l.isDone ? C.dim : C.faint}>{isLoopActive(l, now) ? '●' : l.isDone ? '✓' : '○'}</Text>
            )),
            1,
          )}
        </Box>
      )
    }

    // ---- receipt: the turn now, or the last one
    const receiptPanel = (w: number) => {
      const isReview = t.isReviewing
      return (
        <Box flexDirection="column" borderStyle="round" borderColor={C.main} borderDimColor={!m.isRunning && !isReview} paddingX={1} width={w}>
          {m.isRunning ? (
            <Box width={w - 4} columnGap={1} overflow="hidden">
              <Text color={C.main} wrap="truncate">{`◐ Back to ${modelName} · Turn`}</Text>
              <Box flexShrink={0}>{clock('turn-clock', t.startedAt, null, C.main)}</Box>
              {w >= 60 ? <Text dimColor wrap="truncate">{`· ${plural(t.edits, 'Edit')} · ${plural(t.errors, 'Error')}`}</Text> : null}
            </Box>
          ) : r ? (
            line(
              [
                { spans: [{ text: r.reason === 'answer' ? '✓' : '✗', color: r.reason === 'answer' ? C.gate : C.warn }] },
                {
                  spans: [{ text: `Last Turn ${fmtDuration(r.durationMs)} · ${plural(r.agents, 'Agent')} · ${plural(r.edits, 'Edit')} · ${plural(r.errors, 'Error')}` }],
                  fill: true,
                },
                r.costDelta !== null ? { spans: [{ text: `· +${fmtUsd(r.costDelta)}`, color: C.main }] } : null,
              ],
              w - 4,
            )
          ) : (
            <Text color={C.faint}>No Turn Finished Yet</Text>
          )}
          {isReview ? (
            <Text color={C.arch} wrap="wrap">
              {`${titleCase(cfg.architectLabel)} Reviewing Before Done (Inferred)`}
            </Text>
          ) : null}
        </Box>
      )
    }

    // ---- log: whatever rows the other panels leave, 4 to 8
    // The main box's speed line, the legend's gap and the gap above the log are a row each.
    // Side by side, the top row is as tall as its taller column, not the two added.
    const leadRows = 5 + (m.speed ? 1 : 0) + (latestMod ? 2 : 0)
    // The gate: its strip rows past the first two, and an open bucket's checks with their wrapped lines.
    const gW = isSide ? gateW : W
    const openRows = v.gateOpen
      ? g.recent
          .filter(c => c.bucket === v.gateOpen)
          .slice(-5)
          .reduce((n, c) => n + gateDetailLines(gW, c.detail), 0)
      : 0
    const rightRows = (isEmpty.gate ? 0 : 7 + Math.max(0, gateStrip(gW).n - 2) + openRows) + (showArchitect ? 6 : 0)
    const topRows = isSide && rightRows > 0 ? Math.max(leadRows, rightRows) : leadRows + rightRows
    // The agents: list rows and its "+N Earlier" line, or rows of cards, each as tall as its tallest, a two-line nested row counted.
    const agentRows = (() => {
      const { perRow, n, useList } = slotsOf(W)
      if (n === 0) return 0
      if (useList) {
        const l = listRows()
        return 2 + l.rows.length + (l.cut > 0 ? 1 : 0) + nLead + l.rows.reduce((x, r) => x + beaconsOf(r.card.id).length, 0)
      }
      const row = cardRow(W, Math.min(perRow, n))
      const extra = (c: AgentCard, i: number) => {
        const cw = row[i % perRow]?.width ?? 15
        // A beacon card under it is 7 rows; a nested agent's beacon is one.
        const under = nestedUnder(c.id).reduce((x, k) => x + (nestFits(k.card, cw, k.depth) ? 1 : 2) + beaconsOf(k.card.id).length, 0)
        return under + 7 * beaconsOf(c.id).length
      }
      const per = 6 + (hasCardMods || hasHelperMods || leadBeacons.length > 0 ? 1 : 0)
      const nRows = Math.ceil(n / perRow)
      let total = 3
      for (let r = 0; r < nRows; r += 1) {
        const inRow = direct.slice(r * perRow, r * perRow + perRow)
        total += per + Math.max(0, ...inRow.map((c, i) => extra(c, i)))
      }
      return total
    })()
    const used = 2 + legendGap + topRows + agentRows + (expandedCard ? 8 : 0) + (lp.length ? 1 : 0) + 4 + 1
    const bodyRows = e.props.scroll?.bodyRows ?? e.viewport?.rows ?? 40
    const nLog = logRows(bodyRows, used)
    // The mods' records join the log as it is drawn: they are never stored in it, so none shows twice.
    const modLines = mine.map((l): LogLine => ({ at: l.at, who: l.mod, text: lineOf(l), agentId: ownerOf(l, own), kind: 'mod' }))
    const allLines = modLines.length > 0 ? [...lines, ...modLines].sort((x, y) => x.at - y.at) : lines
    const shownLines = (viewed ? allLines.filter(l => l.agentId === viewed) : allLines).slice(-nLog)
    const colorOf = (l: LogLine) =>
      l.kind === 'mod' ? C.dim : l.kind === 'error' ? C.warn : l.kind === 'consult' ? C.arch : l.who === 'main' ? C.main : l.who === 'gate' ? C.gate : l.who === 'you' ? C.text : C.agent
    // Below 40 columns a line keeps its minute, not its second, and a shorter name.
    const logPanel = (w: number) => (
      <Box flexDirection="column" borderStyle="round" borderColor={C.faint} paddingX={1} marginTop={1} width={w}>
        <Text dimColor wrap="truncate">
          {viewed ? 'Session Log · This Agent' : 'Session Log'}
        </Text>
        {shownLines.length === 0 ? <Text color={C.faint}>Nothing Yet</Text> : null}
        {shownLines.map(l => (
          <Box>
            <Box width={w < 40 ? 6 : 9} flexShrink={0}>
              <Text color={C.faint}>{w < 40 ? fmtClock(l.at).slice(0, 5) : fmtClock(l.at)}</Text>
            </Box>
            <Box width={w < 40 ? 9 : 13} flexShrink={0}>
              <Text color={colorOf(l)} bold wrap="truncate">
                {/* A subagent's lines carry its task or name, which stay as written. */}
                {l.kind === 'mod' || l.agentId === null || l.who === 'agent' ? cap(l.who) : l.who}
              </Text>
            </Box>
            <Text color={l.kind === 'error' ? C.warn : C.text} wrap="truncate">
              {l.who === 'engine' ? engineText(l.text) : l.text}
            </Text>
          </Box>
        ))}
      </Box>
    )

    const draw = (p: Panel, w: number, from: number) =>
      p === 'main'
        ? mainPanel(w)
        : p === 'architect'
          ? architectPanel(w)
          : p === 'gate'
            ? gatePanel(w)
            : p === 'agents'
              ? agentsPanel(w, from)
              : p === 'loops'
                ? loopsPanel(w)
                : p === 'receipt'
                  ? receiptPanel(w)
                  : logPanel(w)

    // Panels with the flow between them; the agents panel draws its own tree down from `from`.
    const column = (ps: Panel[], w: number, from = Math.floor(w / 2)) => (
      <Box flexDirection="column" width={w}>
        {ps.map((p, i) => {
          const prev = ps[i - 1]
          const link =
            i === 0 || p === 'agents' || p === 'log' || p === 'loops' || prev === 'loops'
              ? null
              : rail(`link-${p}`, p === 'architect' ? advising : m.isRunning, p === 'architect' ? C.arch : C.main, w)
          return (
            <Box flexDirection="column">
              {link}
              {draw(p, w, from)}
              {p === 'agents' ? expandedPanel(w) : null}
            </Box>
          )
        })}
      </Box>
    )

    // Inline above the prompt (the terminal's main screen), the pane is a summary of at most 8 rows.
    const isMini = layout === 'mini' || (layout === 'auto' && e.props.placement === 'inline')
    if (isMini) {
      const live = [...cards.filter(c => c.status === 'running'), ...cards.filter(c => c.status !== 'running').reverse()].slice(0, 3)
      const counts = `${s.rule} Allowed · ${s.cleared} ${cap(decider)}${s.ask > 0 ? ` · ${s.ask} Pending` : ''} · ${s.deny} Denied`
      const strip = g.recent.slice(-Math.max(4, marksIn(W - cfg.gateLabel.length - 2 - counts.length, isTerminal)))
      const mg = ctxFill.pct !== null ? gauge(ctxFill.pct, 6) : null
      return (
        <Box flexDirection="column" width={W}>
          {line(
            [
              {
                spans: [
                  { text: modelName, color: C.main, bold: true },
                  { text: m.isRunning ? ' ● Working' : ' ○ Idle', color: m.isRunning ? C.main : C.dim },
                ],
              },
              mg
                ? {
                    spans: [
                      { text: '· Context ', dim: true },
                      { text: mg.on, color: (ctxFill.pct ?? 0) >= 80 ? C.warn : C.main },
                      { text: mg.off, color: C.faint },
                      { text: ` ${Math.round(ctxFill.pct ?? 0)}%` },
                      ...(u.compactions > 0 ? [{ text: ` ${compactMark(u)}`, color: C.amber }] : []),
                    ],
                  }
                : u.compactions > 0
                  ? { spans: [{ text: compactMark(u), color: C.amber }] }
                  : null,
              u.costUsd !== null ? { spans: [{ text: `· ${fmtUsd(u.costUsd)}`, dim: true }] } : null,
              showArchitect ? { spans: [{ text: `· ${titleCase(cfg.architectLabel)} ${advising ? 'Advising' : a.consults.length}`, color: C.arch }] } : null,
            ],
            W,
          )}
          {strip.length > 0 ? (
            <Box columnGap={1}>
              <Text dimColor>{titleCase(cfg.gateLabel)}</Text>
              {markRow(strip.map(checkMark))}
              <Text color={s.deny > 0 ? C.warn : s.ask > 0 ? C.amber : C.dim} wrap="truncate">
                {counts}
              </Text>
            </Box>
          ) : null}
          {live.map(c => (
            <Box columnGap={1}>
              <Text color={statusColor(c)}>{glyph(c)}</Text>
              <Box width={Math.max(6, W - 34)} flexShrink={0}>
                <Text wrap="truncate">{cardTitle(c)}</Text>
              </Box>
              {c.steps > 0 && W >= 38 ? <Text dimColor>{`Context ${kTokens(c.ctx)}`}</Text> : null}
              {clock(`mini-clock-${c.id}`, c.spawnedAt, c.endedAt, C.dim)}
            </Box>
          ))}
          {cards.length > live.length ? (
            <Text color={C.faint} wrap="truncate">{`+${cards.length - live.length} More Agents · /flightdeck layout compact for all`}</Text>
          ) : null}
          {lp.length > 0 ? <Text dimColor wrap="truncate">{`Other Loops ${lp.length} · ${lp.filter(l => isLoopActive(l, now)).length} Active`}</Text> : null}
          {!m.isRunning && r ? (
            <Text dimColor wrap="truncate">
              {`Last Turn ${fmtDuration(r.durationMs)} · ${plural(r.agents, 'Agent')} · ${plural(r.edits, 'Edit')} · ${plural(r.errors, 'Error')}${r.costDelta !== null ? ` · +${fmtUsd(r.costDelta)}` : ''}`}
            </Text>
          ) : null}
        </Box>
      )
    }

    const legend = fitLegend(
      [
        { label: 'Main', color: C.main },
        { label: 'Agents', color: C.agent },
        { label: titleCase(cfg.gateLabel), color: C.gate },
        ...(showArchitect ? [{ label: titleCase(cfg.architectLabel), color: C.arch }] : []),
        ...(hasHelper ? [{ label: 'Helpers', color: C.cleared }] : []),
      ],
      W,
    )

    // Side by side: the lead on the left, the gate on the right with the architect under it. Narrower: one column.
    const right = (['gate', 'architect'] as Panel[]).filter(p => panels.includes(p))
    const below = panels.filter(p => p !== 'main' && p !== 'gate' && p !== 'architect')
    const isTopSplit = isSide && panels.includes('main') && right.length > 0
    // Stacked, the gate comes before the architect wherever the two sit in the configured order.
    const stacked: Panel[] =
      right.length === 2 && panels.indexOf('architect') < panels.indexOf('gate')
        ? panels.map(p => (p === 'architect' ? 'gate' : p === 'gate' ? 'architect' : p))
        : panels
    const body = isTopSplit ? (
      <Box flexDirection="column" width={W}>
        <Box columnGap={1} width={W} alignItems="flex-start">
          <Box flexShrink={0} width={leadW}>
            {mainPanel(leadW)}
          </Box>
          <Box flexShrink={0} width={gateW}>
            {column(right, gateW)}
          </Box>
        </Box>
        {column(below, W, Math.floor(leadW / 2))}
      </Box>
    ) : (
      column(stacked, W)
    )

    // ---- our tabs: this chat (the panels above), every open chat, and today's savings
    const tabs = (
      [
        { id: 'this', label: W < 52 ? 'This' : 'This Chat', hotkey: 't' },
        { id: 'all', label: W < 52 ? 'All' : 'All Chats', hotkey: 'a' },
        { id: 'today', label: W < 52 ? 'Day' : 'Today', hotkey: 'd' },
        { id: 'mods', label: 'Mods', hotkey: 'm' },
      ] as const
    ).map(x => <Button key={`tab-${x.id}`} plain hotkey={x.hotkey} label={v.tab === x.id ? `•${x.label}` : x.label} onPress={() => showTab($, x.id)} />)

    // ---- the All Chats and Today tabs: a top card with the same tree down to one card each
    const card = (title: string, color: string, rows: RenderChildren, w: number, isDim = false) => (
      <Box flexDirection="column" borderStyle="round" borderColor={color} borderDimColor={isDim} paddingX={1} width={w} flexShrink={0}>
        <Text bold wrap="truncate">
          {title}
        </Text>
        {rows}
      </Box>
    )
    const fanOut = (key: string, active: boolean, color: string, kids: ((w: number) => RenderChildren)[]) => {
      const row = cardRow(W, kids.length)
      return (
        <Box flexDirection="column" width={W}>
          {tree(key, active, color, W, Math.floor(W / 2), row.map(x => x.center))}
          <Box columnGap={1} width={W} alignItems="flex-start">
            {kids.map((k, i) => (
              <Box flexShrink={0} width={row[i]?.width ?? W}>
                {k(row[i]?.width ?? W)}
              </Box>
            ))}
          </Box>
        </Box>
      )
    }
    // More than fit: one line each under a single drop.
    const fanList = (key: string, active: boolean, color: string, rows: { color: string; text: string }[]) => (
      <Box flexDirection="column" width={W}>
        {tree(key, active, color, W, Math.floor(W / 2), [0])}
        {rows.map((x, i) => (
          <Box width={W} columnGap={1} overflow="hidden">
            <Box flexShrink={0}>
              <Text color={C.faint}>{i === rows.length - 1 ? '└─' : '├─'}</Text>
            </Box>
            <Text color={x.color} wrap="truncate">
              {x.text}
            </Text>
          </Box>
        ))}
      </Box>
    )

    const allChats = () => {
      const open = openChats(others, now)
      const state = { running: { text: '● Running', color: C.main }, waiting: { text: '◆ Waiting on You', color: C.amber }, idle: { text: '○ Idle', color: C.dim } }
      const nRun = open.filter(c => c.status === 'running').length
      const nWait = open.filter(c => c.status === 'waiting').length
      const isLive = nRun > 0
      const nameOf = (c: ChatRecord) => c.name || c.id.slice(0, 8)
      const savedOf = (c: ChatRecord) => (c.saved > 0 ? `${savedText(c.saved, null)} (Est.)` : 'Nothing Saved Yet')
      const top = card(
        W < 40 ? `Open Chats · ${open.length}` : `Open Chats · ${open.length} · ${nRun} Running · ${nWait} Waiting`,
        C.main,
        open.length === 0 ? <Text color={C.faint}>None Known Yet</Text> : null,
        W,
        !isLive,
      )
      if (open.length === 0) return top
      const shown = open.slice(0, 12)
      const isList = shown.length > cardsFit(W, cfg.maxCards)
      return (
        <Box flexDirection="column" width={W}>
          {top}
          {isList
            ? fanList(
                'tree-chats',
                isLive,
                C.main,
                shown.map(c => ({
                  color: state[c.status].color,
                  text: `${state[c.status].text} · ${nameOf(c)}${c.task ? ` · Task ${c.task}` : ''} · ${c.doing || 'Nothing Yet'} · ${savedOf(c)}`,
                })),
              )
            : fanOut(
                'tree-chats',
                isLive,
                C.main,
                shown.map(c => (w: number) =>
                  card(
                    nameOf(c),
                    state[c.status].color,
                    <Box flexDirection="column">
                      <Text color={state[c.status].color} wrap="truncate">{`${state[c.status].text}${c.task ? ` · Task ${c.task}` : ''}`}</Text>
                      <Text wrap="truncate">{c.doing || 'Nothing Yet'}</Text>
                      <Text dimColor wrap="truncate">
                        {savedOf(c)}
                      </Text>
                    </Box>,
                    w,
                    c.status === 'idle',
                  ),
                ),
              )}
          {open.length > shown.length ? <Text color={C.faint}>{`+${open.length - shown.length} More`}</Text> : null}
        </Box>
      )
    }

    // ---- the Mods tab: a grouped list, as in iOS Settings, with one row and one switch per installed mod
    const modsTab = () => {
      const isWide = W >= 50
      const isProblem = /^Could Not/.test(md.note)
      // A drawn switch needs Svg, which the terminal does not have: it gets words.
      const Svg = !isTerminal && 'Svg' in els ? els.Svg : null
      // The terminal keeps bare labels; a graphical surface draws real buttons.
      const action = (key: string, label: string, onPress: () => void) => (
        <Button key={key} {...(isTerminal ? { plain: true as const } : {})} label={label} onPress={onPress}>
          <Text>{label}</Text>
        </Button>
      )
      // A line of words with its button after it; stacked where a narrow pane has no room for both.
      const lead = (words: RenderChildren, button: RenderChildren) => (
        <Box flexDirection={isWide ? 'row' : 'column'} columnGap={2} alignItems="flex-start">
          {words}
          {button}
        </Box>
      )
      // What stands at the right end of a row: the switch, or why there is none.
      const control = (r: ModRow) => {
        if (r.name === SELF)
          return (
            <Box flexDirection={isWide ? 'row' : 'column'} columnGap={1} alignItems={isWide ? 'center' : 'flex-end'}>
              <Text color={C.faint}>Always On</Text>
              {Svg ? <Svg source={switchSvg(true, true)} alt="On, locked" width={SWITCH_W} height={SWITCH_H} /> : null}
            </Box>
          )
        // A project or local install is switched in its own folder.
        if (r.scope !== 'user') return <Text color={C.faint}>{isWide ? `${cap(r.scope)} Scope` : cap(r.scope)}</Text>
        const isBusy = md.busy === r.id
        const label = isBusy ? '…' : r.enabled ? '● On' : '○ Off'
        const press = () => void pressSwitch($, r)
        // On a graphical surface the button is the drawing itself, with no button chrome around it.
        if (Svg)
          return (
            <Button key={`mod-switch-${r.id}`} plain label={label} onPress={press}>
              <Svg source={switchSvg(r.enabled, isBusy)} alt={label} width={SWITCH_W} height={SWITCH_H} />
            </Button>
          )
        return (
          <Button key={`mod-switch-${r.id}`} plain label={label} onPress={press}>
            <Text color={r.enabled ? C.gate : C.faint}>{label}</Text>
          </Button>
        )
      }
      // The hairline between two rows.
      const divider = () =>
        Svg ? (
          <Svg source={DIVIDER_SVG} alt="Divider" height={1} />
        ) : (
          <Text color={C.faint} wrap="truncate">
            {'─'.repeat(Math.max(0, W - 4))}
          </Text>
        )
      const nOn = md.rows.filter(r => r.enabled).length
      return (
        <Box flexDirection="column" width={W}>
          {lead(
            <Text bold wrap="wrap">
              {md.rows.length === 0 ? 'Mods' : `Mods · ${nOn} On · ${md.rows.length - nOn} Off`}
            </Text>,
            action('mods-refresh', 'Refresh', () => void loadMods($, { note: '' })),
          )}
          {md.needsReload
            ? lead(
                <Text color={C.amber} wrap="wrap">
                  Changes Apply After a Reload
                </Text>,
                action('mods-reload', 'Reload Now', () => void reloadPlugins($).then(n => update($, mods, x => ({ ...normalize(EMPTY_MODS, x), note: n, needsReload: false })))),
              )
            : null}
          {md.note ? (
            <Text color={isProblem ? C.warn : C.dim} wrap="wrap">
              {md.note}
            </Text>
          ) : null}
          {md.rows.length === 0 ? (
            <Box marginTop={1}>
              <Text color={C.faint} wrap="wrap">
                {md.at === 0 ? 'Reading Installed Mods…' : 'No Installed Mods Found'}
              </Text>
            </Box>
          ) : (
            // The iOS dark list fill goes with the dark-only palette; the theme palette stays unfilled, so light themes read.
            <Box
              key="mods-list"
              flexDirection="column"
              marginTop={1}
              paddingX={1}
              borderStyle="round"
              borderColor={C.faint}
              {...(cfg.palette === 'pastel' ? { backgroundColor: '#1c1c1e' } : {})}
            >
              {md.rows.flatMap((r, i) => [
                ...(i === 0 ? [] : [divider()]),
                <Box justifyContent="space-between" alignItems="center" columnGap={1}>
                  <Box flexShrink={1}>
                    <Text color={C.text} wrap="wrap">
                      {modTitle(r.name)}
                    </Text>
                  </Box>
                  <Box flexShrink={0}>{control(r)}</Box>
                </Box>,
              ])}
            </Box>
          )}
        </Box>
      )
    }

    const today = () => {
      const total = sumOf(sv.mods)
      const chatName = (id: string) => {
        if (!id) return 'Unknown Chat'
        const name = others.find(c => c.id === id)?.name
        return name ? `${name} ${id.slice(0, 4)}` : id.slice(0, 8)
      }
      const rows = (list: typeof sv.mods, nameOf: (name: string) => string) =>
        list.slice(0, 12).map(row => (
          <Box columnGap={1}>
            <Box flexGrow={1} overflow="hidden">
              <Text wrap="truncate">{`${nameOf(row.name)} ×${row.count}`}</Text>
            </Box>
            <Box flexShrink={0}>
              <Text color={C.main}>{savedText(row.saved, row.usd).replace(' Saved', '')}</Text>
            </Box>
          </Box>
        ))
      const problem = sv.status === 'missing' ? 'No Savings Log Yet' : sv.status === 'unreadable' ? 'Savings Log Could Not Be Read' : total.count === 0 ? 'Nothing Saved Today' : null
      const top = card(
        'Today · Estimated Savings',
        C.main,
        problem ? (
          <Text color={C.faint} wrap="truncate">
            {problem}
          </Text>
        ) : (
          <Box flexDirection="column">
            <Text wrap="truncate">{`${savedText(total.saved, total.usd)}${total.usd && total.saved ? ` · ${dollars(total.usd)}` : ''} (Est.)`}</Text>
            <Text dimColor wrap="truncate">{`Haiku Helpers Used ${kTokens(total.helperIn)} In · ${kTokens(total.helperOut)} Out · ~${usdText(total.helperUsd ?? 0)}`}</Text>
            <Text color={C.faint} wrap="truncate">
              Tokens Before the Helpers' Cost · Net per Agent on This Chat
            </Text>
          </Box>
        ),
        W,
      )
      if (problem) return top
      const byMod = (w: number) => card('By Mod', C.main, rows(sv.mods, cap), w, true)
      const byChat = (w: number) => card('By Chat', C.main, rows(sv.chats, chatName), w, true)
      // Two cards side by side need about 30 columns each; narrower, they stack under one drop.
      const isStacked = W < 60
      return (
        <Box flexDirection="column" width={W}>
          {top}
          {isStacked ? (
            <Box flexDirection="column" width={W}>
              {tree('tree-today', false, C.main, W, Math.floor(W / 2), [Math.floor(W / 2)])}
              {byMod(W)}
              {byChat(W)}
            </Box>
          ) : (
            fanOut('tree-today', false, C.main, [byMod, byChat])
          )}
          {sv.isPartial ? (
            <Text color={C.faint} wrap="truncate">
              Newest 4 MB of the Log Only
            </Text>
          ) : null}
        </Box>
      )
    }

    return (
      <Box flexDirection="column" width={W}>
        {/* Below 40 columns the frame's own title names the pane, so the header starts at the model. */}
        {line(
          [
            W >= 40 ? { spans: [{ text: 'FLIGHTDECK', bold: true }, { text: ' ·', color: C.dim, bold: true }] } : null,
            { spans: [{ text: modelName.toUpperCase(), color: C.main, bold: true }, { text: m.isRunning ? ' WORKS' : ' IDLE', bold: true }] },
            showArchitect
              ? {
                  spans: [
                    { text: '· ', color: C.dim, bold: true },
                    { text: cfg.architectLabel, color: C.arch, bold: true },
                    { text: advising ? ' ADVISING' : ' ON CALL', bold: true },
                  ],
                }
              : null,
          ],
          W,
          1,
          'center',
        )}
        <Box key="legend" justifyContent="center" columnGap={2} marginBottom={legendGap}>
          {legend.map(l => (
            <Box flexShrink={0}>
              <Text>
                <Text color={l.color}>■</Text>
                <Text dimColor>{` ${l.label}`}</Text>
              </Text>
            </Box>
          ))}
        </Box>
        {/* Four tabs need 33 columns: narrower, they wrap to a second line. */}
        <Box key="tabs" justifyContent="center" flexWrap="wrap" width={W} columnGap={W < 33 ? 1 : W < 52 ? 2 : 3}>
          {tabs}
        </Box>
        {v.tab === 'all' ? allChats() : v.tab === 'today' ? today() : v.tab === 'mods' ? modsTab() : body}
      </Box>
    )
  }).catch(($, e, next) => {
    // Without this a failed draw leaves the engine's empty pane.
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column" width={Math.max(20, e.props.bodyColumns)}>
        <Text bold>FLIGHTDECK</Text>
        <Text color={C.warn} wrap="wrap">{`Draw Failed (${next.error.kind}): ${next.error.message ?? 'no message'}`}</Text>
      </Box>
    )
  })
}
