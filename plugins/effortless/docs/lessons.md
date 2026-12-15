# Lessons

- 2026-12-12 | porting cache-saver's warning left out its long-message guard, so a held message was cut at 4096 characters | when porting a feature, carry over every limit and guard, and test each at its edge.
- 2026-12-12 | a prompt held for a new chat was lost when its handover was stopped | every path that drops a prompt must give it back on every way it can end.
- 2026-12-12 | a test already failing kept its name while breaking for a new reason | compare failure messages with the baseline, not just test names.
- 2026-12-12 | the merge gave only Haiku the risk rule, so Jev would have skipped it | add every judging rule to both judges' prompts and parsers.
- Another session can switch branches in claude-projects mid-job: check the branch before the first edit.
- Mod code may only call `$.env.get` with a literal name, or the whole module fails to load.
- Files another mod also writes (`savings.jsonl`) need a shell append; read-then-write loses lines.
- State picked for one chat must carry the chat id, or it leaks into the next chat.
