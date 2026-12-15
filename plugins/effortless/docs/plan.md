# Plan

Helpers: 1 (verifier). Paths are under `90_claude/plugins/token-saving-mods/` unless they start with `90_claude`.
Branch: `effortless-merge`.

- [x] 1. Copy effortless 1.72.0 (code, tests, sounds, licence) to `plugins/effortless`, add it to the
  token-saving-mods marketplace, remove the update check. Who: lead.
  **Check:** `claude plugin test plugins/effortless` gives the same result as on the untouched download
  (run first and recorded here).
- [x] 2. Merge the judge: effort-optimizer's four questions and spend/budget history, model-router's tier rules and
  risk rule (risky work: Opus, high or above). Judge stays Haiku 5.5. Who: lead.
  **Check:** new tests prove a risky verdict is forced up and history text reaches the judge; all tests pass.
- [x] 3. Model picking: turn "Cheaper model when it can" on; add model-router's first-message pick (never below
  Sonnet, may go up, manual `/model` wins); pick model and effort for each helper; keep writing
  `savings.jsonl` lines. Who: lead.
  **Check:** new tests for first-message pick, manual override, Sonnet floor, helper pick and ledger line pass.
- [x] 4. Switch over: enable `effortless@token-saving-mods`; disable `effortless@effortless`, effort-optimizer and
  model-router (files kept, so this can be undone); carry over your effortless settings; update the global rules,
  use-helpers skill, agents README, REGISTRY and CHANGES; sync. Who: lead.
  **Check:** `sync-claude.ps1` says MATCH; `claude plugin list` shows the four states above.
- [x] 5. Review of the whole change. Who: verifier.
  **Check:** PASS with proof for tasks 1 to 4, and `git diff` against the untouched copy shows no drawing code changed.
- [x] 6. Jev parity: give Jev the risk question and Haiku's model tiers; keep the order Jev first, Haiku as backup. Who: lead.
  **Check:** a new test proves a risky Jev answer is forced to Opus at high or more; the only failing tests are the 15 that already failed; no drawing code changed.
  Verified 2026-12-12: PASS. Its one bug (odds sent as text) is fixed: 187 pass, same 15 fail.
- [x] 8. On Haiku or Sonnet, a harder later message brings up a pop-up offering a new chat on the stronger model:
  with a handover, or without one for a separate task; "stay" changes nothing. Who: lead.
  **Check:** tests for the three answers; no new test failures against the last commit.
  Verified 2026-12-12: PASS after one FAIL (lost-message paths). 178 pass, 13 old failures. Not tried live.

- [x] 9. Ask before a message re-reads a 150k+ chat (warm, or cold): hand over with or without a summary, send
  anyway, or don't send. Who: lead.
  **Check:** tests for each answer and a closed pop-up; the message is never lost; no new test failures.
  Verified 2026-12-12: PASS after one FAIL (long held message cut at 4096 characters).
- [x] 10. From cache-saver: handover without a summary, every handover saved with secrets stripped, keep warm. Who: lead.
  **Check:** tests for the saved file and the keep-warm stop rules; `claude plugin validate` passes.
  Verified 2026-12-12: PASS. 193 pass, 13 old failures. Not tried live.
- [x] 11. Retire cache-saver: uninstall it, keep its folder, update REGISTRY, CHANGES and saved settings. Who: lead.
  **Check:** `claude plugin list` shows it gone; master and live settings agree.

Verified 2026-12-12: PASS. Baseline for the untouched 1.72.0 tests is 186 pass, 15 fail; ours is 186 pass with the same 15.
Rulings: the update check is off at its entry points only (dead code stays); model and helper picking are on in user settings, not code defaults.
- [x] 7. Haiku alone judges (Jev removed). The first message picks Haiku, Sonnet or Opus by the helpers' rule, and never
  Haiku when the judge says the job needs subagents. Who: lead.
  **Check:** new tests for the three first-message cases; no Jev or TypeSafe code, setting or UI left; only failures are ones
  that failed before.
  Verified 2026-12-12: PASS after one FAIL (stale guide test and `down` help text). 174 pass, 13 old failures.
