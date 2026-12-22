/**
 * Twilight Sword — native Foundry VTT v14 system. Entry point.
 */
import { registerSmithHooks } from "./party/smith.mjs";
import { registerDragSource } from "./data/weapon-origin.mjs";
import { TWS, SYSTEM_ID, STATUS_KEYS, HELPER_STATUS_KEYS } from "./config.mjs";
import { ChampionData, NpcData, MonsterData, PartyData } from "./data/actor-models.mjs";
import {
  WeaponData, SpellData, FeatData, GearData, ArmorData, ConsumableData, IngredientData, OriginData
} from "./data/item-models.mjs";
import { RollMessageData } from "./data/chat-roll.mjs";
import { TwsActor } from "./documents/actor.mjs";
import { TwsItem } from "./documents/item.mjs";
import * as derive from "./data/derive.mjs";
import { ChampionSheet, SHEET_PARTIALS } from "./sheets/champion-sheet.mjs";
import { TwsItemSheet } from "./sheets/item-sheet.mjs";
import { MonsterSheet } from "./sheets/monster-sheet.mjs";
import { NpcSheet } from "./sheets/npc-sheet.mjs";
import { PartySheet } from "./party/party-sheet.mjs";
import { registerSocket } from "./socket.mjs";
import * as monster from "./monster/turn.mjs";
import { TwsCombat } from "./documents/combat.mjs";
import { onRenderChatMessage, refreshBoonCards } from "./dice/card.mjs";
import * as rolls from "./dice/roll.mjs";
import * as rules from "./dice/rules.mjs";
import { registerEdgeChangeTypes } from "./data/effects.mjs";
import { registerRest } from "./rest/rest.mjs";
import { registerDefeat } from "./defeat/defeat.mjs";
import { registerFloatNumbers } from "./canvas/float-numbers.mjs";
import { registerPopupDrag } from "./apps/drag.mjs";
import { registerAdvance } from "./advance/advance.mjs";
import { registerFeatHooks } from "./feats/choice.mjs";
import { registerCardFeatHooks } from "./feats/card-buttons.mjs";
import { registerImport } from "./import/import.mjs";
import { registerParts } from "./parts/parts.mjs";
import { registerFightHooks } from "./monster/fight.mjs";
import { registerEventHooks } from "./monster/events.mjs";
import { registerTurnStatus } from "./monster/turn-status.mjs";
import { registerContentLang, initContentLang } from "./content-lang.mjs";
import { registerLangSwitch, onContentLangChange } from "./import/lang-switch.mjs";
import { registerBossHooks } from "./monster/bosses.mjs";
import { registerJourney } from "./journey/journey.mjs";
import { registerJourneyPanelSettings, registerJourneyPanel } from "./journey/journey-panel.mjs";
import * as ruleTables from "./tables/rule-tables.mjs";
import { registerRowEffects } from "./tables/row-effects.mjs";
import * as startGear from "./creator/starting-gear.mjs";
import { registerCreator, registerCreatorButton, openCreator } from "./creator/creator.mjs";
import { openMonsterCreator, registerMonsterCreatorButton } from "./creator/monster-creator.mjs";

/** Core Foundry icons for statuses (placeholders until the system has its own art). */
const STATUS_ICONS = {
  poison: "poison", stun: "daze", confusion: "stoned", wound: "blood", fear: "terror", freeze: "frozen",
  blind: "blind", silence: "silenced", burn: "fire", ko: "unconscious", prone: "falling",
  dead: "skull"
};

Hooks.once("init", () => {
  CONFIG.TWS = TWS;

  CONFIG.Actor.documentClass = TwsActor;
  CONFIG.Item.documentClass = TwsItem;
  CONFIG.Combat.documentClass = TwsCombat;

  Object.assign(CONFIG.Actor.dataModels, {
    champion: ChampionData, npc: NpcData, monster: MonsterData, party: PartyData
  });
  Object.assign(CONFIG.Item.dataModels, {
    weapon: WeaponData, spell: SpellData, feat: FeatData, gear: GearData, armor: ArmorData,
    consumable: ConsumableData, ingredient: IngredientData, origin: OriginData
  });
  CONFIG.ChatMessage.dataModels.roll = RollMessageData;

  CONFIG.Actor.trackableAttributes = {
    champion: { bar: ["hearts", "stamina"], value: ["hope.value", "boon.value"] },
    npc: { bar: ["hearts", "stamina"], value: [] },
    monster: { bar: ["hearts"], value: ["stamina.value", "threat"] }
  };

  // Statuses as Active Effects (system.md §3.6).
  CONFIG.statusEffects = [...STATUS_KEYS, ...HELPER_STATUS_KEYS].map(id => ({
    id, name: `TWS.Status.${id}`, img: `icons/svg/${STATUS_ICONS[id]}.svg`,
    ...(id === "dead" ? { overlay: true } : {})
  }));
  CONFIG.specialStatusEffects.DEFEATED = "dead";
  CONFIG.specialStatusEffects.BLIND = "blind";

  CONFIG.Combat.initiative = { formula: "1d12", decimals: 0 };

  // Generic Advantage / Disadvantage effect changes (effects themselves are content).
  registerEdgeChangeTypes();

  // Optional rule (core p. 72–73): weapon durability, tested with a D12.
  game.settings.register(SYSTEM_ID, "theme", {
    name: "TWS.Settings.theme.name", hint: "TWS.Settings.theme.hint",
    scope: "client", config: true, type: String, default: "auto", requiresReload: true,
    choices: { auto: "TWS.Settings.theme.auto", light: "TWS.Settings.theme.light", dark: "TWS.Settings.theme.dark" }
  });

  game.settings.register(SYSTEM_ID, "durability", {
    name: "TWS.Settings.durability.name", hint: "TWS.Settings.durability.hint",
    scope: "world", config: true, type: Boolean, default: false,
    onChange: () => ChampionSheet.refreshAll()
  });

  // the world's content language: imports and compendium lookups use only it
  registerContentLang(onContentLangChange);
  registerLangSwitch();

  // Last HOPE (core p. 35): the day it was last used; one real day = one Session
  game.settings.register(SYSTEM_ID, "lastHope", { scope: "world", config: false, type: String, default: "" });

  // homebrew (user, 2026-12-14): removing K.O. with a Short Rest brings Hearts up to 1
  game.settings.register(SYSTEM_ID, "koShortRest", {
    name: "TWS.Settings.koShortRest.name", hint: "TWS.Settings.koShortRest.hint",
    scope: "world", config: true, type: Boolean, default: false
  });

  // floating Hearts / Stamina numbers over tokens (user, 2026-12-19): the GM can turn them off for everyone
  game.settings.register(SYSTEM_ID, "floatNumbers", {
    name: "TWS.Settings.floatNumbers.name", hint: "TWS.Settings.floatNumbers.hint",
    scope: "world", config: true, type: Boolean, default: true
  });

  // Monster parts after a fight (2026-12-16): the book's way, or everyone takes a role (homebrew)
  game.settings.register(SYSTEM_ID, "partsMode", {
    name: "TWS.Settings.partsMode.name", hint: "TWS.Settings.partsMode.hint",
    scope: "world", config: true, type: String, default: "book",
    choices: { book: "TWS.Settings.partsMode.book", homebrew: "TWS.Settings.partsMode.homebrew" }
  });

  // which table each rule rolls on (system.md §11.30)
  ruleTables.registerRuleTables();
  registerRowEffects();
  // the Champion creator's starting gear per Way (system.md §11.38)
  startGear.registerStartingGear();

  foundry.applications.handlebars.loadTemplates(SHEET_PARTIALS);

  foundry.applications.apps.DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, ChampionSheet, {
    types: ["champion"], makeDefault: true, label: "TWS.Sheet.championSheet"
  });
  foundry.applications.apps.DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, MonsterSheet, {
    types: ["monster"], makeDefault: true, label: "TWS.Sheet.monsterSheet"
  });
  foundry.applications.apps.DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, NpcSheet, {
    types: ["npc"], makeDefault: true, label: "TWS.Npc.sheet"
  });
  foundry.applications.apps.DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, PartySheet, {
    types: ["party"], makeDefault: true, label: "TWS.Party.sheet"
  });
  foundry.applications.apps.DocumentSheetConfig.registerSheet(Item, SYSTEM_ID, TwsItemSheet, {
    makeDefault: true, label: "TWS.Sheet.itemSheet"
  });

  monster.registerMonsterHooks();
  registerFightHooks();
  registerEventHooks();
  registerTurnStatus();
  registerBossHooks();
  registerJourney();
  registerJourneyPanelSettings();
  registerImport();   // sidebar buttons: hooked before the sidebar renders
  registerCreatorButton();
  registerMonsterCreatorButton();

  game.system.api = globalThis.tws = { config: TWS, derive, rules, rolls, monster,
    ruleTables: { get: ruleTables.ruleTables, set: ruleTables.saveRuleTables, table: ruleTables.tableFor, createBlank: ruleTables.createBlankTables },
    startingGear: { get: startGear.startingGear, set: startGear.saveStartingGear }, openCreator, openMonsterCreator };
  console.log(`${SYSTEM_ID} | init`);
});

// Chat cards are redrawn for each viewer (language); must never throw.
Hooks.on("renderChatMessageHTML", onRenderChatMessage);
// clovers on roll cards follow the Champion's BOON
Hooks.on("updateActor", (actor, changes) => {
  if (foundry.utils.hasProperty(changes, "system.boon")) refreshBoonCards(actor);
});
// a Monster card that hurt someone: its Dodge / Parry cards lose BOON / Last HOPE (spent, 2026-12-18)
Hooks.on("updateChatMessage", (message, changes) => {
  try {
    if (!foundry.utils.hasProperty(changes, "system.extra.took") || !ui.chat?.rendered) return;
    for (const m of game.messages.contents.slice(-60)) if (m.system?.extra?.vsMsg === message.id) ui.chat.updateMessage(m);
  } catch (err) { console.error("twilight-sword | BOON cards", err); }
});

Hooks.once("ready", () => {
  registerSocket();
  registerRest();
  registerDefeat();
  registerFloatNumbers();
  registerPopupDrag();
  registerDragSource();
  registerSmithHooks();
  registerAdvance();
  registerCreator();
  registerFeatHooks();
  registerCardFeatHooks();
  registerParts();
  registerJourneyPanel();
  initContentLang();
  monster.migrateAllMonsterFeats().catch(err => console.error(`${SYSTEM_ID} | monster feats`, err));
  monster.fillMonsterStaminaMax().catch(err => console.error(`${SYSTEM_ID} | monster stamina`, err));
  console.log(`${SYSTEM_ID} | ready`);
});
