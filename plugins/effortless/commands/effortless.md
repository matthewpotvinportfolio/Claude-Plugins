---
description: effortless settings and tools. /effortless settings, handoff, keepwarm, setup, bench, review, auto, stats; try a band with cold, swamp or hot.
argument-hint: settings | debug | handoff [full|free] | keepwarm [on|off] | setup | bench | review | auto | stats | cold | swamp | hot
---

The effortless mod answers this command itself in a terminal, so this text is only read when the mod did not,
for example in a headless or cloud session where there is no band to draw.
If the arguments are `review`, call the `mcp__effortless__review` tool (load it with ToolSearch if needed) and report
what it returns; do nothing else.

If there are no arguments, or they are `status`, `stats` or `settings`, call the `mcp__effortless__status` tool
(load it with ToolSearch if needed) and show what it returns as it is, without adding to it. Other arguments
(handoff, keepwarm, setup and the rest) draw or change the terminal UI and cannot run here: say so in one sentence.

If those tools do not exist, tell the user, in one short sentence, that the effortless mod is not loaded yet and that restarting Claude Code loads it. Do nothing else.
