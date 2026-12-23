# Twilight Sword — native Foundry VTT system (`twilight-sword`)

You are building a native Foundry VTT **v14** game system for *Twilight Sword* (Two Little Mice / Free League).
**Read `STATO.md` first.** `docs/system.md` is the approved design and plan: don't read it whole, search its headings and read the sections the task touches. Don't build anything that contradicts it without asking.

## Where things are
- This folder = the system = `%LOCALAPPDATA%\FoundryVTT\Data\systems\twilight-sword` (Windows), and the git repo `FGiorgi/twilight-sword`.
- Local Foundry v14 (same build as the user's Sqyre host, 14.369/14.370) at `http://localhost:30000`. Test world: `tws-dev`.
- `docs/system.md`: design, data model, phases. Update it when decisions change.
- `docs/legacy/core.md`, `docs/legacy/automation.md`: how the **old** stack works (Custom System Builder + modules). Reference only: rules behaviour, old data paths for the importer.
- `docs/rules_index.md`: page map of the rulebooks. The PDFs go in `reference/` (git-ignored, never committed).
- `private/`: the user's private content JSON and exports (git-ignored, never committed or zipped).

## Hard rules
1. **Never touch the legacy stack.** The user still plays on Custom System Builder with the modules `twilight-sword-automation`, `-hud`, `-gm-tools`, `-ui`. Don't edit, enable, update or delete anything in `Data/modules/`, `Data/systems/custom-system-builder/`, or any world other than `tws-dev`. Read-only is fine.
2. **Own namespace only:** flags/settings `twilight-sword`, socket `system.twilight-sword`, CSS prefix `tws-`, i18n keys `TWS.*`. Never reuse `ts-`, `tsa-`, `tsh-`, `gmt-`, `tsui-` or the legacy module ids.
3. **Foundry v14 APIs only** (ApplicationV2, DocumentSheetV2, HandlebarsApplicationMixin, TypeDataModel, Active Effects V2). Never v13 or older patterns. Check v14 source/docs when unsure. Must work on any host (Sqyre, Forge, Molten): no host-specific code, no absolute paths.
4. **Book content is private.** Nothing from the rulebooks or the content JSON goes in git, packs or release zips. Code, rules logic and UI text are fine.
5. **Ask before building** anything non-trivial: say what you understood, the plan, and numbered questions with your recommended answer. Wait for the go-ahead. If the user says "don't build yet", don't.
6. **Mock-ups before sheets.** A new window or sheet layout gets a light + dark mock-up first, approved by the user. An approved mock-up is the spec; if the build must differ, say so before shipping.
7. **Bilingual:** every fixed UI string in `lang/en.json` and `lang/it.json` (glossary in `docs/legacy/core.md` §8). Item/actor names are never translated. Zero English leftovers in Italian.
8. **Readability:** every text ≥ 4.5:1 contrast in light AND dark, measured in the real browser.
9. **No silent changes to the user's PC** outside this folder and the `tws-dev` world.
10. **Git:** commit in small, clear steps; push only when the user says so; never commit `reference/` or `private/`.

## How to work
- Talk to the user in plain Italian, short (code and docs stay in English). Code goes in files, not in chat.
- Rules questions: `reference/md/INDICE.md` → only the section you need in that Markdown; open the PDF only for visuals or doubts (`docs/rules_index.md` maps the PDF pages).
- Test before saying something works:
  - unit tests (`npm test`) for the roll engine and derived data;
  - launch/refresh Foundry, open `tws-dev`, drive it in the built-in browser pane: no console errors (EN + IT, GM + player), sheets open, rolls post correct cards, screenshots in both themes.
  - If you can't test something for real, say so.
- After a change the user must test: tell them exactly what to click and what they should see. If it fails: "press F12, copy the red console lines here".
- Releases (when the user asks): bump `version`, `manifest`, `download` in `system.json`; build `system.zip` (no `reference/`, `private/`, `test/`, `node_modules/`); GitHub release with tag = version, attach `system.json` + `system.zip`.
- Critical parts (check against the spec before saying done): rolls and rules, saving and import (no data loss), UI (opens, translated, readable). When the work is finished, run the `revisore` agent on them once.
- Before designing or reviewing, read `docs/GUIDA.md`. New guides: propose a list, read only what the user picks.
- A big or vague request: restate it (goal, files, limits, done when), ask only what is missing, wait for the ok.
- Show the check's output before saying done. New topic: update `STATO.md` (max 20 lines) and suggest a new chat.
- Suggest a separate Opus chat for a design from scratch, a costly-to-change choice, or after two failed attempts: write `PASSAGGIO.md` (goal, context, files, questions) and the message to paste.
- Upkeep: if `STATO.md` shows `/usage` older than 7 days (or the user reports limits), ask for it; `/doctor` after 30 days or new skills/agents. Propose at most 3 changes.
- At the end of a batch: update `STATO.md` and `docs/system.md` (version, what was built, decisions, pitfalls) and tell the user to copy it into the claude.ai project as `dev/system.md`.

## Smallest complete change
- Build only what was asked; reuse what the codebase or Foundry already provides before writing new code.
- No abstractions, options or "for later" code. Never cut validation, data-loss protection, translation or accessibility.

## Foundry pitfalls (already learned the hard way)
- v14 effect durations: `{ value, units: "rounds", expiry: "roundStart" }`.
- Never `position: relative` on an application window.
- ApplicationV2 has a read-only `state` getter: don't store data in `this.state`.
- Windows can render before async data arrives: views must accept `null`.
- Hooks on update/render must never throw (try/catch, optional chaining; `canvas` may be absent).
- Players can only update documents they own: use a GM relay over the system socket.
- Start combats with `combat.activate()`.
- CSS layers: system CSS sits in `layer(system)`. Test pages must declare Foundry's layer order first.
- When the real DOM/API is uncertain, inspect the running Foundry instead of guessing.

## Compact instructions
Keep the goal, decisions, files changed, next step.
