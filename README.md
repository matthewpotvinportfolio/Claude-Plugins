# Claude-Plugins (token-saving-mods marketplace)

Claude Code mods as a plugin marketplace: effortless, input-router, efficient-browser-use, flightdeck.

The marketplace file is `.claude-plugin/marketplace.json` at the repo root, and each mod lives in `plugins/<name>/`.

## Use it

Terminal or desktop Code tab:

    /plugin marketplace add matthewpotvinportfolio/Claude-Plugins
    /plugin install effortless@token-saving-mods
    /plugin install input-router@token-saving-mods
    /plugin install efficient-browser-use@token-saving-mods
    /plugin install flightdeck@token-saving-mods
    /reload-plugins

Cloud and project threads: add this repo as a marketplace at claude.ai/customize/plugins and enable the mods, so they sync into new sessions.

See `INSTALL.md` for the older local-folder steps and `CHANGES.md` for history. Source of truth for edits stays in the claude-projects repo under `90_claude/plugins/token-saving-mods`; copy changes over, then push here.
