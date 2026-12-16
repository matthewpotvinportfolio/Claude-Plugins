---
description: Flightdeck, the live agent dashboard: open, close, reset, or set the layout. In a session with no terminal it prints the dashboard as text.
argument-hint: open | close | reset | layout auto|compact|wide|mini
---

The Flightdeck mod answers this command itself in a terminal, so this text is only read when it did not, for
example in a headless or cloud session where there is no pane to draw.

Call the `mcp__flightdeck__status` tool (load it with ToolSearch if needed) and show what it returns as it is,
without adding to it. If that tool does not exist, tell the user in one short sentence that the flightdeck mod is
not loaded and that restarting Claude Code loads it. Do nothing else.
