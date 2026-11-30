# Module: Twilight Sword Automation (`twilight-sword-automation`)

Read `dev/core.md` first. Latest release **0.32.1**. Templates v4.13 (private file).
Files: `scripts/main.js` (~4900 lines: everything), `scripts/resonance.js` (~530 lines: sounds), `styles/tsa.css`.
Settings: `animations`, `autoSelectTurn` (client), `commonSpellsForAll`, `floatingText`, `lootMethod` (`harvest`|`classic`), `rotation` (world state), `sheetTheme` (client), `startOfTurn`, `statusEffects`, `sfx`.

## Template side (rolls live in CSB templates, not in the module)
Each roll is a CSB label with `rollMessage` (click) and often `altRollMessage` (Shift+click → `TS_Roll` dialog: Adv/Dis, modifier, spend Stamina). CSB has **no programmatic API** for template rolls; other modules rebuild them (see `dev/hud.md`).
- Champion label keys: `str_roll … ste_roll`, `a_init`, `a_dodge`, `a_parry`, `a_unarmed`, `a_srest` (→ `api.shortRest`), `a_rest` (→ `api.longRest`), `a_craft`. NPC: same ability/init/dodge/parry/unarmed.
- Item rows: weapons `w_icon` (attack / arcane missile), `w_missile`, `w_melee` (staves), `w_check` (durability); spells: icon casts (template JS script: expended, Empowered Spell, Arcane Blaster, Favor, damage, effects); feats/gear: icon uses.
- Monster sheet: `a_use`, `s_use`, `m_random` (→ `api.monsterRandomAction`: private GM message, next rotation action or action die), `m_init`.
- Roll core variables: `ts_edge` (none|adv|dis), `ts_mod`, `ts_stam`; results `ts_r ts_t ts_ok ts_net`.

## API (`game.modules.get("twilight-sword-automation").api`)
Rolls: `rollAbilityFor(actor, abil, {edge, mod})` (standard card, kind `check`), `abilityCheck(actor, abil, {edge, mod})` → `{roll, tn, ok, crit, fumble, html}` (no post), `rollInitiativeFor(actor, edge)`, `askEdgeAndRoll(actor)`, `repeatRoll(message, reason, tnOverride?)`, `backstab(actor, tokenUuid, targetUuids)`.
Resources: `payStamina(actor, n, what)`, `usesOf(item)`, `usesLeft(actor, keyOrItem)`, `recoverUses(actor, kinds)`, `featKeys(actor)`, `weaponTraits(item, mode?)`, `enduranceOf(actor)`, `parseDuration(text)`, `pureHeart`, `applyFeatChoices`.
Rests/crafting: `shortRest(actor)` (choice pop-up), `longRest(actor)` (automatic), `forage(actor)`, `openCrafting(actor)`, `blacksmith(actor)`, `chooseAmmo`.
Advancement: `makeAdvancement`, `advancementState(actor)` → `{made, peak, earned, pending}`, `setAdvancementsMade`, `undoAdvancements`, `undoPlan`.
Monsters: `monsterRandomAction(actor)`, `rotationOf(actor)`, `monsterActionEffects`, `monsterActionClass(name, text)`, `monsterActionAnim`, `harvestMonsterParts(groups?)`, `computeLoot`, `openHarvest`.
Party/setup: `createChampionWizard`, `createParty`, `partyChampions`, `addPartyMember`, `importContent`, `openImporter`, `fixTemplates`, `migrateArcaneWeapons`, `fillAttributeBars`, `barsReport(actor)`, `generateKokkoro`, `generateLandmark`.
Animations: `weaponAttackAnim`, `pickAnim`, `ANIM_CLASS`, `SPELL_ANIM`, `STATUS_ANIM`, `chainPath`. Combat: `selectActiveCombatant(combat)`.
Sounds: `api.sfx.preview()`, `api.sfx.voices()`.
**No module function** exists for weapon attacks, spells or Monster actions (they are template rolls).

## Behaviour to know
- **GM relay:** socket `module.twilight-sword-automation`, `{action, data}` handled by the primary GM (`applyDamage applyHeal applyStatus removeStatus applyStamina applyTempHearts spendStamina markApplied teleportToken createIceWall …`).
- **Statuses:** `actor.toggleStatusEffect(id, {active})`. Core ids = sheet props without `st_`. Module effects: `clones barrier favor levitation magicarmor magicweapon haven bubble disguise stasis sleep commanded hunted marked battlesong inspired endurehot endurecold dazzled whisper guarded aflame aiming whack bodyguard dead invisible`. Timed: flag `expires {combat, round}` + v14 duration.
- **Chat render:** adds apply/heal/status/Dodge/Parry/feat buttons, JB2A animations, attack bonuses patched in `preCreateChatMessage` (Marked/Hunted/Battle Song/weapon feats), "repeat roll" on failed checks, live IT translation.
- **Rotation:** world setting `rotation` = `{[monsterKey]: {active, last, used[], name}}`. First Turn random; using an action records it; spending Stamina or a Champion's natural-1 hit breaks it; combat end clears it. Same-kind Monsters share one rotation.
- **Defeat (0.32.1):** Monster Hearts ≤0 by any route → `dead` status, combatant `defeated`, purple JB2A smoke, token hidden; raising Hearts reverses it. Champion Hearts ≤0 → Wound (K.O. if negative Hearts > Will, or failed Will roll). Handled once on the primary GM. Combat end (GM) deletes Monster/NPC tokens after the loot card is built.
- **Loot (0.32.0):** GM gets "Monster parts" card → Harvest window (Harvester + helpers, roles: harvester / +1 roll / better loot) → parts to party (or Harvester) inventory. Threat 1: 1D4, nothing on 1–2; Threat 2: nothing on a 1 unless alone; Bosses 1D6+1. `lootMethod: classic` = rulebook method.
- **Ranges:** measured in grid units even on gridless scenes (Close 1, Near 5, Far 15, edge to edge).
- **Ice Wall:** two clicks, real Wall document, no size/placement limit. Teleport: click point, no snapping on gridless.

## Sounds (`scripts/resonance.js`, since 0.30.0)
Needs Ionrift Resonance + Library, Resonance Core pack and the Twilight Sword SFX pack in `ionrift-data/overlays/ionrift-resonance/`, Audio Mode "Ionrift Local SFX". Listens to `tsa-data` on cards and Hearts changes; Monster classification by key (language-independent). Plays on card creation (no Dice So Nice wait), preloads at startup, spells always magical; mutes Resonance SPOTLIGHT and LEVEL_UP; own Round sound from Round 2. Sqyre fix: points Ionrift Library at the host file picker. TS sounds use `TS_*` keys.

## Pitfalls hit in this module
1. CSB replaces Foundry's initiative roll (`CustomCombat.rollInitiative`); the module overrides CSB's directly.
2. CSB sheet structure: `section.window-content > div.custom-system-actor-content > header.sheet-header` (name `input[name="name"]` in `h1.charname`, must be `flex: 0 0 auto`) + `div.custom-system-customBody`. CSB tabs are `nav.custom-tabs` links **without** `data-tab`.
3. CSB item rows: `a.content-link[data-uuid]` in `<tr>`; number fields = hidden input + visible text input.
4. CSB stores per-actor display size; fix sizes on sheet open rather than relying on Repair templates.
5. Live translation must skip `.ts-content`, or it mangles spell/effect texts.
6. Chat card text colour: force dark text on everything inside `.ts-card`, then colour only the result spans (UI themes like Carolingian repaint spans).
7. Template pop-ups (spend Stamina, roll options, CSB input dialogs) bypass the module — translate/style any TS pop-up when it appears on screen.
