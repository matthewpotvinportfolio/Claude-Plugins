# Brief: effortless does all the picking

**What:** our own copy of the effortless mod (v1.72.0, MIT) that picks effort and model for the main chat and for
helpers, using its own judge plus the thinking from effort-optimizer and model-router, and does what cache-saver did:
asks before a big or cold chat is re-read, hands over (also without a summary), saves each handover, keeps warm.

**For:** the user's daily Claude Code use. It replaces effort-optimizer, model-router and cache-saver.

**Design:** same bar, settings panel and helper panel. New: the warning pop-up and a keep-warm line with a Stop button.

**Out of scope:** textless, input-router, task-budget and the other mods; any other visual change.

**Trade-offs**
- Our copy no longer gets the author's updates. The update card is removed.
- model-router's own pane (the mascot cards) goes away. effortless's helper panel takes its place.
