# Plan: effortless judges picks, spend-review counts money

Helpers: 1 (verifier). `E` = `90_claude/plugins/token-saving-mods/plugins/effortless`,
`S` = `90_claude/skills/spend-review`. Commit to `main`; effortless and spend-review in separate commits, effortless
first. Another chat has been changing effortless: check `git log` and `git status` before the first edit.

- [x] 1. Record the baseline, then give effortless its own rules: one `hooks/rules.ts` used by the judge and the
  weekly review; delete `hooks/framework.ts` and its test; drop the "Spend-review framework" lines from the judge and
  helper prompts. Rules text keeps today's meaning. Who: lead.
  **Check:** `claude plugin test E` has no new failures against the baseline; searching `E/hooks` for
  `spend-review/SKILL.md|Spend-review framework` finds nothing; `mods-check.py --judge` (about 2 cents) scores no
  more than 2 cases below the baseline.
- [x] 2. Cut the judge's link to spend-review's results: `budget-hints.ts` keeps only the Task Budget history. The
  weekly review grades the 60 tasks that matter most (marked wrong, failed tool calls, high effort or above, most
  tokens), not the latest 60. Who: lead.
  **Check:** a new test with 100 tasks, the oldest one marked wrong, shows it is in the review prompt; searching
  `E/hooks` for `spend-review/` finds nothing; no new test failures.
- [x] 3. Make spend-review cost only: remove the three pick cuts, the effort code, the Model and Effort rules in
  SKILL.md, and the effort part of the report and board; fix its description. Who: lead.
  **Check:** `spend_review.py --days 7 --out <scratch folder>` exits 0; its `.json` has no `effort` key and no cut
  named "Run scoped tasks on Sonnet", "Run big tasks on Opus, not on Fable" or "Run helpers on Sonnet"; its `.md` has
  no `## Effort`; the board opens with no console errors.
- [x] 4. Release: bump the effortless version, update CHANGES.md and REGISTRY.md, sync, update the installed plugin.
  Who: lead.
  **Check:** `sync-claude.ps1` says MATCH on every line; `claude plugin list` shows the new effortless version.
- [x] 5. Review of the whole change. Who: verifier.
  **Check:** PASS with proof for tasks 1 to 4.
