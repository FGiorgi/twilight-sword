# Twilight Sword for Foundry — CORE (read in every dev chat)

Shared facts for every Twilight Sword module. Module-specific details live in `dev/<module>.md`.
Last checked: 2026-11-27 against the latest releases (Automation 0.32.1, HUD 0.4.0, GM Tools 0.1.3, UI 0.1.9).

## 1. Stack
| Piece | Value |
|---|---|
| Game | *Twilight Sword* (CAT system, Two Little Mice / Free League). EN Core + *Lands of Radia*; IT editions exist. Rules lookups: `rules/rules_index.md`. |
| Foundry | **v14** (v14.369/14.370) on **Sqyre**. ApplicationV2 everywhere, Active Effects V2. Never use v13 APIs. |
| System | **Custom System Builder (CSB) 6.1.2**, id `custom-system-builder` |
| Templates | CSB export `twilight_sword_templates_v4_xx.json` (latest known v4.13) — user's private file, not on GitHub. Ask for it if a change touches templates. |
| Content | `twilight-sword-content.json` — 396 EN + 396 IT documents, imported by Automation's *Import content*. Private file. |
| Sheet CSS | `twilight-sword.css`, pasted in CSB's custom CSS setting (+ an old v2.6 sheet theme in the Custom CSS module's world stylesheet). |

## 2. Modules (all GitHub user **FGiorgi**)
| Module | id | Doc | Requires |
|---|---|---|---|
| Automation (companion, all game automation + sounds) | `twilight-sword-automation` | `dev/automation.md` | CSB |
| HUD (roll without the sheet) | `twilight-sword-hud` | `dev/hud.md` | Automation ≥0.29.0 |
| GM Tools (encounter builder, Monster creator) | `twilight-sword-gm-tools` | `dev/gm_tools.md` | Automation ≥0.29.0 |
| UI (wood/parchment interface theme) | `twilight-sword-ui` | `dev/ui.md` | recommends Automation, GM Tools |

**Source of truth = the latest release zip**, not the repo tree (repos hold only uploaded release files):
`curl -sL -o m.zip https://github.com/FGiorgi/<id>/releases/latest/download/module.zip`
The GitHub API/`gh` is not usable from the sandbox; plain HTTPS downloads work. Claude cannot push.
The devkit repo may need `git clone https://github.com/FGiorgi/twilight-sword-devkit` instead of the zip download (the archive URL can be refused by the session proxy); `release.sh` may need `bash release.sh` (no exec bit).

**Release workflow (user does it):** GitHub → new release, tag = version, attach `module.json` + `module.zip` → Sqyre: Update → reload F5.
`module.json`: `manifest` = `.../releases/latest/download/module.json`, `download` = `.../releases/download/<version>/module.zip` (bump both with the version).
User wants **one release per batch of fixes**. After any update: reload (F5) before judging.
**Before choosing a version number, read the latest release's `module.json` on GitHub.** The user may already have released the build you were iterating on, and a zip that reuses a released number never reaches Sqyre.

Other modules in the world: Sequencer, JB2A Patreon, Token Magic FX, DFreds Effects Panel, Health Estimate, Illandril's Token Tooltips, Dice So Nice, Ionrift Resonance (+Library), Carousel Combat Tracker (`combat-tracker-dock`), Party HUD (`party-monitor-dock`), Simple Timekeeping & Calendar (`simple-timekeeping`), Boss Bar (`bossbar`; its settings are paths relative to `actor.system`: `props.hearts` / `props.hearts_max`), Atmosphere Switcher (`atmosphere-switcher`, the user's own module, repo `FGiorgi/atmosphere-switcher`), Monk's Scene Navigation (optional), Monk's Little Details, FXMaster, Dice Tray. Not Automated Animations. theRipper's free modules have public release zips on GitHub (`theripper93/<repo>`); the paid ones (Party HUD, Simple Timekeeping) don't, so get their DOM/CSS with a diagnostic macro.

## 3. Actor/item types
All actors have Foundry type `"character"`; the CSB template id is in `actor.system.template`. Use template **names** for logic (`game.actors.get(actor.system.template)?.name`).

| Template | id |
|---|---|
| Champion | `rS7RPeMOkIUpkDyr` |
| Monster | `ox9yimTcfipZGnzP` |
| NPC | `bDFDyFKm51zfFoWb` |
| Party | `pRtYtWlSwOrDt3mP` |
| Weapon / Spell / Feat / Gear / Armor | `LrZ3aWZkSBvrjn9W` / `vgfygw2wMqZcUDIh` / `7yfJs1ON43xKmTec` / `QoXsf2o3gyrDO1xk` / `u8jzPde0IgxLd6Gn` |
| `TS_Roll` dialog / `TS_Damage` dialog | `OhbVrpoiVgRV5IfL` / `BcbfnoGMbJmTPSIA` |

## 4. Data paths (`system.props.…`)
**Champion:** `origin`, `kin` (huma kedi pengu strix toluna aura groda dero other), `way1`, `way2` (Blade Magic Light Wild Shadow Song Hammer Shield; `way2` may be `none`); `hearts`, `hearts_max`*, `hearts_temp`, `stamina`, `stamina_max`*, `armor`*, `armor_type`, `armor_name`, `hope`, `boon`; abilities `str agl vit per wil kno cha ste` (5–10) + `dis_<abil>`*; statuses `st_poison st_stun st_confusion st_wound st_fear st_freeze st_blind st_silence st_burn st_ko st_prone`; helpers `fx_favor fx_invisible fx_aim has_armored has_blaster has_defensive feat_hearts feat_stamina feat_slots enc slots_used slots_max equipped_count init_bonus next_adv`; money `zin_green zin_blue zin_red`; lists `weapons weapons_inv armors gear materials feats spells`, favorites `fav_weapons fav_spells fav_gear fav_feats`. (* computed)
**NPC:** like Champion for kin, resources, abilities, statuses, fx; plus `disposition role kin_feat`; lists `weapons armors gear feats spells`.
**Monster:** `threat hearts hearts_max armor stamina` (no `stamina_max`), `m_die` ("4"/"6"), `affinity`, `m_notes`; dynamic tables (objects keyed by row id — always skip rows with `$deleted: true`): `actions` {`a_num a_name a_hit` (0 = no to-hit) `a_dmg` ("0" = none) `a_kind` (normal|red=can't parry|blue=can't dodge) `a_effect a_stam`}, `specials` {`s_name s_hit s_dmg s_kind s_effect s_stam`}, `mfeats` {`f_name f_text`}. Monster tokens are **unlinked** (read `token.actor`).
**Party:** `flags["twilight-sword-automation"].members` (actor uuids), `.bg`; `zin_*`, `p_weapons p_armor p_gear p_materials journal`.
**Items:** Weapon `wtype` (M/R/S) `wrange damage ability durability` (0 broken, <0 not rolled) `dmg_bonus slots zin equipped accurate defensive elemental element arcane wfeats dur_small/old/loot/heavy/shop uses_ammo ammo_name ammo_dmg ammo_id favorite description`; Spell `category sability srange sduration sdamage expended fx fx_target effect sfail scritfail`; Feat `source activation bonus_hearts bonus_stamina bonus_slots fx fx_target description`; Gear `gcat` (Item Food Potion Accessory Magic item Ingredient Component Ammunition…) `qty slots stack zin gdice gapply consumable gequipped`; Armor `atype avalue slots zin worn aprops`.
**Bars:** `system.attributeBar.hearts|stamina` → `{value,max,key,editable}` (max filled by Automation; Health Estimate path is token-relative `actor.system.attributeBar.hearts`).
**Keys:** every content doc has `flags["twilight-sword-automation"].key` = English name (IT twins share it). Always look up by key (lower-cased, fallback name), never by display name.

## 5. Rules the code must respect
D12 roll-under; 1 = crit success (always succeeds, damage doubled), 12 = crit fail. Target = ability + mods, mods capped ±3. Advantage `2d12kl`, Disadvantage `2d12kh`, they cancel; spending 1 Stamina = Advantage. `dis_*` already sums Disadvantage sources; Blind/Prone = Disadvantage on attacks; K.O. = every roll fails. Favor = Adv on ability rolls; Invisible = Adv on Stealth; Aim = Adv on next ranged attack. Initiative D12, lowest first, Champions win ties. Monster actions: action die D4/D6 or rotation; only actions with a to-hit roll D12, else auto-damage and the Champion may Dodge (AGL) / Parry (STR) from the chat card (red = no parry, blue = no dodge). Stamina actions cost 1 Monster Stamina.

## 6. Chat card contract (all modules must post this)
```html
<div class="ts-card">
  <h3 class="ts-card-title"><span class=ts-content>Longsword</span> — attack</h3>
  <p class="ts-roll-line">Rolled <b>4</b> vs <b>7</b> <i>(Advantage)</i></p>
  <p class="ts-note ts-bonus">Advantage: Favor</p>
  <p class="ts-result"><span class="ts-ok">SUCCESS</span></p>   <!-- ts-ok|ts-fail|ts-crit|ts-fumble -->
  <p class="ts-dmg">Damage: <b>7</b></p>
  <span class="tsa-data" hidden data-kind="attack" data-roll="4" data-tn="7" data-hit="true" data-dmg="7"></span>
</div>
```
`data-kind`: `check` (+`data-abil`), `attack`, `spell` (+`data-fx data-fxtarget data-fxdur`), `feat`, `use`, `monster` (+`data-color data-blocked data-anum data-special data-stam`). Speaker `ChatMessage.getSpeaker({actor, token})`; pass `rolls: [...]`; targets go to `flags["twilight-sword-automation"].targets` (token uuids). Fixed text in **English** (translated live); content wrapped in `class=ts-content` (never translated).

## 7. Look & readability (checked on every visual change)
- Every text ≥ **4.5:1** contrast, light AND dark, measured in a real browser (devkit `contrast`). The devkit tool can't read gradient or image backgrounds (it flags them "check visually"); for metal/gradient UIs measure against real pixels (HUD harness `pxcontrast.mjs`, see `dev/hud.md` → Testing).
- Sheet theme setting `twilight-sword-automation.sheetTheme` (`light|dark|auto`); dark windows get class `tsa-sheet-dark`. The UI module forces light while it is on. The HUD (0.4.0+) is single light look.
- Sheet palette light: ink `#2a2140`, purple `#4b3570`/`#6f42a8`, amber `#9c4f0c`, line `#dccdb0`, paper `#fffdf8`, red `#b3261e`, blue `#1d5fa8`, Stamina teal `#127069`/`#2bb3a8`, Hearts `#c8384b`. Dark: bg `#1e1b26`/`#241f30`, boxes `#2b2638`, borders `#4a3f6b`/`#5a4a86`, text `#ece6f6`, accent `#c9a8f2`. Fonts via `--ts-title-font --ts-head-font --ts-body-font`.
- Icons: Font Awesome solid — heart (Hearts), bolt (Stamina), shield-halved (Armor), sun (HOPE). Abilities as abbreviations, not icons.

## 8. Italian (checked on every change that shows text)
`game.i18n.lang.startsWith("it")`. Fixed UI text in English in code, translated by dictionaries (`T()` / `i18n.js` / `lang/it.json`); content never translated (IT compendium docs are already Italian). Run the devkit `i18n` audit: zero English leftovers. (The audit doesn't check the HUD's `L("…")` calls against its `IT` table — grep them.)
Glossary: Hearts Cuori · Stamina Stamina · Armor Armatura · HOPE Speranza · BOON Favore · Advancement Avanzamento · abilities FOR AGL VIT PER VOL SAP CAR FUR · Ways Lama, Magia, Luce, Caccia, Ombre, Canto, Martello, Scudo · statuses Veleno, Stordimento, Confusione, Ferita, Paura, Gelo, Cecità, Silenzio, Ustione, K.O., prono · Dodge Schiva · Parry Para · Initiative Iniziativa · Rest Riposo · Short Rest Riposo Breve · Use Usa.

## 9. Pitfalls that apply to every module
1. v14 effect durations are `{ value, units: "rounds", expiry: "roundStart" }` (v13 `rounds/startRound` expires after 1 round).
2. Never `position: relative` on an application window.
3. `ApplicationV2` has a read-only `state` getter — never store data in `this.state`.
4. Windows render once before async data arrives — views must accept `null`.
5. Hooks on update/render must never throw (try/catch, optional chaining; `canvas` may be absent).
6. Players can only update owned actors — use Automation's GM relay (socket `module.twilight-sword-automation`, `runAsGM`).
7. Activate combats with `combat.activate()`.
8. CSB rolls every `[dice]` before evaluating conditions: write `[${cond ? '1d4' : '0'}$]`, not `cond ? [1d4] : 0`.
9. In CSB template scripts `entity` is a wrapper; the real actor: `[entity?.entity, entity?.document, entity?.actor, entity?.parent, entity].find(x => x?.effects)`.
10. Quote escaping in Python-generated templates breaks scripts — always compile-test every script.
11. Module CSS sits in `layer(modules)`; to beat other modules' `!important`, put rules in an early layer (`@layer variables { … !important }`). **Inside that early layer, a declaration without `!important` (custom properties too) loses to `layer(modules)`**: mark it `!important` or leave it unlayered. Test pages must declare Foundry's layer order first, or they hide this.
12. When the real DOM is uncertain, send a **diagnostic macro/console line** that saves a text file instead of guessing.
13. When a mock passes but Foundry fails, the mock was wrong: fix the devkit mock too, so the bug can't come back.
14. Element resets for custom UI (`all: unset` on buttons/inputs): give them specificity 0,1,1 (`.scope :is(button, input)`) and keep every class rule ≥ 0,2,0 — zero-specificity `:where()` resets lose to plain `button {}` rules from Foundry or other modules.
15. A design the user approved in a mock-up is the spec: if the build has to differ (technical limits), say so before sending it, don't change it silently.
