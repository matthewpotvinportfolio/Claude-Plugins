export type Moment = 'before a plan' | 'error repeats' | 'before done'

export type Bucket = 'file' | 'shell' | 'other'

/** rule: settings allowed it. ask: put to the decider, outcome pending. cleared: asked, then ran. deny: refused. */
export type Verdict = 'rule' | 'ask' | 'cleared' | 'deny'

export type Main = {
  model: string
  effort: string
  mode: string
  steps: number
  isRunning: boolean
  /** The main loop's last answered request: time to its first piece of response. Null until one is
   *  measured, absent in older state; a `tokPerS` kept by 0.5.0 and earlier is ignored. */
  speed?: { ttftMs: number } | null
  /** When each of the main loop's latest requests started (at most 300): a saving's worth counts the requests after it. */
  stepAt?: number[]
}

export type Usage = {
  pct: number | null
  tokens: number | null
  window: number
  /** The compaction window (`autoCompactWindow`, or the host's own) the host measures context against, when auto-compaction
   *  is on and the window is smaller than the model's; null when none is set or none could be read. */
  compactWindow: number | null
  /** The model window `compactWindow` was read for, so a model switch reads it again; 0 = not read yet. */
  compactFor: number
  /** Reads for this model window that came back with no breakdown or failed; it stops asking at 3. */
  compactMisses: number
  costUsd: number | null
  /** `resetsAt`: when the window resets, in ms since the epoch; null when the API gave no time,
   *  absent in state saved before it was kept. */
  limits: { kind: string; pct: number; resetsAt?: number | null }[]
  compactions: number
  lastCompactAt: number | null
  /** `compactions` counts main-loop requests that found the context emptied (afterFillRead), not
   *  session.compact calls, which Claude Code's built-in guard keeps from user plugins. */
  isCompactEstimate: boolean
  /** session.compact has reached Flightdeck: from then on the count is that hook's alone. */
  isCompactHooked: boolean
  /** A main-loop response has come back since the context last started over (a new session, a /clear,
   *  a compaction), so `$.session.usage()` reports a fill until the next compaction. */
  hasFill: boolean
}

export type Consult = { id: string; at: number; endAt: number | null; moment: Moment; via: string }

export type Architect = { consults: Consult[]; ids: string[]; seen: string[]; lastAdvice: string }

export type Check = {
  id: string
  tool: string
  bucket: Bucket
  verdict: Verdict
  inSubagent: boolean
  detail: string
  at: number
}

export type Tally = { rule: number; ask: number; cleared: number; deny: number }

export type Gate = { recent: Check[]; totals: Record<Bucket, Tally> }

export type ToolNote = { tool: string; text: string; isError: boolean }

export type AgentCard = {
  id: string
  type: string
  /** `type` is the agent's given name, not a subagent type. */
  isNamed: boolean
  model: string
  description: string
  status: string
  spawnedAt: number
  endedAt: number | null
  /** The agent's context now: input + cache read + cache write of its latest step. */
  ctx: number
  /** Output tokens summed over its steps. */
  out: number
  steps: number
  lastStop: string | null
  tools: ToolNote[]
  answer: string
  /** The agent that spawned this one: null for the lead's own subagents. */
  parent: string | null
  /** When each of its latest requests started (at most 300). */
  stepAt?: number[]
}

/** A model loop whose id matches no card: a workflow agent, a compaction or a memory fork. */
export type Loop = { id: string; steps: number; firstAt: number; lastAt: number; isDone: boolean }

export type LogLine = {
  at: number
  who: string
  text: string
  agentId: string | null
  kind: 'info' | 'error' | 'consult' | 'done' | 'mod'
}

export type Turn = {
  edits: number
  errorStreak: number
  errors: number
  isReviewing: boolean
  startedAt: number
  costAtStart: number | null
}

export type Receipt = {
  durationMs: number
  agents: number
  edits: number
  errors: number
  costDelta: number | null
  reason: string
}

export type Layout = 'auto' | 'compact' | 'wide' | 'mini'

/** Our addition: which of the pane's four tabs is shown. */
export type Tab = 'this' | 'all' | 'today' | 'mods'

export type View = { expanded: string | null; gateOpen: Bucket | null; layout: Layout | null; tab: Tab }

/** One record of the token-saving mods' shared log, cut to what the pane draws. */
export type Saving = {
  at: number
  session: string | null
  toolUseId: string | null
  mod: string
  change: string
  before: number
  after: number
  saved: number
  usd: number | null
  helperIn: number
  helperOut: number
  /** List price of the helper model's requests (input-router's Haiku notes); null when it has no price. */
  helperUsd?: number | null
  /** Stably's lines: the saved tokens are output tokens, worth the output price once. */
  isOutput?: boolean
}

export type SavingTally = { name: string; count: number; saved: number; usd: number; helperIn: number; helperOut: number; helperUsd?: number }

/** What was last read from the log: this chat's records, and today's totals per chat and per mod. */
export type Savings = {
  stamp: string
  since: number
  lines: Saving[]
  chats: SavingTally[]
  mods: SavingTally[]
  status: 'ok' | 'missing' | 'unreadable'
  isPartial: boolean
}

/** What one open chat leaves in `$.store` for the "All chats" tab: no prompts, no secrets. */
export type ChatRecord = {
  id: string
  name: string
  status: 'running' | 'waiting' | 'idle'
  doing: string
  task: string | null
  saved: number
  at: number
  ended: boolean
}

/** One installed mod as the Mods tab lists it. */
export type ModRow = { id: string; name: string; scope: string; enabled: boolean }

/** The Mods tab: the list and the last note. */
export type ModsView = {
  rows: ModRow[]
  note: string
  busy: string | null
  needsReload: boolean
  at: number
}

/** One input-router hand-off to Haiku, cut to what the pane draws. */
export type HelperCall = {
  id: string
  label: string
  phase: 'working' | 'done' | 'failed' | 'kept'
  before: number
  after: number | null
  usd: number | null
  startedAt: number
  endedAt: number
  state: string
  where: string
  /** Whose call: Mini Reader (input-router) or Mini Researcher (research-router). Absent means reader. */
  kind?: 'reader' | 'researcher'
}

/** One hidden model call a mod reported in helpers.jsonl: its start and end lines as one. */
export type BeaconCall = {
  id: string
  mod: string
  agentId: string | null
  label: string
  model: string
  startedAt: number
  /** null until the end line arrives. */
  endedAt: number | null
  in: number
  out: number
  isStale: boolean
}

export type BeaconLog = { stamp: string; since: number; calls: BeaconCall[] }

export type Roster = { architectTypes: string[] }

declare module 'claude-code' {
  interface PluginState {
    'flightdeck': {
      meta: { schemaVersion: number }
      main: Main
      usage: Usage
      architect: Architect
      gate: Gate
      agents: AgentCard[]
      loops: Loop[]
      log: LogLine[]
      turn: Turn
      receipt: Receipt | null
      view: View
      roster: Roster
      savings: Savings
      chats: ChatRecord[]
      owners: Record<string, string>
      mods: ModsView
      helpers: HelperCall[]
      helperLog: BeaconLog
    }
    /** plan-progress's bars, which the All chats tab reads for a task count; absent without that mod. */
    'plan-progress': {
      plans: unknown
    }
    /** input-router's hand-offs to Haiku, which the lead's tree draws as a helper; absent without that mod. */
    'input-router': {
      cards: unknown
    }
    /** research-router's runs, auto-mode searches and live count, which the lead's tree draws as a helper; absent without that mod. */
    'research-router': {
      runs: unknown
      auto: unknown
      busy: unknown
    }
  }
}
