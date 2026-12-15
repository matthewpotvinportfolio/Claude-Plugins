# Install the token-saving mods on Windows

## What you need

- Windows 10 or Windows 11.
- Claude Code 2.1.287 or newer in the terminal, or 2.1.286 or newer in the desktop app.
- Windows PowerShell 5.1. It is already part of Windows 10 and 11. You do not need to install it.

Some mods can use more tools. They work without them.

- input-router reads PDFs only when Poppler for Windows is installed and its `bin` folder is on your PATH.

## Steps

Do not use the plugin upload button for this zip. It holds four mods, and the upload button takes one, so it says "Zip must contain exactly one plugin.json". Use the steps below.

1. Unzip the pack. Put the `token-saving-mods` folder in your Downloads folder.

2. Open Claude Code.

3. Add the pack. Type this, with your own user name in place of `<you>`:

   ```
   /plugin marketplace add C:\Users\<you>\Downloads\token-saving-mods
   ```

4. Install the mods. Type each line:

   ```
   /plugin install effortless@token-saving-mods
   /plugin install input-router@token-saving-mods
   /plugin install efficient-browser-use@token-saving-mods
   /plugin install flightdeck@token-saving-mods
   ```

5. Load them. Type:

   ```
   /reload-plugins
   ```

6. Check them. Open Flightdeck's Mods tab. It shows each mod with its switch.

7. See the savings. Open the Flightdeck pane: This Chat and Today show what the mods saved, net of their helpers' cost. Each mod's hidden model calls (judge, summaries, describer) show as a helper card, from the beacons it writes to `mods-logs/helpers.jsonl`.

## Updating from an older copy

1. Unzip the new pack over the old `token-saving-mods` folder.
2. Type `/plugin marketplace update token-saving-mods`.
3. Type `/reload-plugins`.

## If something goes wrong

- If `/plugin marketplace add` says it cannot find the folder, check the path. The folder you give must hold the `.claude-plugin` folder.
- If a mod does not work, turn it off in Flightdeck's Mods tab. The other mods keep working.
- On Windows, WebP pictures are not made smaller. PNG and JPEG pictures are.
