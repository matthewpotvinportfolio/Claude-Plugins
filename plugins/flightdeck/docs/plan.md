# Plan

Helpers: 3 (coder A, coder B, verifier). Paths are relative to `90_claude/plugins/token-saving-mods/plugins/`. Branch `mods-pane`. The beacon format is fixed in `brief.md`. Coders stage explicit paths only, and the lead commits.

- [x] 1. (coder A, skill plugin-authoring) Flightdeck reads `helpers.jsonl` and draws one helper card per mod under the lead or the matching subagent: Working/Done/Stale, label, model, call count, tokens. Mini Reader and Mini Researcher are unchanged. Add tests: lead card, subagent card, Stale after 2 minutes, a bad line is skipped, other chats' lines are ignored.
  Check: in `flightdeck/`, `claude plugin validate .` prints `Validation passed`; `claude plugin test .` shows `0 fail` and at least 91 passing (86 now + 5 new).
- [x] 2. (coder B, skill plugin-authoring) Write beacon start/end lines around every `$.model.complete` / `$.model.fork` and helper subagent in effortless, model-router, effort-optimizer, efficient-browser-use and cache-saver. Fire-and-forget; no prompt text. Add a test in each mod that has tests (effortless, and others where a test file exists) proving that one helper call writes a start and an end line.
  Check: `grep -l "helpers.jsonl"` lists those 5 mods' hooks; `claude plugin validate .` passes in each; `claude plugin test .` shows `0 fail` in each mod that has tests.
- [x] 3. (lead) Standing rule: add the beacon format and "every model call writes a beacon" to the claude-add-ons skill master (`90_claude/skills/claude-add-ons/SKILL.md`), the token-saving-mods `INSTALL.md`/`CHANGES.md` and Flightdeck's README; run `sync-claude.ps1 -Apply`, then `sync-claude.ps1`.
  Check: `sync-claude.ps1` reports MATCH for every item; `grep -c helpers.jsonl` is at least 1 in the skill, README and CHANGES.
- [x] 4. (lead) Version bumps in each changed `plugin.json` and `marketplace.json`, changelogs, `marketplace update`, `plugin update` for each mod, commit.
  Check: `claude plugin list` shows the new version of every changed mod; `git status --short` lists none of our files.
- [x] 5. (verifier) Re-run every Check above and read the diffs for leaks (no prompt text in beacons) and for a beacon write that could throw into a mod.
  Check: verifier replies PASS with the outputs.

After 5: the owner restarts the app and sends a screenshot of This Chat during a turn, showing helper cards. That is the only check of live drawing in the real app.
