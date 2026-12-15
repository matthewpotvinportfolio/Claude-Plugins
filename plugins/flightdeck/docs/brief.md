# Brief: Flightdeck shows every agent and helper

## What we are making
Flightdeck's agent tree shows everything that does model work for a chat, live, so the owner can see what each one is doing:
- every subagent from the Agent tool, whoever starts it (the lead, a skill, an agent, another subagent), nested under its parent. Already shown.
- workflow agents and forks. Already listed as extra rows.
- **new:** every hidden helper call a mod makes with `$.model.complete` or `$.model.fork`. Examples: the Effortless judge, Model Router's Haiku, Effort Optimizer, Efficient Browser Use's describer and Cache Saver's summary.
- **new:** a standing rule, so a future mod, skill or agent that calls a model shows up without extra work.

For: the owner, in the Claude desktop app (the terminal works too).

## How helper calls reach Flightdeck
One mod cannot see another mod's model calls, so each mod writes a small log line, called a beacon, to `~/.claude/mods-logs/helpers.jsonl`. It writes one line when the call starts and one when it ends:

`{"ts": ISO, "session": id, "agentId": id|null, "mod": name, "id": unique, "phase": "start"|"end", "label": "what it is doing, max 60 chars", "model": id, "in": n|null, "out": n|null, "ok": bool (end only)}`

- No prompt text or file contents, only the short label. The label is run through the same secret masking as before.
- Writing the beacon never stops or slows the mod: it is fire-and-forget, and a failure is ignored.
- Flightdeck reads the file's tail on its existing poll. It draws one helper card per mod under the lead, or under the subagent whose `agentId` matches. A card shows Working or Done, the label, the model, the call count and the tokens. A start with no end is marked Stale after 2 minutes.
- Mini Reader and Mini Researcher keep their cards as they are. They do not write beacons, so nothing is counted twice.

## Out of scope
- Prompt text, answers or file contents in the pane.
- Changes to savings maths (`savings.jsonl` stays as is).
- Mods from other marketplaces (task-budget, filetree, mod-builder). They are covered only when they adopt the beacon.
- Pop-up information (effort, context, cache, limits).
