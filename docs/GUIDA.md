# GUIDA: working rules distilled from 8 sources
Date: 2026-12-22. Open on demand; do not `@`-import it into CLAUDE.md (imports load every session) [3].

Labels: **(O)** official docs or agreed by the sources · **(D)** debated or opinion · **(P)** my deduction for this project.
Numbers in brackets point to the sources at the end. Menus and commands may differ in the desktop app (P).

## Biggest finding
- (P, from [2][3][5]) CLAUDE.md orders reading `docs/system.md` first. That file is about 158 KB (roughly 40k tokens, estimated) and grows after every batch.
  Probably the largest avoidable cost; confirm with `/usage`. Proposed fix, needs the user's OK:
  - a short `docs/STATE.md` (version, done, next, open problems, where to look), read first;
  - `system.md` opened by section, only when the task needs it.
- (P) CLAUDE.md is 46 lines, well under the 200 guideline [1][3][4]: trimming it is a small win.

## Fewer tokens
- (O) Every request resends the whole conversation, so long chats cost more on every turn [1][2].
- (O) New task, new chat (`/clear` in the terminal); naming the old one helps return to it [1][2].
- (O) Subscription prompt cache lasts about an hour; after a longer break the history is reprocessed at full cost [1][2].
- (P, from [1][2]) After a break, start fresh from the handoff note instead of reviving a big chat.
- (O) `/compact` is itself a large request. Give it a focus, or set a "Compact instructions" section in CLAUDE.md [1][2].
- (O) `/usage` shows what eats the plan; `/context` shows what fills the window [1].
- (O) Cheaper model (Sonnet) for well-scoped work, Opus for hard multi-step work; lower `/effort` on simple steps [1][2].
- (P, from [2]) On Pro: keep high effort for roll/rules logic, import and data migration; go lower for text and styling.
- (O) Name the file, the symptom and what "fixed" looks like; vague requests cause wide scanning [1][2].
- (O) Load information just in time: keep paths and indexes, read only the needed part [5]. `docs/rules_index.md` already does this (P, from [5]).
- (O) Turn off unused MCP servers and connectors; CLI tools such as `gh` add less context [1][2].
- (O) `/loop`, goals, scheduled tasks and subagents keep spending while you are not typing [1][2].
- (O) Agent teams cost far more (about 7x in plan mode) [1]. (P, from [1]) Do not use them here.

## Fewer errors and regressions
- (O) Give every task a pass/fail check, run it, and show the output, not just "it works" [1][2].
- (O) Plan first for non-trivial changes; stop early when it drifts [1][2].
- (O) After two failed corrections, restart with a better prompt that includes what was learned [2].
- (O) Test in small steps: one file, test, continue [1].
- (O) A reviewer who did not write the code catches more; limit it to correctness against the spec, skip style [2].
- (P, from [2]) Use that review only for critical changes: rolls/rules, sheet saving, import.
- (P, from [2]) For each rules bug, first write a failing `npm test` case using the rulebook example (numbers only, no book text in git).
- (O) Rewind/checkpoints do not restore files changed by shell commands; they do not replace git [2].
- (P, from [2]) Nor will they restore Foundry world data: back up `tws-dev` before import or migration tests.

## Rules that must never break
- (O) CLAUDE.md and memory are advice, not enforcement. Zero-exception rules need a `deny` permission rule or a hook [2][3][4].
- (O) A `PreToolUse` hook exiting with code 2 blocks an action; [4][2]; `onFailure: "block"` also blocks if the hook crashes [2].
- (O) A `Stop` hook can keep Claude working until a check passes (overridden after 8 blocks in a row) [2].
- (O) Deny rules do not stop a script that opens a file; the OS sandbox covers macOS, Linux and WSL2 only [2].
- (O) Keep the enforced set small [2].
- (P, from [2][4]) Candidates: edits under `Data/modules/`, `custom-system-builder/`, other worlds; `git push`; committing `reference/` or `private/`.
  Check the exact path syntax in the permissions docs first (not read for this guide).
- (P, from [1][2] + local check) Hook samples use bash and `jq`. Python is not installed here and `jq` is unchecked: write hooks in Node.
- (P, from [1]) The official test-output filter keeps the last 100 lines; make sure a pipe does not hide the `npm test` exit code.

## Resuming between chats
- (O) Each chat starts empty; CLAUDE.md and auto memory carry over. Root CLAUDE.md is re-read after compaction; things said only in chat may be lost [3][4].
- (O) Add to CLAUDE.md what was corrected twice or re-explained; skip what the code already shows [2][3].
- (O) Auto memory loads only the first 200 lines / 25 KB of `MEMORY.md`; it is local to this PC [3].
- (O) Keep progress notes in a file outside the chat and reload them [5].
- (P, from [3][5]) Project state belongs in the repo (`STATE.md`), not only in auto memory.
- (O) Remove contradictions and stale lines; `/doctor prompt-audit` finds them [2][3].

## Where each instruction belongs
- (O) CLAUDE.md: facts needed every session, specific and checkable [3][4].
- (O) Skill: procedures (release, Foundry browser test); loads only when used [1][2][4]. `disable-model-invocation: true` for release [2].
- (O) `.claude/rules/` with `paths:`: rules for some files only. They load on read/edit, not on shell edits [3].
- (O) Subagent: noisy work that should return only a short summary [1][4][5].
- (P, from [2][3][4]) Skills: `release`, `foundry-check`. Path rules: ApplicationV2/CSS pitfalls (sheets, styles), data-model rules (data files).

## Foundry data and system code
- (O) `migrateData` also runs on partial update deltas: never infer anything from a missing field [6].
- (O) Added or removed fields only need a `defineSchema` change; moving or retyping data needs `migrateData` [6][7].
- (P, from [6]) Treat removing or renaming a field as data loss until tested on a copy of a world with old documents.
- (O) `prepareBaseData` runs before Active Effects: initialise there what effects modify. Totals go in `prepareDerivedData`; neither is stored [6][7].
- (O) System data models are built only on the client; sensitive fields (e.g. HTML) must be declared in `system.json` `documentTypes` [6][7].
- (O) `updateSource` alters the object you pass in and throws on invalid data [7]. Cross-field checks go in `validateJoint` [7].
- (O) Put each subtype's logic in its data model; share fields by inheritance [6].
- (O) `LOCALIZATION_PREFIXES` maps field labels and hints to lang keys [7].
- (P, from [6]) [6] is dated: its manifest sample says v12 and `isFree` reads the wrong path. Use it for concepts, [7] for API.
- (P, from [7]) [7] documents 14.371; local is 14.369/14.370. When in doubt, inspect the running Foundry.

## In-Foundry tests (Quench)
- (O) Quench runs Mocha/Chai tests inside Foundry; batches register on the `quenchReady` hook, can write a JSON report [8].
- (O) Latest release 0.10.0 (2025-04-30): minimum 13.341, verified 13, no maximum [8].
  It is **not declared verified for v14**, and was not tried here. Snapshot testing is alpha [8].
- (P, from [8]) Stay with `npm test` + Playwright for now. Installing Quench writes to `Data/modules/` (hard rules 1 and 9): ask first.

## Debated points
- **Subagents to save context:** [1][4][5] recommend it; [2] says running out is now rare and every subagent costs extra tokens.
  (P, from [1][2]) On Pro, spawn only for very noisy work or an independent review.
- **Layout/architecture in CLAUDE.md:** [4] says yes, [2] says no, [3] is mixed (lists it as valid, but `/doctor` trims it).
- **Managing context aggressively:** central in [5] (2025); [2] retires it but still says clear between tasks.
- **Just-in-time vs preloading:** [5] favours a mix: preload a little, search for the rest.

## Against the current CLAUDE.md
Nothing was changed. Real conflict:
1. "Read `docs/system.md` first": loads far more than needed [2][5].

Not wrong, but the sources would place or enforce them differently:
2. Release and test procedures live in CLAUDE.md; sources would make them skills [2][3][4].
3. "Never touch" rules are prose only; sources want deny rules or hooks [2][4].
4. Foundry pitfalls load every time; some could be path-scoped [3][4].
5. "Where things are" describes layout: debated ([4] yes, [2] no, [3] mixed). Non-obvious paths are worth keeping (P, from [2]).

Consistent with the sources: ask-before-building, mock-ups, testing before claiming success, small commits.

## Sources
- [1] https://code.claude.com/docs/en/costs
- [2] https://code.claude.com/docs/en/best-practices
- [3] https://code.claude.com/docs/en/memory
- [4] https://claude.com/blog/steering-claude-code-skills-hooks-rules-subagents-and-more
- [5] https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents
- [6] https://foundryvtt.com/article/system-development/
- [7] https://foundryvtt.com/api/v14/classes/foundry.abstract.TypeDataModel.html
- [8] https://github.com/Ethaks/FVTT-Quench (plus its v0.10.0 release page and `public/module.json`)
