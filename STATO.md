# STATO (read first; max 20 lines)
**Version:** 0.11.0, released 2026-12-23 (Monster creator). `npm test` 167/167 at release.
**Done:** roadmap steps 1–3 (small gaps, blacksmith, Champion creator), magic items, sheet extras, UI redesign.
**Monster creator (§11.44):** built, committed and checked live in `tws-dev` (reviewed); released in 0.11.0.
**Audit fixes (2026-12-23, not released):** 11 findings + 8 from a second review fixed (docs/system.md §11.45), `npm test` 175/175; a lost fight waits while a BOON is left (GM button ends it); player socket checked live (not: defeat card, feat buttons, notice roll, durability, language switch).
**Next:** user tries the Monster creator, then encounter creator, GM generators, campaign layer, spell helpers; later HUD and animations in modules.
**Not checked live (0.10.0):** Row effects, Defeat modal, hidden-roll card as a real player, changing a Journey role.
**Where to look:** docs/system.md by section only (search the `##`/`###` headings); rules: reference/md/INDICE.md; working rules: docs/GUIDA.md.
**Project setup (2026-12-22):**
- Done: STATO.md, CLAUDE.md, docs/GUIDA.md, ~/.claude/settings.json (auto-compact 200k checked live).
- Done: agents Explore (haiku, user level) and revisore (opus); skills prova-foundry, rilascio and mockup; typescript-language-server (npm, global) for the typescript-lsp plugin; deny rules in .claude/settings.json (.claude/ is local, git-ignored). Not tried yet: check in a new chat.
- Done: reference/md/ (user-provided, English, git-ignored) checked: all pages/cards present; index in reference/md/INDICE.md. Italian books and feat/spell/map cards not converted.
- Done (2026-12-23): hooks in .claude/hooks (edit guard on Data/; npm test on stop), i18n used-keys test (168/168), mock-up server in tools/serve-mockups.mjs. Both hooks checked in a new chat: OK.
- Skills/connectors: left as they are (account plugins, no per-project switch that works in the desktop app).
**Checks:** /usage last 2026-12-22. /doctor: never.
