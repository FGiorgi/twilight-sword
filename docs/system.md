# Twilight Sword — native Foundry system (`twilight-sword`)

Design doc for the native game system that will, over time, replace Custom System Builder + templates + Automation.
Status: **APPROVED v1 (2026-11-30)** by the user, including §3.6 statuses as Active Effects and §10 recommendations as defaults. **v1.1 (2026-11-30)**: phase 0.1 decisions from the first Claude Code session (§11). **v1.2 (2026-12-04)**: batch 2 built (§11.4) and its feedback (§11.5: usability fixes, message cards): one look only (Wood cut), slim 710 × 750 sheet, BOON pop-up, slim chat cards with a corner clover for Use BOON. **v1.3 (2026-12-05)**: batch C, item sheets and effect lines (§11.9); Effects section (§11.10). **v1.4 (2026-12-06)**: release 0.1.0 published (GitHub, public repo); batch D, Monster sheet, Monster Turn, reactions, feats against Champions (§11.11). **v1.5 (2026-12-10)**: batch E, combat buttons: Apply effects, Deal damage, Test durability, typed and negative Hearts, Last action tag, styled reaction pop-up (§11.12). **v1.6 (2026-12-10)**: batch F, roll details on click, broken weapons unusable, typed Monster Hearts (§11.13). **v1.7 (2026-12-10)**: batch G, NPC sheet, Party sheet (Take, Take multiple, Take Zin, Split evenly), reactions for NPCs and Monsters, Monster max Stamina (§11.14). **v1.8 (2026-12-10)**: test fight and release 0.2.0 (§11.15). **v1.9 (2026-12-10)**: batch H, Short Rest and Rest (§11.16), phase 0.3 started. **v1.10 (2026-12-14)**: batch I, Defeat (§11.17). **v1.11 (2026-12-14)**: batch J, Advancement (§11.18). **v1.12 (2026-12-14)**: release 0.3.0 (§11.19); phase 0.3 done (foraging moved to later). **v1.13 (2026-12-14)**: phase 0.4 batch 1, content and actor import, feat automation (§11.20). **v1.14 (2026-12-14)**: phase 0.4 batch 2, feat buttons on chat cards (§11.21). **v1.15 (2026-12-14)**: fewer pop-ups (§11.22). **v1.16 (2026-12-14)**: foraging, cooking, brewing, food and potion effects (§11.23). **v1.17 (2026-12-16)**: after-fight Monster parts, book and homebrew ways, GM loot (§11.24). **v1.18 (2026-12-16)**: release 0.4.0 (§11.25). **v1.19 (2026-12-16)**: Versatile weapons, Monster feats automated: Parry/Dodge, fight set-up, riders, Champions' rolls, boss thresholds, body parts, After the fight on the Monster sheet (§11.26). **v1.20 (2026-12-16)**: Journey: Party sheet tab, GM Journey panel, travel, weather, camp, countdowns (§11.27). **v1.21 (2026-12-16)**: Journey v3: Apply one Round, camp actions resolve together at End camp, Night at the camp pop-up (§11.28). **v1.22 (2026-12-17)**: Journey v4: automation on/off, floating panel, dock corners (§11.29). **v1.23 (2026-12-17)**: content-independence audit (`docs/content-audit.md`), rules for future builders (§12); Rule tables / Row effects / new fields mock-up approved (§11.30).
Legacy stack reference (CSB + modules): `docs/legacy/core.md`. Rules page map: `docs/rules_index.md`.

## 0. Decisions already taken (user, 2026-11-28/30)
| # | Decision |
|---|---|
| 1 | The CSB stack (CSB world, templates, Automation, HUD, GM Tools, UI) stays **exactly as is** and keeps being played. The system must never require changes to it or touch it. |
| 2 | Clean data paths (no `system.props.*`). |
| 3 | Real Foundry document types. |
| 4 | New world + an import tool that only *reads* an export from the old world. |
| 5 | Book content (the 396 EN + 396 IT docs) stays private and importable; never shipped in the public repo. |
| 6 | Sheets designed fresh (mock-ups first), light AND dark. |
| 7 | Champion first. |
| 8 | System id `twilight-sword`, repo `FGiorgi/twilight-sword`. In the long run the system may absorb module features, but the old modules stay functional. |
| 9 | Build and test on the user's **local Foundry v14 (Windows)**, same build as Sqyre (14.369/14.370). Final releases must work on any host (Sqyre, Forge, Molten…): standard package, standard APIs only. |
| 10 | Development moves to **Claude Code** on the user's PC (this doc + `CLAUDE.md` are its starting point). |

## 1. Separation from the CSB stack (hard rules)
- Package id `twilight-sword`, type **system**, lives in `Data/systems/twilight-sword`. The CSB world never loads it; it never loads the old modules.
- Own namespace everywhere — never reuse a legacy name:
  | Thing | Legacy (don't use) | System |
  |---|---|---|
  | Flags | `twilight-sword-automation` | `twilight-sword` |
  | Settings | `twilight-sword-automation.*`, `twilight-sword-ui.*` | `twilight-sword.*` |
  | Socket | `module.twilight-sword-automation` | `system.twilight-sword` |
  | CSS classes | `ts-`, `tsa-`, `tsh-`, `gmt-`, `tsui-` | `tws-` |
  | i18n keys | runtime dictionaries | `TWS.*` in `lang/en.json`, `lang/it.json` |
  | Global API | `game.modules.get(…).api` | `game.system.api` / `globalThis.tws` |
- Testing uses a separate world (`tws-dev`) on local Foundry. The legacy modules stay **disabled** there.
- Importer: reads a JSON export file; never writes to the old world.
- Later module compatibility (HUD/GM Tools/UI on the new system) is a separate, later decision, module by module: either a feature moves into the system, or the module gains a second "mode". The CSB mode keeps working either way.

## 2. Package
- `system.json`: id `twilight-sword`, compatibility `{ minimum: "14", verified: "14.370" }`, `documentTypes` (below), `languages` en + it, `esmodules: ["module/tws.mjs"]`, `styles: ["styles/tws.css"]`, `socket: true`, `grid` `{ distance: 1, units: "" }` (rules use Close/Near/Far bands), `primaryTokenAttribute: "hearts"`, `secondaryTokenAttribute: "stamina"`, `initiative: "1d12"` (lowest first, handled by a custom Combat sort).
- `manifest` / `download` on GitHub releases, like the modules.
- Layout:
```
system.json
module/tws.mjs              entry: init/setup/ready hooks, CONFIG
module/config.mjs           abilities, kins, ways, statuses, item enums
module/data/actor-*.mjs     TypeDataModels (champion, monster, npc, party)
module/data/item-*.mjs      TypeDataModels (weapon, spell, feat, gear, armor, consumable, ingredient)
module/data/chat-roll.mjs   ChatMessage TypeDataModel `roll`
module/documents/           TwsActor, TwsItem, TwsCombat, TwsChatMessage
module/dice/tws-roll.mjs    roll engine (roll-under D12)
module/sheets/              ActorSheetV2 / ItemSheetV2 (HandlebarsApplicationMixin)
module/apps/                roll dialog, importer, etc.
templates/                  .hbs (sheets, chat cards, dialogs)
styles/tws.css              (layered under `system`; light + dark)
lang/en.json, lang/it.json
packs/                      only original, non-book content (e.g. macros); book content is never committed
tools/                      build/test scripts (node), content converter (reads the private JSON)
test/                       unit tests (roll math, derived data) + browser tests against local Foundry
```

## 3. Data model (clean paths)
Every value lives at `actor.system.<path>`. *(d)* = derived in `prepareDerivedData`, not stored.

### 3.1 Champion (`champion`)
| Path | Type | Notes |
|---|---|---|
| `origin` | string | free text (core p. 11) |
| `kin` | string choice | `huma kedi pengu strix toluna aura groda dero other` |
| `ways` | `{ primary, secondary }` strings | `blade magic light wild shadow song hammer shield`, secondary may be `""` |
| `abilities.<key>.value` | int, stored 0–20 | keys `str agl vit per wil kno cha ste`; normal range 5–10 (sheet hint only) |
| `abilities.<key>.dis` *(d)* | int | count of Disadvantage sources (armor type, encumbrance, statuses…) |
| `abilities.<key>.adv` *(d)* | int | count of Advantage sources (Active Effect edges, …) |
| `hearts.value`, `hearts.temp` | int | |
| `hearts.max` *(d)* | int | 10 + VIT + feat bonuses, cap 35 (p. 19) |
| `stamina.value` | int | |
| `stamina.max` *(d)* | int | 3 + feat bonuses, cap 8 (p. 19) |
| `armor.value` *(d)* | int | worn armor value + bonuses |
| `hope.value`, `boon.value` | int | Advancement every 4 HOPE (p. 20–21) |
| `advancement.made` | int | *(d)* `earned`, `pending` |
| `zin` | `{ green, blue, red }` ints | |
| `slots.max` *(d)*, `slots.used` *(d)*, `encumbered` *(d)* | | max = 2 × STR + bonuses; used = slots of carried (not equipped, not worn) items; encumbered → Dis on all rolls (p. 60) |
| `equipped.count` *(d)* | int | max 3; heavy counts 2, two identical small count 1 (p. 62) |
| `initiative.bonus` | int | |
| `biography`, `notes` | HTML | |
Inventory, weapons, spells and feats are **embedded Items** (no list fields). Favorites = `item.system.favorite` + `item.system.favoriteSort` (order in the sidebar).

### 3.2 NPC (`npc`)
Same as Champion for kin, abilities, hearts, stamina, armor, statuses, plus `disposition`, `role`, `kinFeat`. No HOPE/Advancement.

### 3.3 Monster (`monster`)
| Path | Notes |
|---|---|
| `threat` | int |
| `hearts.value`, `hearts.max`, `armor.value`, `stamina.value` | no stamina max |
| `actionMode` | `d4` \| `d6` (the action die; the rotation is a state, not a mode: see §11.11) |
| `affinity` | element key (`ELEMENTS`) |
| `actions[]` | ArrayField of `{ id, num, name, toHit (0 = none), damage ("" = none), kind (normal\|red\|blue), element ("monster" = the affinity, or an element key), effect, stamina (int, Stamina cost) }` — red = can't be parried, blue = can't be dodged |
| `specials[]` | same shape, no `num`; `stamina` = cost, at least 1 |
| `feats[]` | old `{ id, name, text }`: turned into Feat items on load, then emptied. Monster feats are **Feat items**. |
| `notes` | HTML |
Prototype token **unlinked** by default.
Actions stay a list inside the Monster (decided 2026-11-30, not an item type). Homebrew: inline "Add action" rows; copy: drag an action row from one Monster sheet onto another (phase 0.2), or Duplicate a Monster; a "copy actions from…" picker can come with a Monster creator later.

### 3.4 Party (`party`)
`members` (SetField of actor UUIDs), `zin`, `journal` (HTML), shared inventory as embedded Items, `background` image.

### 3.5 Items
| Type | Fields |
|---|---|
| `weapon` | `category` (melee\|ranged\|shield), `range` (close\|near\|far), `damage` (formula), `ability` (str\|agl\|per\|kno, default from category/finesse), `traits` (SetField: accurate arcane boomerang defensive elemental finesse heavy magic small thrown two-handed versatile), `element`, `damageBonus`, `durability {value, max, enabled}`, `ammo {uses, itemId}`, `slots`, `zin`, `equipped`, `favorite`, `description` |
| `spell` | `category` (arcane\|blessing\|common), `ability`, `range`, `duration`, `damage`, `expended`, `effect`, `failure`, `critFailure`, `favorite`, `description` |
| `feat` | `source` (way / kin / patron / other), `activation`, `uses {value, max, per}`, `bonuses {hearts, stamina, slots}`, `favorite`, `description` (+ Active Effects for mechanical bonuses) |
| `gear` | `category` (item accessory magic ammunition other), `quantity`, `slots`, `stack`, `zin`, `dice`, `apply`, `equipped`, `favorite`, `description` |
| `consumable` | `category` (food potion scroll other), `quantity`, `uses {value, max}`, `dice`, `effect`, `slots`, `stack`, `zin`, `favorite`, `description` (core p. 74–75, 100–101) |
| `ingredient` | `category` (ingredient\|component), `group` (mushroom fruit vegetable fish meat critter monsterPart other), `die` (side d4 d6 d8 d10 d12), `properties` (SetField: healthy invigorating spicy refreshing), `quantity`, `zin`, `description`. **Takes no slots** (p. 60). Monster parts = components, can't be bought/sold (p. 76–79) |
| `armor` | `category` (clothing\|light\|medium\|heavy), `value` 0–3, `zin`, `worn`, `endure {hot, cold}`, `resist[]`, `weak[]`, `description` — medium → Dis STE, heavy → Dis STE + AGL; only clothing allows casting (p. 68) |
Every Item and Actor gets `flags.twilight-sword.key` = English name, so EN/IT twins match (same idea as the legacy key).

### 3.6 Statuses (approved: Foundry-native)
Statuses are **Active Effects with `statuses`** (CONFIG.statusEffects replaced with the TS list): `poison stun confusion wound fear freeze blind silence burn ko prone` + helper `dead`. **No content statuses** (Favor, Invisible, Aim are spells/Way abilities = book content, removed 2026-12-04): content brings its own Active Effects using the generic edge change types (§11.3). The sheet reads `actor.statuses`. This gives token HUD icons, durations (v14 `{value, units: "rounds", expiry: "roundStart"}`) and DFreds/Token Tooltips compatibility for free. No boolean `st_*` fields.

## 4. Rules engine (core.md §5, rulebook p. 38–39)
- Plain `Roll`: `1d12` / `2d12kl` (Adv) / `2d12kh` (Dis). **Adv and Dis never stack: any Advantage together with any Disadvantage = Neutral** (user rule 2026-12-04; the book, p. 38, says each Advantage cancels one Disadvantage). Target = ability + modifiers, total modifier capped ±3. 1 = critical success (always succeeds, damage doubled); 12 = critical failure. K.O. → automatic failure.
- Pure rules in `module/dice/rules.mjs` (unit-tested); roll flow in `module/dice/roll.mjs` (`rollFor`). `actor.rollCheck(abilityKey, {reason, dialog, event})` gathers every Adv/Dis source and modifier and **lists the reasons on the card**. Spend 1 Stamina = Advantage.
- `item.use()`: weapon attack (ability by category/finesse, Accurate +1, ranged-at-Close Dis unless Small, damage roll + elemental 1D4, crit doubles), spell cast, feat/gear use.
- Monster: `actor.useAction(id)`; with a to-hit → D12 vs to-hit; without → auto damage and the card offers the target Dodge (AGL) / Parry (STR) buttons (red = no Parry, blue = no Dodge). Stamina actions cost 1 Monster Stamina. Rotation/action die in phase 0.3.
- Initiative: D12, lowest first, Champions win ties (custom `TwsCombat` turn sort).

## 5. Chat cards
Built in JS (`module/dice/card.mjs`) from `message.system` in the `renderChatMessageHTML` hook, so **every viewer sees each card in their own language, look and light/dark** (titles and abbreviations are stored as i18n keys). Classes `tws-card …`, same information as the legacy contract (title, roll line, Adv/Dis reasons, result ok/fail/crit/fumble, damage) and machine-readable data in `message.system` (ChatMessage TypeDataModel `roll`) instead of a hidden span. Fixed text through i18n; item/actor names never translated. Speaker via `ChatMessage.getSpeaker({actor, token})`, targets stored on the message.
*(Later, if HUD/GM Tools get a "native mode", they read `message.system`, not HTML.)*

## 6. Sheets & look
- `ActorSheetV2` / `ItemSheetV2` with `HandlebarsApplicationMixin`, parts + tabs, `form.submitOnChange`.
- Light and dark follow **Foundry's own colour scheme** (`.theme-light` / `.theme-dark` on the window, v14 per-user setting). No separate system setting unless the user asks for one.
- Fresh design: **mock-ups (light + dark) approved before any sheet code** (Champion first). Readability: every text ≥ 4.5:1 in both themes, measured in a real browser.
- Icons: Font Awesome — heart (Hearts), bolt (Stamina), shield-halved (Armor), sun (HOPE). Abilities as abbreviations.
- Italian: every fixed string in `lang/it.json` (glossary in `docs/legacy/core.md` §8); zero English leftovers when the client is Italian.

## 7. Content & migration (phase 0.4)
- **Content:** a node script in `tools/` converts the private `twilight-sword-content.json` (CSB shape) into new-type documents and builds a **local, git-ignored compendium** (or an in-world import button that reads the file). Never committed, never in a release zip.
- **Actors from the CSB world:** a read-only export macro (run in the old world) saves `tws-export.json`; the system's importer maps legacy `system.props.*` → new paths using the table in `docs/legacy/core.md` §4. Needs a real exported Champion + Monster from the user at that point.

## 8. Phases (each one = a release tested in `tws-dev` on local Foundry)
| Phase | Content | Done when |
|---|---|---|
| **0.1** | Skeleton, CONFIG, all data models (4 actors, 7 items, chat `roll`), Champion sheet (mock-up approved first), ability checks + roll dialog (Adv/Dis, mod, spend Stamina), weapon attacks, chat cards, statuses as AE, EN + IT | user creates a Champion by hand and plays checks/attacks in `tws-dev` |
| 0.2 | Monster, NPC, Party sheets; item sheets; spells/feats/gear use; Monster actions with Dodge/Parry on the card; initiative order | a full small fight can be run |
| 0.3 | Automation core: damage/heal apply buttons, GM relay, rests, Wound/K.O./defeat, rotation & action die, durations, advancement, encumbrance effects | a session can be played without manual bookkeeping |
| 0.4 | Content converter, CSB actor importer, compatibility plan for HUD / GM Tools / UI | the user's party exists in the new world |
| later | wizards (Champion creation, crafting, harvest/loot, foraging: needs the book's tables, so after the content converter), animations, sounds, module features absorbed | decided one by one |

## 9. Testing (local)
- Unit tests (node) for the roll engine and derived data — no Foundry needed.
- Browser tests: Claude Code drives the user's **local Foundry** (`http://localhost:30000`, world `tws-dev`) in the app's browser pane (Playwright is not installed; GM + player at once: `localhost` + `127.0.0.1`): open sheets, roll, read chat cards, screenshot both themes, measure contrast.
- **Test content (2026-12-14):** `tools/seed-test-world.mjs` (made up, not book content, not in the zip). As GM in `tws-dev`: `(await import("/systems/twilight-sword/tools/seed-test-world.mjs")).seed()`. It wipes every actor, item, combat, Item/Actor folder and scene token, then makes 3 Champions (Bella owned by Player2), 1 NPC, 2 Monsters with tokens, 32 feats (8 for each of Blade, Song, Shadow, Light) and weapons, armor, spells, consumables, gear, ingredients in folders.
- Before each release: no console errors on load (EN, IT; GM and player), every sheet opens, i18n audit = zero leftovers.

## 10. Open points
1. ~~Statuses as Active Effects (§3.6)~~ — approved 2026-11-30.
2. Feat bonuses: Active Effects for anything mechanical (approved default; revisit only if it gets awkward).
3. Durability (optional rule, p. 72–73) as a world setting (approved default).
4. Native mode for HUD / GM Tools / UI vs absorbing them — phase 0.4.

## 11. Phase 0.1 decisions (2026-11-30, Claude Code session 1)
| # | Decision |
|---|---|
| 1 | Git + Node.js LTS installed on the user's PC (winget). Repo is **local only**; GitHub repo `FGiorgi/twilight-sword` doesn't exist yet: the user creates it, then the remote gets added. |
| 2 | Local Foundry has only world `test-agnostic` and no CSB/modules. `tws-dev` is created by Claude Code on the `twilight-sword` system. |
| 3 | Types: actors champion, npc, monster, party; items weapon, spell, feat, gear, armor, **consumable**, **ingredient**; ChatMessage **`roll`**. No monster-action or monster-part item types (see §3.3, §3.5). |
| 4 | Abilities stored 0–20, 5–10 is only the normal range. |
| 5 | **Champion sheet layout (for the mock-up):** header (portrait, name, origin, kin, 2 Ways) · resource strip (Hearts cur/max + temp, Stamina, Armor, HOPE, BOON) · 8 clickable abilities with Adv/Dis markers, status chips below · tabs Combat (equipped weapons + armor), Inventory (slots/encumbrance, Zin, gear, consumables, ingredients & components section), Spells, Feats, Notes (bio + notes). ≈940×820, resizable. |
| 6 | **Favourites sidebar:** permanent on the right on every tab, ≈200 px, items only (any type). Add by drag-in or ☆; remove by drag-out or ☆; reorder by drag (`favoriteSort`); each entry = icon, name, one-click roll/use, short status; collapsible to an icon strip. |
| 7 | ~~Look: legacy palette, Foundry fonts~~ → **superseded 2026-11-30:** the sheet uses the **HUD module's look** (night-blue enamel, polished gold, parchment, teal = open; twilight medallion, weapon rings, gem buttons, gold-diamond section heads) plus a dark variant (midnight parchment, same gold/enamel). Sections are **ribbons outside the window on the right** (no tabs inside). The system **ships Alegreya + Alegreya SC** (SIL OFL) in `fonts/`, under its own `tws-` font-family names, so it never depends on the UI module. Light/dark still from Foundry's colour scheme. |
| 8 | Mock-up = **private claude.ai Artifact** with edit mode: drag/resize blocks on a grid, colour pickers per token (light + dark) with live contrast, notes pinned to parts, light/dark + EN/IT switches. Edits saved in the artifact; Claude reads them directly. Sample data only, no book text. |
| 9 | Order: skeleton → `tws-dev` loads clean → data models + unit tests → mock-up → **stop for approval** → sheet, rolls, cards, statuses. |

### 11.1 Champion sheet build decisions (user, 2026-12-03)
| # | Decision |
|---|---|
| 1 | ~~Ship both looks (HUD, Wood & parchment)~~ **Superseded 2026-12-04 (§11.4): Wood cut, HUD is the only look; the `sheetLook` setting is gone.** |
| 2 | **Fixed layout** exactly as the approved mock-up; no "move parts" mode in the real sheet. |
| 3 | The sheet is **resizable** like normal Foundry sheets (resize behaviour: see open question below). |
| 4 | Fixed palettes from the mock-up; no colour editor. |
| 5 | Buttons for later phases (Short Rest, Rest, Craft, using gear/consumables) are shown greyed out with a "coming in a later version" tooltip. Dodge/Parry (AGL/STR checks) and spell cast checks work in 0.1; feats/gear post their description. |
| 6 | Simple item sheet in 0.1 (name, picture, fields); the designed one in 0.2. |
| 7 | **Click = roll straight away; Shift-click = roll dialog** (Adv/Dis, modifier, spend Stamina). |
| 8 | Ribbons outside the window; if Foundry clips them, show the user the inside-the-edge fallback before shipping. |
| 9 | Roll dialog and chat card get light + dark mock-ups approved before they are coded. |

### 11.2 Rolls build (user, 2026-12-04)
| # | Decision |
|---|---|
| 1 | Roll pop-up + chat card mock-up **v5 approved** (`mockups/roll-dialog-card.html`, private Artifact https://claude.ai/artifact/9frd9DHkBWniuY3fjW7eY9). Pop-up: frameless, opens at the click; medallion with the D12 face showing the target; ribbon title "Longsword · attack" (teal in HUD, red stitched cloth in Wood); Modifier −/+; Disadvantage/Advantage toggles (neutral by default, click again to unselect, pressed = red/blue with a check); "From the sheet" line; Spend Stamina; click the die to roll, click outside or Esc to close. No explanation line, no "Roll: Neutral" line. |
| 2 | Adv/Dis never stack (see §4). The pop-up's own choice and Spend Stamina count as sources too. |
| 3 | A plain click never spends Stamina. |
| 4 | Each player sees cards in their own look (client setting) and theme. |
| 5 | Apply damage / Dodge / Parry buttons on cards are **required**; they come with Monster actions (0.2/0.3). |
| 6 | v5.1: ribbon and pressed-Stamina teal darkened to `#0e7a75` (white text was 3.6–3.9:1; now ≥4.8:1). |

### 11.3 Feedback batch 1 (user, 2026-12-04)
| # | Decision / built |
|---|---|
| 1 | **No book content in the system** (code, rules logic, UI text only). Favor, Invisible, Aim removed as statuses (content). Test data in `tws-dev` only, with generic names. |
| 2 | **Generic Advantage/Disadvantage effects:** `CONFIG.ActiveEffect.changeTypes` `twsAdvantage` / `twsDisadvantage` (Foundry's effect editor lists them as "Advantage/Disadvantage (Twilight Sword)"). Key = targets: `all` (every ability roll), an ability key, `attack`, `ranged`, `dodge`, `parry` (several: space/comma). Value `once` = the effect is removed after the next roll it applied to (item effects are disabled instead). The handler changes no data; `module/data/effects.mjs` reads active effects (`allApplicableEffects`) in data prep → `system.edges`; ability-level edges show on the ability pips, action-level ones are added at roll time (`rules.effectSources`). Card/pop-up list the effect's name. Non-status effects on the Champion show as chips (teal if they only give Advantage), click removes. |
| 3 | Roll pop-up closes with no fade (`close({animate:false})`): ~7 ms. |
| 4 | **No hover tooltips** on the sheet; only the section ribbons keep their name on hover. Labels stay as `aria-label`. |
| 5 | **Equip button** (hollow circle, same icon) on unequipped weapon/gear/armor rows. Weapons/gear max 3 (warning); wearing an armor takes the other off. Same code as dropping on the slots. |
| 6 | HOPE has −/+ (owner/GM), like Hearts/Stamina. BOON stays as is until batch 2 (pop-up with options + "Use BOON" on failed cards). |
| 7 | **Shrink to fit on open:** the whole window is scaled (`position.scale`) so the normal size fits the free screen (viewport ÷ Interface Scale, minus sidebar and margin), 0.6–1. Every opening starts at the normal size (a manual resize lasts until close). Foundry caps height at 100vh *before* scaling, so the sheet sets `max-height: none`. Checked: dnd5e 800×1000, Daggerheart 850×800, pf2e 750×750, none auto-scale. |
| 8 | Fixes after the user's test: every item row has the **expand arrow** again (approved mock-up v4.3; it was hidden when the description was empty, now it opens to "No description."). **Equipped slots follow the book (p. 62–63): 3 in all, a Heavy weapon counts as 2, two identical Small weapons count as 1** (`derive.equippedCount`, unit-tested); the Equip button and slot drops now use it (they used to count items, which let a 4/3 happen). |
| 9 | **Requirements kept for later:** the HOPE "advancement ready" mark (every 4 HOPE) must become a button that opens the Advancement system when that is built. BOON gets its pop-up in batch 2; until then BOON is set in edit mode. Equipped cards: show a Heavy weapon taking two of the three slots (batch 2 mock-up). |
| 10 | Batch 2 (mock-up first): slimmer sheet redrawn at about 850×800, slim chat cards that replace Foundry's whole message (speaker/time/delete in a slim row), BOON pop-up from the BOON box (give/remove, recover all Stamina; save from K.O. in 0.3), "Use BOON" on own failed roll cards → critical. |

### 11.4 Batch 2 (user, 2026-12-04)
Mock-up **v3.1 approved** (`mockups/batch2.html`, `batch2-slim.css`, `batch2-new.css`; private Artifact https://claude.ai/artifact/DYwJyEstrFdJyPyLjVAeQL). It is the spec.
| # | Decision / built |
|---|---|
| 1 | **Wood & parchment look cut completely** ("from now on we only work on the basic version"). All `.tws-look-wood` CSS, the Wood corner art and the `sheetLook` setting removed. The `tws-look-hud` class stays on the sheet, pop-up and cards. |
| 2 | **Slim sheet:** same colours and buttons; thinner lines, frames and heads, less padding (9px grid rows, 3px gaps, 10px padding, 20px banner heads, 30px plaques, 1.5px gold frames). Window **710 × 750**, shrink-to-fit kept. Medallion 10% smaller (scale 1.65) so its spikes don't cover Kin. |
| 3 | **BOON pop-up** (frameless, inside the sheet element, under the BOON plaque): − / + (GM and owner, max 1), "Use BOON: recover all Stamina" (Stamina to max, BOON to 0, closes). Click outside or Esc closes it. Edit mode keeps the number input (max 1). |
| 4 | **No once-per-session check** ("players will remember"). |
| 5 | **Slim chat cards:** our card is the whole message (li gets `tws-cmsg`, children replaced in `renderChatMessageHTML`). A slim row in the card: speaker portrait + name, whisper icon, `time.message-timestamp` (Foundry keeps it updated), delete (`data-action="deleteMessage"`, only if `canUserModify(user,"delete")`, same as Foundry). |
| 6 | **Use BOON on cards = a small clover in the header corner** (not a big button). Shown on own check/attack/spell rolls that aren't critical (success, failure, fumble), not durability/initiative, while the Champion has BOON; visible to the roller and the GM. Click: the same message becomes a critical (`extra.boon`), attack damage is rerolled and doubled (`extra.dmgSpec` stored at roll time), BOON → 0, a spell stays ready (expended cost refunded). An `updateActor` hook on `system.boon` re-renders that actor's last 60 cards so clovers appear/disappear. |
| 7 | **Heavy weapon takes two of the three equipped slot cards** (`grid-column` from `EQ_COLS`), with a "Heavy · 2 slots" mark and two slot pips. |
| 8 | Later: BOON saving a Champion from K.O. comes with K.O. automation (0.3). |

- **Verified in `tws-dev` (2026-12-04):** Player2: sheet 710 × 750, heavy Hammer spans two slots, pop-up give/use Stamina, click outside closes, clover on a failed Hammer attack → CRITICAL HIT, damage 1D6 ×2, BOON 0, every clover gone. GM: clovers on the player's cards, delete on every card. IT + light and EN + dark: contrast measured in Foundry on the pop-up and all cards, min 4.85:1 / 4.96:1, nothing under 4.5. No console errors (only Foundry's small-window warning from the test pane). `npm test`: 22 pass.
- **Fix during test:** the Italian "Use BOON" label wraps on two lines; the button had Foundry's fixed height, now `height: auto`.
- **Pitfalls:** sheet rules like `.tws-app .tws-rib` also hit anything appended inside `.tws-app` (the pop-up ribbon got squashed): pop-up parts use their own class names (`tws-bp-*`). Not tested: the whisper icon on a real whisper, a spell card with Use BOON.

### 11.5 Batch 2 feedback (user, 2026-12-04)
| # | Decision / built |
|---|---|
| 1 | **Bigger click areas:** star, edit, delete, expand, equip, −/+ and durability buttons get an invisible 24 × 24 click area (`::after`); the icons look the same. |
| 2 | **No "open hand" cursor** on item rows, favourites and equipped cards (Foundry's `.draggable` grab cursor); dragging still works anywhere on them. |
| 3 | **Clicking an item row expands it** (`data-action="expand"` on the row; buttons keep their own actions; clicks inside the open description are ignored). Favourites still use the item on click. |
| 4 | **Equip button:** hover = teal outline + teal icon, no fill; equipped = solid teal, glows on hover. |
| 5 | **Lists keep their scroll** when a row expands or the sheet redraws (`_preSyncPartState`/`_syncPartState` save every `.tws-rows, .tws-invcol, .tws-favs, .tws-parch` by order; Foundry's `scrollable` only takes the first match). A new section still opens at the top. |
| 6 | **Message cards** (mock-up `mockups/messages.html` approved, private Artifact https://claude.ai/artifact/51LqebDwcFgnVKVsWAC2cd): every chat message, not just rolls, is the system card. In character: portrait + faint quote mark. Out of character: the author's colour dot + OOC tag. Emote: italic line between gold rules. Whisper / blind / private / self rolls: teal band ("Whisper to …", "Blind roll · GM only", "Private roll · GM only", "Self roll · roller only") and a teal left edge; a viewer who can't see a roll reads "Hidden roll". Foundry dice rolls (`/r`): flavour, formula, each die (max teal, 1 red, dropped struck), total in a gold box. Anything else (other modules, plain typed whispers) keeps its own content nodes (listeners kept) inside our body, which keeps the `message-content` class. |

- **Verified in `tws-dev` (2026-12-04):** GM (EN, dark) and Player2 (IT, light): IC, OOC, emote, whispers (created and typed), `/r`, blind roll, self roll, an HTML message; delete only for the GM; contrast min 6.37 dark / 4.85 light; no console errors. Scroll kept after expanding the last inventory row; switching sections starts at the top.
- **Fix (user test):** blind sheet rolls fell back to Foundry's look for the roller (our hook returned when the content was hidden). Now they get the message card (band + "Hidden roll"), and visible roll cards that are whispered/blind/private/self get the teal band too.
- **Note:** the time ("37s ago") comes from Foundry's own `timeSince`, in English unless Foundry's core is translated.

### 11.6 First play test by the user (2026-12-04)
| # | Decision / built |
|---|---|
| 1 | **Feats: Active / Passive field** (`system.mode`) on the feat sheet. Feats made before keep their old guess (activation or uses → active) through `FeatData.migrateData`. Only Active feats can be used from their icon. |
| 2 | **Expended spells ask before casting** (mock-up `mockups/expended.html` approved, private Artifact https://claude.ai/artifact/R6z7RUUE9tMbSp6zFXCzt2): a small frameless pop-up under the clicked icon says it costs 1 Stamina (with Stamina left), offers "Cast without spending Stamina", Cast and Cancel (click outside / Esc = cancel). With no Stamina, Cast is disabled until the box is ticked. A free cast stores `paidExpended: false` (no refund on a crit). Shift-click still opens the roll pop-up after it. IT uses the glossary word "consumato" (the mock-up said "esaurito"). |
| 3 | **Sheet minimum size:** `.tws-page` keeps 696 × 705 (the 710 × 750 window); smaller windows scroll instead of squashing (batch 2 had set the minimum width to 0 by mistake). |
| 4 | **System theme** client setting (`theme`: auto / light / dark, reloads): forced themes put `themed theme-x` on the Champion sheet, item sheets and roll pop-up (`_initializeApplicationOptions`, replacing Foundry's per-sheet theme), and `theme-x` on chat cards and the expended pop-up (`module/theme.mjs`). CSS: `.themed.theme-dark .tws-card:not(.theme-light)` so a light card stays light in a dark chat. Chat cards follow the system theme. |

- **Verified in `tws-dev` (GM):** feat mode switch updates the tag and the icon action; sheet at 520 × 600 keeps 696 px content and scrolls; forced Light in dark Foundry and forced Dark in light Foundry (sheet, item sheet, roll pop-up, cards), contrast min 4.81; expended pop-up: pay (−1), free (no cost), Esc, outside click, no-Stamina state, on top of the sheet; no console errors.
- **Pitfalls:** pop-ups appended to `body` need a z-index above Foundry windows (9000). Foundry draws checkboxes with Font Awesome pseudo-elements: a custom checkbox must switch off `::before`/`::after`.

### 11.7 Play test 2, batch A (user, 2026-12-04, commit `d227ce2`)
| # | Decision / build |
|---|---|
| 1 | **BOON on a hit doubles the damage already rolled** (no reroll, `damage.doubled`). On a miss or fumble the damage is rolled once and doubled. |
| 2 | **Durability rolled on placement:** a weapon's durability starts empty (`null` = not rolled; 0 = broken). When a weapon with empty durability is created on a Champion, `Item._preCreate` rolls D12, small −1, heavy +1, shield +1, kept 1–12 (`R.durabilityStart`). The GM types a number for old/loot/shop items; a typed value is never re-rolled. Testing a "?" weapon rolls its starting durability. Chat line only when the weapon is tracked. |
| 3 | **Per-weapon "Track durability":** Follow the world setting / Yes, always / No, never (`durability.track`). Old `enabled` flag dropped by `migrateData`. |
| 4 | Weapon qualities as tags in the expanded row. Ammunition on the weapon sheet = the "Uses ammunition" tick only (`ammo.itemId` kept for batch B, hidden). |
| 5 | HOPE −/+ fit inside the plaque; Favourites show item names on hover only when collapsed; no focus ring on the roll pop-up medallion. |

- **Follow-up fixes (commit `f423c24`):** HOPE −/+ moved inside the plaque's corner diamonds (fits 2-digit HOPE). Champion sheet closes without Foundry's animation (it measured the scaled window and waited up to 1 s on a max-height transition the minimum size blocks: an empty shrunken frame lingered). Weapon **Old weapon** tick (`durability.old`): −1 when durability is rolled (counts with small, −3 at most, p. 73), shown as a tag in the expanded row. Monster loot / bought at a shop are still typed by hand.
- **Batch B mock-up:** `mockups/batch-b.html/.css`, private artifact https://claude.ai/artifact/FYSRe3hrm28MbxZHQExrEw. Notes: second row centred, ammo pill right after the name on rows and just "Ammunition" when none is chosen, empty ammo in dark = amber outline (red on blue rejected). **Approved and built (2026-12-04).**

### 11.8 Batch B: equip slots and ammunition (user, 2026-12-04)
| # | Decision / build |
|---|---|
| 1 | **Equip slots:** Champion `equipSlots` (default 3, 1–12), edited in the Equipped heading in edit mode. `derive.equippedCount(items, max)` uses it; the equip limit warning shows the number. The Equipped area is one flex block: 3 cards per row, a row that isn't full is centred; the Combat tab scrolls (added to the scroll keeper). Heavy = 2 slots. |
| 2 | **Split card:** two identical small weapons (same key/name) share one slot: one card, two lines, each with its own attack icon, name and durability, each draggable. |
| 3 | **Ammunition:** a weapon with "Uses ammunition" shows an ammo pill (rows: right after the name, chosen ammo name × qty or "Ammunition"; cards: icon + qty). Click = list of the Champion's Gear with category Ammunition + None (appended to `body`, z-index 9000, Esc/outside closes). Attack needs the weapon equipped and the chosen ammo with ≥ 1; each attack that rolls uses 1 (a cancelled roll pop-up uses none). Empty/none = red outline (light), amber outline (dark). |

- **Differs from the mock-up:** equipped cards keep their current height (81 px), the mock-up showed 70 px.
- **Feedback fixes (user, 2026-12-04):** on equipped cards the ammo and durability pills are compact (no caret on the card) so both fit; inventory rows show quantity and durability before the equip button, so equip buttons line up; the split card has a line with the pair's details (category · range · ability · damage), like the other cards (qualities tried first, rejected).
- **Verified in `tws-dev`:** GM EN + IT, light + dark, Player2: slots 3–6, split card, edit-mode slots box, ammo list, block with none / empty / unequipped, 1 used per attack, slot-limit warning with the number; contrast on cards, rows and list in both themes: no text under 4.5:1; no console errors. `npm test`: 24 pass.
- **Next:** batch B (mock-up first): dynamic equip slots (count on the Champion, default 3, split card for two small weapons) and the ammunition dropdown (category "Ammunition" gear, 1 per shot, attack blocked with a warning if none). Batch C: item sheets designed together.
- **Verified in `tws-dev` (GM, EN):** durability rolled on drop with world setting on/off and item Yes/No (card only when tracked), typed value kept, empty / 0 / 9 saved from the item sheet, "?" test rolls it (shield +1 shown); BOON hit 4 → 8 with no new roll, miss rolled once ×2; tags, HOPE buttons inside, tooltips only collapsed, no medallion outline. No console errors. `npm test`: 23 pass.
- **Pitfalls:** `TypeDataModel.migrateData` also runs on partial update data: a migration must only touch real old data (check a key only old data has), or it overwrites fields in updates. A NumberField with min and max renders as a `range-picker`, which can't be empty: use `createNumberInput` (`inputConfig.input`) for nullable numbers.

### 11.9 Batch C: item sheets and effect lines (user, 2026-12-05, commits `e7949ea`, `d68ee8b`)
Approved mock-up: `mockups/item-sheets.html` v5 (artifact "Item sheets"). One clean page per item type; one shared effect editor for items, spells and feats.
| # | Decision / build |
|---|---|
| 1 | **Effect lines** `system.fx` on weapon, armor, gear, consumable, spell, feat (not ingredients). A line: `when, kind, who, of, within, count, amount, element, on, status, spell (UUID), dur, durN, text`. Several lines per item. |
| 2 | **When** per type (`fxTriggers`): weapon equipped / hit / used; armor worn; gear used / equipped (ammunition: hit); consumable used; spell success / failure / critFail; feat active: used / always, passive: always. A type with one trigger shows it as fixed text. |
| 3 | **What** (`FX_KINDS`): heal, stamina, damage, extra damage, armor, Max Hearts, Max Stamina, slots, Advantage, Disadvantage, roll bonus, endure heat/cold, resistance, weakness, give/remove status, cast a spell, other (free text shown on the card for the GM). |
| 4 | **Targets** on moment lines (hit, used, success, failure, critFail): who (yourself / one / up to N / all) of (allies / enemies / creatures) within (close / near / far / any range). Hidden fields keep their values (the form merges lines). |
| 5 | **Durations = the book's**: instant, Rounds (number or dice), end of the fight, until time passes, days; plus next roll only and as long as the spell. Lasting kinds after a moment get a "For" duration. Spells: `dur` + `durN` replace free-text `duration`. |
| 6 | **Cast a spell**: dropdown of every spell in the world and in every Item compendium. Scroll note: reading casts with no roll, then the scroll is gone. Weapons/gear with a "When used" line get a Uses row (now / max / recharges per). |
| 7 | **No quantity on items** (amount per slot stays; quantity is set on the Champion sheet). |
| 8 | **Migration** (`migrateToFx`, runs only when the source has old keys and no `fx`): feat bonuses → always lines; consumable dice/effect → heal/stamina + Other; gear dice/apply → used Other; spell damage → success damage line, old duration text parsed (unknown text appended to the description). |
| 9 | **Automated now:** passive lines (always / equipped / worn) feed Max Hearts, Max Stamina, slots, Armor, and Advantage/Disadvantage edges; spell damage = first success damage line (`damageFormula`). **Stored only, applied in phase 0.3:** every moment line (heal, damage on hit, statuses, durations, targets, cast, uses). |

- **Differs from the mock-up:** the description uses Foundry's own editor toggle (prose-mirror) instead of the custom pencil; the tile dropdown arrow sits in the bottom-right corner (it covered "Auto · PER"); in light mode the fixed trigger text and the armor warning use deeper inks (#08504c, #8f1d17) to stay ≥ 4.5:1 at the parchment's darker edges.
- **Verified in `tws-dev`:** every type opened (weapon, armor, gear, ammunition, consumable, spell, feat, ingredient); add/remove line, kind/who/when changes, hidden fields kept, durations, spell picker with a world spell, chips, segments, Expended; Tough +1 Max Hearts → Champion 31 → 32 and back; GM EN + IT, light + dark, Player2 (owned feat editable, observed weapon fully read-only); contrast ≥ 4.5:1 everywhere; no console errors. `npm test`: 29 pass.
- **Pitfalls:** the picture button carries `data-edit="img"` for Foundry's editImage action, and `FormDataExtended` reads `[data-edit]` elements' inner HTML as a form value: drop `img` in `_processFormData`. Array form fields arrive as `{0: {...}}` with only the boxes on screen: merge into the stored array. The contrast script ignores pseudo-elements: the sheet's parchment lives on `::before`, so copy its paper layers onto the window before measuring.

### 11.10 Effects section, Stamina pips, item sheet buttons (user, 2026-12-05)
Approved mock-up: `mockups/effects-tab.html` v1 (artifact "Effects section mock-up").
| # | Decision / build |
|---|---|
| 1 | **Caps are the book's** (core p. 19): Max Hearts up to 35, Max Stamina up to 8, slots no cap. Bonuses past a cap are cut; the Effects section says so with a red "Capped at 35 / 8" tag on the line. |
| 2 | **Effects section** (6th ribbon, `fa-hand-sparkles`, between Feats and Notes): every Active Effect on the Champion in groups: Statuses (remove only), Temporary (has a duration; rounds/days left), Lasting, From items (transferred; on/off and edit here, delete on the item), plus **Effect lines** in force (read-only, open the item). Empty groups are hidden. Top line: "{on} active · {off} off" and **+ New effect** (blank effect opened in Foundry's own editor). |
| 3 | Switched-off effects stay listed: grey icon, struck-through name, "Off" tag. |
| 4 | Owners (GM, the player on their Champion) get switches and buttons; observers see the list with disabled switches and only "open the item". |
| 5 | **Stamina pill**: with 6–8 pips the pips shrink (6.5 px, 3.5 px gaps) so the + button stays inside; 3–5 pips unchanged. |
| 6 | **Item sheet header**: ⋮ / UUID / × pushed to the right (the centred title is absolute). |

- **Code:** pure rules in `module/data/effect-list.mjs` (`effectGroup`, `cappedAt`, `lineRows`; tests in `test/effect-list.test.mjs`); view in `ChampionSheet.#effectsView`; actions `fxToggle`, `fxEdit`, `fxDelete`, `fxNew`; i18n group `TWS.FxList`.
- **Differs from the mock-up:** effects whose picture is a Foundry placeholder (`icons/svg/…`, white) show the sheet's sparkle icon instead (white on the light icon circle was invisible in dark).
- **Verified in `tws-dev`:** GM EN + IT, light + dark, Player2 as owner (switches work on own and item effects) and as observer (read-only); add/edit/delete/remove status; Advantage from an effect still reaches the ability; contrast: every row ≥ 4.5:1 (the heading banners are the existing ones, drawn on a pseudo-element the checker can't read); no console errors. `npm test`: 32 pass.
- **Pitfall:** a sheet keeps the theme it was first opened with; changing the System theme needs a reload (or a new sheet object) before measuring.

### 11.11 Batch D: Monster sheet, Monster Turn, reactions (user, 2026-12-06)
Approved mock-up: `mockups/monster.html/.css` v3.1 (private artifact https://claude.ai/artifact/4HYqtMRQkzSvNsLnxkBCyE). Release **0.1.0** was published before this batch (GitHub release `0.1.0`, repo public).
| # | Decision / build |
|---|---|
| 1 | **Monster sheet** (`MonsterSheet`, 520 × 760): 150 px picture in the ring, name and a 3 × 2 tile grid beside it (Hearts ±, Stamina ±, Armor, Threat diamonds, Action die, Element). Turn bar: **Act** (next rotation action, else the action die), **Random action**, **Initiative**; rotation line with "shared by N" and a GM-only Stop. Numbered action rows (click the number to use it), next action highlighted, `[n]` to-hit, red/blue tags, damage, effect text. Special actions show their Stamina cost (any cost). Feats are Feat items: name + description. No Notes section (not in the mock-up). |
| 2 | **Edit mode** (lock, like the Champion sheet): rows become boxes (num or cost, name, to-hit, damage, kind, ×, effect, Element select defaulting to "Elem.: Monster"); + Add action / special action / feat; Feats can be dropped (other item types are refused). |
| 3 | **Action card:** how it was chosen (random die roll, rotation, chosen, special), to-hit D12 vs `[n]` with HIT/MISS, damage with its element, effect, red/blue line, target. On a hit: **Dodge / Parry** (red hides Parry, blue hides Dodge) and **Take damage** for each targeted Champion/NPC the viewer owns (a player with no target: their own character). After taking: "Bella took 6 (7 − Armor 1)". GM-only **Start rotation from here** on random cards. |
| 4 | **Take damage:** weakness ×2 / resistance ½ rounded up first (weak + resist cancel), then − Armor; never below 0; temporary Hearts go first; Hearts stop at 0 (K.O. in 0.3; since batch E only Monsters stop at 0, §11.12). The player updates their own actor; the card's "took" list is written by the GM over the socket. No GM online → warning and nothing is taken (else a second click would take it again); double clicks are ignored. |
| 5 | **Rotation:** shared by every Monster with the same name (Threat suffix ignored). Stored in the combat's flags while the group is in the active combat, else on the actor. Broken by a Stamina spend (special action) or a Champion's critical attack on a targeted Monster of the group. Chosen actions don't advance it. |
| 6 | **Threat N:** adding the token to a combat makes N tracker entries "(1/N)", each with its own initiative; Initiative on the sheet rolls all of them. |
| 7 | **Reactions:** Champions have 1, more with an effect line "Reactions +N". Round pip on the lower-right of the portrait (arrow `#41f9f1` light, `#08504c` dark on the gold button); click uses one, with none left a click gives them all back. Reset at the start of the Champion's turn and when a combat starts/ends. Tracker shows ◆ / ◇. Dodge/Parry from a Monster card spend one; with none left: "No reaction left. Dodge anyway?" (system pop-up since batch E). Dodge/Parry from the sheet don't spend. |
| 8 | **Feats against Champions:** new roll target **Initiative**; Advantage / Disadvantage / roll-bonus always-lines get **Whose rolls**: "Its own rolls" or "Champions against it". The second applies when a Champion dodges/parries that Monster's action or attacks it (targeted). Initiative bonuses are added as written ("−1 to initiative rolls"). |

- **Code:** pure rules in `module/dice/monster-rules.mjs` (action die, rotation index, to-hit, defend, cost, group key, threat names) and `rules.damageTaken`; fx `lineMods`, `elementLines`, `lineEdges(items, "vsThis")`; Turn logic, card buttons, hooks and the feat migration in `module/monster/turn.mjs`; GM relay in `module/socket.mjs` (`onGM`, `asGM`); sheet HTML in `module/sheets/monster-sheet-html.mjs`. Tests: `test/monster.test.mjs`. `npm test`: 40 pass.
- **Differs from the mock-up:** none known. In edit mode the Kind select shows the short labels (Red/Blue) and the die select "D4"/"D6", as drawn.
- **Verified in `tws-dev`:** GM (EN + IT, light + dark) and Player2 (EN, dark) with a GM connected in a second tab (`127.0.0.1` vs `localhost` = separate logins): sheet play/edit, add/edit/delete rows, old feat migrated to a Feat item, Act/Random/chosen/special cards, rotation start/next/stop/broken by Stamina and by a crit, Threat 2 entries + both initiatives, reactions spend/confirm/reset/pip, "Champions against it" −1 on Dodge, Take damage (16 → 12 with Armor 2; player 12 → 11 via the GM relay, double click once). Contrast: sheet light 4.82 (edit 4.82), dark 5.17 (edit 7.55), cards light 4.85, dark 6.37. No console errors.
- **Pitfalls:** an invalid choice value (e.g. `affinity: "dark"` instead of `"darkness"`) makes the whole `actor.update` a silent no-op; `ChatMessage.system.targets` is a Set; closing a sheet while minimized makes Foundry reopen it 48 px tall (restore with `setPosition`); to test GM + player at once, log one in on `localhost` and the other on `127.0.0.1`.

### 11.12 Batch E: combat buttons (user, 2026-12-10)
Approved mock-up: `mockups/combat.html/.css` v4 (private artifact https://claude.ai/artifact/KCAByH3QHz1hViPdTiJW54).
| # | Decision / build |
|---|---|
| 1 | **Test durability** button on a Champion's **fumble** attack card (weapon attacks only, not Unarmed), for the weapon's owner and the GM, only when the Durability rule is on. It runs the normal durability test (its own card) and the fumble card then says "Durability tested: worn to N" / "broken". A player clicking a card they didn't post goes through the GM relay. |
| 2 | **Deal damage** (GM only, "Only you see this" box) on Champion/NPC attack and damaging spell cards, **hits only** (damage is already doubled on a crit), one button per targeted token: element weakness/resistance, then Armor, temporary Hearts first (same as Take damage). Then "Gloomhound (1/2) took 5 (6 − Armor 1)". Double clicks ignored. |
| 3 | **Hearts below 0** (core p. 49): Champions and NPCs can go negative with no lower limit (Take damage, Deal damage, the − button, the typed box); **Monsters stop at 0**. The Wound / Will roll / K.O. when negative Hearts pass Will stay for phase 0.3 (automation). |
| 4 | **Champion Hearts typed in play mode:** the number is a box (dashed line on hover/focus), saves on change, never above the max, red below 0. ± stay. |
| 5 | **Last action:** a grey **Last** tag on the action used last (random, chosen, rotation or special), shared by the group like the rotation (`rotation.last = {special, i}` in the same flag). Teal **Next** and the rotation line unchanged. |
| 6 | **Effects on Monster actions:** every action and special action has effect lines (`actions[i].fx`, same shape as item lines, trigger "When used"). Edit mode shows an **Effects** line with chips (icon, name, "· target · 1 round") and **+ Effect**; a chip's pen or + Effect opens the item sheets' effect editor in a small window (`ActionFxEditor`). Kinds offered: Give status, Remove status, Advantage, Disadvantage, Heal Hearts, Recover Stamina, Other (text only, never applied). |
| 7 | **Apply effects** (GM only) on a Monster card whose action landed (to-hit actions: only on a hit): chips → names. Applies to the card's targets **plus the GM's current targets** (the names follow the GM's targeting), the Monster itself for "Yourself" lines. Status = Foundry status effect with the line's duration (rounds `{value, units: "rounds", expiry: "roundStart"}`, dice rounds rolled once per line, days); Advantage/Disadvantage = an Active Effect with our edge change type (`once` for "Next roll only"); "Until the end of the fight" = a flag, removed when the combat is deleted; Heal/Stamina = rolled and added (capped at max). Then "Fear applied to Bella, Arlo" (effect names in each viewer's language). |
| 8 | **Reaction pop-up** in the system style (ribbon "Reaction", "Bella has no reaction left.", **Dodge anyway** / **Parry anyway**, Cancel; Esc or a click outside cancels), under the clicked button. Replaces Foundry's DialogV2. |

- **Code:** `linePlan`, `lineDuration`, `ACTION_FX_KINDS` in `module/data/fx.mjs` (pure, tested); `applyEffects`, `dealDamage`, `testCardDurability`, GM relay `cardDura`, fight-end cleanup and GM target redraw hooks in `module/monster/turn.mjs`; card parts in `module/dice/card.mjs` (`afterHTML`, `afterViewer`, `applyTargets`); chips `fxLabel` / `fxChip` in `module/sheets/monster-sheet-html.mjs`; `module/sheets/action-fx.mjs` (editor window, reuses `fxEditor` / `kit` exported from `item-sheet-html.mjs`); `module/apps/reaction-popup.mjs`. `npm test`: 41 pass.
- **Differs from the mock-up:** none known. The effect editor window keeps the item sheets' note under the lines ("Every line is applied automatically, except Other…").
- **Verified in `tws-dev`:** GM (EN + IT, light + dark) and Player2 (EN dark, IT light): Last/Next tags, Effects line, editor add/change/remove, Apply effects (Fear on the Champion, 1 round, origin = the Monster token), Deal damage (7 → 5 with Armor 1, double click once), Test durability (player's own card; GM's card clicked by the player through the relay: 11 → 10; broken), player Take damage 1 → −2, typed Hearts −3 / 99 clamped to max / − button to −4, reaction pop-up Cancel and Dodge anyway. Player sees no GM boxes. Contrast: sheet light 4.58 (play 4.82), dark 5.17 (edit 6.99); cards light 4.85, dark 6.37; effect editor 4.82; pop-up 4.81; Last tag ≈ 7 light, ≈ 10 dark. No console errors from the system.
- **Pitfalls:** a card's text stored at click time is in the clicker's language: store data, localize when drawing. `ActiveEffect.implementation.fromStatusEffect(id)` gives the status effect's data, so a duration can be added before creating it. Deleting a chat message right after posting it makes Foundry's chat notification throw (`#postNotification`), harmless (test loops only).

### 11.13 Batch F: roll details, broken weapons, small fixes (user, 2026-12-10)
No mock-up (user: "build it straight away", like Foundry's own roll detail in our colours).
| # | Decision / build |
|---|---|
| 1 | **Initiative card:** no "Lowest acts first · Champions win ties" line (players know it). Key `TWS.Card.initiativeRule` removed. |
| 2 | **Monster Hearts typed in play mode** like the Champion's (box between ±, dashed line on hover/focus), 0 to max. |
| 3 | **Roll details:** clicking a result opens its dice, closed by default, no arrow. Separate clicks: the dice row ("Rolled 7 vs 9", also Initiative and Monster to-hit) opens the test dice; the DAMAGE line opens the damage dice. Like Foundry's tooltip: each dice part "2D12KL … 5" with its dice under it (dropped struck, highest teal, lowest red), the whole formula only when there is a modifier or more than one part ("1D6 + 1 … 4"), "× 2 critical" under doubled damage. Read from `message.rolls` (Monster cards skip the action die). Open panels stay open while the chat redraws. BOON's damage roll is now also kept in `message.rolls`. |
| 4 | **Broken weapons and shields** (durability tracked and 0): attacking says "Longsword is broken and can't be used." and rolls nothing; its effect lines stop counting (Armor, bonuses, Advantage while equipped). On the sheet: the icon disc goes grey; the existing red **Broken** tag on rows and equipped cards; in Favourites "🔨 Broken ·" before the details. |

- **Code:** `module/data/durability.mjs` (`durabilityOn`, `duraTracked`, `isBroken`; item-view re-exports them); `broken` flag on the plain items read by `lineActive`; `rollParts` / `detailHTML` and the click binding in `module/dice/card.mjs`. `npm test`: 42 pass.
- **Verified in `tws-dev`:** GM, EN dark and IT light: initiative card without the line; roll details on an Advantage attack (2D12KL with the dropped die struck), damage, Monster Bite (to-hit and 1D6 + 1, action die skipped); broken Longsword (warning, no card, grey icons, tags); Monster Hearts 3 / −5 → 0 / 99 → 12. Contrast: roll details dark 7.55, light 7.66; Favourites light 4.85. No console errors. **Not tested as Player2 this time** (same code paths, nothing GM-only).

### 11.14 Batch G: NPC sheet, Party sheet, Monster reactions (user, 2026-12-10)
Approved mock-up `mockups/npc-party.html` v3 (light + dark; artifact https://claude.ai/artifact/DzRYGrtS8U3nUcgiCJWWyC). User: "Approve, build it".
| # | Decision / build |
|---|---|
| 1 | **NPC sheet** (compact, book NPC rules core p. 117–121): big night ring picture cut at the window's left edge (like the Champion's) with the Reaction pip; name + NPC tag; Kin · Role · Disposition chip (Friendly teal, Neutral, Hostile red); the Champion's Hearts field (typed number, light ±) and Stamina diamonds; Armor plaque; Initiative, Dodge · AGL, Parry · STR; 8 clickable abilities (Shift = pop-up). Edit mode (lock): Kin/Role/Disposition, abilities as inputs with "n / 48 points · each 4 to 8" ✓/✗. Statuses, Kin feat, Items "n / 4", Feats "n / 2" (red when over, never blocks), Spells only if any, Notes. No HOPE, BOON, Ways, slots or Zin. Rows: the Champion's row partial, with wear/equip buttons (needed for Armor; NPCs have no slot limit); no favourite star. |
| 2 | **NPC Hearts stop at 0** (book: K.O. at 0); this replaces batch E's "NPCs can go negative" (Take damage, Deal damage, ±, typed). |
| 3 | **Hostile NPCs count as Monsters** for "against it" lines (targeted attacks). |
| 4 | **Reactions for NPCs and Monsters** with the Champion's rules: `system.reactions {used, bonus}`, max/value derived, reset at the start of their Turn and when a fight starts or ends; pips in the combat tracker; the no-reaction pop-up applies to them too. |
| 5 | **Monster sheet:** the same bigger picture with the Reaction pip; **Stamina as diamonds** with ±, new `system.stamina.max` (edit mode; at load the GM saves max = current Stamina on Monsters whose max is lower; an emptied diamond stays visible); Act / Random action / Initiative beside the picture under the tiles; the rotation line below the top block. **Drag an action row** onto another Monster's sheet: copied to the end of the same list (actions get the next number). |
| 6 | **Party sheet** (680 wide): banner in our enamel (`--surf`: navy light, gold dark) or, with a picture (GM button), the picture under a blue veil; party name as title. **Members** (Champions and NPCs dragged in by the GM; × removes): picture, name (opens the sheet), Kin · Ways or "Kin · NPC · Role", Hearts field (typed, ±), Stamina diamonds (±), HOPE plaque and BOON plaque (lit = yes) for Champions; line 2: 8 ability buttons (roll a check), the Champion's Zin coins. Only the member's owner or the GM can change or roll; others see disabled buttons. Tabs **Inventory | Journal** (rich text; GM edits, players read). |
| 7 | **Inventory:** Zin bar (GM types the amounts; Take Zin, Split evenly); the Champion's 4 groups; rows with quantity − ×n + (typed too; below 1 asks "Remove X from the party?"), icon-only Take (24 px enamel circle), edit/delete for the GM. Ingredients & Components head: **Take multiple**. |
| 8 | **Take:** quantity 1 and one possible receiver moves it at once; otherwise "How many?" (round ±, starts at 1). Stacks (gear, consumables, ingredients) merge with the same item on the Champion; weapons and armor arrive unequipped. **Only Champions take** from the party (user, 2026-12-10): NPCs are never in the options; **Give to** select when the viewer can give to more than one Champion (GM: every Champion). **Take multiple:** every ingredient/component with ± and **All** (no None). **Take Zin:** one row per colour with "of n", **All**; change is made automatically (break bigger coins, gather smaller ones). **Split evenly:** count in Green (1 Red = 10 Blue = 100 Green), divide among **Champions only**, each share in the biggest coins, the remainder stays (biggest coins); anyone in the party can split. Chat card for every take and split (each viewer's language). |
| 9 | **Relay:** the party belongs to the GM; players (owners of a member) act through the GM (`partyTake`, `partyTakeZin`, `partySplit`, `partyQty`, `partyDeposit`); the GM checks the user owns the receiving member. **Drop** an item from your Champion on the party: the GM creates it there (stacks merge) and removes it from the Champion in one step. New parties default to Observer for everyone so players can open them. |

- **Code:** `module/sheets/npc-sheet.mjs` + `templates/actor/npc.hbs`; `module/party/zin.mjs` (pure: `toGreen`, `fromGreen`, `take`, `split`), `module/party/party.mjs` (relay, pop-ups), `module/party/party-sheet.mjs` + `templates/actor/party.hbs`; `bigPicture` / `reactionHTML` in `monster-sheet-html.mjs`; message kind `party` drawn in `card.mjs`. `npm test`: 48 pass (Zin maths added).
- **Verified in `tws-dev`:** GM (light, EN): Monster picture, reaction, diamonds, action copy; NPC sheet (roll, wear armor, Hearts −5 → 0 / 99 → max, 48-point check, reaction); Party: take 3 potions (merged ×6), take the spear for the NPC via Give to, Take multiple All (9), Take Zin 7 Green from 1R 2B 5G (change: 1R 1B 8G left), split, quantity +, quantity 0 → confirm → removed. Player2 (dark, EN and IT): drop a potion from the Champion (moved, 6), take 2 via the relay, quantity +; NPC controls disabled; cards and pop-ups in Italian. Contrast ≥ 4.5 on both sheets light and dark (against the parchment; the banner title navy on gold 7.7). No console errors.
- **Fixes after the first test (user, 2026-12-10):** Monster Stamina diamonds no longer disappear when spent on a token (see pitfall); member Hearts/Stamina pills grow to fit two-digit Hearts and 5+ diamonds (−/+ inside the pill); Take options list Champions only.
- **Pitfalls:** `migrateData` also runs on token deltas (partial data): never fill a missing field from another there (it set max Stamina to the lowered value); save such defaults once on the actors instead. A picture button with `data-edit="img"` is read by the form (its innerHTML as `img`): delete `img` in `_processFormData`. DocumentSheetV2 disables every form control for non-owners (`_toggleDisabled`): the party sheet overrides it and sets its own disabled states. Don't delete a dragged item on the client after asking the GM to copy it (the GM may read it too late): the GM copies then deletes.

### 11.15 Release 0.2.0 (2026-12-10)
- **Test fight in `tws-dev`** (GM + Player2 at once): Test Champion, Test NPC, two Monsters (one Threat 2). Initiative for all (Threat 2 = two entries each), Act / random action / chosen special (blocked without Stamina), Monster cards with Dodge (reaction spent) and Parry ("no reaction left" pop-up), Take damage with Armor on the Champion (player, via the GM) and the NPC, NPC weapon attack + Deal damage, Champion attack + Deal damage (0 after Armor), rotation started from a card and shared by the two entries, reaction back at the Champion's turn. No console errors.
- **Fixed:** with two GM windows open (both are "the active GM") each added the extra Threat entries, doubling them. The extra entries now get fixed ids made from the first entry's id; the second window's copy is refused. (A GM window still running older code can still add one duplicate until it is reloaded.)
- **Not covered (phase 0.3):** a Champion or NPC at 0 Hearts gets no K.O./Wound status yet.
- **Pre-release checks:** every actor and item sheet opens (GM, EN + IT; Player2, IT); no English left in IT except book terms (Stamina) and user content; no console errors.
- **Release:** `system.json` 0.2.0, GitHub release `0.2.0` with `system.json` + `system.zip` (system.json, fonts, lang, module, styles, templates). Build the zip with Windows `tar.exe -a -cf` (forward slashes); PowerShell 5.1 `Compress-Archive` writes backslash paths, which break installs on Linux hosts.

### 11.16 Batch H: Short Rest and Rest (user, 2026-12-10)
Approved mock-up `mockups/rest.html/.css` v2 (artifact https://claude.ai/artifact/EVx7Jn6mEEX8WQkPy243tz). User: "Approve, build it".

| # | Decision |
|---|---|
| 1 | **Short Rest** (Champion and NPC sheets): pop-up with the book's four choices (1D12 Hearts + 2 Stamina, 2D12 Hearts, 4 Stamina, remove 1 status) plus **Forage instead** (uses up the Short Rest, posts a card; foraging itself comes later). K.O.: only "remove a status" is open and it removes K.O. **Recharge a spell** lists expended spells (Champions). Item uses "per Short Rest" refill. |
| 2 | **Used:** `system.rest.shortUsed` (Champion, NPC) set by a Short Rest, cleared by a Rest; the Champion button shows a **Used** pill on its bottom edge; clicking again asks first. |
| 3 | **Rest:** all Hearts and Stamina, all spells, item uses per Rest / Short Rest / day, effects lasting "until time passes" end (flag `untilTime`, now set when such an effect is applied), 1 status removed (K.O. forced). Not limited to once a day (no in-game day). |
| 4 | **On Short Rest** effect-line trigger on feats (Hearts / Stamina / Other): their amounts (dice allowed) add to every Short Rest except Forage; pop-up and card name the feat. |
| 5 | **Party sheet (GM):** Short Rest / Rest beside the title; a pop-up lists who chooses where; each Champion's active player (its character's user first) gets the pop-up through the system socket (new GM → user messages: `onUser` / `toUser`); Champions without a player online rest on the GM's screen, one after another. NPCs rest from their own sheet. Monsters don't rest. |
| 6 | **Cards:** chat `roll` message kind `rest`, drawn per viewer: dice for 1D12 / 2D12, Hearts / Stamina from → to (the feat's part apart), status removed, spells recharged, uses refilled, effects ended; "Nothing to recover" when nothing changed. |
| 7 | Champion sheet: Short Rest / Rest / Craft stay centred under the first row as in the original design (user, 2026-12-10; the wider 5-column row of mock-up v2 was dropped); their labels fit on one line with less letter spacing and padding. |

- **Minimized sheets (user, 2026-12-10):** every system window minimizes to a 260 px bar that shows its title (smaller type, "…" if too long), so minimized sheets can be told apart.
- **Also fixed (same day):** the Champion sheet now minimizes like other Foundry windows (our `max-height: none !important` no longer applies while `.minimizing` / `.minimized`; the side ribbons hide while minimizing).
- **Code:** `module/rest/rest-math.mjs` (pure, `test/rest.test.mjs`, 10 tests), `module/rest/rest.mjs` (pop-ups, changes, cards, party flow), `popup()` exported from `module/party/party.mjs`.
- **Verified in `tws-dev`:** Player2 (dark, EN + IT): Short Rest 1D12 (+2 from an On Short Rest feat, spell recharged, uses refilled, Used pill), again → confirm, remove Prone, K.O. forced and removed, Forage card, Rest (−1 → 33, Fear removed, spell, uses, "until time passes" effect ended, Used cleared). GM (EN): NPC Short Rest and Rest; Party Short Rest → Player2's pop-up on their screen, the playerless Champion's on the GM's. Feat item sheet offers "On Short Rest" with Hearts / Stamina / Other. Contrast ≥ 7.5 on pop-ups and cards in both themes. No console errors from the system.
- **Pitfalls:** a disabled Foundry radio draws its own ::before circle: cancel it in our pop-ups. `[hidden]` loses to a class with `display: flex`: pop-ups add `[hidden] { display: none !important }`. Italian status names have different genders: write "Status rimosso: {s}".

### 11.17 Batch I: Defeat (user, 2026-12-10; mock-up `mockups/defeat.html/.css` v3, artifact https://claude.ai/artifact/3z3aDpbkQLFAi7dbajnSMa; built 2026-12-14)
| # | Decision |
|---|---|
| 1 | Damage to 0 or below (Champion, NPC): Wound at once; the owner's player gets a **Defeat pop-up** and rolls Will from it (GM if no player online). Passed: hang on. Failed: **K.O. right away**. Below 0 by more than Will: K.O. at once, no roll. Each new damage while at 0 or below asks again. |
| 2 | **Hearts / Stamina boxes:** typing `-2` subtracts, `+2` adds, a plain number sets. Subtracting this way counts as damage. |
| 3 | **BOON save:** a pop-up only for the K.O. Champion's own player when that Champion has BOON; everyone else uses Save with BOON buttons on the card (GM: one per Champion with BOON; player: their own Champions). NPCs can't be saved. |
| 4 | **Saved with BOON (user, not in the mock-up):** K.O. removed and Hearts **become** the 1D12 roll (−4 and a 5 → 5 Hearts, not 1). Never lowers Hearts already above the roll. Wound stays. |
| 5 | **Turn start:** in combat, a Champion or NPC at 0 Hearts or below and not K.O. gets a card at the start of their turn to roll Will; failed → K.O. |
| 6 | **Fight lost:** every Champion in the combat K.O. (and the K.O. player's BOON pop-up answered) → card to everyone and the combat ends. |
| 7 | **NPCs (user, 2026-12-14, book p. 117):** at 0 Hearts an NPC goes K.O. at once with a short card; no Wound, no Will roll, no turn-start card. The GM removes K.O. if it flees or surrenders instead. (The mock-up showed NPCs like Champions; changed before building.) |
| 8 | The clover on your own failed defeat Will card (BOON → critical success) also takes the K.O. away. |

- **Also (user, 2026-12-14):** every pop-up (roll, BOON, reaction, expended spell, rests, party, Defeat) can be dragged by its ribbon (`module/apps/drag.mjs`, one document listener). A broken weapon's equipped box shows only the Broken chip (traits and ammunition hidden), so it no longer spills out of the box.
- **Homebrew setting (user, 2026-12-14):** System settings → "Short Rest gets you up from K.O. (Homebrew)" (world, off by default, `koShortRest`). When on, a K.O. Champion or NPC who removes K.O. with a Short Rest gets Hearts up to 1 (never lowers them; an On Short Rest feat still adds first). Off = the book: K.O. goes, Hearts stay where they are.
- **Code:** `module/defeat/defeat-math.mjs` (pure, `test/defeat.test.mjs`, 8 tests), `module/defeat/defeat.mjs` (hooks `preUpdateActor` / `updateActor` / `updateCombat`, pop-ups, GM relay `defeatSave` / `defeatCard` / `defeatLost`), card kind `defeat` and defeat lines on Will cards in `card.mjs`, `popup({ modal, cancel })`, `rollCheck({ extra, sub })`.
- **Who runs it:** one client per actor: its active player (their own character first), else the active GM. Hearts before the change travel in the update options (`twsHeartsFrom`); `{ twsNoDefeat: true }` skips the check (BOON save, restores).
- **Verified in `tws-dev` (2026-12-14):** GM (dark, EN): NPC typed -2 / +1 / 2, K.O. at 0 with card, also on an unlinked token; Champion with no player online: Defeat pop-up on the GM (no Cancel), pass, − button → roll again, fail → K.O. + own BOON pop-up, Not now, fight lost (the only Champion in the open combat) → card and combat deleted, Save from the card (−5 → 5). Player2 online: damage by the GM → pop-up on the player, fail, save from the pop-up (−3 → 3, die rolled by the GM), more than Will below 0 → K.O. at once, turn start card whispered to owner + GM, Roll Will from it → "Will rolled", clover on a failed defeat roll → critical and K.O. removed. Player2 light + IT: pop-ups and cards. Contrast ≥ 5.5 light, ≥ 7.5 dark. No console errors.

### 11.18 Batch J: Advancement (user, 2026-12-14; mock-up `mockups/advance.html/.css` v1, artifact https://claude.ai/artifact/1tkhYeXgxLCvZBGEArXo8x)
- **Rule (core p. 21):** one Advancement every 4 HOPE: a feat from your Way(s), or (once) follow a second Way and take a feat from it.
- **Built:** the **Advance!** tag on HOPE is a button for the owner and the GM. Pop-up: feats of your Way(s) from the world and every Item compendium (one per name, sorted, owned ones marked Taken); with one Way, "A feat from the Way of the …" or "Follow a new Way" (Way select, fills the Second Way); with two Ways, All / Way chips; drop a feat on it (any feat). It stays open on a click elsewhere so a feat can be dragged in (Escape / Cancel close it). **Take feat** copies the feat (flag `advancement`), counts the Advancement, posts an Advancement card.
- **Decisions:** feat items have a **Way** field (feat sheet, shown when the source is Way; the content converter fills it later). Dropping a feat on the sheet is a plain add. Deleting a feat taken this way gives the Advancement back (the Second Way stays). HOPE going down keeps the feats. A copy of such a feat made elsewhere loses the flag.
- **Code:** `module/advance/advance-math.mjs` (pure, tested), `module/advance/advance.mjs` (pop-up, take, hooks), card kind `advance` in `card.mjs`; `popup()` options `cls`, `wire`, `outside`.
- **Verified in `tws-dev`:** GM (EN dark): one Way, new Way (Song) → feat, Second Way, card, tag gone; two Ways chips and Taken; delete → Advancement back; dropped feat. Player2 (IT light): pop-up and card in Italian, take feat. Contrast ≥ 4.81. No console errors.

### 11.19 Release 0.3.0 (2026-12-14)
- **In it:** Short Rest and Rest, Defeat (Wound, Will, K.O., BOON save, turn-start Will, fight lost), typed −n / +n Hearts, draggable pop-ups, homebrew K.O. Short Rest setting, Advancement, minimized sheets show their name.
- **Pre-release checks** (on the seeded test world): all 79 actor and item sheets open as GM in EN and IT, plus a Party sheet; check, attack, spell and Monster Act cards post; Player2 in EN and IT: sheet sections, check card, Short Rest pop-up, chat cards. No console errors. No English left in IT outside the made-up item text. `npm test`: 70 pass.
- **Foraging** moved to "later" (needs the book's tables: after the content converter).
- **Release:** `system.json` 0.3.0, GitHub release `0.3.0` with `system.json` + `system.zip` (built with Windows `tar.exe`, forward slashes).

### 11.20 Phase 0.4 batch 1: import and feat automation (user, 2026-12-14; mock-up `mockups/import.html/.css` v1, artifact https://claude.ai/artifact/6fU7KV5d36asAgEBEcaQJy)
- **Approved plan:** content converted offline (node tool + private automation list), imported by a GM button into world compendiums, EN and IT; feats, spells, armor and gear automated now; imported actor items taken from the compendium by English key with the actor's own values; `st_*` → statuses; Party members, Zin, inventory rebuilt; importing again updates (matched by old id). **Not automated (user):** situational "Advantage when it fits": stays text, no roll pop-up ticks. Card buttons (rerolls, second attacks, free parries) = batch 2.
- **Engine (new effect line kinds):** `weaponDamage`, `critRange`, `critMult` (weapon filter: any, melee, ranged, finesse, small, heavy, one-handed melee, a chosen family), `rule` switches (cast in light / medium armor, no Wound, Heavy counts as one, no armor Disadvantage, can't be knocked Prone), `regen` (Hearts at turn start, GM), `ability` (+1 to a chosen ability), `learn` (n spells of a category). Line conditions (no medium/heavy armor, medium/heavy, clothing only), alternatives (`alt` group + `picked`). Weapons have a **Family**. Spells may have **no roll** (card + expended). Roller's own passive bonus lines (+1 Parry…) now apply. Edge target "Melee attacks".
- **Feat choice pop-up** (`module/feats/choice.mjs`): opens when a Champion/NPC gets a feat that needs a choice (ability chips, alternatives, weapon family, spells to learn); also a **Choose…** button on the feat sheet. Ability +1 is written to the score once and taken back when the feat is deleted. Imported legacy feats count as already chosen.
- **Converter details:** IT twins take the English structure and keep their own texts; ids are stable (same key → same id); gear splits into gear / consumable / ingredient (ingredient group from the folder); Monster feats get lines from plain-English patterns (67 of 189 EN), the rest stays text; boss "At N Hearts" feats stay text; roll tables → RollTables. Report: "N rules left as text".
- **Actor import:** Foundry export files (one or many), or arrays; Champions, NPCs, Monsters (feats from the compendium Monster when there, else text), Party last (members remapped to the new actors). Items come from the compendium in the **client's language**. Flags `twilight-sword.legacyId`, `.key`. Report card to the GM only.
- **Verified in `tws-dev`:** 18 compendiums / 798 documents in ~2 s, re-run replaces; a real Champion, NPC, Monster and Party imported, re-import updates (no copy); attack with a weapon-family feat (Claws) adds +2 on the card; Player2 (IT): no import buttons, alternatives choice pop-up, +3 max Hearts, back on delete. Contrast ≥ 4.81 light and dark. No console errors (only 404s for the old Sqyre picture paths, which don't exist locally). `npm test`: 80 pass.
- **Pitfalls:** pictures keep their Sqyre paths (fine on Sqyre, broken locally). Pop-ups that grow after opening must be re-fitted on screen. The export macro was dropped: Foundry's Export Data is enough.

### Phase 0.1 status (2026-11-30)
- **Built (commit `ac0a306` + mock-up):** `system.json` (0.1.0), CONFIG (`module/config.mjs`), 4 actor + 7 item models + ChatMessage `roll`, pure derived rules in `module/data/derive.mjs` (Hearts/Stamina max, slots, encumbrance, equipped count, Advancement, Adv/Dis sources), statuses as AE (`CONFIG.statusEffects`), item key flag, Champion linked / Monster unlinked tokens, EN + IT (`TYPES.*`, `TWS.*`, IT terms from the IT Core Rulebook). `npm test`: 11 tests (derived rules + i18n parity/leftovers).
- **Verified in `tws-dev`:** loads with zero console errors/warnings in EN and IT (GM). Created a Champion + items, Monster, NPC, Party, `roll` message: derived values correct. Player login and sheets not tested yet (no sheets exist).
- **Mock-up:** `mockups/champion-sheet.html`, published as private Artifact https://claude.ai/artifact/CYnja2dhvB9KycA7SHDKdY (db stores `mockup/layout`, `mockup/colors`, `notes/*`; Claude reads them with ArtifactData). **Waiting for approval.**
  - v4 (current): two looks on one layout — **HUD** (ornate: filigree corners, double gold frame, gem studs, banner heads, parchment texture, twilight band) and **Wood & parchment** (UI module: wood frame, brass corners, cloth ribbons). Colours stored per look per theme (`mockup/colors` version 3).
  - Applied the user's 12 notes: small icon-only ribbons with hover names; compact equipped cards; Initiative + Unarmed + Short Rest + Rest buttons above Equipped; every piece of a section is its own movable block (blocks with a `tab` show only on that ribbon; moving the section frame carries them); inventory lists weapons and armor even when equipped; weapons show range; optional Durability rule (world setting, D12 test: roll > durability breaks, else −1; p. 72–73); feats marked Active/Passive; spells and feats have a hover description and an expand arrow.
  - IT terms checked in the IT Core Rulebook: Unarmed = "A mani nude", Durability = "Durabilità".
  - v4.1: added Dodge (Schiva, AGL), Parry (Para, STR) and Craft buttons (as in the legacy sheet). Craft = cooking and brewing (book: "Cucinare e distillare"); IT button label "Cucinare" (to confirm). Melee/shield rows hide the "close" range (in IT it repeated "Mischia").
  - v4.2: Inventory is a **single column** (user's note): the four lists (Weapons & Armor, Gear, Consumables, Ingredients & Components) are one scrolling block `inv-list`, each list with its own heading; Slots and Zin stay separate blocks. The lists can't be moved one by one any more (they don't fit stacked in the section frame).
  - v4.3 (user's notes, 2026-12-03): **clicking an item's icon uses it** (attack / cast / use); no separate attack buttons anywhere. In Favourites the whole row uses the item. Every row (weapons, armor, gear, consumables, ingredients, spells, feats) has **Edit** and **Delete** buttons and an expand arrow for its description. Favourites show uses left per Rest (pips) and a spell's ready/expended pip. Initiative button says just "Initiative" (always D12). Temporary Hearts shown as a "+2 temp" badge on the Hearts field. Portrait medallion drawn 1.4× its block and slides under nearby parts; text near it has a parchment halo to stay legible.
  - v4.4 (user's notes, 2026-12-03): **dark theme inverts the surfaces** in both looks: enamel/wood bars, buttons, heads and ribbons become light with dark text; the gold "day" heads and Initiative button become dark with gold text (CSS vars `--on-surf`, `--surf-ts`, `--day`, `--day-ink`). Colour doc bumped to version 4 (saved dark colours from v3 are dropped, light kept). Collapsed Favourites hide the use pips so icons line up. Combat buttons default to the user's centred layout (Initiative, Unarmed, Dodge, Parry / Short Rest, Rest, Craft). Bigger portrait (scale 1.75), medallion cropped on the left. **Rule: don't move or restyle anything the user didn't ask for.**
  - v4.5 (user's last notes, 2026-12-03): portrait picture centred on its block, scale 1.83 (tried 1.925, too big), origin 50% 50%. HUD dark is **blue and gold**: gold surfaces with navy text, navy gold-text heads (Wood dark stays light wood). In Wood the medallion is clipped at the brass page border (no gold rule at the block edge there, so a cut looked broken). At 1.83 the ring clears the Kin label. **Mock-up APPROVED by the user (2026-12-03)**: it is the spec for the Champion sheet.
  - Publishing pitfall: the artifact tools changed; the page file has no `<!doctype>`, so before `publish_files` wrap it in the skeleton the live page uses (doctype, head with charset/viewport/reset, `<body>`).
  - Small changes: publish with `edit_version` (server-side text edits from `git diff -U0`), no need to resend the whole page.
- **Local dev notes:** Foundry local build is **14.371** (newer than Sqyre's 14.369/14.370; `verified` = 14.371). Claude starts it via `.claude/launch.json` (git-ignored); the preview may land on port 30001 if 30000 is busy. `tws-dev` users: Gamemaster, Player2 (no passwords, local only). A world made by hand (world.json only) has no users: always create worlds from the setup screen.
- **Pitfall:** a stale `Config/options.json.lock` after stopping Foundry blocks a restart for ~10 s.
- **Rolls built (2026-12-04, commits `ef5bcc7`, `0773c91`):** checks, Dodge/Parry, weapon attacks (Accurate, Elemental 1D4, damage bonus, crit ×2), Unarmed (1D2 / 1D4 at STR 8+), spells (no cast under Silence or in armour other than clothing; first cast expends unless crit; expended costs 1 Stamina, refunded on a crit), feat/gear cards, Initiative card + `TwsCombat` (lowest first, Champions win ties), Durability test. Status Disadvantages (Confusion KNO/STE, Wound STR/AGL, Fear WIL/CHA, Blind PER + attacks + Dodge, Prone attacks + Parry), (Favor/Invisible/Aim built-ins removed later, see §11.3). `npm test`: 21 pass.
- **Verified in `tws-dev`:** as Player2 (EN): every roll type, pop-up, Stamina spend, spell rules, durability, no console errors. As GM: combat via tracker "roll all" orders correctly (a real 5–5 tie put the Champion first), cards in IT with zero English leftovers, pop-up + cards in HUD/Wood × light/dark, contrast measured in the browser on 72 texts per combo plus pressed states: min 4.76:1. No console errors.
- **Known gaps (later phases):** durability 0 shows as broken; no Versatile two-hand toggle; a fumble doesn't trigger the durability test by itself.
- **Fonts (2026-12-04, user OK):** Alegreya (variable, roman + italic) and Alegreya SC Regular/Bold from the official google/fonts repo, SIL OFL 1.1 (no Reserved Font Name), in `fonts/` with `fonts/OFL.txt`; registered as `TWS Alegreya` / `TWS Alegreya SC` in `styles/tws.css`. ~1.6 MB, part of the release zip. Die digits measured: same top/bottom for 1–12, centred within 0.6 units horizontally; vertical position unchanged from the approved mock-up.
- **Pitfalls learned:** `Combat#_sortCombatants` is called unbound (no `this`); a frameless ApplicationV2 gets no theme class (use body.theme-*); the chat log has its own `.themed.theme-*` (interface theme) so cards follow that; palette vars live on `.tws-skin` (sheet, pop-up, cards), window chrome on `.tws-app`; use `font-variant-numeric: lining-nums` or digits sit at different heights; Foundry buttons fade colours, and a background tab pauses the fade, so disable transitions before measuring contrast.

### 11.21 Phase 0.4 batch 2: feat buttons on cards (user, 2026-12-14; mock-up `mockups/card-buttons.html/.css` v2, artifact https://claude.ai/artifact/2pvW5RLEFTVghF1BrgJjmL)
- **Rule (user):** fewer pop-ups. What can be done on the chat card is done on the card. Situational Advantage is not automated.
- **Effect line kind `cardBtn`** (fields `act`, `amount` = Stamina cost, `weapon`, `opts`, `need`). Acts: `secondAttack` (opts same / small / shield; `need: "hit"` = only after a hit), `counter`, `reroll` (opts check / spell), `double`, `avoid`, `freeParry`, `freeDodge`. Uses per `round` (new) come back at the owner's turn start, with the reaction, and at any Rest. New weapon filter `shield`, new rule `spellOnes` (spell damage dice reroll 1s: `1d8` → `1d8r1`; the card shows the plain formula).
- **Feats row** (`module/feats/card-buttons.mjs`): on attack, check and spell cards, owner and GM only, drawn per viewer. One button per feat (or per weapon for second attacks and attacks back). Greyed with the reason: used this Round, used until a Rest, no Stamina. A clicked feat pays Stamina and a use, then shows "X used" on that card. Cards redraw when Stamina, uses or equipped weapons change.
  - Second attack: a new attack card at the same targets, "Second attack · X" on top. Never offered on a card that came from a feat (no chains). Off-hand "small" needs a melee small weapon.
  - Attack back: after a successful Dodge/Parry against a Monster, one button per usable weapon; targets the Monster.
  - Reroll: a failed check (a Dodge/Parry rerolls against the same Monster action, no reaction spent) or a failed spell (`recastSpell`: no new cost; a critical un-expends it).
  - Double damage: a spell hit with damage, before damage is dealt. The damage line reads "× 2 X".
  - **Differs from the mock-up:** "no damage" sits on the failed Parry card (the mock-up showed it there too), but the damage is taken on the Monster card, so the Monster card records "Name takes no damage · X" and its Take damage button goes away; the Parry card only shows "X used".
- **Without a reaction:** Monster cards show "Parry · X / Dodge · X — no reaction" under the defender's normal buttons every time (even with a reaction left). Paid like the row; `defend(..., {free: true})`. A `weapon: "shield"` line needs an equipped shield. Blue attacks hide the Dodge one, red the Parry one.
- Defense checks now carry `extra.vsMsg` (the Monster card) so rerolls and attacks back know the Monster.
- Private `automation.json` has the button lines; the feats keep their text where only part is automated.
- Tests: 82 pass. tws-dev: GM and Player2, EN and IT, all buttons clicked; contrast min 4.85 light, 6.37 dark; no new console errors.

### 11.22 Fewer pop-ups (user, 2026-12-14; mock-up `mockups/fewer-popups.html/.css` v2, artifact https://claude.ai/artifact/3qRTxgutJhRhTBf7itBEwP)
- **No reaction left:** the pop-up is gone (`apps/reaction-popup.mjs` deleted). The Monster card shows one red italic line above Dodge/Parry ("X has no reaction left"); the buttons still roll and count the reaction. The roll card notes "No reaction left: rolled anyway" (`extra.noRx`).
- **Defeat:** the Will pop-up is gone. Dropping to 0 or below posts a card (mode `dropAsk`, owners and GMs) with Roll Will, like the turn-start card; after the roll it says "Will rolled". The BOON pop-up after a K.O. is gone; the card's Save with BOON button stays.
- **Kept as pop-ups (user):** Short Rest, Rest, party rests, expended spell, Shift-click roll, BOON menu, Advancement, feat choice, Party take, Import.
- Pitfall: a player's tab must be reloaded to pick up new code; the decider for Defeat is the owning player when online.
- Tests: 82 pass. tws-dev: GM + Player2 (IT); contrast min 4.85 light, 6.37 dark; no console errors.

### 11.23 Foraging, cooking and brewing (user, 2026-12-14; mock-up `mockups/forage-craft.html/.css` v3, artifact https://claude.ai/artifact/WjNJwS7YK5MKzjZettyWca)
- **Code:** `module/craft/`: `craft-math.mjs` (pure rules, unit-tested), `tables.mjs` (finds tables and ingredients by `flags.twilight-sword.key`: world first, then the `tws-<lang>-*` packs), `forage.mjs`, `craft.mjs`, `consume.mjs` (Use on food and potions, eat raw).
- **Forage:** sheet button and Short Rest "Forage instead" (uses up the Short Rest only if the roll was made). The kind is the GM's call; Fish needs an item keyed `fishing rod`. Success rolls the table and the amount and adds the items (stacked); critical rolls it twice; fumble shows trouble. The "where" lines are book text: read at runtime from the imported table rows, never in git (a GM-editable override can come later in GM Tools). **No Monster Parts in Forage** (user): a separate after-fight tool later.
- **Craft (IT "Crea"):** Cook (CHA) / Brew (KNO). Main 1–5 units with a property choice when it has two; optional second main (same); up to 5 sides; Brew needs a base (1 unit, no dice). Failure removes half the dice (rounded up), smallest first; 0 dice: slop (cook) / nothing, components lost (brew). Critical +10. Fumble: slop / mishap (D12 table; Confusion, Fear, Silence applied). Two properties: each table is read at half the total (rounded up). Makes 1D4 portions; potion colour by property (two → purple). Ingredients are always used up.
- **Use:** effects come from the table rows' `fx` (converter `auto.tables`, private). New effect kinds `tempHearts`, `immune`; Remove status also takes any / any (not K.O.) / all / all (not K.O.), with a pop-up when several fit. One food or potion effect at a time (flag `food`): a new lasting one ends the old one ("Ends" row). Lasting lines become one Active Effect per duration (`add` on bonuses and abilities; new change types `twsBonus` (`n once` = next roll only), `twsDamage`, `twsResist`, `twsImmune`). Immune → 0 damage of that element. Raw fruit and vegetables: Eat, +1 Heart.
- **Not automated (user):** identifying potions, the kitchen, the meal needed for a Rest.
- No feat buttons and no BOON on Forage / Cook / Brew cards (the find or make is already done).
- Pitfall: an effect-line `status` outside the schema choices makes the whole item fail validation on create, silently. The field now allows the four any/all values.
- Tests: 93 pass. tws-dev: GM (EN) + Player2 (IT); every cook and brew outcome with forced dice; contrast min 4.81 pop-ups, 5.13 light / 5.93 dark cards; no console errors (only the test actor's missing avatar).

### 11.24 Monster parts after a fight (user, 2026-12-16; mock-up `mockups/monster-parts.html/.css` v6, artifact https://claude.ai/artifact/25R4URSXtsyz9ZpDqqXooH)
- **Code:** `module/parts/parts-math.mjs` (pure rules, unit-tested), `module/parts/parts.mjs` (card, claim, roles pop-up, roll on the GM). Card kind `parts`; the check card carries `extra.gather`.
- **When:** the active GM deletes a combat with defeated Monsters (combatant marked defeated, or 0 Hearts or less; one entry per token, so a Threat 2+ Monster counts once). NPCs never count. Monsters flagged `noParts` (body parts of a bigger Monster) give nothing.
- **Rules (core p. 165):** one Perception roll for the fight. Per kind: one roll on the Monster Parts table (Threat 1 D6, 2 D12, 3+ and Threat X (stored as 0) D20) and 1D4 + the number defeated of that kind. Critical: two table rolls per kind. Fumble: trouble. Same items merge into one line; a click shows the rolls. Items always go to the gatherer, never the Party.
- **Book (default, setting `partsMode`):** public card; players see only what and how many, the GM also sees Threat · die · amount and the loot. Gather parts: a player rolls for their own Champion (pick if several), the GM picks one. The claim goes to the GM over the socket: only the first counts; the button becomes "Gathered by X".
- **Homebrew:** GM-only card. The GM's button opens the roles pop-up for the GM and every active player owning a Champion of the fight; the GM holds the roles and rebroadcasts them. Sit out / Gather (one) / Help +1 (each +1, +3 at most) / Help find better (each: +1 to every table roll, capped at 20, and +1 part on the strongest kind). Accept and roll: the gatherer's owner or the GM. On a fumble, those who sat out are safe. The old module's per-Monster math was not adopted (user).
- **Portraits:** tiles 106 × 210, edge to edge, cover from the top, zoom 1.12, faded sides and bottom. Each is centred on the figure: densest opaque columns (≥ 75% of the max) of the picture, measured once per picture; a picture with no transparency or from another host stays centred; a missing picture shows the default figure.
- **GM loot (both ways):** `private/automation.json` → `monsters` (`loot`: `{pack, key, n?}` items or `{table}` chests; `noParts`) → converter → `flags.twilight-sword.loot/noParts` on the Monster. Prefilled (private): weapons humanoid Monsters wield, a few named items, chests from the feat texts, and the body parts of the bigger Monsters. Edit the file and re-import to change. Chips drag onto a Champion sheet (an item with `n`, e.g. arrows `1d8`, rolls its quantity on the drop); chest buttons draw the chest table.
- No feat buttons and no BOON on the gather card.
- Pitfalls: `Roll#evaluateSync` gives 0 for dice: roll async. An `ObjectField` update merges keys: a flag left in an old value stays unless written again (`pending: false`). Stored mod labels stay i18n keys so each viewer reads their language.
- Tests: 101 pass. tws-dev: GM (EN) + Player2 (IT); book (claim, two claims at once → one roll, critical, success), homebrew (roles synced both ways, +1 helper, better finds, fumble with one sitting out, pop-ups closed on both), loot drag and chest; contrast min 4.81 pop-ups, 4.85 light / 6.37 dark cards; no console errors (only the test actor's missing avatar).

### 11.25 Release 0.4.0 (2026-12-16)
- **In it:** content and actor import, feat automation and feat buttons on cards, fewer pop-ups, foraging / cooking / brewing with food and potion effects, Monster parts after a fight (book and homebrew), GM loot on the card.
- **Pre-release checks** (on the current tws-dev world, not reseeded: the seed would wipe the imported party): all 84 world actor and item sheets open as GM in EN and IT; Player2 in EN and IT: their 2 Champions and their items. No console errors from the system (only 404s for a test Champion's missing picture). No English left in IT (Stamina is the Italian term). `npm test`: 101 pass.
- **Release:** `system.json` 0.4.0, GitHub release `0.4.0` with `system.json` + `system.zip` (Windows `tar.exe -a`: system.json, fonts, lang, module, styles, templates).

### 11.26 Versatile weapons and Monster feats (user, 2026-12-16; mock-up `mockups/automation.html/.css` v2, artifact https://claude.ai/artifact/2w7krs5RGyZJ1F2YmQ8fyF)
- **Rule (user):** follow the book exactly. Monsters have 1 reaction and Parry/Dodge once per Round unless their card says otherwise; turn order changes only for Monsters whose card says so. Effects easy to automate get a GM card with an **Apply** button; the rest stay text.
- **Versatile:** "Two hands" switch on the equipped weapon card (`system.twoHands`): +1 damage, counts as two-handed for feats.
- **Parry/Dodge [N]** (line kind `mDefend`): GM button on a Champion's attack card that targets the Monster; costs its reaction (or 1 Stamina when the card says so); success cancels the damage; optional damage back. Options: once, any number, any number −1 per try, Stamina for more; +1 per named ally.
- **Fight set-up** when the combat starts (active GM): Threat X = number of Champions (`mThreatX`), Hearts per Champion (`mHearts`, base + N × Champions), fixed turn order (`mTurn`: first N turns, after every Champion, last, a Turn when damaged). Fixed entries show "—" and skip initiative. A GM "Fight set-up" card lists it.
- **Monster events** (`module/monster/events.mjs`): riders (`mRider`: least damage, status, only if they already have a status) applied with the damage and written on the card; Champions' rolls (`mSave`: when defeated / when attacked in melee / when applied) as a public card with a Roll button per player (status, second status, or damage on a failure); "when defeated" reminders (`mRemind`). A Monster is defeated at 0 Hearts or when marked defeated in the tracker.
- **Boss thresholds** (`module/monster/bosses.mjs`): a feat named "At N Hearts" posts a GM card when the Hearts cross N, with Apply when its lines do something: feat lines `when: "applied"` (after) / `"until"`, plus `mThreat`, `mLose`, moment Armor, statuses on Champions (targeted ones, else all in the fight), Champions' rolls. Lines with `need: "crit"` end on a Champion's critical hit (the feat is then lost). Monster attacks add their `weaponDamage` self lines.
- **Body parts:** flag `partOf` (main Monster key). Main defeated → its parts are defeated. Part defeated → the main's feats with `mPart` naming it apply at once (GM card). "Until it happens" Armor is added when the fight starts.
- **After the fight** section (Monster sheet, edit mode): loot chips (drop an item or a chest table; system items by key and pack, others by uuid), "Gives no Monster parts", "Body part of".
- **Content:** the converter reads the English card text for these lines; private `automation.json` `monsters[key].feats[feat name]` overrides lines the text can't give, `monsters[key].partOf` links body parts.
- **Pitfalls:** card text baked at post time stays in the poster's language: store keys + data (`{k, d}` in `sub`, status keys in lines). The status field has no "no end" blank: use `dur: "instant"` for statuses that last until removed. A page loaded before a schema change logs validation errors until reloaded.
- **Not automated (reminders only):** card swaps (phases), forced moves, initiative re-rolls, effects "within Far/Near" by distance (the GM targets).
- **Tests:** `npm test` 110 pass; live: riders, rolls (pass and fail, GM in IT and Player2 in EN), body parts both ways, thresholds with Apply and the crit end, After the fight drop; contrast min 4.82 light / 6.37 dark.


### 11.27 Journey: travel, weather, camp, countdowns (user, 2026-12-16; mock-up `mockups/journey.html/.css` v2, artifact https://claude.ai/artifact/3qicpxJgGMFuwKZB4ZkyEw)
- **Where (user):** everything is stored on the **Party** (`system.journey`: leader, guide, table, die, day, roll, left, weather {type, level, noHit, thunder}, countdowns). Switching party in the panel shows where that party was left. Foundry knows no "scene" or "session": the GM's buttons say when.
- **Party sheet, Journey tab (players):** Leader / Guide selects (a player puts or takes out only their own characters; one character, one role), Day line with Days left (read-only), weather as text with the rule hint, buttons Travel roll / Camp / Inn. Players' changes go through the active GM (`jyRole`, `jyTravel`, `jyCamp`, `jyInn`, `jyCampSet`).
- **GM Journey panel** (`module/journey/journey-panel.mjs`): frameless ApplicationV2 docked left of the sidebar (it follows the sidebar's size with a ResizeObserver and docks in `_updatePosition`), toolbar tool "Journey" in the token controls and key J (GM only), "−" collapses to a 40 px weather icon. Weather type and level; in STORM, chips for who lightning can hit (`noHit`) and the thunder die; in HOT/COLD, each Champion's felt level. Travel table (core, imported region tables, world RollTables) and die D12–D4; Day and Days left ±; countdowns (name, D20/D12, Worked on, ×) and Roll at end of session. Client settings `journeyPanel` (open/mini/hidden), `journeyParty`.
- **Travel roll:** the Leader's 1D(die) on the chosen table; 2 rolls a day, 1 with a Guide (warns when done). The card keeps the row in both languages and has Short Rest (GM: whole party; player: their Champion). Inn and End camp start the next day (Days left −1) and send each Champion's Rest to their player.
- **Camp card:** Safety / Shelter / Food (GM toggles; Shelter starts off in extreme weather) → Rest / Short Rest / no rest. Each player picks their Champion's action: Cook and brew and Forage open the existing windows, Arrows adds 1D8 to the Champion's arrows (or a new stack), Scout rolls Perception, others are recorded. GM: Monsters attack (whoever is on Watch rolls Perception with Advantage), End camp.
- **Weather (core p. 128–129):** HOT: no Stamina spend (rolls, feat buttons, and a pre-update clamp); HOT 2: Burn at the start of a Champion's Turn; COLD 1: Freeze; COLD 2: already frozen → −1 Heart and no Hearts back while frozen. Endure lowers the level: worn armor, food/potion effects (`endure` flag on lasting effects), kin feats; pengu endure COLD 1, toluna HOT 1. STORM 2–4: 1–3 thunder rolls each Round (combat round change), D20 shrinking to a 1; a strike picks a random allowed Champion in the fight (GM can change it) → Apply: 1D20 Thunder damage + Stun 1D6 Rounds; nobody allowed → strikes Near.
- **Countdowns (p. 109):** Worked on shrinks the die before the roll; ≤ 3 done (removed), else the die gets smaller; one GM card for all.
- **Region tables:** private `private/extract-travel-tables.py` → `private/travel-tables.json` (7 regions, EN + IT); `tools/convert-content.mjs` adds them to the tables packs (key `Travel Events — <Region>`).
- **Not automated (reminders only):** extra travel days from weather or mounts (Days left ± by the GM), STORM 1 penalties, Scout's results.
- **Fix:** Foundry 14.371 handles a `tab` action itself: the Party sheet tabs now use `ptTab` (the Journal tab was broken too).
- **Tests:** `npm test` 120 pass; live in tws-dev: GM (EN dark, IT light) and Player2 (IT light): roles, one roll a day with a Guide, travel rows EN/IT and region tables, camp actions and permissions, Monsters attack, End camp, Inn, thunder with excluded Champion and target change, COLD/HOT turn starts, Hearts and Stamina blocks, countdowns, panel docking and collapse. Contrast min 4.85 (panel and cards); Party tab text uses the sheet's ink colors (the checker can't read the parchment image).

### 11.28 Journey v3 (user, 2026-12-16; mock-up `mockups/journey.html` v3, same artifact)
- **Apply one Round** (GM panel, under the weather): for groups that count Rounds outside combat. Does what the start of a combat Round does, for every Champion in the party: STORM 2–4 thunder rolls (allowed by the lightning chips; same card), HOT 2 Burn, COLD Freeze or −1 Heart if already frozen. One notice card listing each Champion (Burn, Freeze, −1 Heart, already frozen, no Stamina, endures it). Nothing to apply (no weather, HOT 1, STORM 1) → a short notification.
- **Camp phases** (`j.phase`): choose → acts → night → fight → ended. While choosing, each player's chosen action stays lit; another switches it, the lit one again clears it (`jyCampPick`). **End camp** (GM or any player in the party, `jyCampEnd`) locks the choices and runs Cook and brew, Forage, Arrows, Scout on each Champion's player's screen (`jyDoAct` → `jyCampDone`; no player online → the GM's screen). Cast, Watch, Work are only written.
- **Night at the camp** (GM pop-up, modal) once every action is done; the card also has a GM "Night at the camp" button if a player never finishes. Quiet night → the rest from the requirements, next day. Monsters attack → Watch rolls Perception with Advantage, Safety switched off, the card waits; after the fight the GM sets the requirements and presses **Rest after the fight**.
- **Differs from the mock-up:** the pop-up's Monsters attack button shows the moon icon (the shared pop-up uses one icon for the ribbon and the main button).
- **Tests:** `npm test` 120 pass; live: Apply one Round for COLD 2 (twice), STORM 3, HOT 1; camp as GM only (attack → fight → Rest after the fight) and with Player2 (switch, clear, End camp from the player, Scout rolled on Player2's screen, Quiet night → Rest, Bella's Rest sent to Player2). Contrast min 4.85 (EN dark, IT light); no console errors.

### 11.29 Journey v4, panel settings (user, 2026-12-17; mock-up `mockups/journey.html` v4, same artifact)
- **Journey automation** (world, `journeyOn`, reloads): off → no GM panel, no toolbar button, J key does nothing, `weatherOf` returns no weather (no thunder, Burn, Freeze, HOT/COLD blocks, no shelter requirement at camp). The Party sheet Journey tab stays without its weather line; Travel roll uses the core table with a D12.
- **Journey panel** (client, GM only, `journeyMode`): Docked (`JourneyPanel`, frameless) or Floating (`JourneyWindow`, a framed subclass: drag, resize, minimize from the title bar; no "−" collapse). Floating position and size saved in the client setting `journeyFloat`. Changing mode closes one and opens the other.
- **Journey panel corner** (client, GM only, `journeyCorner`): tr (beside the sidebar), tl (right of the scene controls), bl (above the players list), br (beside the sidebar, above the hotbar). ResizeObservers on the sidebar, scene controls, players list, hotbar and the panel itself keep it docked; the collapsed icon uses the same corner.
- **Shift** (client, GM only, `journeyOffsetX` / `journeyOffsetY`, sliders −100…800 px): moves the docked panel away from its corner (negative: closer), clamped to the screen.
- **Pitfall:** don't replace `options.classes` on a framed ApplicationV2 subclass: Foundry's `application` class is added there; filter instead. A framed window's title needs `color: var(--on-surf)` on `tws-look-hud` (Foundry's title colour is light on the gold header).
- **Tests:** `npm test` 120 pass; live: four corners clear of Foundry's parts (1400 × 860), floating drag/resize kept after reload, minimize, J hide/show, back to docked; automation off (no panel or tool, no weather, Party tab without weather, Travel D12 core table with the die set to D6); settings in Italian. Contrast 5.17 (dark and light; the parchment is drawn by `::before`, measured with its base colour under the content).

### 11.30 Content independence: Rule tables, Row effects, new fields (user, 2026-12-17; mock-up `mockups/rule-tables.html` v1.1, artifact https://claude.ai/artifact/C3c6csZ1m7DzU3eearZdZJ) — approved, built (steps 1–4)
Audit and blank-world test: `docs/content-audit.md`. Rules for builders: §12.
| # | Decision |
|---|---|
| 1 | **One implementation.** The system becomes fully general; the converter and importer write exactly the data the sheets and windows write. No name, key or `tws-*` pack lookups stay in the automation code. `tws-dev` is re-imported after the converter changes. |
| 2 | **Rule tables** (world setting menu, GM): one slot per rules table: travel, region tables (list, also the Journey panel's travel list), fruit & vegetables, meat, eggs, fish, mushrooms, critters, healthy, invigorating, spicy, refreshing, brewing mishaps, Monster parts. Any world or compendium table, picked or dropped. Status: rows count / none (red) / other die (amber, **warning only**, never blocks). The import fills the slots. |
| 3 | **One table per slot for the whole world**: card text is in that table's language. The import fills the slots in the **GM's language** (the per-viewer EN/IT travel text goes). |
| 4 | **Create blank tables**: one per empty slot, folder "Rule tables", the slot's die, **one empty row per number** (D100: 10 rows of 10). No book ranges in the code; the import brings the real ones. |
| 5 | **Meat and Eggs** get a slot each (a row links one item); the converter splits the book's table. |
| 6 | **Items a row gives** (foraging, Monster parts) = Foundry's own linked table rows (Document results). Their effects live on the item's own sheet. Row flag `items` goes. |
| 7 | **Row effects** window (table title bar button, GM), **only on the tables set in the four property slots and Brewing mishaps**: the rows that make something new. Same effect-line editor, "When used". Property rows' lines are copied into the dish/potion made; mishap lines apply to the brewer at once. Stored in the row's `flags.twilight-sword.fx` (the converter writes the same). Items that exist keep their effects on their own sheet. |
| 8 | **New fields:** Fishing rod tick (gear); At N Hearts (feats on a Monster; empty = no threshold); Ends on a critical hit (tick on "After / until it happens" lines); Choose one of (A/B/C group on feat lines). "After / until it happens" offered on every feat. Name/key matching for these is removed. |
| 9 | Card line for an empty slot: "No table set: see Rule tables" (replaces "Import the content…"). Monster loot from the converter becomes uuids; camp Arrows use the ammunition item, no name regex. |
| 10 | Build order: breaks first (Rule tables, linked rows, Row effects, travel), then the fields, then converter/importer, re-import `tws-dev`, delete old paths, test in `tws-blank` and `tws-dev`. |
| 11 | **Mock-up v2 approved (2026-12-17): extra tables.** Rule tables: "Add a foraging table" (name, icon from 10, ability from all 8, amount, needs a fishing rod, table) = one more Forage choice; "Add a property" (name, tag colour from 8 presets readable with white text, potion red/green/yellow/blue/purple, default purple, table) = one more chip on ingredient/component sheets and in Cook/Brew, same rules as the built-in four. Built-in kinds and properties always stay; Delete removes the extra, not its table. New mishaps = rows in the mishap table. |
| 12 | **Tables of any size:** foraging and mishaps roll the table's own formula (warning "D9, not D20" only). Cooking/brewing, travel, Monster parts roll what the rules say; their warning is "Stops at N, not M" (higher totals take the last row). Rows that skip numbers: "Gap: a–b". |

**Step 1 built (2026-12-17, not released):** Rule tables setting `ruleTables` (world, uuids) + menu window `RuleTablesApp` (`module/tables/`), pick from world tables or drop any table (world or compendium), Create blank tables (folder "Rule tables"; one-row-per-number / D100 in tens), status ok / none / other die. Foraging (6 slots), property tables, mishaps, Monster parts and travel read the slots; items come from linked (Document) rows; items stack by type + name; the Journey panel lists the travel slot + region tables, `journey.table` holds a region uuid ("" = travel slot); travel cards store one name/text (GM's table). Card line for an empty slot: "No table set: see Rule tables". API: `tws.ruleTables.{get,set,table,createBlank}`. **Step 1b built (2026-12-17):** extras in the setting (`forageExtra`, `propExtra`; ids `x<random>`, never a slot id), `ExtraEditor` window (pencil / Add), Delete removes only the extra. Ingredient `system.properties` is now a free string set (built-in ids or extra ids; unknown ids are ignored by cooking). Helpers `properties()`, `propertyName()`, `propertyTag()`, `extraPotions()`, `forageExtras()` in `module/tables/rule-tables.mjs`. Statuses: none / gap / other die (table-rolled slots) / stops at (rule-number slots) / ok. Travel now uses the last-row rule too; the mishap card shows the table's die. Create blank tables also fills extras with no table (forage D20, property D100). **Step 2 built (2026-12-17):** Row effects window (`module/tables/row-effects.mjs`, `RowEffectsApp`). A wand button sits on the title bar of a table set in a property slot, an extra property or the mishap slot (GM only; it appears or goes away as slots change). Each row lists its lines with the item effect editor (who/of/within hidden: a dish or potion works on whoever uses it, a mishap on the brewer). Lines are saved in the row as `flags.twilight-sword.fx`, which cooking and mishaps already read. The Rule tables window keeps its scroll position when it redraws. **Step 3 built (2026-12-17):** gear `system.rod` (Fishing rod tick); feat `system.atHearts` (At N Hearts, shown on a Monster, with Source = Other, or when set; empty = no threshold; `atHeartsOf()` in events-math); "Ends on a critical hit" tick on After/until lines (form field `crit` → `need: "crit"`); "Choose one of" group (—, A–D) on every feat line → `alt`; "After / until it happens" offered on every feat. The old English-name matches (`fishing rod`, "At N Hearts" in the name) still work as fallbacks and go in step 4. Pitfall: the System theme setting needs a reload, so measure contrast after a reload. **Effects ribbon on Monster and NPC sheets built (2026-12-17, approved mock-up `mockups/actor-effects.html` v2):** both sheets get the Champion's side ribbons: the sheet, then Effects. On Effects the top of the sheet stays and the rest is the list (count, New effect, then Temporary / Lasting / From items / Effect lines, same buttons as the Champion). **Statuses stay on the main page** (user, 2026-12-17): a Statuses row (chips, click removes; + Add status) under the top of both sheets (`statusRowHTML`); the Effects tab lists everything else, statuses excluded (`effectsView(actor, { statuses: false })`). Other temporary effects are no longer chips on the NPC page: they are in the Effects tab. The Champion sheet is unchanged. Shared code `module/sheets/effects-tab.mjs` (`effectsView`, `effectsTabHTML`, ribbons, `FX_ACTIONS`); the Champion's Effects section uses `effectsView` too. The sheet keeps the last ribbon until reload. Durations: "1 round left" (singular); outside a fight the effect's own length (was "Infinity rounds left" / "None"). **Step 4 built (2026-12-17):** the converter (`tools/convert-content.mjs`) writes the sheets' data: foraging and Monster parts rows are linked (Document) results to the converted ingredients (name before ":", the rest as the row description); "Meat & Eggs" becomes two tables, Meat and Eggs; cooking / brewing / mishap rows carry Row effects; gear "fishing rod" gets `system.rod`; boss feats "At N …" get `system.atHearts` (0 allowed: the field's min is 0, empty = no threshold); Monster loot is `[{ uuid, n? }]`; `partOf` and body-part lines (`mPart`) use the Monster names in each language; the file carries `ruleTables` per language. The import fills the Rule tables setting in the GM's language (a slot set to another table is kept; the GM's own region tables stay after the imported ones). Importing old actors copies a Monster's loot / noParts / partOf from the compendium. Removed: `findTable`, `itemRef`, `ROD_KEY`, `thresholdOf`, the arrow regex (arrows from camp go to the ammunition a weapon uses, else the only ammunition, else a new stack), and every read of `flags.twilight-sword.key` outside the import (pairing, part groups, body parts use names). `tws-dev` re-imported (all old actors deleted; Glaciator, Qīngwā, Usil, Gruppo Lunedì re-imported from `private/` exports). Pitfall: two windows logged in as the same GM both run GM hooks that test `userId === game.user.id`, so boss / parts cards post twice.

## 12. Rules for future builders (content independence, 2026-12-17)
Audit: `docs/content-audit.md`. Every feature must work for a GM who never ran the import.
1. **Read only what a sheet or setting can write.** No automation may depend on a flag, field or row data that only the importer/converter writes. If the importer needs a new field, add it to a sheet (or the Row effects / Rule tables windows) in the same batch.
2. **Never find content by name or language.** Tables come from the Rule tables setting; items from Document table results or uuids; behaviour from fields (a tick, a number), never from the item's name. **No fallbacks:** our imported content is converted to the same data (user, 2026-12-17: one implementation only).
3. **Never limit lookups to the `tws-<lang>-*` packs.** Search the world, then every visible compendium of the right type.
4. **Builders write the import's shape.** A Monster creator, Champion wizard or any generator makes the same documents the importer makes: same types and `system` paths, effect lines in `system.fx`, Monster flags `loot` (uuids), `noParts`, `partOf`. Uuids, not keys: `flags.twilight-sword.key` is import bookkeeping only, no automation reads it.
5. **No content → say so.** A missing table or item gives a short "no table" / "not found" line on the card, never an empty row or a silent skip.
6. **Defaults are rules, never book text.** A blank table may carry the die and ranges; its rows stay empty for the GM.
