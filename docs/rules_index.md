# Twilight Sword — RULES INDEX (page map for fast lookups)

Use this to jump straight to the right page instead of extracting whole books. Page numbers = printed page numbers.
How to read: `project_search "<topic>"` first (cheap). If the snippet isn't enough, `project_read` the book (returns full text to a local file) and `grep -n` it for the heading in CAPITALS. Never re-read a whole book into context.
Monster/Item **cards**: text extraction garbles stats and loses red/blue icons → `project_read` with `original: true`, render only the needed page with pymupdf (`pip install --break-system-packages pymupdf`; `d[i].get_pixmap(dpi=90).save(...)`), Read the PNG. Card stat order (icons): THREAT (skull), HEARTS, ARMOR (shield), STAMINA (diamond). Red action = can't be parried; Blue = can't be dodged.
Core Rulebook ENG: PDF page = book page + 2 (book p. 7 is `d[8]`, 0-based). PyMuPDF is installed (2026-12-05, user OK); use `import pymupdf`.
Language: play/develop in English. Italian edition is authoritative where the books differ; no specific differences are recorded yet — when one is found, add it to §5 below.

## 1. Core Rulebook (EN)
| Topic | Page |
|---|---|
| Rounds (combat/standard/extended), counting Rounds, "until time passes" | 7 |
| Champion creation steps | 10 |
| Origins | 11 · Kin 12–17 (Huma 13, Kedi 14, Pengu 15, Strix 16, Toluna 17) |
| Ability scores (array 5,6,6,7,7,8,8,9 / 56 pts), ability uses | 18 |
| Hearts (10+VIT, cap 35), Stamina (3, cap 8), Armor | 19 |
| Ways & feats, mixing Ways, Advancement (every 4 HOPE) | 20–21 |
| Way feats: Blade 23 · Magic 25 · Light 27 · Wild 29 · Shadow 31 · Song 33 | |
| BOON 34 · HOPE / Last HOPE 35 | |
| Rolling dice, modifiers ±3, Adv/Dis | 38 |
| Opposed rolls, critical success/failure perks | 39 |
| Ranges, climbing/swimming, fall damage, darkness | 40–41 |
| Combat, initiative 42 · victory/defeat, escape 43 · surprise, sneak attack 44 | |
| Breaking objects, prone, cover | 45 |
| Champion's Turn: actions (Defense, Help, Push…), free actions, equipped (3), reactions | 46–47 |
| Attack, critical hit, unarmed 48 · taking damage, defeat/Wound/K.O. 49 | |
| Monsters: stats, Threat 50–51 · Monster Turn, actions, special actions, red/blue 52 · **Rotation**, targeting 53 | |
| Status effects 54–55 · Rest / Short Rest / foraging 56–57 | |
| Inventory & encumbrance, Zin, items & services price list 60–61 | |
| Equipped weapons, weapon types 62 · weapon feats, arrows 63 · weapon tables 64–67 | |
| Armor 68 · accessories 69–71 · **Durability** (optional rule) 72–73 | |
| Food & potions 74–75 · ingredients/components, foraging tables 76–79 | |
| Cooking 80–83 (effect tables 82–83) · Brewing, mishaps 84–85 | |
| Elements wheel, affinity 88 · Twilight 89 | |
| Spells: casting, expended, critical spell 90–91 · Arcane 92–95 · Blessings 96–97 · Common 98–99 | |
| Legendary/magic items, scrolls 100–101 · Heart/Stamina Stones 102 · elemental weapons 103–105 | |
| GM advice 108 · countdown rolls 109 · quests & deeds 110–111 | |
| Landmarks, traps, random landmark tables 112–115 · treasure chests 116–117 | |
| NPCs + stat blocks 118–121 · Kokkoros (looks/names/quirks tables) 122–125 | |
| Travel, travel table 126–127 · weather STORM/HOT/COLD 128–129 · camp 130–131 | |
| Campaigns, map, regions 132–135 · Scourge 136 · HOPE & DESPAIR 138–141 · developments 142–143 · party 144–145 · legend, Scourge DESPAIR, final battle 146–147 · Patrons, Wanderer 148–149 | |
| Radia overview 150–161 | |
| **Balancing encounters** (collective Threat N–1.5N) 164 · monster weapons/loot/parts 164–165 | |
| Monster cards 166–181 (bogoblin 166 … dreadvines 181) · **variants** 182–183 · Bosses 184–197 (Boss-bogoblin 186, Brutaur 188, Rokko 190, Dragor 194) | |

## 2. Lands of Radia (EN)
| Topic | Page |
|---|---|
| Legend setup, start points, Scourge DESPAIR (rec. 20, 12–28) | 10 |
| Kins: Aura 15, Dero 16, Groda 17 · Ways: Hammer 19, Shield 21 | |
| Patrons: Mysterious Aura 22, Alestra 23, Raxa 24, Rokokkoro 25 | |
| Items 28–31 (legendary 30, unique 31) · regional recipes 32–33 | |
| Map & map cards (≈3 days per card, 2 mounted) | 38–39 |
| Aramilla 40–53 (travel table 43, Ordella 44, Fillan 45, Dancing Deer 46, Lonely House 48, Mushroom Ball 52) | |
| Lumino 54–69 (travel 57, Dosa/Half-Bridge/Sol 58, Obelisk 59, Crow's Nest 60, Mirina 62, Knights/Morran 64–65, Maw 66, Gates/Barg 67, Cocodori Race 68) | |
| Tolanga 70–85 (travel 73, Cliffs/Observatory 74–75, Beach/Lani 76, Fishbone 77, Tolekani/Waki 78, Agari/Elders 79, Mysterious Island 80, Shipwreck 81, Tropical Forest 82, Dinor Wat 83, Sea Lights 84) | |
| Morgova 87–103 (travel 89, Plateau/Tower Knight 90, Sunhouse/Zorada 91–93, Skull Cave 94, Thornspire 95, Woods of the Lost/Sanctuary 96, Rokokkoro 97, Numinous Tree 98–99, Sword that Brings Hope 100, orbs 101, Rebirth 102) | |
| Zavosta 104–119 (travel 107, Swallowing Marsh/Jinbao 108–109, Zoregast 110–111, Zonzaga 112–113, Vincini 114–115, Rift 116, Zhang Li 117, Carnival 118) | |
| Pennpen 121–135 (travel 123, Rusty Mountains/Terra 124, Bommer 125, Winter Sword 126, Mirrorpeak 127, Penngard 128–129, Magnus 130, Frozen Fang 131, Darkfrost/Frostmaw 132–133, Tournament 134) | |
| Sagratta 137–151 (travel 139, Nawnaw 140–141, City 142–143, Palace/Sulcat 144–145, Heart of the Desert/Oci Baba 146–147, Forgotten Ruins/Djinni 148–149, Champions Day 150) | |
| Radiosa 152–161 (barrier 155, Vardas 156–157, final battle 158–161) | |
| Monsters of Radia 162–197 (Bogus 164 … True Scourge 196) | |

## 3. Solo Rules + Oracle Sheet
| Topic | Page |
|---|---|
| Solo play loop | 4 |
| Hero of Destiny bonuses, Companion | 6 |
| Kokkoro Trouble D6 | 7 |
| Oracles: when to ask 8 · Yes/No 10 · Theme 11–12 · Reaction 13 · Setback 14–15 | |
| Solo combat, Fewer Monsters 16 · Dangerous Monsters (optional), Bosses Threat cap 4, **solo default = random actions (user overrides with rotation)** 17 | |
| Questing solo, quest log, finishing quests 18–21 | |
| Quest Leads: Aramilla 23 · Lumino 24 · Tolanga 25 · Morgova 26 · Zavosta 27 · Pennpen 28 · Sagratta 29 · Radiosa 30–31 | |
| Example solo quest 32–35 | |
| Oracle Sheet (`TS_Oracle_Sheet.pdf`): all four oracles on one page | |

## 4. Card files
- `Monster_Cards-1-64.pdf`, `Monster_Cards-65-128.pdf` — Core + LoR monsters.
- `Item_Cards-1-106.pdf`, `Item_Cards-107-210.pdf` — items.
- `Starter_Set_*` (EN + IT) — Twilight Trials only. Trials adventure: `Twilight Sword  First Trial.pdf`, `Twilight Sword  Second and Third Trial.pdf`.

## 5. Known EN/IT differences
(none recorded yet — add here as `topic: EN value / IT value (IT page)` whenever found)
