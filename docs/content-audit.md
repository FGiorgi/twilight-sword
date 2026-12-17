# Content-independence audit (release 0.6.0, 2026-12-17)

**Question:** does every automation work for a GM who never ran the import (no `tws-<lang>-*` packs, no `private/` files), with items, actors and tables made by hand in Foundry?

**Method:** code read of `module/` (everything except `module/import/`, checked separately), `tools/convert-content.mjs` and the item/actor sheets, then a live test in the blank world `tws-blank` (§5).

**Verdicts:** ✅ works · 🟡 works, but only if the GM knows a hidden convention (an exact name, a naming pattern) · 🟠 degrades (runs, but part of it does nothing) · 🔴 breaks (the feature does nothing useful without the import).

## 1. Summary

| Area | Verdict | Why |
|---|---|---|
| Rolls, attacks, spells, Dodge/Parry, BOON, durability, ammo | ✅ | Only sheet fields and the system's own lists. |
| Effect lines on items, spells, feats (passive, moment, card buttons, rules, weapon damage, crit) | ✅ / 🟡 | All kinds are in the editor. Two fields only the importer can write: **alternative group** (`alt`) and **ends on a critical hit** (`need: "crit"`). |
| Feat choice pop-up, Advancement | ✅ | Feat sheet has Source and Way. Advancement reads every visible Item compendium plus the world. |
| Monster sheet, actions, rotation, Threat N, reactions, Apply effects | ✅ | Inline rows and their effect editor. Rotation groups by name (any name works). |
| Monster feats: Parry/Dodge [N], fight set-up, riders, Champions' rolls, reminders, body parts | ✅ | `mDefend`, `mThreatX`, `mHearts`, `mTurn`, `mRider`, `mSave`, `mRemind`, `mPart`, `mThreat`, `mLose` are all in the editor. "Body part of" / "No Monster parts" / loot in the Monster sheet's After the fight section. |
| Boss thresholds | 🟡 | Triggered only when the **feat's name** starts with "At N" / "A N" (`events-math.thresholdOf`). Nothing on the sheet says so; other languages never match. |
| "After / until it happens" lines | 🟡 | Offered only when the feat is already on a Monster (or already has such a line). A feat made in the sidebar must be dropped first. |
| Statuses, Rest, Short Rest, Defeat, Party sheet, Zin, rests from the Party | ✅ | No content involved. |
| Food and potions bought or made by hand (Use, Eat raw, lasting effects, endure) | ✅ | Effect lines on the consumable/ingredient sheet. |
| **Foraging** | 🔴 | Table found only by its exact English name; the found ingredient comes from a row flag only the importer writes, and only from the imported packs. |
| **Cooking / brewing** | 🔴 | Same name lookup; the dish's effects come from a row flag (`fx`) only the importer writes. A hand-made table gives a dish with the row text and **no effects**. |
| **Brewing mishaps** | 🔴 | Same: no `fx` on hand-made rows = nothing applied. |
| **Monster parts after a fight** | 🔴 | Table "Monster Parts" by exact name; found items only from the imported packs. Without them the card lists names and adds nothing. |
| GM loot on the parts card | ✅ | Sheet drops store a uuid (any world/compendium item or table). Importer refs `{pack, key}` only resolve in the imported packs (fine: only the importer writes them). |
| Journey: weather, Apply one Round, camp, Inn, countdowns, roles | ✅ | No content involved. |
| **Journey: travel roll** | 🟠 | The panel lists every world table ✅, but the default is "Travel Events" by exact name: with no such table the card has an empty row and no hint. With Journey automation **off**, the roll always uses "Travel Events" and ignores the GM's table. |
| Journey: Arrows camp action | 🟡 | Finds the arrows stack by `/arrow|frecc/` in the name; else adds a new "Arrows" stack. "Bolts" or a third language gets a second stack. |
| Forage: Fish | 🟡 | Needs gear whose key or name is exactly `fishing rod` (English). An Italian or homebrew rod never counts. |
| Forage "where" hints | 🟠 | Read from the table description (text before ":"). A hand-made table without that shows no hint (harmless). |
| Remove status "all" amount | 🟡 | Amount "max", "all" or "tutt…" (text match, EN/IT). Works, but undocumented. |
| Import, actor import | n/a | Import-only by design. |

## 2. Detail per automation

Columns: **reads** · **source today** · **GM by hand?** · **name / language / pack reliance** · **with no content**.

### 2.1 Rolls and items
- **Checks, attacks, spells, Dodge/Parry, initiative, BOON, durability, ammunition, Versatile.** Reads abilities, statuses, Active Effects (`twsAdvantage`/`twsDisadvantage`/`twsBonus`/…), item fields (`category`, `traits`, `family`, `damage`, `durability`, `ammo`, `twoHands`). · Sheets. · Yes, all on the sheets. · Weapon **families** and **traits** are fixed system lists (rules, fine). · ✅
- **Equipped count / split card** reads `flags.twilight-sword.key ?? name` to pair two identical small weapons. · Importer writes key; hand-made items fall back to the name. · n/a · ✅

### 2.2 Effect lines (`system.fx`)
- Editor (`item-sheet-html.fxEditor`) offers **every kind** in `FX_KINDS`, every trigger in `fxTriggers`, targets, durations, weapon filter, rules, card buttons, Monster kinds.
- **Not in the editor (importer only):**
  - `alt` (alternative group). The editor only shows the "Picked" tick when `alt` is already set. A GM can't make "choose one of these" feats. 🟡
  - `need: "crit"` on Monster "until / after" lines (the feat ends on a Champion's critical hit). 🟡
- **Trigger limits:** "After / until it happens" only when the feat sits on a Monster. 🟡
- `learn` (spells to learn) and `cast` (spell picker) read the world + every Item compendium by uuid. ✅
- `ability` choice: picked in the Choice pop-up on the actor. ✅

### 2.3 Feats, Advancement
- Advancement reads feats with `system.way` from the world and every visible Item compendium. The feat sheet shows Way when Source = Way. ✅
- Imported Champions' feats count as "already chosen" (flag from the importer). Hand-made ones use the Choice pop-up. ✅

### 2.4 Monsters
- **Actions / specials**: inline rows with effect lines (`ACTION_FX_KINDS`). ✅
- **Rotation**: `groupKey(name)`, any name. ✅
- **Feats on Monsters**: Feat items; `mDefend`, fight set-up, riders, Champions' rolls, reminders all editable. ✅
- **Boss thresholds**: `thresholdOf(feat.name)` = `/^(at|a) N /`. Only by name. 🟡
- **Body parts**: flag `partOf` (Monster sheet "Body part of"), main feat line `mPart` (text, substring match on names). ✅
- **`mLose`**: feat name substring. Typed by the GM in the same world, so it matches. ✅
- **Monster key**: `flags.twilight-sword.key` (importer) else the name, used for parts grouping and body parts. Name fallback is fine. ✅

### 2.5 Foraging (`module/craft/forage.mjs`, `tables.mjs`)
- **Reads:** table by key, one of `"Foraging — Fruit & Vegetables"`, `"Foraging — Meat & Eggs"`, `"Foraging — Fish"`, `"Foraging — Mushrooms"`, `"Foraging — Critters"` (`craft-math.FORAGE`; note the em dash). `findTable` checks world tables by `flags.key` **or name**, then the `tws-<lang>-tables` packs.
- **Row data:** `row.flags.twilight-sword.items` = English keys of the ingredient found. Written by the converter. **Foundry's table editor can't set it.**
- **Ingredient lookup:** `ingredientData(key)` searches **only** the `tws-<lang>-ingredients` packs, **never world items** or other compendiums.
- **Fish:** gear with key or name `fishing rod`.
- **With no content:** the pop-up opens and the roll works. Success → "no table" (unless the GM guessed the exact name). With a hand-made table → the row text is shown, nothing is added (`missing`). 🔴

### 2.6 Cooking and brewing (`craft.mjs`)
- **Reads:** ingredients on the Champion (`category`, `group`, `die`, `properties`: all on the ingredient sheet ✅). Property tables `"Cooking & Brewing — Healthy|Invigorating|Spicy|Refreshing"` and `"Brewing Mishaps"` by name.
- **Row data:** `row.flags.twilight-sword.fx` = the dish's effect lines (converter, from private `automation.json`). Not editable in Foundry.
- **With no content:** the check and dice work. Success → a dish with **no effect lines** ("no table" note, or a hand-made table's text in the description). Mishap → nothing applied. Slop (failure/fumble) works. 🔴

### 2.7 Monster parts after a fight (`parts/parts.mjs`)
- **Reads:** defeated Monsters (`threat`, `noParts`, `loot`), table `"Monster Parts"` by name, row `items` flag, `ingredientData` (imported packs only).
- **With no content:** card and claim work; success → "no table", or the row names with nothing added. 🔴
- **Loot:** sheet drops → uuid ✅; importer refs `{pack, key}` → imported packs only (never written by hand, fine).

### 2.8 Journey (`journey/`)
- **Travel tables:** panel lists the imported core/region tables, then **every world RollTable** ✅. Default key `"Travel Events"`. Rows: plain text, no flags needed ✅.
- **Gaps:** no table selected and none named "Travel Events" → card with an empty row and no warning 🟠. Journey automation off → always "Travel Events" + D12, the GM can't pick their own table 🟠.
- **Weather, endure:** armor `endure`, effect lines `hot`/`cold`, food `endure` flag (set by our own Use code), kin keys `pengu`/`toluna` (rules) ✅.
- **Camp Arrows:** `/arrow|frecc/` on key + name 🟡. Cook / Forage actions inherit §2.5–2.6.
- **Countdowns, roles, Inn, Apply one Round:** ✅

### 2.9 Rest, Defeat, Party, Advancement
No names, packs or importer flags. ✅ (Short Rest "Forage instead" inherits §2.5.)

### 2.10 What the importer writes that no sheet can edit
| Data | Written by | Read by | Editable? |
|---|---|---|---|
| `flags.twilight-sword.key` (items, actors, tables) | importer, converter | stacking, split card, table lookups, parts grouping | No (name is the fallback) |
| `flags.twilight-sword.legacyId` | actor import | re-import only | No (not needed) |
| TableResult `flags.twilight-sword.items` | converter | forage, Monster parts | **No** |
| TableResult `flags.twilight-sword.fx` | converter | cook, brew, mishaps | **No** |
| Feat line `alt` | converter | Choice pop-up, `lineActive` | **No** |
| Feat line `need: "crit"` (Monster) | converter | bosses | **No** |
| Monster loot `{pack, key}` | converter | parts card | No (sheet uses uuid instead, fine) |
| Feat `chosen` on imported Champions | actor import | Choice pop-up | Yes (Choice pop-up) |
| `tws-<lang>-*` pack names | import | tables, ingredients, items, travel list | n/a |

## 3. Decision (user, 2026-12-17): one implementation
- **Every answer to the questions: yes** (test world `tws-blank`; Rule tables window with Create blank tables; Document table results; Row effects window; Fishing rod tick; At N Hearts field; order: test → mock-up → breaks → missing fields).
- **No second path for our content.** The system becomes fully general, and the converter/importer is changed to write **exactly** the data the sheets and windows write. **No name, key or pack fallbacks** stay in the automation code.
- What that means for the converter / importer:

| Today (importer-only) | After |
|---|---|
| Tables found by English key | Import fills the **Rule tables** setting with the imported tables' uuids |
| Row flag `items` (English keys) | **Document results** linking the compendium items (Foundry's own field) |
| Row flag `fx` | Same data, now edited in the **Row effects** window (one path, now visible) |
| Boss feat name "At N Hearts" | **At N Hearts** field filled by the converter; the name parse is removed |
| Gear named "fishing rod" | **Fishing rod** tick set by the converter; the name match is removed |
| Feat line `alt`, `need: "crit"` | Same fields, now editable on the feat sheet |
| Monster loot `{pack, key}` | Loot as **uuids**, like a sheet drop; the key form is removed |
| Arrows by name | The ammunition item (category), no name regex |
| `flags.twilight-sword.key` | Import bookkeeping only (EN/IT twins, re-import). **No automation reads it**; stacking, pairing and grouping use the name |

- `tws-dev` is re-imported after the converter changes; the old code paths are deleted.

## 4. Ranked fix list

### Breaks
1. **Found items only from imported packs** (forage, Monster parts). Fix: support Foundry's own **Document results** (a table row that links an Item: drag the item onto the row in Foundry's table editor); the converter writes Document results; the `items` flag and the `tws-*`-only search are removed. No new UI.
2. **Dish / potion / mishap effects only from importer flags.** Fix: a small **Row effects** window opened from a button on Foundry's RollTable sheet header (GM only), one block per row, reusing the existing effect-line editor. Mock-up needed.
3. **Rule tables found by exact English name.** Fix: a **Rule tables** settings menu: one picker per role (core travel, 5 forage, 4 property, mishaps, Monster parts) taking any world or compendium table; the import fills it (no name matching left). Plus a **Create blank tables** button: makes the 12 tables with the right die and ranges and empty rows, for the GM to fill (rules only, no book text). Mock-up needed.
4. **Travel with no table / automation off.** Fix: use the Rule tables "core travel" pick; with automation off use it too; with no table the card says "no table" like forage.

### Missing UI fields
5. **Fishing rod by English name.** Fix: a **Fishing rod** tick on gear (Ammunition-like category is overkill); the converter sets it; the name match is removed.
6. **Boss threshold by feat name.** Fix: an **At N Hearts** number on Monster feats (feat sheet, only on a Monster or with Source = Monster); the converter fills it; the name parse is removed.
7. **`need: "crit"`** on Monster "until / after" lines: tick **Ends on a critical hit**.
8. **`alt` group**: a small **Choose one of** group box (A, B, C…) on feat lines; the Choice pop-up already handles it.
9. **"After / until it happens" triggers** offered on any feat (not only on a Monster).

### Nice to have
10. **Content check** (GM, in the Rule tables menu): green/red list of what is found and what is missing.
11. **Arrows at camp:** use the ammunition the Champion's bow uses, then the regex, then a new stack.
12. **"All" amount** for Heal/Stamina as a real option instead of typed "max/all/tutt".
13. No automation reads `flags.twilight-sword.key` (see §3).

## 5. Live test in `tws-blank` (2026-12-17, GM, EN)
New world from the setup screen (system 0.6.0, users Gamemaster + Player2, **no compendiums**). Content made with **sheet fields only** (no flags), created through the API with the same data the sheets write: a Champion (Player2 owns it), a Monster with two actions and three feats, a Party, weapon, armor, gear, ammunition, 4 ingredients/components, a food, feats (passive Max Hearts, two Way feats), two world ingredients, five RollTables (text rows and linked-item rows).

| Automation | Result | Matches the audit |
|---|---|---|
| Check, attack, Max Hearts from a feat, worn armor | ✅ (crit check; attack hit 6; Hearts max 20 = 10 + VIT 8 + 2) | yes |
| Food Use (heal 1D4 line) | ✅ card posted | yes |
| Monster action → Take damage → rider | ✅ 6 − Armor 1 = 5; Poison applied by the rider line | yes |
| Boss threshold | ✅ only because the feat was **named** "At 5 Hearts"; the twin feat "Enraged" with the same lines can't be made a threshold | 🟡 confirmed |
| Forage, table by natural name ("Fruit foraging") | not found (`findTable` → null) | 🔴 confirmed |
| Forage, exact name + rows linking a world ingredient | roll **succeeded**, card shows an **empty name**, **nothing added** (`missing`) | 🔴 confirmed |
| Forage "where" hint | ✅ read from the description ("In a damp cave") | yes |
| Fish: rod | "Fishing Rod" counts; "Canna da pesca" doesn't | 🟡 confirmed |
| Cook (exact property table name, text rows) | success, "Wild Berry stew" ×4 made with the row text and **0 effect lines** | 🔴 confirmed |
| Brewing mishaps | no table found | 🔴 confirmed |
| Travel roll, no table picked | card with **empty table and text**, no warning | 🟠 confirmed |
| Travel roll, world table "My Travel" | ✅ row 10 shown | yes |
| Panel travel list | lists **every** world table (forage, cooking, parts too) | new: list should be filtered (Rule tables window) |
| Advancement | ✅ both hand-made Blade feats listed, feat taken, Advancement counted | yes |
| Monster parts card after the fight | ✅ card, claim, Perception roll | yes |
| Monster parts find | **not seen live** (the Perception roll failed; one claim per fight). Table rows read with no items → same gap as Forage | 🔴 by code |

- **No console errors.**
- **Not tested here** (no content involved, covered by earlier batches): Rest, Defeat, Party take/split, weather, camp, countdowns. Player2 not logged in for this test.
- Pitfall: a linked-item table row has an empty `description`, so `rowsOf` reads `""` instead of the result's name: the new code must read the linked document (or `name`).

## 6. After step 1 (Rule tables), `tws-blank`, 2026-12-17
| Check | Result |
|---|---|
| Rule tables window (GM): pick, drop, clear, open; status ok / none / other die | ✅ EN dark, IT light; contrast min 4.85 light, 7.57 dark |
| Create blank tables | ✅ 8 tables in folder "Rule tables", D20 → 20 rows, D100 → 10 rows of 10, slots filled |
| Forage, mushrooms (linked rows → world ingredient) | ✅ GM: 5 × Cave Cap added; Player2 (IT): +4, same stack |
| Forage with an empty slot | ✅ card: "Nessuna tabella impostata: vedi Tabelle delle regole." |
| Travel roll: travel slot, then a region table | ✅ name + row text on the card; panel lists only those two |
| Monster parts, cooking, mishaps | 🟡 same lookup (slot + linked rows) checked by hand; full roll not run live |
| Console | ✅ no errors (GM, Player2) |

## 7. After step 1b (extra tables), `tws-blank`, 2026-12-17
| Check | Result |
|---|---|
| Add / edit / delete an extra foraging table and an extra property (window, editors, live title) | ✅ |
| Warnings: "D6, not D20", "Stops at 20, not 100", "Gap: 41–42" | ✅ |
| Forage with the extra table (AGL, 1D4, a 9-row table set to 1d9) | ✅ rolled 8, 4 × Cave Cap added |
| Extra property: chip on the ingredient sheet, Cook pop-up choice, card tag in its colour, dish text from its table | ✅ |
| Player2 (IT): extra Forage choice, chip, card tags | ✅ |
| Contrast (window + both editors) | ✅ min 4.85 light, 7.4 dark |
| Console | ✅ no errors (GM, Player2) |
| Brewing a potion with an extra property (potion colour), Create blank tables for extras | 🟡 unit-tested / not run live |
