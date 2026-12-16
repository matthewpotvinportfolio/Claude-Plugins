# Changes to token-saving-mods

claude-projects changes to the Ben AI mods, newest first. To apply an edit: bump the version in the mod's `plugin.json` and the `marketplace.json`, run `claude plugin marketplace update token-saving-mods` and `claude plugin update <mod>@token-saving-mods`, then `/reload-plugins` or restart. A running chat keeps the old code until then. The installed copy is in `~\.claude\plugins\cache\`.

## flightdeck 0.16.0 (2026-12-16)

- Live status file for a cloud thread. When `/mnt/project-files` exists (a cloud thread in a project), Flightdeck writes `flightdeck-live/<session>.json` there on its 15 s tick and at turn changes: model, effort, context, limits, cost, subagent counts and a short activity line. Metrics only. A dashboard page with the `files` capability reads that folder. Nothing changes in a terminal chat.
- Master copies live in claude-projects/90_claude/plugins/token-saving-mods; copy these changes back there.

## effortless 1.97.0 and flightdeck 0.15.0 (2026-12-16)

- Headless text view. In a session with no terminal (a cloud thread, `claude -p`) there is no band or pane to draw, so `/effortless` and `/flightdeck` now answer with the same facts as text: model, effort, cache, bands, progress, subagents, spend and settings for effortless; model, context, limits, permission checks, subagents, last turn and log for Flightdeck. In a terminal nothing changes.
- New tools `mcp__effortless__status` and `mcp__flightdeck__status` return that text. The command files (`commands/effortless.md`, new `commands/flightdeck.md`) tell the model to call them when the mod's own command did not run, which is the case in a cloud thread.
- Bare `/effortless` still declines a model suggestion when one is showing; with none it now prints the status.
- Tests: effortless 239 pass; flightdeck 89 pass, 4 fail (the Mods tab tests, which fail the same on main).
- Master copies live in claude-projects/90_claude/plugins/token-saving-mods; copy these changes back there.

## effortless 1.96.3 (2026-12-15)

- The bands above the prompt (cold chat, swamped, running hot, model change, handoff, setup) are laid out like the resting bar: the buttons set the height and the text gets the rest of the width, so it is no longer cut off early.

## effortless 1.96.2 (2026-12-15)

- The ✕ on the progress bar works on the desktop. The bar's background art was drawn over it and took the click; 1.96.1 did not fix this one.

## effortless 1.96.1 (2026-12-15)

- The ✕ on the progress bar and the other bands closes them again (the app was taking the press), including while planning. The bar says "Effortless".

## effortless 1.96.0 (2026-12-15)

- No more pop-up when sending into a big or cold chat. The "Chat went cold" band (Not now, Compact, Handoff) now starts at 150k (was 400k). `/effortless warn` and the `warn` hide part are gone.
- A change of model is asked in a band above the prompt (Stay, or New chat), not in a pop-up. A message held for it is sent by the button.

## effortless 1.95.0 (2026-12-15)

- Effortless alone judges model and effort. Its rules are in `hooks/rules.ts`, used by the judge and the weekly review; edit them there. The judge no longer reads the spend-review skill or its reports, and `spend-review` is now a cost report only.
- The weekly review grades the 60 tasks that matter most (marked wrong, failed tool calls, high effort or above, most tokens), not the latest 60.
- To apply: `claude plugin marketplace update token-saving-mods`, `claude plugin update effortless@token-saving-mods`, then `/reload-plugins` or restart.

## Retired (2026-12-13)

- research-router removed. Its page notes moved to input-router 0.6.0 and its research rules to the `scout` helper; the `/research-router` command, its pane, notes files, Firecrawl and connector fallbacks and search shortening (it never shortened one) are gone. Flightdeck still names its old ledger lines.
- cache-saver, model-router, effort-optimizer (all folded into effortless) and reflect (folded into the `lessons` skill) removed. Their code is in git history.

## input-router 0.5.0 (2026-12-13)

- File and shell limit up from 6,000 to 15,000 tokens, so only big files go to Haiku. Connector limit unchanged.

## input-router 0.6.0 (2026-12-13)

- Web pages over 4,000 tokens become notes for what they were fetched for, in the main chat and in helpers not on Haiku. Taken over from research-router. 5 tests.

## research-router 0.5.0 (2026-12-13)

- Big web pages (over 4,000 tokens) become Haiku notes that answer what the page was fetched for, in the main chat and in every helper not on Haiku. The full page is saved to a file, and fetching it again gives it whole. Before, the mod only touched the main chat's searches, which run about 700 tokens, so it never saved anything; the size is in pages read by helpers (up to 11,600 tokens each).
- Live test on 4 docs pages: 86,000 tokens became 4,000, all checked facts kept. First tests for this mod (6).

## effortless 1.94.2 (2026-12-15)

- Any model change effortless makes in a chat that already has messages (the Switch button, the suggested-model pick, the model row, `/effortless switch`) now asks first, like the Opus offer: "New <model> chat with handover" or "Stay on <current>". No more bare `/model` typed or run in place. An empty chat just takes the model. Staying turns the suggestion down. 248 tests pass, 0 fail.

## effortless 1.94.1 (2026-12-15)

- The band's debug logs go to `~/.claude/mods-logs/effortless-render/`, not the `.claude` root.

## effortless 1.94.0 (2026-12-14)

- `/effortless review` now lists what it learnt: one line per new lesson (the task, what it ran on, what fits, why). Lessons the guard takes back are not listed.
- New `mcp__effortless__review` tool runs the same review, so the weekly scheduled task can run it on its own. A Skill call never reached the mod, which is why it asked for a restart and a typed command.

## effortless 1.93.0 (2026-12-13)

- Every judge call now ends with an order to judge, not answer. Haiku used to answer short questions about the chat instead: 9 of 68 live calls gave no usable verdict, now 0 of 68.
- The easy-job pop-up shows only for a separate job. A small follow-up (needs "brief") runs on Haiku in place when that pays: its handover cost more than the job.

## effortless 1.92.0 (2026-12-13)

- An easy job in an Opus or Sonnet chat now brings up a pop-up, the mirror of the one for hard jobs on Haiku or Sonnet: a new chat on the cheaper model, or stay. A separate task goes with no handover, one that continues the work goes with a handover. "Stay" runs it on the chat's own model.
- No pop-up for an easy question about the chat itself (a handover would cost more than the answer): it still runs on Haiku in place when that pays. None either when the judge is under 60% sure, after a /model change, or for a slash command or a message with an attachment.

## effortless 1.91.0 (2026-12-13)

- An easy message in the middle of an Opus or Sonnet chat now runs on Haiku, and the next hard one goes back. The switch existed, but its cost check took Haiku for a third of Sonnet's price (it is a twentieth), so it almost never moved. It now uses list prices: a chat up to 100k tokens moves; a longer one only when Haiku already has it cached. A cold Sonnet still never pays.
- The judge must be 60% sure before a message leaves the chat's model.
- Sonnet 5.5 cache reads are priced at $0.10, not $0.20.
- Measured live in 9 chats: the chat's own cache survived the detour in 7; 2 had one partial rewrite (13k to 16k tokens) on the first return, cause not found.

## effortless 1.90.0 (2026-12-13)

- The main chat's judge now names file chores as Haiku work (find, list, copy, move, rename, sort, convert, run a command, commit), at low or medium effort. Deleting files and writing scripts, guides or other text to keep stay on Sonnet. Live test of first messages: 46 of 48 simple jobs got Haiku, 38 of 40 scoped jobs Sonnet, 16 of 16 hard jobs Opus.

## effortless 1.89.0 (2026-12-13)

- One Haiku call per helper instead of two: it looks for proof that the task needs Opus, then picks the model and effort. The four cases are unchanged.
- The code now also refuses a quote that is only an order ("verify and review the redesign"); it must state a fact or a real reason. Live test: 1 of 192 routine runs got Opus, 98 of 108 hard runs did.

## effortless 1.88.0 (2026-12-13)

- A helper runs on Opus only with proof. A second Haiku check must name one of four cases (a bug that survived a fix, a design with conflicting needs and no spec, intricate code where a flaw does serious harm, a change to live data) and quote the words of the task that show it; the code checks the quote is really there. No proof, or a failed check: Sonnet at most. Before, 30% confidence was enough, and the judge is told to say Opus when unsure.
- Haiku to Sonnet now takes 75% confidence. The judge knows the helper's usual model and reads its task alone, without the main chat's talk. Moving down and the main chat are unchanged.
- Fixed: on briefs over 2,000 characters the note that tells the judge "this is a subagent's task" was cut off.

## flightdeck 0.14.0 (2026-12-13)

- The Mods tab is a grouped list as in iOS Settings, with a green pill switch at the right of each row (the terminal writes `● On` / `○ Off`).

## flightdeck 0.13.0 (2026-12-13)

- Mods tab is a plain list with one On/Off switch per mod. The Settings button and view are gone; mod settings stay in /config.

## flightdeck 0.12.0 (2026-12-13)

- Mods tab restyled: one card per mod (two across when there is room), clear On/Off, readable two-line descriptions, aligned actions, Title Case mod names. Same switches, settings and Refresh.

## Removed (2026-12-12)

- cache-clock, handoff and savings-proof: uninstalled, folders sent to the Recycle Bin. Effortless has the cache countdown, keep warm and handoff; Flightdeck has savings-proof's pricing.
- The `mods` mod (0.2.0) and its unfinished 1.0 plan: uninstalled, folder sent to the Recycle Bin. Flightdeck's Mods tab replaces it.
- cache-tax@claude-code-mods: uninstalled (the claude-code-mods marketplace stays for mod-builder).
- The original flightdeck@claude-flightdeck 0.6.2 and its marketplace. Our copy keeps its MIT LICENSE and credit.

## reflect

- 3.3.3 (2026-12-12): Never writes to the main memory (global `CLAUDE.md`); it is reserved for file-structure directories.
- 3.3.2 (2026-12-12): Our copy of BayramAnnakov/claude-reflect 3.3.1 (MIT), named `reflect` because `claude-` names are reserved, Python plugin only (no mod, no legacy scripts). Calls `py -3`, because `python3` is the Microsoft Store placeholder here. `/reflect` and `/reflect-skills` start with House rules: global rules go to the 90_claude master and are synced, skills and scripts follow claude-add-ons. Upstream fixes come only by hand.

## Helper beacons (2026-12-13)

- Every hidden model call in effortless 1.83.0, model-router 0.11.0, effort-optimizer 0.5.0, efficient-browser-use 0.3.0 and cache-saver 0.3.0 writes a start and an end line (short label, model, tokens, no prompt text) to `mods-logs/helpers.jsonl`, fire-and-forget. Format: `plugins/flightdeck/docs/brief.md`. New mods that call a model must do the same (claude-add-ons skill).
- effortless 1.84.1, model-router 0.11.1, effort-optimizer 0.5.1, efficient-browser-use 0.3.1, cache-saver 0.3.1 (2026-12-13): a failed beacon append is now dropped. The old fallback rewrote the whole `helpers.jsonl` and could lose other mods' lines.

## flightdeck

- 0.11.0 (2026-12-13): Reads `mods-logs/helpers.jsonl` and draws one helper card per mod under the lead or its subagent: Working, Done or Stale (no end after 2 minutes), label, model, calls and tokens. Mini Reader and Mini Researcher unchanged.

- 0.10.1 (2026-12-12): Takes over the last of savings-proof's pricing: a helper total with no call list is priced at Haiku's short tier, and Stably's saved output tokens at the output price once.
- 0.10.0 (2026-12-12): research-router's Haiku work for the lead shows as a Mini Researcher helper card beside Mini Reader; Mods tab and Today name it Mini Researcher.
- 0.9.2 (2026-12-12): input-router is shown as Mini Reader (helper card, Mods tab).
- 0.9.1 (2026-12-12): The Mods tab never overwrites a switches.json it cannot read or parse (it says so instead), and only switches user-scope mods.
- 0.9.0 (2026-12-12): Savings are priced net: each record is worth the tokens it kept out at the helped agent's own model (one cache write, then a cache read per later request until a compaction), less the helper's Haiku bill, so a Haiku subagent now shows input-router as "Net -$0.002" instead of "~4k Tokens Saved". Input-router's hand-offs for the lead show live as an Input Router helper card in the agent tree. Subagent cards are compact (15 columns at least), up to 6 to a row (`maxCards`), wrapping to 3 rows before the one-line list. New Mods tab (`m`): every installed mod with On/Off (the plugin CLI plus the switches file), its /config settings, and the input-router part switches.
- 0.8.0 (2026-12-12): Side pane redesign. Title Case wording with no abbreviations; a dearer model reads "~$2.17 Extra". Five-box effort gauge. From 93 columns the lead sits beside the gate. Subagents hang off the lead on an animated tree (a one-line list past the card limit; nested agents as rows in their parent card); swimlanes, SVG bars and the merge rail are gone. All Chats and Today become cards on a tree.
- 0.7.0 (2026-12-12): Our copy of scasella/claude-flightdeck 0.6.2 (MIT). Adds what the token-saving mods changed on the lead, subagent cards and log, and tabs This chat / All chats / Today. Keeps a small per-chat record in the mod store (dropped after a day). Upstream fixes come only by hand; the original is turned off.

## research-router

- 0.4.0 (2026-12-12): Shown as **Mini Researcher** (plugin id and `/research-router` unchanged). A chat already on Haiku gets no Haiku shortening of its WebSearch results. Runs and auto-mode rows carry the chat id (and rows an end time) so Flightdeck can draw them. Why: as for Mini Reader, a Haiku helper for a Haiku chat only adds cost.

## input-router

- 0.4.2 (2026-12-12): Shown as **Mini Reader** (plugin id and `/input-router` unchanged). A lead or subagent already on Haiku gets no Haiku helper: its reads, shell output and connector results pass through whole. Why: a Haiku helper for a Haiku agent only added cost (Flightdeck showed it as a net loss).
- 0.4.1 (2026-12-12): Reads and shell output get Haiku notes only over 6,000 tokens (was 2,000). Connector limits unchanged. Why: under 6,000 tokens Haiku cost about as much as it saved, or more.

## effortless

- 1.86.0 (2026-12-13): The review's guard now scores model picks too: each built-in bench case lists the models that fit (`okModels`). Effort and model lessons are taken back separately, whichever made the judge worse by more than 2 cases.
- 1.85.0 (2026-12-13): `/effortless review` grades the model each task ran on, not only the effort. A wrong model becomes a lesson (held against the model the judge chose, which the outcome log now keeps), the report splits over- and under-served by effort and model, and your own cases record the model that fit.
- 1.84.0 (2026-12-13): The outcome log keeps the judge's reason and how sure it was. `/effortless review` checks that reason against how the task went, and its lessons carry both the judge's reason and why it missed.
- 1.82.1 (2026-12-12): The outcome log skips messages the app sends by itself (session notices, task and CI events), so the weekly review no longer grades them as yours.

- 1.82.0 (2026-12-12): Learns from how tasks went, not only from corrections. Each typed task logs its pick, tokens, minutes, tools, edits, failed tools and whether the next message said it was wrong (`mods-logs/effortless-outcomes.jsonl`). New `/effortless review`: Sonnet grades the last 7 days with hindsight against the spend-review framework; clear misses become lessons (ranked below your own corrections), clear grades and your corrections become your own bench cases (`mods-logs/effortless-bench-mine.json`). The built-in bench then runs with and without lessons, and the new lessons are taken back if the judge got worse by more than 2 cases. `/effortless bench` also scores your own cases.
- 1.81.0 (2026-12-12): The judge follows the spend-review model and effort framework: high only for a costly mistake that is hard to undo, big jobs and code are medium. It reads the live Model, Effort and cheaper-route sections of the spend-review skill on each pick. It learns from your corrections (effort row, app effort control, model switch, redo after a low pick, within 20 minutes) in `mods-logs/effortless-lessons.jsonl` and shows the judge up to 5 alike ones. Budget hints name the model a model cut's examples fit (also in model-router and effort-optimizer).
- 1.80.0 (2026-12-12): The progress bar is switched on again (upstream had left it unconnected). It follows the desktop app's task list, plus TodoWrite and TaskCreate, and shows from 3 steps. `/effortless progress` shows a demo; `progress` in the `hide` setting turns it off. Its sounds are not connected.
- 1.79.0 (2026-12-12): The big-chat warning starts at 150k (was 140k), and only for a message you submit: the desktop app's own `<side-sessions-event>` and `<ci-monitor-event>` reports no longer bring it up.
- 1.78.0 (2026-12-12): Has the /mods On/Off switch. Off stops every hook and timer; a change takes up to 15 seconds, or your next message.
- 1.77.0 (2026-12-12): Does cache-saver's job too. Sending into a 140k+ chat (warm or cold) asks first: hand over with or without a summary, send anyway, or don't send; after "Send anyway" it asks again when the chat is cold or 100k bigger. Every handover is saved to `~/.claude/handoffs` and has secrets stripped (the pattern list can miss some). `/effortless handoff free`, `/effortless keepwarm` and `/effortless warn` (a test). `warn` can be switched off with the `hide` setting. A held message over 3,500 characters is saved to the same folder as typed (not stripped). A message carried by the warning's handover gets its effort and model picked. cache-saver is uninstalled.
- 1.76.0 (2026-12-12): On Haiku or Sonnet, a later message that needs a stronger model now brings up a pop-up: start a new chat on that model (with a handover, or none when it is a separate task) or stay. Nothing is cleared without that yes. A `/model` change turns the pop-up off for that chat.
- 1.75.0 (2026-12-12): Jev removed; Haiku 5.5 does all judging. The first message now picks the chat's model by the helpers' rule (Haiku, Sonnet or Opus; never Haiku when the job looks like it needs subagents). Setup guide is three steps.
- 1.74.0 (2026-12-12): Jev (already built in, used only once a TypeSafe key is saved) now gets our risk rule and the same model tiers as Haiku. Budget history still goes to Haiku only, so it is not sent to TypeSafe. Order unchanged: Jev first, Haiku when Jev is unsure, down or slower than 3 s.
- 1.73.0 (2026-12-12): Our copy of HeyCubit/effortless 1.72.0 (MIT). Takes over from effort-optimizer and model-router (both off, files kept): their four questions, risk rule, budget history, first-message model pick, helper models and `savings.jsonl` lines. No update check, so upstream fixes come only by hand.

## plan-progress

- Removed (2026-12-12): uninstalled and taken out of the marketplace; effortless draws the progress bar. The source is in git history.
- 1.0.4 (2026-12-12): Has the /mods On/Off switch. Off hides the bars and refuses the tool; a change takes up to 3 seconds.
- 1.0.3 (2026-12-12): The label cell now has a fixed width, so the desktop cannot squeeze it.
- 1.0.2 (2026-12-12): The desktop row no longer cuts off `Task N/X`; the track is a little shorter.
- 1.0.1 (2026-12-12): Our copy of zycck/plan-progress 1.0.0 (MIT). The words beside the status dot are `Task N/X` (current step of all steps) instead of the plan's name; the Agents bar keeps its name. Upstream fixes come only by hand: its version row still looks at upstream releases, and Update there does not bring them in.

## cache-saver

- 2026-12-12: Retired: effortless 1.77.0 does its job. Uninstalled; files kept, so `claude plugin install cache-saver@token-saving-mods` brings it back.
- 0.2.0 (2026-12-12): New, built here. Replaces cache-clock, handoff and cache-tax (from `claude-code-mods`), which are turned off but still installed. One 150k limit, with alerts from 140k. Uses tokens only for a chosen Claude summary or keep warm. Reasons in its `DECISIONS.md`.

## model-router

- 0.10.0: Reads the task log of claude-task-budget and the newest spend-review as advisory budget hints (switch `useBudgetHints`).
- 0.9.1 (2026-12-11): Shows the lead's version and a capitalized effort, e.g. "Lead: Opus 5.5 · High". Was 0.6.1 before (HQ fix, see its README).
- 0.9.0 (2026-12-12): Shows one status entry "Lead: <model> · <effort>" together with effort-optimizer 0.3.0 (effort shared via `~/.claude/mods-logs/.effort-<session>`). The effort applied band and the router status notes are gone. A mod cannot change the app's own model/effort labels: `config.set model` writes the global default.
- 0.8.0 (2026-12-12): Also picks the lead (main chat) model on a new chat's first message, Sonnet or Opus only (`mainModelFloor`), and keeps it for the chat. `/model` wins.

## effort-optimizer

- 0.4.0: Reads the task log of claude-task-budget and the newest spend-review as advisory budget hints (switch `useBudgetHints`).
- 0.3.0 (2026-12-12): Shows one status entry "Lead: <model> · <effort>" together with model-router 0.9.0. The effort applied band is gone.

## handoff

- 0.1.3 (2026-12-11): HQ changes. Offers a new chat at 150k tokens instead of 250k. After "Start new chat with it" opens the new chat, it archives the old chat through the app's `archive_session` tool. A refusal shows on the panel and in `~\.claude\handoffs\handoff.log`.
- 2026-12-12: When hidden, the offer still pops up at the token limit, and Hide on it moves this chat's limit up 100k.

## cache-clock

- 0.3.1 (2026-12-12): HQ change. When hidden, the clock still pops up 10 min before the cache goes cold, or at half the cache length for caches under 20 min, and goes away once cold.
