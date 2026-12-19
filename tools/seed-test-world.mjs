/**
 * Test content for the dev world (user, 2026-12-14). Everything here is MADE UP (no book content).
 * Run as GM in the browser console of the test world:
 *   (await import("/systems/twilight-sword/tools/seed-test-world.mjs")).seed()
 * It deletes every actor, item, combat, test folder and every token on the scenes, then creates:
 * 3 Champions, 1 NPC, 2 Monsters (with tokens on the active scene); 32 feats (8 for each of 4 Ways), weapons, armor, spells, consumables, gear,
 * ingredients and components, in folders, all ticked Homebrew. Not part of the release zip.
 */

const fx = (kind, o = {}) => ({ when: "always", kind, who: "self", whose: "self", of: "enemies", within: "near", count: 2, amount: "", element: "none",
  on: "all", status: "poison", spell: "", dur: "rounds", durN: "", text: "", ...o });
const p = t => `<p>${t}</p>`;
/** every made-up item is Homebrew (user, 2026-12-19): the Champion creator can hide it */
const hb = d => ({ ...d, system: { ...d.system, homebrew: true } });

/* ---------------------------------------------------------------- feats: 8 per Way, for 4 Ways */
const FEATS = {
  blade: [
    ["Whirling Cut", "active", "Hit every enemy within Close once with your weapon.", [fx("other", { when: "used", text: "Attack every enemy within Close" })], 1, "fight"],
    ["Iron Stance", "passive", "Your Armor is 1 higher.", [fx("armor", { amount: "1" })]],
    ["Swift Draw", "passive", "Draw or stow a weapon without using an action.", []],
    ["Steady Hand", "passive", "Advantage on attack rolls.", [fx("adv", { on: "attack" })]],
    ["Counterstep", "passive", "You have one more reaction each round.", [fx("reactions", { amount: "1" })]],
    ["Tough Hide", "passive", "Your maximum Hearts are 3 higher.", [fx("maxHearts", { amount: "3" })]],
    ["Battle Cry", "active", "Every ally within Near recovers 1 Stamina.", [fx("stamina", { when: "used", who: "all", of: "allies", amount: "1" })], 1, "rest"],
    ["Honed Edge", "passive", "+1 to attack rolls.", [fx("rollBonus", { amount: "1", on: "attack" })]]
  ],
  song: [
    ["Rallying Hum", "active", "One ally within Near recovers 2 Stamina.", [fx("stamina", { when: "used", who: "one", of: "allies", amount: "2" })], 2, "rest"],
    ["Lullaby Ward", "passive", "Advantage on Will rolls.", [fx("adv", { on: "wil" })]],
    ["Echo Note", "active", "Repeat the effect of the last spell you cast, at half strength.", [fx("other", { when: "used", text: "Repeat your last spell at half strength" })], 1, "rest"],
    ["Fireside Tune", "passive", "During a Short Rest you recover 1D4 more Hearts.", [fx("heal", { when: "shortRest", amount: "1d4" })]],
    ["Bright Chorus", "active", "One ally within Near recovers 1D6 Hearts.", [fx("heal", { when: "used", who: "one", of: "allies", amount: "1d6" })], 2, "rest"],
    ["Steady Breath", "passive", "Your maximum Stamina is 1 higher.", [fx("maxStamina", { amount: "1" })]],
    ["Soothing Chord", "active", "Remove Fear from one ally within Near.", [fx("removeStatus", { when: "used", who: "one", of: "allies", status: "fear" })], 1, "shortRest"],
    ["Marching Beat", "passive", "Advantage on Initiative.", [fx("adv", { on: "initiative" })]]
  ],
  shadow: [
    ["Silent Step", "passive", "Advantage on Stealth rolls.", [fx("adv", { on: "ste" })]],
    ["Backstab", "passive", "Your attacks deal 1D4 extra damage.", [fx("extraDamage", { amount: "1d4" })]],
    ["Smoke Veil", "active", "Every enemy within Close becomes Blind for 1 Round.", [fx("giveStatus", { when: "used", who: "all", of: "enemies", within: "close", status: "blind", dur: "rounds", durN: "1" })], 1, "fight"],
    ["Quick Fingers", "passive", "+1 to Agility rolls.", [fx("rollBonus", { amount: "1", on: "agl" })]],
    ["Night Eyes", "passive", "You see in the dark as if it were dusk.", []],
    ["Light Pack", "passive", "You can carry 2 more inventory slots.", [fx("slots", { amount: "2" })]],
    ["Vanish", "active", "Until your next Turn, enemies have Disadvantage to hit you.", [fx("other", { when: "used", text: "Enemies have Disadvantage against you until your next Turn" })], 1, "rest"],
    ["Poisoned Blade", "active", "Your next hit Poisons the target for 3 Rounds.", [fx("giveStatus", { when: "used", who: "one", of: "enemies", within: "close", status: "poison", dur: "rounds", durN: "3" })], 1, "rest"]
  ],
  light: [
    ["Radiant Touch", "active", "One creature within Close recovers 1D8 Hearts.", [fx("heal", { when: "used", who: "one", of: "allies", within: "close", amount: "1d8" })], 1, "rest"],
    ["Dawn Shield", "passive", "Your Armor is 1 higher.", [fx("armor", { amount: "1" })]],
    ["Holy Ward", "passive", "You resist darkness.", [fx("resist", { element: "darkness" })]],
    ["Clear Sight", "active", "Remove Blind from yourself.", [fx("removeStatus", { when: "used", status: "blind" })], 1, "fight"],
    ["Beacon", "active", "You shed bright light within Near until time passes.", [fx("other", { when: "used", text: "Bright light within Near" })]],
    ["Warm Glow", "passive", "You can endure hot weather (level 1).", [fx("hot", { amount: "1" })]],
    ["Blessed Vigor", "passive", "Your maximum Hearts are 2 higher.", [fx("maxHearts", { amount: "2" })]],
    ["Purify", "active", "Remove Poison from one creature within Close.", [fx("removeStatus", { when: "used", who: "one", of: "allies", within: "close", status: "poison" })], 1, "shortRest"]
  ]
};
const featData = (way, [name, mode, text, lines, max = 0, per = "none"]) => ({
  name, type: "feat", system: { description: p(text), source: "way", way, mode, activation: mode === "active" ? "1 action" : "",
    uses: { value: max, max, per: max ? per : "none" }, fx: lines }
});

/* ---------------------------------------------------------------- items */
const WEAPONS = [
  { name: "Longsword", system: { category: "melee", range: "close", damage: "1d8", traits: ["versatile"], slots: 2, zin: 40 } },
  { name: "Dagger", system: { category: "melee", range: "close", damage: "1d4", traits: ["finesse", "small", "thrown"], slots: 1, zin: 10 } },
  { name: "Hunting Bow", system: { category: "ranged", range: "far", damage: "1d6", traits: ["twoHanded"], ammo: { uses: true, itemId: "" }, slots: 2, zin: 45 } },
  { name: "Warhammer", system: { category: "melee", range: "close", damage: "1d10", traits: ["heavy", "twoHanded"], slots: 3, zin: 60 } },
  { name: "Round Shield", system: { category: "shield", range: "close", damage: "1d4", traits: ["defensive"], slots: 2, zin: 25 } },
  { name: "Ember Staff", system: { category: "melee", range: "close", damage: "1d6", traits: ["magic", "elemental"], element: "fire", ability: "kno", slots: 2, zin: 120 } },
  { name: "Ash Spear", system: { category: "melee", range: "near", damage: "1d6", traits: ["versatile", "thrown"], slots: 2, zin: 20 } },
  { name: "Old Sling", system: { category: "ranged", range: "near", damage: "1d4", traits: ["small"], durability: { value: null, max: null, track: "default", old: true }, slots: 1, zin: 5 } }
].map(w => ({ ...w, type: "weapon" }));
const ARMOR = [
  { name: "Traveler's Clothes", system: { category: "clothing", value: 0, slots: 1, zin: 10 } },
  { name: "Leather Vest", system: { category: "light", value: 1, slots: 2, zin: 40 } },
  { name: "Chain Shirt", system: { category: "medium", value: 2, slots: 3, zin: 110 } },
  { name: "Plate Harness", system: { category: "heavy", value: 3, slots: 4, zin: 300 } },
  { name: "Fur Cloak", system: { category: "clothing", value: 0, slots: 1, zin: 30, endure: { hot: 0, cold: 1 } } },
  { name: "Ember-Scale Coat", system: { category: "light", value: 1, slots: 2, zin: 200, resist: ["fire"], weak: ["ice"] } }
].map(a => ({ ...a, type: "armor" }));
const SPELLS = [
  { name: "Spark Bolt", system: { category: "arcane", ability: "kno", range: "Far", dur: "instant", effect: "1D6 fire damage to one enemy.",
      fx: [fx("damage", { when: "success", who: "one", of: "enemies", within: "far", amount: "1d6", element: "fire" })] } },
  { name: "Frost Bind", system: { category: "arcane", ability: "kno", range: "Near", dur: "rounds", durN: "2", effect: "One enemy is Frozen for 2 Rounds.",
      failure: "Nothing happens.", fx: [fx("giveStatus", { when: "success", who: "one", of: "enemies", status: "freeze", dur: "rounds", durN: "2" })] } },
  { name: "Mending Light", system: { category: "blessing", ability: "wil", range: "Close", dur: "instant", effect: "One creature recovers 1D6 Hearts.",
      fx: [fx("heal", { when: "success", who: "one", of: "allies", within: "close", amount: "1d6" })] } },
  { name: "Calm Word", system: { category: "blessing", ability: "cha", range: "Near", dur: "instant", effect: "Remove Fear from one creature.",
      fx: [fx("removeStatus", { when: "success", who: "one", of: "allies", status: "fear" })] } },
  { name: "Glow", system: { category: "common", ability: "kno", range: "Close", dur: "untilTime", effect: "An object sheds light until time passes." } },
  { name: "Gust", system: { category: "common", ability: "wil", range: "Near", dur: "instant", effect: "A gust of wind pushes small things away.", critFailure: "You are knocked Prone.",
      fx: [fx("giveStatus", { when: "critFail", status: "prone", dur: "rounds", durN: "1" })] } }
].map(s => ({ ...s, type: "spell" }));
const CONSUMABLES = [
  { name: "Healing Draught", system: { category: "potion", quantity: 2, stack: 3, slots: 1, zin: 30, fx: [fx("heal", { when: "used", amount: "1d6" })] } },
  { name: "Stamina Tonic", system: { category: "potion", quantity: 1, stack: 3, slots: 1, zin: 25, fx: [fx("stamina", { when: "used", amount: "2" })] } },
  { name: "Antidote", system: { category: "potion", quantity: 1, stack: 3, slots: 1, zin: 20, fx: [fx("removeStatus", { when: "used", status: "poison" })] } },
  { name: "Trail Bread", system: { category: "food", quantity: 3, stack: 5, slots: 1, zin: 2, fx: [fx("heal", { when: "used", amount: "1" })] } },
  { name: "Spiced Stew", system: { category: "food", quantity: 1, stack: 1, slots: 1, zin: 6, fx: [fx("heal", { when: "used", amount: "1d4" }), fx("stamina", { when: "used", amount: "1" })] } },
  { name: "Scroll of Sparks", system: { category: "scroll", quantity: 1, stack: 1, slots: 0, zin: 80,
      fx: [fx("damage", { when: "used", who: "one", of: "enemies", within: "far", amount: "1d8", element: "thunder" })] } }
].map(c => ({ ...c, type: "consumable" }));
const GEAR = [
  { name: "Arrows", system: { category: "ammunition", quantity: 20, stack: 20, slots: 1, zin: 5 } },
  { name: "Fire Arrows", system: { category: "ammunition", quantity: 5, stack: 10, slots: 1, zin: 30, fx: [fx("extraDamage", { when: "hit", amount: "1d4", element: "fire" })] } },
  { name: "Rope", system: { category: "item", slots: 1, zin: 10, description: p("Thirty feet of sturdy rope.") } },
  { name: "Torch", system: { category: "item", quantity: 2, stack: 1, slots: 1, zin: 5 } },
  { name: "Cooking Pot", system: { category: "item", slots: 2, zin: 40 } },
  { name: "Lucky Charm", system: { category: "accessory", slots: 0, zin: 50, fx: [fx("rollBonus", { when: "equipped", amount: "1", on: "per" })] } },
  { name: "Wand of Glow", system: { category: "magic", slots: 1, zin: 150, uses: { value: 3, max: 3, per: "rest" },
      fx: [fx("other", { when: "used", text: "An object sheds light until time passes" })] } },
  { name: "Old Map", system: { category: "other", slots: 0, zin: 50 } }
].map(g => ({ ...g, type: "gear" }));
const INGREDIENTS = [
  { name: "Cave Mushroom", system: { category: "ingredient", group: "mushroom", die: "d4", properties: ["healthy"], quantity: 3, zin: 2 } },
  { name: "Sunberry", system: { category: "ingredient", group: "fruit", die: "d6", properties: ["invigorating"], quantity: 4, zin: 3 } },
  { name: "Ember Pepper", system: { category: "ingredient", group: "vegetable", die: "d4", properties: ["spicy"], quantity: 2, zin: 4 } },
  { name: "River Trout", system: { category: "ingredient", group: "fish", die: "d8", properties: ["healthy"], quantity: 1, zin: 6 } },
  { name: "Frost Lily", system: { category: "component", group: "other", die: "d6", properties: ["refreshing"], quantity: 2, zin: 10 } },
  { name: "Glow Beetle", system: { category: "component", group: "critter", die: "d4", properties: ["invigorating"], quantity: 1, zin: 8 } },
  { name: "Boar Tusk", system: { category: "component", group: "monsterPart", die: "d8", properties: [], quantity: 1, zin: 15 } }
].map(i => ({ ...i, type: "ingredient" }));

/* ---------------------------------------------------------------- actors */
const ab = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v }]));
const ZIN = (green, blue = 0, red = 0) => ({ green, blue, red });

function champions() {
  return [
    { name: "Bella Thornwood", kin: "kedi", ways: { primary: "blade", secondary: "" }, origin: "Harbour town",
      abilities: ab({ str: 9, agl: 8, vit: 8, per: 7, wil: 7, kno: 5, cha: 6, ste: 6 }), hope: 4, boon: 1, player: true,
      feats: ["Iron Stance", "Steady Hand"], items: [["weapon", "Longsword", { equipped: true }], ["weapon", "Hunting Bow", { equipped: true }], ["gear", "Arrows"],
        ["armor", "Chain Shirt", { worn: true }], ["consumable", "Healing Draught"], ["consumable", "Trail Bread"], ["gear", "Rope"], ["ingredient", "Sunberry"]], zin: ZIN(45, 2) },
    { name: "Arlo Fenwick", kin: "huma", ways: { primary: "song", secondary: "" }, origin: "Mill village",
      abilities: ab({ str: 5, agl: 7, vit: 6, per: 7, wil: 8, kno: 8, cha: 9, ste: 6 }), hope: 2, boon: 1,
      feats: ["Rallying Hum", "Fireside Tune"], items: [["weapon", "Dagger", { equipped: true }], ["armor", "Traveler's Clothes", { worn: true }],
        ["spell", "Spark Bolt"], ["spell", "Mending Light"], ["spell", "Glow"], ["consumable", "Stamina Tonic"], ["gear", "Lucky Charm", { equipped: true }],
        ["gear", "Cooking Pot"], ["ingredient", "Cave Mushroom"], ["ingredient", "Ember Pepper"]], zin: ZIN(80) },
    { name: "Cora Vale", kin: "strix", ways: { primary: "shadow", secondary: "" }, origin: "Forest edge",
      abilities: ab({ str: 6, agl: 9, vit: 7, per: 8, wil: 6, kno: 7, cha: 5, ste: 8 }), hope: 8, boon: 0,
      feats: ["Silent Step", "Backstab"], items: [["weapon", "Dagger", { equipped: true }], ["weapon", "Old Sling", { equipped: true }],
        ["armor", "Leather Vest", { worn: true }], ["consumable", "Antidote"], ["consumable", "Scroll of Sparks"], ["gear", "Torch"], ["ingredient", "Glow Beetle"]], zin: ZIN(20, 0, 1) }
  ];
}

const act = (num, name, toHit, damage, o = {}) => ({ num, name, toHit, damage, kind: "normal", element: "monster", effect: "", stamina: 0, fx: [], ...o });
const MONSTERS = [
  { name: "Thornback Boar", system: { threat: 1, hearts: { value: 9, max: 9 }, armor: { value: 1 }, stamina: { value: 2, max: 2 }, actionMode: "d4", affinity: "earth",
      actions: [act(1, "Gore", 7, "1d6"), act(2, "Trample", 6, "1d4", { kind: "red", effect: "The target falls Prone.",
        fx: [fx("giveStatus", { when: "used", who: "one", status: "prone", dur: "rounds", durN: "1" })] }), act(3, "Snort", 0, "", { effect: "The boar paws the ground." }),
        act(4, "Thorn Shake", 0, "1d4", { kind: "blue", element: "earth", effect: "Every Champion within Close takes damage." })],
      specials: [{ name: "Wild Charge", toHit: 8, damage: "2d6", kind: "red", element: "monster", effect: "Charges a Champion within Near.", stamina: 1, fx: [] }],
      notes: p("A made-up test monster.") } },
  { name: "Ash Wraith", system: { threat: 2, hearts: { value: 16, max: 16 }, armor: { value: 0 }, stamina: { value: 3, max: 3 }, actionMode: "d6", affinity: "darkness",
      actions: [act(1, "Cold Grasp", 8, "1d6", { element: "ice" }), act(2, "Wail", 0, "", { kind: "blue", effect: "Every Champion within Near must roll Will or gain Fear.",
        fx: [fx("giveStatus", { when: "used", who: "all", of: "enemies", status: "fear", dur: "rounds", durN: "2" })] }),
        act(3, "Ash Cloud", 0, "1d4", { element: "darkness", effect: "Champions within Close are Blind for 1 Round.",
          fx: [fx("giveStatus", { when: "used", who: "all", of: "enemies", within: "close", status: "blind", dur: "rounds", durN: "1" })] }),
        act(4, "Drift", 0, "", { effect: "Moves Near, passing through walls." }), act(5, "Soul Drain", 7, "1d8", { kind: "red", element: "darkness" }),
        act(6, "Shriek", 6, "1d6", { element: "wind" })],
      specials: [{ name: "Ember Burst", toHit: 0, damage: "2d4", kind: "blue", element: "fire", effect: "Every creature within Close burns.", stamina: 2,
        fx: [fx("giveStatus", { when: "used", who: "all", of: "enemies", within: "close", status: "burn", dur: "rounds", durN: "2" })] }],
      notes: p("A made-up test monster with Threat 2.") } }
];

/* ---------------------------------------------------------------- run */
export async function seed() {
  if (!game.user.isGM) return ui.notifications.error("Only the GM can seed the test world.");
  // wipe
  for (const s of game.scenes) if (s.tokens.size) await s.deleteEmbeddedDocuments("Token", s.tokens.map(t => t.id));
  await Combat.deleteDocuments(game.combats.map(c => c.id));
  await Actor.deleteDocuments(game.actors.map(a => a.id));
  await Item.deleteDocuments(game.items.map(i => i.id));
  await Folder.deleteDocuments(game.folders.filter(f => ["Item", "Actor"].includes(f.type)).map(f => f.id));

  // item folders and world items
  const folder = async (name, type = "Item", parent = null, color = null) => (await Folder.create({ name, type, folder: parent, color, sorting: "a" })).id;
  const fFeats = await folder("Test Feats");
  const WAY_NAMES = { blade: "Blade", song: "Song", shadow: "Shadow", light: "Light" };
  const featsByName = {};
  for (const [way, list] of Object.entries(FEATS)) {
    const id = await folder(`Way of the ${WAY_NAMES[way]}`, "Item", fFeats);
    for (const it of await Item.createDocuments(list.map(f => hb({ ...featData(way, f), folder: id })))) featsByName[it.name] = it;
  }
  const groups = [["Test Weapons", WEAPONS], ["Test Armor", ARMOR], ["Test Spells", SPELLS], ["Test Consumables", CONSUMABLES], ["Test Gear", GEAR], ["Test Ingredients & Components", INGREDIENTS]];
  const byName = {};
  for (const [name, list] of groups) {
    const id = await folder(name);
    for (const it of await Item.createDocuments(list.map(i => hb({ ...i, folder: id })))) byName[`${it.type}:${it.name}`] = it;
  }

  // actors
  const fCh = await folder("Test Champions", "Actor"), fMo = await folder("Test Monsters", "Actor"), fNpc = await folder("Test NPCs", "Actor");
  const player = game.users.find(u => !u.isGM && u.name === "Player2") ?? game.users.find(u => !u.isGM);
  const copy = (it, extra = {}) => { const d = it.toObject(); delete d._id; delete d.folder; foundry.utils.mergeObject(d.system, extra); return d; };
  for (const c of champions()) {
    const ownership = { default: 0 };
    if (c.player && player) ownership[player.id] = 3;
    const actor = await Actor.create({ name: c.name, type: "champion", folder: fCh, ownership, prototypeToken: { actorLink: true, disposition: 1 },
      system: { kin: c.kin, ways: c.ways, origin: c.origin, abilities: c.abilities, hope: { value: c.hope }, boon: { value: c.boon }, zin: c.zin,
        stamina: { value: 3, max: 3 }, biography: p("A made-up test Champion.") } });
    const items = [...c.feats.map(n => copy(featsByName[n])), ...c.items.map(([t, n, x]) => copy(byName[`${t}:${n}`], x))];
    const made = await actor.createEmbeddedDocuments("Item", items);
    const bow = made.find(i => i.type === "weapon" && i.system.ammo?.uses), arrows = made.find(i => i.system.category === "ammunition");
    if (bow && arrows) await bow.update({ "system.ammo.itemId": arrows.id });
    await actor.update({ "system.hearts.value": actor.system.hearts.max });
  }
  const npc = await Actor.create({ name: "Mira the Ferrywoman", type: "npc", folder: fNpc, prototypeToken: { actorLink: true, disposition: 0 },
    system: { kin: "toluna", role: "Ferrywoman", disposition: "friendly", kinFeat: "Breathes underwater.",
      abilities: ab({ str: 7, agl: 6, vit: 7, per: 8, wil: 7, kno: 6, cha: 8, ste: 5 }), stamina: { value: 3, max: 3 }, zin: ZIN(12), notes: p("A made-up test NPC.") } });
  await npc.createEmbeddedDocuments("Item", [copy(byName["weapon:Ash Spear"], { equipped: true }), copy(byName["armor:Traveler's Clothes"], { worn: true }), copy(byName["consumable:Trail Bread"])]);
  await npc.update({ "system.hearts.value": npc.system.hearts.max });
  for (const m of MONSTERS) {
    const a = await Actor.create({ ...m, type: "monster", folder: fMo, prototypeToken: { actorLink: false, disposition: -1 } });
    if (m.name === "Ash Wraith") await a.createEmbeddedDocuments("Item", [{ name: "Incorporeal", type: "feat",
      system: { homebrew: true, source: "other", mode: "passive", description: p("Champions have Disadvantage on attacks against it."), fx: [fx("dis", { whose: "vsThis", on: "attack" })] } }]);
  }
  // tokens on the active (or first) scene
  const sc = game.scenes.active ?? game.scenes.contents[0];
  if (sc) {
    const g = sc.grid.size, toks = [];
    let n = 0;
    for (const a of game.actors) { toks.push((await a.getTokenDocument({ x: g * (8 + (n % 3) * 2), y: g * (6 + Math.floor(n / 3) * 3) })).toObject()); n++; }
    await sc.createEmbeddedDocuments("Token", toks);
  }
  ui.notifications.info(`Test world seeded: ${game.actors.size} actors, ${game.items.size} items.`);
  return { actors: game.actors.size, items: game.items.size };
}
