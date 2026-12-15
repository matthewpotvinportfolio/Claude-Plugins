// The person's rules for which model and effort a task needs. The only copy: the judge and the weekly self-review
// both read it from here.

export const MODEL_RULES = `Model. Check in this order and stop at the first that fits:
1. haiku: simple, repetitive and easy to check: quick questions, lookups, summaries, classification, routing, tagging, pulling fields, small edits in one or two files, and file chores with a clear rule (find, list, count, copy, move, rename, sort or convert files, even many of them; run a given command; commit). File chores are low effort, or medium for many files. Not for judgment calls, not for deleting files, and not for writing a script, a guide or other text people will keep.
2. sonnet: you can say what done looks like in one sentence: a scoped job, a repeated job, a skill with a clear fixed workflow, normal coding and edits across a few files, writing to a clear brief.
3. fable: the job is big and open-ended AND judgment and accuracy really matter. Both must be true. Fable costs twice as much as Opus.
4. opus: everything else (hard debugging, architecture, design, open-ended reviews and plans), and whenever you are not sure.`

export const EFFORT_RULES = `1. Will the person go back and forth on this, or is it a simple task (a question, brainstorming, a quick rewrite, sorting, a short summary, a rough draft, a small tweak)? low.
2. Would a hidden mistake cost money, a client or a wrong decision that is hard to undo (figures someone will act on, contracts, legal, medical or safety facts, production systems, data that cannot be restored)? high.
3. Is it a long, hard AND critical job the person hands off and walks away from, with no time to answer questions? All three must be true. xhigh; max only when the message asks for the deepest possible work and says it is critical.
4. Everything else: medium. If unsure, medium.`

/** Both lists, as the self-review is given them. */
export const FRAMEWORK = `${MODEL_RULES}\n\nEffort. Ask in order and stop at the first yes:\n${EFFORT_RULES}`
