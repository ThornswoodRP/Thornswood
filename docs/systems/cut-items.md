# Cut items

What leaves the open craft book. Nothing in `game/data/recipes.json` is deleted by this page. Every reference listed here can be put back for an event, or if the cut was wrong, without hunting the plugin for the form id.

The same rows are in [cut-items.json](../../game/data/cut-items.json), one object per reference.

An item in this file is not found in the world and not made at a public bench. The test server is wiped, so what is already sitting in chests does not have to be stripped by hand. After that, a thing that is no longer made simply stops appearing.

## Contents

- [How a row is marked](#how-a-row-is-marked)
- [Rules that built the lists](#rules-that-built-the-lists)
- [Riekling pieces that stay](#riekling-pieces-that-stay)
- [Embassy craft](#embassy-craft)
- [Thalmor remnant craft](#thalmor-remnant-craft)
- [Cut](#cut)

## How a row is marked

| Mark | Meaning |
| --- | --- |
| cut | Not found and not made. Held here. |
| embassy | Not found in Skyrim. The embassy roll may craft it. |
| thalmor | Not found. Someone on the Thalmor remnant roll may craft it. |

Counts in this file: cut 3428, embassy 19, thalmor 10. Rows this pass left in the open book, or on a lock that is not a cut: 591.

The rules below sorted the recipe table once, before anything was cut. The recipe build (`scripts/dev/Build-RecipeTable.ps1`) reads [cut-items.json](../../game/data/cut-items.json), so the table it writes is already cut, and `scripts/dev/Write-CutItems.js` run on that table writes this page from the list it has instead of sorting the table again.

A row a plugin adds later, which is in neither this list nor [cut-kept.json](../../game/data/cut-kept.json), is sorted once, by the rules about what cannot be had here and by no others: a temper, a recipe that asks for something this file cuts, a dragon, Daedric or Aetherium piece, Thalmor and Empire gear, a Riekling piece outside the kept set, and a staff whose spell is not in the college book. A plugin is added for what it adds, so its other rows stay in the open book, and the recipe build gives them owners.

## Rules that built the lists

One suit per material. Where a material has a heavy set and a light set, both stay. A suit is body, head, hands, and feet. Shields are fewer than suits: one shield named Shield, not the buckler and not the painted variants.

One weapon per type per metal. The type is sword, greatsword, dagger, war axe, battleaxe, mace, warhammer, or bow. The name that stays is the plain one, such as Iron Sword. Cutlass, katana, scimitar, and the other shapes of that same metal are cut. None of those shapes are standing company wares. A company event can bring one named shape back for that event, and then it leaves again.

One set per culture. Bosmer keeps the plain set, not the engraved or the reinforced. Stormcloak keeps the plain cuirass and helmet. Forsworn keeps one set, a sword and an axe. Dawnguard keeps one light set and one heavy set. Tribunal keeps the black heavy set and the black light set. Wolf keeps the wolf set and the Wolf Sword. The other colors and the officer and heroic variants are cut.

Named uniques, Chillrend and Dawnbreaker and the rest, are cut. They are not found either. A piece named for a Daedric prince is cut with the Daedric.

The kiln stays: poor charcoal, the tool handle, charcoal, briquette, and coke. The woodcutter's axe, the shovel, Thornswood's three fishing poles and the fish trap, and the drum, flute and lute stay. The fishing mod's three poles are cut: the [fisher](classes/fisher.md) page plans our own, and the mod's master pole asked for dragon bone.

Dragonbone, dragonscale, dragonplate, dragonsteel, Alduin scale, Daedric, and Aetherium are cut, including the ingots.

Glass, ebony, and stalhrim stay craftable. They are the scarce metals. Stalhrim keeps both the heavy set and the light set.

Cloaks and capes stay, all of them. A second plugin row of the same cloak is a duplicate and is cut. Clothing, robes, hats, shoes, gloves and aprons stay with the tailor. They are not extra armour. That includes the five colors of Tribunal unarmored clothes. Those are garments, not a second suit of plate.

Arrows and bolts stay when they are the plain stack for a metal that stays. Exploding bolts are cut. A woodwright still makes ammunition. That is the job.

Cook dishes stay. A second row of the same dish, the two-portion copy, is cut.

Staves stay only when the spell the menu asks for is in the college book. The others are cut. The Aetherial Staff is cut with the Aetherium.

Riekling gear that is a copy of a human suit is cut. What stays is one light fur set, one chief set, a spear, and a bone club, and a riekling's plain clothes, the Riekling Belted Tunic and the Riekling Footwraps, which a new riekling starts in and a tailor makes (Patrick, 12 October 2026). Those stay race locked, and they are company wares: the company may haul them, and a riekling may make them.

Imperial and Penitus pieces are not in the open book. One heavy set and one light set, plus Penitus pieces, are embassy craft. The knight, legate, and captain variants are cut.

Thalmor robes and Justiciar weapons are not found. The remnant roll may craft them.

Smelting and tanning are not anybody's work. One row per ingot and one row for leather stay, and they belong to the smith halves. Duplicate ingot rows are cut. The Hearthfire building rows, 487 of them in the unowned list, are not in this file. A house is a place already standing. They are not company wares and they are not cut.

Tempering rows, the grindstone and the armour table, are in this file. Repair is the kit system on [Durability](durability.md). The references stay so a temper can come back for an event.

## Riekling pieces that stay

Race locked, and company wares. Not cut.

- Riekling Fur Armour
- Riekling Fur Boots
- Riekling Fur Gauntlets
- Riekling Fur Cloak
- Riekling Horned Helmet
- Riekling Chief Fur Iron Armour
- Riekling Chief Helmet
- Riekling Spear
- Riekling Bone Club
- Riekling Belted Tunic
- Riekling Footwraps

## Embassy craft

Not found on a body, in a chest, or at a public forge. The embassy roll is who may make them.

19 references.

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Imperial Armor | `14e:cheddars_mashups.esl` | Platewright | Empire gear. Not found in Skyrim. Only the embassy roll may craft it. |
| Imperial Battlelord Hood | `14f:cheddars_mashups.esl` | Platewright | Empire gear. Not found in Skyrim. Only the embassy roll may craft it. |
| Imperial Boots | `dc9f5:Skyrim.esm` | Platewright | Empire gear. Not found in Skyrim. Only the embassy roll may craft it. |
| Imperial Bracers | `dc9f7:Skyrim.esm` | Platewright | Empire gear. Not found in Skyrim. Only the embassy roll may craft it. |
| Imperial Cleric Armor | `e:cheddars_mashups.esl` | Platewright | Empire gear. Not found in Skyrim. Only the embassy roll may craft it. |
| Imperial Heavy Shield | `dc9f9:Skyrim.esm` | Platewright | Empire gear. Not found in Skyrim. Only the embassy roll may craft it. |
| Imperial Helmet | `dc9f8:Skyrim.esm` | Platewright | Empire gear. Not found in Skyrim. Only the embassy roll may craft it. |
| Imperial Knight Cape | `6aa09:Hothtrooper44_ArmorCompilation.esp` | Liverywright | Empire gear. Not found in Skyrim. Only the embassy roll may craft it. |
| Imperial Light Armor | `9cf:Update.esm` | Platewright | Empire gear. Not found in Skyrim. Only the embassy roll may craft it. |
| Imperial Light Boots | `9d0:Update.esm` | Platewright | Empire gear. Not found in Skyrim. Only the embassy roll may craft it. |
| Imperial Light Bracers | `9d1:Update.esm` | Platewright | Empire gear. Not found in Skyrim. Only the embassy roll may craft it. |
| Imperial Light Helmet | `9d2:Update.esm` | Platewright | Empire gear. Not found in Skyrim. Only the embassy roll may craft it. |
| Imperial Light Shield | `9d3:Update.esm` | Platewright | Empire gear. Not found in Skyrim. Only the embassy roll may craft it. |
| Imperial Priest Armor | `6f:cheddars_mashups.esl` | Platewright | Empire gear. Not found in Skyrim. Only the embassy roll may craft it. |
| Imperial Soldier's Armor | `dc9f6:Skyrim.esm` | Platewright | Empire gear. Not found in Skyrim. Only the embassy roll may craft it. |
| Penitus Oculatus Armor | `8d1:MoreCraftableEquipment.esp` | Platewright | Empire gear. Not found in Skyrim. Only the embassy roll may craft it. |
| Penitus Oculatus Boots | `8d0:MoreCraftableEquipment.esp` | Platewright | Empire gear. Not found in Skyrim. Only the embassy roll may craft it. |
| Penitus Oculatus Bracers | `8d2:MoreCraftableEquipment.esp` | Platewright | Empire gear. Not found in Skyrim. Only the embassy roll may craft it. |
| Penitus Oculatus Helmet | `8d3:MoreCraftableEquipment.esp` | Platewright | Empire gear. Not found in Skyrim. Only the embassy roll may craft it. |

## Thalmor remnant craft

Not found. A person on the remnant roll may make them. Wearing them is still the hostile marker.

10 references.

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Hooded Thalmor Robes | `9ce:MoreCraftableEquipment.esp` | Liverywright | Thalmor or Justiciar. Not found in the world. Only someone on the remnant roll may craft it. |
| Justiciar Arrow | `490d86:Immersive Weapons.esp` | Woodwright | Thalmor or Justiciar. Not found in the world. Only someone on the remnant roll may craft it. |
| Justiciar Changdao | `491dc4:Immersive Weapons.esp` | Edgewright | Thalmor or Justiciar. Not found in the world. Only someone on the remnant roll may craft it. |
| Justiciar Knife | `491dc0:Immersive Weapons.esp` | Edgewright | Thalmor or Justiciar. Not found in the world. Only someone on the remnant roll may craft it. |
| Justiciar Saber | `94185a:Immersive Weapons.esp` | Edgewright | Thalmor or Justiciar. Not found in the world. Only someone on the remnant roll may craft it. |
| Thalmor Boots | `9ca:MoreCraftableEquipment.esp` | Haberdasher | Thalmor or Justiciar. Not found in the world. Only someone on the remnant roll may craft it. |
| Thalmor Gloves | `9cb:MoreCraftableEquipment.esp` | Haberdasher | Thalmor or Justiciar. Not found in the world. Only someone on the remnant roll may craft it. |
| Thalmor Hood | `9cc:MoreCraftableEquipment.esp` | Haberdasher | Thalmor or Justiciar. Not found in the world. Only someone on the remnant roll may craft it. |
| Thalmor Plate | `bd:cheddars_mashups.esl` | Haberdasher | Thalmor or Justiciar. Not found in the world. Only someone on the remnant roll may craft it. |
| Thalmor Robes | `9cd:MoreCraftableEquipment.esp` | Liverywright | Thalmor or Justiciar. Not found in the world. Only someone on the remnant roll may craft it. |

## Cut

Not found and not made. Held here so the reference can come back.

3428 references.

### Aegisbane to Armored Fur Mantle - White

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Aegisbane | `108c8b:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Aetherial Shield | `5761:Dawnguard.esm` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Aetherial Shield | `cfbe:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Aetherial Staff | `5762:Dawnguard.esm` | Bladebinder | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Afterslash | `216cc:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Afterslash | `216cd:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ahzidal | `250e4:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ahzidal's Armor of Retribution | `27321:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ahzidal's Boots of Waterwalking | `270e8:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ahzidal's Gauntlets of Warding | `270eb:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ahzidal's Helm of Vision | `27320:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Akaviri Samurai Armor | `4f26:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Akaviri Samurai Armor | `4f2a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Akaviri Samurai Boots | `4f25:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Akaviri Samurai Boots | `4f29:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Akaviri Samurai Gauntlets | `4f27:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Akaviri Samurai Gauntlets | `4f2b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Akaviri Samurai Helmet | `4f28:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Akaviri Samurai Helmet | `4f2c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Aldmeri Axestaff | `3949:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Aldmeri Axestaff | `394c:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Alduin Scale Armor | `2328e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Alduin Scale Armor | `23292:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Alduin Scale Boots | `2328d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Alduin Scale Boots | `23291:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Alduin Scale Gauntlets | `2328f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Alduin Scale Gauntlets | `23293:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Alduin Scale Helmet | `23290:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Alduin Scale Helmet | `23294:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Alik'r Crown Scimitar | `940d78:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Alik'r Crown Scimitar | `940d85:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Alik'r Hat | `813:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Alik'r Hat | `850:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Alik'r Hat(No Hood) | `85d:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Alik'r Hat(No Hood) | `85e:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Alik'r Knight | `bf:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Alik'r Nomad Robes | `947:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Alik'r Nomad Turban | `945:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Alik'r Nomad Turban | `949:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Alik'r Red Nomad Robes | `944:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Alik'r Red Nomad Robes | `948:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Alik'r Red Nomad Turban | `946:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Alik'r Red Nomad Turban | `94a:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Alik'r Warrior Garb | `54:cheddars_mashups.esl` | Haberdasher | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Alinor Saber | `942331:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Alinor Saber | `942332:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| An-Xileel Arrow | `285e:Immersive Weapons.esp` | Woodwright | Extra ammunition or an extra crossbow. Plain arrows, plain bolts, and one crossbow per metal stay. |
| An-Xileel War Bow | `d64:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| An-Xileel War Bow | `d65:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ancient Falmer Boots | `11cda:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ancient Falmer Boots | `8cc:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ancient Falmer Cuirass | `11cdc:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ancient Falmer Cuirass | `8ce:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ancient Falmer Gauntlets | `11f0f:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ancient Falmer Gauntlets | `8cf:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ancient Falmer Robes | `c6:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ancient Nord Armor | `1731c:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ancient Nord Armor | `f46cc:Skyrim.esm` | Platewright | The Ancient Nord burial set, found in the barrows and never made (Patrick, 26 October 2026, issue #4676). Not made. The reference stays here so it can come back for an event. |
| Ancient Nord Battleaxe | `1082c5:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ancient Nord Boots | `1731b:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ancient Nord Boots | `f46cd:Skyrim.esm` | Platewright | The Ancient Nord burial set, found in the barrows and never made (Patrick, 26 October 2026, issue #4676). Not made. The reference stays here so it can come back for an event. |
| Ancient Nord Bow | `108cff:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ancient Nord Gauntlets | `1731d:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ancient Nord Gauntlets | `be:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ancient Nord Gauntlets | `f46cf:Skyrim.esm` | Platewright | The Ancient Nord burial set, found in the barrows and never made (Patrick, 26 October 2026, issue #4676). Not made. The reference stays here so it can come back for an event. |
| Ancient Nord Greatsword | `1082c7:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ancient Nord Helmet | `1731e:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ancient Nord Helmet | `f46d0:Skyrim.esm` | Platewright | The Ancient Nord burial set, found in the barrows and never made (Patrick, 26 October 2026, issue #4676). Not made. The reference stays here so it can come back for an event. |
| Ancient Nord Sword | `1082c9:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ancient Nord War Axe | `1082cb:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ancient Shrouded Armor | `104db4:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ancient Shrouded Boots | `104db3:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ancient Shrouded Cowl | `104db6:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ancient Shrouded Gloves | `104db5:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Angi's Bow | `10950c:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Antique Daedric Sword | `b74703:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Antique Daedric Sword | `c7470e:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Antique Glass Sword | `b7470e:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Antique Glass Sword | `c74710:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Antique Honed Silver Sword | `216c2:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Antique Honed Silver Sword | `b74717:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Antique Iron Sword | `216c0:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Antique Iron Sword | `b7472f:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Antique Silver Sword | `216c3:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Antique Silver Sword | `c7472f:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Antique Steel Sword | `b74721:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Antique Steel Sword | `c74713:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Apotheus Armor | `b653:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Apotheus Armor | `b657:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Apotheus Boots | `b654:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Apotheus Boots | `b658:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Apotheus Gloves | `b652:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Apotheus Gloves | `b656:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Apotheus Helm | `b651:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Apotheus Helm | `b655:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Apotheus Hood | `48b9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Apotheus Hood | `bbc2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Apple Dumpling | `80e:Gourmet.esp` | Confectioner | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Apple Dumpling | `994:Gourmet.esp` | Confectioner | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Apple Dumpling | `995:Gourmet.esp` | Confectioner | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Apple Pie | `820:Gourmet.esp` | Confectioner | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Apple Pie | `996:Gourmet.esp` | Confectioner | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Apple Pie | `997:Gourmet.esp` | Confectioner | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Aries Ceremonial Greatsword | `90d64:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Aries Ceremonial Greatsword | `9d65:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Arming Sword | `216d0:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Arming Sword | `216d1:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Armor of the Old Gods | `109090:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Armored Fur Hood | `bc99c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Armored Fur Hood | `bc99e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Armored Fur Hood - Black | `22f8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Armored Fur Hood - Black | `2300:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Armored Fur Hood - White | `182a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Armored Fur Hood - White | `182b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Armored Fur Mantle | `48e1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Armored Fur Mantle | `4e4e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Armored Fur Mantle - Black | `48e2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Armored Fur Mantle - Black | `53b1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Armored Fur Mantle - White | `48e3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |

### Armored Fur Mantle - White to Boiled Chitin Light Armor

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Armored Fur Mantle - White | `53b2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Armored Noble | `12:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Armored Noble | `b4:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Armored Telvanni Robes | `19b:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Armsman's Sword | `285b:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Armsman's Sword | `285c:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Arrow-Scale Armor | `935:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Arrow-Scale Armor | `93a:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ash Hopper Stew | `998:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Ash Yam Soup | `99a:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Askia Armor | `879:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Askia Bezubands | `87a:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Askia Boots | `876:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Askia Greatsaber | `877:YokuWeapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Askia Helmet | `878:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Aspiring Adventurer Garb | `15:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Assassin Sword | `216d2:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Assassin Sword | `216d3:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Asuma Trench Knife | `216d4:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Asuma Trench Knife | `216d5:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Auriel's Bow | `17e9f:Dawnguard.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Auriel's Shield | `e8d8:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ayleid Greatsword | `1dff:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ayleid Greatsword | `1e00:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Azura's Moon | `216d6:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Azura's Moon | `3bbfa:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Bado Gedhay Armlets | `90b:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bado Gedhay Armlets | `90e:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bado Gedhay Boots | `90a:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bado Gedhay Boots | `90f:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bado Gedhay Helmet | `909:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bado Gedhay Helmet | `90d:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bado Gedhay Robes | `90c:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bado Gedhay Robes | `910:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bado Gedhay Robes(Gray) | `919:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bado Gedhay Robes(Gray) | `91d:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bado Gedhay Robes(Green) | `91a:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bado Gedhay Robes(Green) | `91e:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bado Gedhay Robes(Purple) | `91b:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bado Gedhay Robes(Purple) | `91f:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bado Gedhay Robes(White) | `91c:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bado Gedhay Robes(White) | `920:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Baked Potatoes | `9c8:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Banded Iron Armor | `eb7f4:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Banded Iron Shield | `eb7f6:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Barbarian Armor | `5a60:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Barbarian Armor | `5a64:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Barbarian Boots | `5a5f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Barbarian Boots | `5a63:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Barbarian Gauntlets | `5a61:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Barbarian Gauntlets | `5a65:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Barbarian Great Axe | `22c9c:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Barbarian Great Axe | `22c9d:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Barbarian Helmet | `5a62:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Barbarian Helmet | `5a66:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Barbarian Hero Armor | `230ee:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Barbarian Hero Armor | `230f2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Barbarian Hero Boots | `230eb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Barbarian Hero Boots | `230ef:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Barbarian Hero Bracers | `230ec:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Barbarian Hero Bracers | `230f0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Barbarian Hero Circlet | `230ed:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Barbarian Hero Circlet | `230f1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Beef Stew | `99c:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| BiPolar Blade | `1d92:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| BiPolar Blade | `32523:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Black Dragon Ninjato | `216c5:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Black Dragon Ninjato | `22ca1:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Black Mammoth Recurve Bow | `4341:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Black Mammoth Recurve Bow | `4342:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Black Sting | `216cb:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Black Sting | `3320:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Black Sting Dagger | `216c9:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Black Sting Dagger | `8aa1:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Black Sting Greatsword | `216ca:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Black Sting Greatsword | `8a9f:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Black Whisper | `17ea3:ZIA_Complete Pack.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Blackguard's Armor | `3bd17:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Blackguard's Boots | `3bd16:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Blackguard's Gloves | `3bd18:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Blackguard's Hood | `3bd19:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Blade of Sacrifice | `1082fc:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Blade of Woe | `108c88:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Blade of Woe | `108c89:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Blade of Woe | `478d2:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Blade of Woe | `478d3:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Blade of the Rourken | `63f44:SkyrimSewers.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Blades Armor | `10fb00:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Blades Armor | `850:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Blades Boots | `10faff:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Blades Boots | `84f:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Blades Gauntlets | `10fb01:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Blades Gauntlets | `851:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Blades Helmet | `10fb02:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Blades Helmet | `852:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Blades Priest Armor | `58:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Blades Remnant Armor | `b:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Blades Shield | `10fb03:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Blades Shield | `853:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Blades Sword | `173bb:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Blades Sword | `8f3:MoreCraftableEquipment.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bloodscythe | `3aa99:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bloodskal Blade | `3a4b5:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bloodthorn | `1090ef:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Blue Dragon Ninjato | `216c4:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Blue Dragon Ninjato | `22ca2:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Boar Stew | `99e:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Boiled Chitin Heavy Armor | `23301:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Boiled Chitin Heavy Armor | `23328:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Boiled Chitin Heavy Boots | `23300:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Boiled Chitin Heavy Boots | `23327:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Boiled Chitin Heavy Gauntlets | `23302:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Boiled Chitin Heavy Gauntlets | `23329:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Boiled Chitin Heavy Helmet | `23303:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Boiled Chitin Heavy Helmet | `2332a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Boiled Chitin Heavy Shield | `23304:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Boiled Chitin Heavy Shield | `2332b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Boiled Chitin Light Armor | `84f5d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Boiled Chitin Light Armor | `84f67:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |

### Boiled Chitin Light Boots to Corundum Ingot

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Boiled Chitin Light Boots | `84f5c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Boiled Chitin Light Boots | `84f66:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Boiled Chitin Light Gauntlets | `84f5e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Boiled Chitin Light Gauntlets | `84f68:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Boiled Chitin Light Helmet | `84f5f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Boiled Chitin Light Helmet | `84f69:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Boiled Chitin Light Shield | `84f60:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Boiled Chitin Light Shield | `84f6a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Boiled Creme Treat | `99f:Gourmet.esp` | Confectioner | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Boiled Leather Cuirass | `1d5b6:CommonClothes.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Boiled Leather Cuirass | `3383:CommonClothes.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bolar's Oathblade | `1090dd:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bonemold Armor | `38e9f:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bonemold Boots | `38e9e:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bonemold Gauntlets | `38ea0:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bonemold Guard Armor | `3d2de:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bonemold Guard Armor | `3d581:Dragonborn.esm` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bonemold Helmet | `38ea1:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bonemold Pauldron Armor | `2b059:Dragonborn.esm` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bonemold Pauldron Armor | `3d2df:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bonemold Shield | `38ea2:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Boots of the Old Gods | `109091:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bosmer Boots | `2391a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bosmer Bracers | `23925:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bosmer Coif | `238ff:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bosmer Coif | `2391c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bosmer Coif | `25a35:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bosmer Cuirass | `2391d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bosmer Engraved Boots | `23901:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bosmer Engraved Boots | `2391e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bosmer Engraved Bracers | `23904:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bosmer Engraved Bracers | `23921:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bosmer Engraved Coif | `23902:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bosmer Engraved Coif | `2391f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bosmer Engraved Coif | `25a36:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bosmer Engraved Cuirass | `23903:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bosmer Engraved Cuirass | `23920:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bosmer Engraved Helmet | `23905:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bosmer Engraved Helmet | `23922:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bosmer Engraved Hood | `23906:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bosmer Engraved Hood | `23923:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bosmer Helmet | `2392b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bosmer Hood | `2390f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bosmer Hood | `2392c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bosmer Reinforced Boots | `23909:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bosmer Reinforced Boots | `23926:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bosmer Reinforced Coif | `2390a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bosmer Reinforced Coif | `23927:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bosmer Reinforced Coif | `25a37:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bosmer Reinforced Cuirass | `2390b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bosmer Reinforced Cuirass | `23928:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bosmer Reinforced Gauntlets | `2390c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bosmer Reinforced Gauntlets | `23929:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bosmer Reinforced Helmet | `2390d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Bosmer Reinforced Helmet | `2392a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bow of the Hunt | `1090e8:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Braided Bread | `9a0:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Brass Graveaxe | `8c8:YokuWeapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Bread Loaf | `9a1:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Briarheart Geis | `109417:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Brigand Dwemer Breastplate | `2327e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Brigand Dwemer Breastplate | `23281:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Brigand Plate Harness | `23280:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Brigand Plate Harness | `23283:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Buckler of Ysgramor | `2147c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Buckler of Ysgramor | `2148c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Cabbage Potato Soup | `9a2:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Cabbage Soup | `9a3:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Cabbage and Tomato Soup | `9a4:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Camoran Saber | `492335:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Camoran Saber | `492336:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Captain's Cutlass | `112c7:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Captain's Cutlass | `12c6:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Captain's Sword | `3325:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Captain's Sword | `3326:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Carrot Soup | `9a6:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Cavalry Broadsword | `48ba:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Cavalry Broadsword | `48bc:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ceremonial Axe | `10910d:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ceremonial Sword | `10910e:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ceymallari | `14d64:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ceymallari | `14d65:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Chakram | `320d65:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Chakram | `446d64:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Chillrend | `108ca9:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Chillrend | `108caa:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Chillrend | `108cab:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Chillrend | `108cac:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Chillrend | `108cad:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Chillrend | `108cae:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Chillrend | `478d5:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Chillrend | `478d7:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Chitin Armor | `3a9d2:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Chitin Boots | `3a9d1:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Chitin Bracers | `3a9d3:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Chitin Heavy Armor | `3a9ce:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Chitin Heavy Boots | `3a9cd:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Chitin Heavy Gauntlets | `3a9cf:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Chitin Heavy Helmet | `3a9d0:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Chitin Helmet | `3a9d4:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Chitin Shield | `3a9d5:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Chrysamere | `6686:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Clam Chowder | `9a8:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| College of Winterhold Cloak | `816:MoreCraftableEquipment_CloaksandCapes.esp` | Haberdasher | Duplicate row of College of Winterhold Cloak. One row stays. This reference is here if the second copy is wanted back. |
| Colovian Composite Bow | `58d4:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Colovian Composite Bow | `58d5:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Colovian Dark Composite Bow | `58d0:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Colovian Dark Composite Bow | `58d6:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Cooked Beef | `99b:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Cooked Boar Meat | `99d:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Cooked Dog | `9a9:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Cooked Skeever | `9ce:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Corsair Armor | `814:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Corsair Armor | `84e:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Corsair Hood | `812:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Corsair Hood | `84f:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Corundum Ingot | `26d4d:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Corundum Ingot. One row stays. |
| Corundum Ingot | `272bf:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Corundum Ingot. One row stays. |
| Corundum Ingot | `272cb:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Corundum Ingot. One row stays. |

### Corundum Ingot to Deathbrand Gauntlets

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Corundum Ingot | `272d6:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Corundum Ingot. One row stays. |
| Corundum Ingot | `272e7:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Corundum Ingot. One row stays. |
| Corundum Ingot | `272f2:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Corundum Ingot. One row stays. |
| Corundum Ingot | `2733c:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Corundum Ingot. One row stays. |
| Corundum Ingot | `2734a:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Corundum Ingot. One row stays. |
| Corundum Ingot | `27358:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Corundum Ingot. One row stays. |
| Corundum Ingot | `3ec84:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Corundum Ingot. One row stays. |
| Crimson Archer Boots | `230fb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Crimson Archer Boots | `230ff:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Crimson Archer Cuirass | `230fc:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Crimson Archer Cuirass | `23100:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Crimson Archer Gloves | `230fd:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Crimson Archer Gloves | `23101:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Crossbow | `17ea0:Dawnguard.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Crow Greatsword | `22ca3:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Crow Greatsword | `22ca4:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Crow Sword | `22ca5:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Crow Sword | `22ca6:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Crowns' Sword | `80e:YokuWeapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Crowns' Sword | `84c:YokuWeapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Daedric Armor | `dd993:Skyrim.esm` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Armor | `eb0b5:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Arrow | `3987:Dawnguard.esm` | Woodwright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Battle Staff | `b74702:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Battle Staff | `c74707:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Battleaxe | `db8bf:Skyrim.esm` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Battleaxe | `eb85e:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Boots | `dd992:Skyrim.esm` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Boots | `eb0b4:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Bow | `108cf7:Skyrim.esm` | Woodwright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Bow | `108cfe:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Buckler | `21470:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Buckler | `21480:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Crescent | `216db:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Crescent | `216dc:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Dagger | `db8c0:Skyrim.esm` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Dagger | `eb85f:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Double Axe | `441024:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Double Axe | `441026:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Gauntlets | `dd994:Skyrim.esm` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Gauntlets | `eb0b6:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Greatsword | `db8c1:Skyrim.esm` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Greatsword | `eb860:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Halberd | `216b7:Immersive Weapons.esp` | Woodwright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Halberd | `5f528:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Helmet | `dd995:Skyrim.esm` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Helmet | `eb0b7:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Katana | `b74704:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Katana | `c74720:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Longsword | `b74701:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Longsword | `c74701:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Lord Boots | `2393d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Lord Boots | `23940:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Lord Cuirass | `2393e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Lord Cuirass | `23941:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Lord Gauntlets | `2393f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Lord Gauntlets | `23942:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Mace | `db8c2:Skyrim.esm` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Mace | `eb861:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Nodachi | `b74700:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Nodachi | `c7471f:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Quarterstaff | `a438:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Quarterstaff | `a439:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Shield | `dd996:Skyrim.esm` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Shield | `eb0b8:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Sword | `db8c3:Skyrim.esm` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Sword | `eb862:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Tanto | `b74706:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Tanto | `c74722:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Wakizashi | `b74705:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Wakizashi | `c74721:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric War Axe | `db8c4:Skyrim.esm` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric War Axe | `eb863:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Warhammer | `db8c5:Skyrim.esm` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Daedric Warhammer | `eb864:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dariit Arrow | `490d87:Immersive Weapons.esp` | Woodwright | Extra ammunition or an extra crossbow. Plain arrows, plain bolts, and one crossbow per metal stay. |
| Dark Brotherhood Cloak | `817:MoreCraftableEquipment_CloaksandCapes.esp` | Liverywright | Duplicate row of Dark Brotherhood Cloak. One row stays. This reference is here if the second copy is wanted back. |
| Dawnbreaker | `108ffc:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnbreaker | `16ab2:ZIA_Complete Pack.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnbreaker | `478d8:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dawnbreaker | `478da:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawngaurd Cloak | `815:MoreCraftableEquipment_CloaksandCapes.esp` | Liverywright | Duplicate row of Dawngaurd Cloak. One row stays. This reference is here if the second copy is wanted back. |
| Dawnguard Alik'r Armor | `45:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Armor | `17eb7:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Armor | `17eb8:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Armor | `17eb9:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Armor | `864:MoreCraftableEquipment.esp` | Platewright | Duplicate row of Dawnguard Armor. One row stays. This reference is here if the second copy is wanted back. |
| Dawnguard Armor | `865:MoreCraftableEquipment.esp` | Platewright | Duplicate row of Dawnguard Armor. One row stays. This reference is here if the second copy is wanted back. |
| Dawnguard Boots | `17eba:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Casual Armor | `198:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Executioner Armor | `17:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Full Helmet | `13e02:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Gauntlets | `17ebb:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Heavy Armor | `17eb5:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Heavy Armor | `17eb6:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Heavy Armor | `862:MoreCraftableEquipment.esp` | Platewright | Duplicate row of Dawnguard Heavy Armor. One row stays. This reference is here if the second copy is wanted back. |
| Dawnguard Heavy Boots | `14cc9:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Heavy Gauntlets | `14cc8:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Helmet | `13e03:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Hooded Helmet | `b8:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Hooded Helmet | `b9:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Hooded Helmet | `ba:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Hooded Helmet | `bb:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Horned Helmet | `1a6:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Hunter Armor | `1a2:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Priest Hood | `162:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Priest Robe | `82:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Rune Axe | `17eb3:Dawnguard.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Rune Hammer | `17eb4:Dawnguard.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Rune Shield | `17ec1:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Scholar Armor | `18:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Shield | `17ebc:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard War Axe | `17eb1:Dawnguard.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard War Axe | `8f4:MoreCraftableEquipment.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dawnguard Warhammer | `17eb2:Dawnguard.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dawnguard Warhammer | `8f5:MoreCraftableEquipment.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Deathbrand Armor | `24024:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Deathbrand Boots | `24023:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Deathbrand Gauntlets | `24025:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |

### Deathbrand Helm to Dragonplate Helmet

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Deathbrand Helm | `24026:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragon Bone | `2731d:Immersive Weapons.esp` |  | Dragon or Daedric material. Not smelted. Not found and not made. |
| Dragon Bone | `2731e:Immersive Weapons.esp` |  | Dragon or Daedric material. Not smelted. Not found and not made. |
| Dragon Bone | `2731f:Immersive Weapons.esp` |  | Dragon or Daedric material. Not smelted. Not found and not made. |
| Dragon Bone | `27320:Immersive Weapons.esp` |  | Dragon or Daedric material. Not smelted. Not found and not made. |
| Dragon Bone | `27321:Immersive Weapons.esp` |  | Dragon or Daedric material. Not smelted. Not found and not made. |
| Dragon Bone | `27322:Immersive Weapons.esp` |  | Dragon or Daedric material. Not smelted. Not found and not made. |
| Dragon Bone | `27323:Immersive Weapons.esp` |  | Dragon or Daedric material. Not smelted. Not found and not made. |
| Dragon Bone | `27324:Immersive Weapons.esp` |  | Dragon or Daedric material. Not smelted. Not found and not made. |
| Dragon Bone | `27325:Immersive Weapons.esp` |  | Dragon or Daedric material. Not smelted. Not found and not made. |
| Dragon Bone | `44847:Immersive Weapons.esp` |  | Dragon or Daedric material. Not smelted. Not found and not made. |
| Dragon Bone | `802:IA CBBE Patch.esp` |  | Dragon or Daedric material. Not smelted. Not found and not made. |
| Dragon Knight Gauntlets | `230d3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dragon Knight Gauntlets | `230dc:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragon Knight Heavy Armor | `230ce:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dragon Knight Heavy Armor | `230d7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragon Knight Heavy Boots | `230cd:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dragon Knight Heavy Boots | `230d6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragon Knight Heavy Helmet | `230d4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dragon Knight Heavy Helmet | `230dd:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragon Knight Heavy Shield | `230d5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dragon Knight Heavy Shield | `230de:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragon Knight Light Armor | `230cf:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dragon Knight Light Armor | `230d8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragon Knight Light Boots | `85fd4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragon Knight Light Boots | `85fd7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dragon Knight Light Gauntlets | `230d1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dragon Knight Light Gauntlets | `230da:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragon Knight Light Helmet | `85fd5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragon Knight Light Helmet | `85fd8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dragon Knight Light Shield | `85fd6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragon Knight Light Shield | `85fd9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dragon Knight Shield Bearer's Gauntlets | `230d2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dragon Knight Shield Bearer's Gauntlets | `230db:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbane | `1094d1:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbane | `1094d2:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbane | `1094d3:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbane | `1094d4:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbane | `1094d5:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Arrow | `6928:Dawnguard.esm` | Woodwright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Battleaxe | `17ea2:Dawnguard.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Battleaxe | `19823:Dawnguard.esm` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Bow | `17ea3:Dawnguard.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Bow | `19824:Dawnguard.esm` | Woodwright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Crown | `854:MoreCraftableEquipment.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Crown | `902:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Dagger | `17ea4:Dawnguard.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Dagger | `19825:Dawnguard.esm` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Boots | `21ff5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Boots | `22007:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Breastplate | `21ff7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Breastplate | `22009:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Classic Helm | `22001:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Classic Helm | `22012:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Classic Veiled Helm | `22002:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Classic Veiled Helm | `22013:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Claw Helm | `22003:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Claw Helm | `22014:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Claw Veiled Helm | `22004:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Claw Veiled Helm | `22015:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Gauntlets | `21ff9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Gauntlets | `2200b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Grand Helm | `21ffd:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Grand Helm | `2200e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Grand Veiled Helm | `21ffe:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Grand Veiled Helm | `2200f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Hood | `22005:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Hood | `22017:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Horned Helm | `21fff:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Horned Helm | `22010:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Horned Veiled Helm | `22000:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Horned Veiled Helm | `22011:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Shield | `22006:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Shield | `22018:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Stout Helm | `21ffb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Stout Helm | `2200d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Stout Veiled Helm | `21ffc:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Ebonsteel Stout Veiled Helm | `22016:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Greatsword | `17ea5:Dawnguard.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Greatsword | `19826:Dawnguard.esm` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Mace | `17ea6:Dawnguard.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Mace | `19827:Dawnguard.esm` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Sword | `17ea7:Dawnguard.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Sword | `19828:Dawnguard.esm` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone War Axe | `17ea8:Dawnguard.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone War Axe | `19829:Dawnguard.esm` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Warhammer | `17ead:Dawnguard.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonbone Warhammer | `1982a:Dawnguard.esm` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonguard Katana | `25d24:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dragonguard Katana | `25d25:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Buckler | `21471:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Buckler | `21481:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Heavy Boots | `4f3d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Heavy Boots | `ec76:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Heavy Gauntlets | `4f3f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Heavy Gauntlets | `ec75:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Heavy Hood | `4f41:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Heavy Hood | `ec73:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Heavy Robe | `4f3e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Heavy Robe | `ec74:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Light Boots | `232a1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Light Boots | `232a5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Light Gauntlets | `232a2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Light Gauntlets | `232a6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Light Hood | `232a3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Light Hood | `232a7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Light Robe | `232a4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Light Robe | `232a8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Unarmored Boots | `37311:Hothtrooper44_ArmorCompilation.esp` | Haberdasher | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Unarmored Gauntlets | `37310:Hothtrooper44_ArmorCompilation.esp` | Haberdasher | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Unarmored Hood | `3730f:Hothtrooper44_ArmorCompilation.esp` | Haberdasher | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonhide Unarmored Robe | `3730b:Hothtrooper44_ArmorCompilation.esp` | Liverywright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonplate Armor | `dd98e:Skyrim.esm` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonplate Armor | `eb0ba:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonplate Boots | `dd98d:Skyrim.esm` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonplate Boots | `eb0b9:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonplate Gauntlets | `dd98f:Skyrim.esm` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonplate Gauntlets | `eb0bb:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonplate Helmet | `dd990:Skyrim.esm` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |

### Dragonplate Helmet to Dwarven Quarterstaff

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Dragonplate Helmet | `eb0bc:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonplate Shield | `dd991:Skyrim.esm` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonplate Shield | `eb0bd:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Armor | `dca14:Skyrim.esm` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Armor | `eb0bf:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Boots | `dca13:Skyrim.esm` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Boots | `eb0be:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Boots | `21ff6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Boots | `22008:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Classic Helm | `84f20:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Classic Helm | `84f39:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Classic Veiled Helm | `84f38:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Classic Veiled Helm | `84f3a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Claw Helm | `84f37:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Claw Helm | `84f3b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Claw Veiled Helm | `84f36:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Claw Veiled Helm | `84f3c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Cuirass | `21ff8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Cuirass | `2200a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Gloves | `21ffa:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Gloves | `2200c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Grand Helm | `84f35:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Grand Helm | `84f3d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Grand Veiled Helm | `84f34:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Grand Veiled Helm | `84f3e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Hood | `84f2f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Hood | `84f43:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Horned Helm | `84f33:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Horned Helm | `84f3f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Horned Veiled Helm | `84f32:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Horned Veiled Helm | `84f40:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Shield | `84f2e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Shield | `84f44:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Stout Helm | `84f31:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Stout Helm | `84f41:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Stout Veiled Helm | `84f30:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Ebonsteel Stout Veiled Helm | `84f42:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Gauntlets | `dca15:Skyrim.esm` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Gauntlets | `eb0c2:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Helmet | `dca16:Skyrim.esm` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Helmet | `eb0c3:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Shield | `dca17:Skyrim.esm` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonscale Shield | `eb0c4:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Anlace | `910:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Anlace | `916:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Arrow | `6908:Immersive Weapons.esp` | Woodwright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Battleaxe | `af29:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Battleaxe | `af2a:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Bow | `4915:Immersive Weapons.esp` | Woodwright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Bow | `4917:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Dagger | `902:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Dagger | `911:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Greatsword | `a455:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Greatsword | `a456:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Katana | `8963:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Katana | `8964:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Mace | `998d:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Mace | `998e:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Nodachi | `7913:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Nodachi | `7914:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Saber | `904:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Saber | `912:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Scythe | `b48f:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Scythe | `b490:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Sword | `83fc:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Sword | `83fe:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Tanto | `905:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Tanto | `906:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel War Axe | `1907:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel War Axe | `1909:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Warhammer | `2901:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Dragonsteel Warhammer | `2903:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dremora Halberd | `1219b:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dremora Halberd | `216b6:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dukaan | `250e5:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Duke's Longsword | `7406:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Duke's Longsword | `7407:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Duke's Sword | `740f:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Duke's Sword | `7410:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Armor | `eb124:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Battleaxe | `eb865:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Black Bow of Fate | `3a9e5:Dragonborn.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Boots | `eb0ca:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Bow | `108d00:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Buckler | `21472:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dwarven Buckler | `21482:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Crossbow | `17eaf:Dawnguard.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Dagger | `eb866:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Gauntlets | `eb1e3:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Greatsword | `eb867:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Helmet | `eb2be:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Mace | `eb868:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Mage Heavy Boots | `5a2a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dwarven Mage Heavy Boots | `5a2e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Mage Heavy Gauntlets | `5a2c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dwarven Mage Heavy Gauntlets | `5a30:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Mage Heavy Hood | `5a2d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dwarven Mage Heavy Hood | `5a31:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Mage Heavy Robe | `5a2b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dwarven Mage Heavy Robe | `5a2f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Mage Light Boots | `2329d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dwarven Mage Light Boots | `232a9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Mage Light Gauntlets | `2329e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dwarven Mage Light Gauntlets | `232aa:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Mage Light Hood | `2329f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dwarven Mage Light Hood | `232ab:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Mage Light Robe | `232a0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dwarven Mage Light Robe | `232ac:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Metal Ingot | `10dd2a:Skyrim.esm` |  | Duplicate smelt or tan row for Dwarven Metal Ingot. One row stays. |
| Dwarven Metal Ingot | `10dd2b:Skyrim.esm` |  | Duplicate smelt or tan row for Dwarven Metal Ingot. One row stays. |
| Dwarven Metal Ingot | `10dd2c:Skyrim.esm` |  | Duplicate smelt or tan row for Dwarven Metal Ingot. One row stays. |
| Dwarven Metal Ingot | `10dd2d:Skyrim.esm` |  | Duplicate smelt or tan row for Dwarven Metal Ingot. One row stays. |
| Dwarven Metal Ingot | `10fbd9:Skyrim.esm` |  | Duplicate smelt or tan row for Dwarven Metal Ingot. One row stays. |
| Dwarven Metal Ingot | `272cd:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Dwarven Metal Ingot. One row stays. |
| Dwarven Metal Ingot | `2730c:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Dwarven Metal Ingot. One row stays. |
| Dwarven Metal Ingot | `2733b:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Dwarven Metal Ingot. One row stays. |
| Dwarven Metal Ingot | `2cef2:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Dwarven Metal Ingot. One row stays. |
| Dwarven Quarterstaff | `940c:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Dwarven Quarterstaff | `940d:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |

### Dwarven Shield to Ebony Scimitar

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Dwarven Shield | `eb3c6:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Sword | `eb869:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven War Axe | `f46bb:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Dwarven Warhammer | `f46bf:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Eastern Dwemer Longsword | `216be:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Eastern Dwemer Longsword | `b74710:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Eastern Dwemer Sword | `216bd:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Eastern Dwemer Sword | `b74711:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Eastern Dwemer War Axe | `216bc:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Eastern Dwemer War Axe | `b74712:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebon-Scale Armor | `93b:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebon-Scale Armor | `93f:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebon-Scale Bezubands | `93d:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebon-Scale Bezubands | `941:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebon-Scale Boots | `93c:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebon-Scale Boots | `940:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebon-Scale Helmet | `93e:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebon-Scale Helmet | `942:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Armor | `eb448:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Battle Staff | `b74709:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Battle Staff | `c74708:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebony Battleaxe | `f46b8:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Blade | `478db:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebony Blade | `478dd:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Blade | `6921:ZIA_Complete Pack.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Blade | `d80a4:ZIA_Complete Pack.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Boots | `eb3c8:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Bow | `108d01:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Buckler | `21473:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebony Buckler | `21483:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Cutlass | `c7472b:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Cutlass | `c7472c:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebony Dadao | `2414:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebony Dadao | `4213:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Dagger | `f46b9:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Double Axe | `22ca0:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebony Double Axe | `441018:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Gauntlets | `eb478:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Greatsword | `f46ba:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Hammer | `216e6:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebony Hammer | `216e7:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Helmet | `eb4a5:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Ingot | `272b4:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `272ba:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `272bc:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `272bd:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `272c8:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `272cc:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `272ce:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `272d3:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `272d7:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `272dd:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `272de:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `272e6:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `272e8:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `272f9:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `272fb:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `27315:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `27316:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `27317:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `27318:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `27319:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `2731c:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `27326:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `27330:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `27331:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `27335:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `27337:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `27338:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `2733e:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `27340:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `2734d:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `2734e:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `27356:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `2735a:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `2735b:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `2735e:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `2735f:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `2cef5:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `2cef6:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `3ec7e:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `3ec81:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `3ec87:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `3ec88:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `3ec8a:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `42290:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `44dab:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `478d4:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `478dc:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `478e0:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `478e3:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `478e6:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `478e8:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `478ec:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Ingot | `478ef:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Ebony Ingot. One row stays. |
| Ebony Longsword | `b74707:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Longsword | `c74703:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebony Mace | `f46bc:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Mage Heavy Boots | `2394f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebony Mage Heavy Boots | `23957:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Mage Heavy Gloves | `23951:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebony Mage Heavy Gloves | `23959:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Mage Heavy Hood | `23952:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebony Mage Heavy Hood | `2395a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Mage Heavy Robe | `23950:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebony Mage Heavy Robe | `23958:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Mage Light Boots | `23953:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebony Mage Light Boots | `2395b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Mage Light Gloves | `23955:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebony Mage Light Gloves | `2395d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Mage Light Hood | `23956:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebony Mage Light Hood | `2395e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Mage Light Robe | `23954:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebony Mage Light Robe | `2395c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Mail | `108ff4:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Mail | `4e0b:ZIA_Complete Pack.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Quarterstaff | `940a:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ebony Quarterstaff | `940b:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Scimitar | `1246:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |

### Ebony Scimitar to Falkreath Guard's Shield

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Ebony Scimitar | `24017:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Shield | `eb4a7:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Sword | `f46bd:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony War Axe | `f46be:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ebony Warhammer | `f46c0:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Eduj | `10910a:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Eidar Cheese Fondue | `814:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Eidar Cheese Fondue | `8b5:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Eidar Cheese Fondue | `9ae:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Eidar Cheese Fondue | `9af:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Eidar Cheese Fondue | `9b0:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Einherjar Brigandine Dark Boots | `3e39:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Einherjar Brigandine Dark Boots | `3e3c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Einherjar Brigandine Dark Cuirass | `3e50:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Einherjar Brigandine Dark Cuirass | `3e54:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Einherjar Brigandine Dark Gauntlets | `3e3f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Einherjar Brigandine Dark Gauntlets | `3e45:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Einherjar Brigandine Dark Hood | `3e49:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Einherjar Brigandine Dark Hood | `3e4d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Einherjar Brigandine Light Boots | `3e3a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Einherjar Brigandine Light Boots | `3e3d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Einherjar Brigandine Light Bracers | `3e40:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Einherjar Brigandine Light Bracers | `3e46:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Einherjar Brigandine Light Cuirass | `3e51:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Einherjar Brigandine Light Cuirass | `3e55:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Einherjar Brigandine Light Hood | `3e4a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Einherjar Brigandine Light Hood | `3e4e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Einherjar Plate Dark Boots | `12e2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Einherjar Plate Dark Boots | `184c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Einherjar Plate Dark Cuirass | `1855:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Einherjar Plate Dark Cuirass | `8042:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Einherjar Plate Dark Gauntlets | `184f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Einherjar Plate Dark Gauntlets | `8044:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Einherjar Plate Dark Hood | `1852:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Einherjar Plate Dark Hood | `8043:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Einherjar Plate Light Boots | `184d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Einherjar Plate Light Boots | `8045:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Einherjar Plate Light Cuirass | `12e7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Einherjar Plate Light Cuirass | `1856:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Einherjar Plate Light Gauntlets | `12e1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Einherjar Plate Light Gauntlets | `1850:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Einherjar Plate Light Hood | `12e5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Einherjar Plate Light Hood | `1853:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Armor | `eb785:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Battleaxe | `f46c1:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Boots | `eb52d:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Bow | `108d02:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Dagger | `f46c2:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Double Axe | `441013:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Elven Double Axe | `44101b:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Gauntlets | `eb786:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Gilded Armor | `dca0a:Skyrim.esm` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Elven Gilded Armor | `eb78a:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Great Blade | `22c92:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Great Blade | `22c93:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Elven Great Blood Blade | `22c90:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Great Blood Blade | `22c91:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Elven Great Wings Blade | `22c8e:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Great Wings Blade | `22c8f:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Elven Greatsword | `f46c3:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Hawk Bow | `9eda:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Elven Hawk Bow | `9edb:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Helmet | `eb787:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Light Armor | `dd3:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Light Boots | `dd2:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Light Gauntlets | `dd4:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Light Helmet | `dd5:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Mace | `f46c4:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Quarterstaff | `9408:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Elven Quarterstaff | `9409:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Shield | `eb788:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Steel Sword | `216bf:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Elven Steel Sword | `b7470f:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Sword | `f46c5:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven War Axe | `f46c6:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Elven Warhammer | `f46c7:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Emerald | `46dfb:Immersive Weapons.esp` |  | Breaks down a weapon this file cuts, so its input is never found or made, and it would hand any Platewright Gold Ore or a gem at novice. Not found and not made. |
| Emerald Gemstone Bow | `2acb:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Emerald Gemstone Bow | `2ace:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Emperor's Boots | `1307:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Emperor's Cuirass | `1308:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Emperor's Gauntlets | `1309:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Emperor's Helmet | `130a:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Emperor's Shield | `1306:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Enhanced Crossbow | `17ea1:Dawnguard.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Enhanced Crossbow | `f80d:Dawnguard.esm` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Enhanced Dwarven Crossbow | `17eb0:Dawnguard.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Enhanced Dwarven Crossbow | `f80f:Dawnguard.esm` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ethereal Axestaff | `394a:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ethereal Axestaff | `394d:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Executioner Double Axe | `441011:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Executioner Double Axe | `441019:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Executioner's Hook | `96d64:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Executioner's Hook | `96d65:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Exotic Arrow | `216c7:Immersive Weapons.esp` | Woodwright | Extra ammunition or an extra crossbow. Plain arrows, plain bolts, and one crossbow per metal stay. |
| Exotic Bow | `1850:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Exotic Bow | `216c6:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Exploding Dwarven Bolt of Fire | `f80a:Dawnguard.esm` | Woodwright | Extra ammunition or an extra crossbow. Plain arrows, plain bolts, and one crossbow per metal stay. |
| Exploding Dwarven Bolt of Ice | `f80b:Dawnguard.esm` | Woodwright | Extra ammunition or an extra crossbow. Plain arrows, plain bolts, and one crossbow per metal stay. |
| Exploding Dwarven Bolt of Shock | `f80c:Dawnguard.esm` | Woodwright | Extra ammunition or an extra crossbow. Plain arrows, plain bolts, and one crossbow per metal stay. |
| Exploding Steel Bolt of Fire | `f807:Dawnguard.esm` | Woodwright | Extra ammunition or an extra crossbow. Plain arrows, plain bolts, and one crossbow per metal stay. |
| Exploding Steel Bolt of Ice | `f808:Dawnguard.esm` | Woodwright | Extra ammunition or an extra crossbow. Plain arrows, plain bolts, and one crossbow per metal stay. |
| Exploding Steel Bolt of Shock | `f809:Dawnguard.esm` | Woodwright | Extra ammunition or an extra crossbow. Plain arrows, plain bolts, and one crossbow per metal stay. |
| Falkreath Armor | `d9d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Falkreath Armor | `dd0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falkreath Blade | `216e3:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Falkreath Blade | `216e4:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falkreath Boots | `d9a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Falkreath Boots | `dce:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falkreath Crown | `d9c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Falkreath Crown | `dd1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falkreath Gauntlets | `d9e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Falkreath Gauntlets | `dd2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falkreath Guard's Armor | `10fb08:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falkreath Guard's Armor | `8b1:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Falkreath Guard's Helmet | `10fb10:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falkreath Guard's Helmet | `8b9:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Falkreath Guard's Shield | `10fb19:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falkreath Guard's Shield | `8c1:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |

### Falkreath Helmet to Glacial Crystal Light Shield

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Falkreath Helmet | `d9f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Falkreath Helmet | `dd3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falkreath Ranger Helmet | `135:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falkreath Shield | `da0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Falkreath Shield | `dd4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falkreath Warhammer | `216c8:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Falkreath Warhammer | `e00:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Fallen Companion Armor | `4d:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Fallen Companion Boots | `4c:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Fallen Companion Gauntlets | `4e:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falmer Armor | `1730e:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falmer Boots | `172e7:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falmer Bow | `108d03:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falmer Double Axe | `44014:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Falmer Double Axe | `44101c:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falmer Gauntlets | `1730f:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falmer Hardened Armor | `128aa:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falmer Hardened Armor | `882:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Falmer Hardened Boots | `128a9:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falmer Hardened Boots | `87d:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Falmer Hardened Gauntlets | `128ab:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falmer Hardened Gauntlets | `883:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Falmer Hardened Helm | `128ac:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falmer Hardened Helm | `884:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Falmer Heavy Armor | `17ebe:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falmer Heavy Boots | `17ebd:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falmer Heavy Gauntlets | `17ebf:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falmer Heavy Helm | `17ec0:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falmer Helmet | `17319:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falmer Shield | `1731a:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falmer Sword | `108ba2:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Falmer War Axe | `108ba3:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Felmod | `9f02c:ZIA_Complete Pack.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Firiniel's End | `108c8a:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Fishing Pole - Crude | `1f24f:FishingInSkyrim.esp` | Woodwright | The fishing mod's pole. The fisher page plans Thornswood-Content.esp's three poles and says the fishing mod's rows are not the plan; only ours fish (TOOLS in the gamemode). Not found and not made (issue #1766). |
| Fishing Pole - Fine | `2180d:FishingInSkyrim.esp` | Woodwright | The fishing mod's pole. The fisher page plans Thornswood-Content.esp's three poles and says the fishing mod's rows are not the plan; only ours fish (TOOLS in the gamemode). Not found and not made (issue #1766). |
| Fishing Pole - Master | `1f252:FishingInSkyrim.esp` | Woodwright | The fishing mod's pole. The fisher page plans Thornswood-Content.esp's three poles and says the fishing mod's rows are not the plan; only ours fish (TOOLS in the gamemode). Not found and not made (issue #1766). It also asked for dragon bone, which is cut. |
| Fleur De Lys | `216dd:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Fleur De Lys | `216de:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Forebears' Saber | `816:YokuWeapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Forebears' Saber | `84b:YokuWeapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Fork of Horripilation | `88182d:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Forsworn Armor | `10948c:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Forsworn Armor | `a:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Forsworn Arrow | `3f1ef:Immersive Weapons.esp` | Woodwright | Extra ammunition or an extra crossbow. Plain arrows, plain bolts, and one crossbow per metal stay. |
| Forsworn Arrow | `8f1:MoreCraftableEquipment.esp` | Woodwright | Extra ammunition or an extra crossbow. Plain arrows, plain bolts, and one crossbow per metal stay. |
| Forsworn Axe | `109489:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Forsworn Bonemold | `6c:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Forsworn Boots | `10948d:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Forsworn Bow | `10948a:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Forsworn Bow | `8fb:MoreCraftableEquipment.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Forsworn Gauntlets | `10948e:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Forsworn Headdress | `10948f:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Forsworn Sword | `10948b:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Froki's Bow | `109109:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Fur Armor | `10e868:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Fur Armor | `10e869:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Fur Armor | `10e86a:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Fur Armor | `10e86b:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Fur Armor | `845:MoreCraftableEquipment.esp` | Platewright | Duplicate row of Fur Armor. One row stays. This reference is here if the second copy is wanted back. |
| Fur Armor | `846:MoreCraftableEquipment.esp` | Platewright | Duplicate row of Fur Armor. One row stays. This reference is here if the second copy is wanted back. |
| Fur Armor | `847:MoreCraftableEquipment.esp` | Platewright | Duplicate row of Fur Armor. One row stays. This reference is here if the second copy is wanted back. |
| Fur Boots | `10e879:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Fur Bracers | `10e86c:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Fur Cloak (Black) | `808:MoreCraftableEquipment_CloaksandCapes.esp` | Haberdasher | Duplicate row of Fur Cloak (Black). One row stays. This reference is here if the second copy is wanted back. |
| Fur Cloak (Brown) | `809:MoreCraftableEquipment_CloaksandCapes.esp` | Haberdasher | Duplicate row of Fur Cloak (Brown). One row stays. This reference is here if the second copy is wanted back. |
| Fur Cloak (Snowy Sabre) | `80a:MoreCraftableEquipment_CloaksandCapes.esp` | Haberdasher | Duplicate row of Fur Cloak (Snowy Sabre). One row stays. This reference is here if the second copy is wanted back. |
| Fur Cloak (Vale Sabre) | `80b:MoreCraftableEquipment_CloaksandCapes.esp` | Haberdasher | Duplicate row of Fur Cloak (Vale Sabre). One row stays. This reference is here if the second copy is wanted back. |
| Fur Cloak (White) | `807:MoreCraftableEquipment_CloaksandCapes.esp` | Haberdasher | Duplicate row of Fur Cloak (White). One row stays. This reference is here if the second copy is wanted back. |
| Fur Gauntlets | `10e87b:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Fur Gauntlets | `8da:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Fur Helmet | `10e86d:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Fur Shoes | `10e867:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Fur Shoes | `843:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Garlic Bread | `a12:HearthFires.esm` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Gauldur Blackblade | `1090de:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Gauldur Blackblade | `1090df:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Gauldur Blackblade | `1090e0:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Gauldur Blackblade | `1090e1:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Gauldur Blackblade | `1090e2:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Gauldur Blackbow | `1090e3:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Gauldur Blackbow | `1090e4:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Gauldur Blackbow | `1090e5:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Gauldur Blackbow | `1090e6:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Gauldur Blackbow | `1090e7:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Gauntlets of the Old Gods | `109092:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| General Tullius' Armor | `104dbf:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| General Tullius' Armor | `9dd:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| General's Sword | `1300:DIS_Heavy_Legion.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ghostblade | `109402:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Giant Boots | `8ae:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Giant Boots | `9d9:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Giant Bracers | `8b0:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Giant Bracers | `9db:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Giant Clothes | `8af:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Giant Clothes | `9da:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Gildergreen Heavy Aegis | `8b0f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Gildergreen Heavy Aegis | `8b10:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Gildergreen Light Aegis | `85a53:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Gildergreen Light Aegis | `85a55:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glacial Crystal Heavy Armor | `23306:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Glacial Crystal Heavy Armor | `2332d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glacial Crystal Heavy Boots | `23305:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Glacial Crystal Heavy Boots | `2332c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glacial Crystal Heavy Gauntlets | `23307:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Glacial Crystal Heavy Gauntlets | `2332e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glacial Crystal Heavy Helmet | `23308:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Glacial Crystal Heavy Helmet | `2332f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glacial Crystal Heavy Shield | `23309:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Glacial Crystal Heavy Shield | `23330:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glacial Crystal Light Armor | `84f62:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Glacial Crystal Light Armor | `84f6c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glacial Crystal Light Boots | `84f61:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Glacial Crystal Light Boots | `84f6b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glacial Crystal Light Gauntlets | `84f63:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Glacial Crystal Light Gauntlets | `84f6d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glacial Crystal Light Helmet | `84f64:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Glacial Crystal Light Helmet | `84f6e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glacial Crystal Light Shield | `84f65:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |

### Glacial Crystal Light Shield to Heavy Painted Round Shield

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Glacial Crystal Light Shield | `84f6f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glass Armor | `eb7a1:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glass Battle Staff | `c74709:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Glass Battle Staff | `c74742:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glass Battleaxe | `f46b1:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glass Boots | `eb78e:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glass Bow | `108d04:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glass Bow of the Stag Prince | `3d123:Dragonborn.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glass Buckler | `21474:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Glass Buckler | `21484:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glass Dagger | `f46b2:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glass Double Axe | `441016:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Glass Double Axe | `44101e:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glass Gauntlets | `eb7a6:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glass Greatsword | `f46b3:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glass Helmet | `eb7a7:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glass Mace | `f46b4:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glass Quarterstaff | `a43a:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Glass Quarterstaff | `a43b:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glass Scimitar | `b7470d:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glass Scimitar | `c7471e:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Glass Shield | `eb7a9:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glass Sword | `f46b5:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glass War Axe | `f46b6:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glass Warhammer | `f46b7:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Gloved Hide Bracers | `15f:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Gloves of the Pugilist | `10a06e:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Glowing Mushroom Stew | `9c5:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Goat Cheese Fondue | `8b4:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Goat Cheese Fondue | `9aa:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Goat Cheese Fondue | `9ab:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Goat Cheese Fondue | `9ac:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Goat Cheese Fondue | `f431f:Skyrim.esm` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Goat Roast | `9b1:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Goat Stew | `9b2:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Gold Ingot | `2734f:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Gold Ingot. One row stays. |
| Goldbrand | `6bf2:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Gourd Soup | `9b3:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Grand Staff of Corrosion | `2a8166:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Alt_Baleful4_Spell_DireDamageEquipment). Not found and not made. |
| Grand Staff of Illusions | `2a817f:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Simulacrum3_Spell_GreaterSimulacrum). Not found and not made. |
| Grand Staff of Vipers | `17768:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Res_Poison4_Spell_ToxicCloud). Not found and not made. |
| Grand Staff of Vulnerability | `2a8167:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Alt_Breach4_Spell_DireWeaknessToElements). Not found and not made. |
| Grand Staff of the Damned | `2a8188:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_TempDamage4_Spell_Dirge). Not found and not made. |
| Gray-Scale Armor | `929:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Gray-Scale Armor | `92d:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Gray-Scale Armor | `943:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Gray-Scale Bezubands | `92b:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Gray-Scale Bezubands | `92f:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Gray-Scale Boots | `92a:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Gray-Scale Boots | `92e:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Gray-Scale Helmet | `92c:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Gray-Scale Helmet | `930:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Great Daedric Crescent | `216d9:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Great Daedric Crescent | `216da:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Great Riders Blade | `216f2:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Great Riders Blade | `216f3:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Greater Staff of Vipers | `17767:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Res_Poison3_Spell_BlackHand). Not found and not made. |
| Greater Staff of the Sun | `bae31:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Res_Sun4_Spell_Sunstorm). Not found and not made. |
| Greyblade | `216df:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Greyblade | `216e0:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Grilled Chicken Breast | `9a7:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Grilled Leeks | `9bb:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Guardian's Longsword | `388c:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Guardian's Longsword | `388d:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Guardian's Sword | `4e22:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Guardian's Sword | `4e23:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Guild Master's Armor | `104dbc:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Guild Master's Armor | `8e5:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Guild Master's Armor | `912:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Guild Master's Boots | `104db8:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Guild Master's Boots | `8e4:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Guild Master's Boots | `911:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Guild Master's Gloves | `104dbd:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Guild Master's Gloves | `8e6:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Guild Master's Gloves | `913:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Guild Master's Hood | `104dbe:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Guild Master's Hood | `8e7:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Guild Master's Hood | `914:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Halendo Armor | `859:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Halendo Armor | `88e:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Harkon's Sword | `e8f0:Dawnguard.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Headsman's Axe | `8f6:MoreCraftableEquipment.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Headsman's Axe | `91d:MoreCraftableEquipment.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Jorrvaskr Shield | `590d4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Heavy Jorrvaskr Shield | `590dc:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Jorrvaskr Shield | `590dd:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Jorrvaskr Shield | `590de:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Jorrvaskr Shield | `590df:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Jorrvaskr Shield | `590e0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Jorrvaskr Shield | `590e1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Jorrvaskr Shield | `5d7a9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Body Shield | `20dd5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Heavy Painted Body Shield | `20dec:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Body Shield | `20ded:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Body Shield | `20dee:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Body Shield | `20def:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Body Shield | `20df2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Body Shield | `20df4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Body Shield | `20df5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Body Shield | `20df6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Body Shield | `7ed61:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Body Shield | `7ed62:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Body Shield | `7ed63:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Body Shield | `7ed64:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Kite Shield | `20dd6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Heavy Painted Kite Shield | `20df0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Kite Shield | `20df1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Kite Shield | `63004:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Kite Shield | `63010:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Kite Shield | `63015:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Kite Shield | `6301b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Kite Shield | `6301c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Kite Shield | `63027:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Kite Shield | `63028:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Kite Shield | `63033:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Kite Shield | `63034:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Round Shield | `20dd8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Heavy Painted Round Shield | `62ff8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Round Shield | `7edbb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |

### Heavy Painted Round Shield to Heavy Target Shield

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Heavy Painted Round Shield | `7edc1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Round Shield | `7edc7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Round Shield | `7edcd:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Round Shield | `7edd3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Round Shield | `7edd9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Round Shield | `7eddf:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Round Shield | `7ede5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Round Shield | `7edeb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Round Shield | `7edf1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Round Shield | `7edf7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Round Shield | `7edfd:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Round Shield | `7ee03:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Round Shield | `7ee09:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Painted Round Shield | `7ee0f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Skyforge Shield | `214a9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Heavy Skyforge Shield | `214b2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Body Shield | `20dff:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Body Shield | `5f8f0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Heavy Spiked Body Shield | `7ed6c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Body Shield | `7ed70:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Body Shield | `7ed74:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Body Shield | `7ed78:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Body Shield | `7ed7c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Body Shield | `7ed80:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Body Shield | `7ed84:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Body Shield | `7ed88:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Body Shield | `7ed8c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Body Shield | `7ed90:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Body Shield | `7ed91:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Kite Shield | `20de0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Kite Shield | `20de1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Kite Shield | `5f8f1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Heavy Spiked Kite Shield | `63009:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Kite Shield | `6300e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Kite Shield | `63013:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Kite Shield | `63019:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Kite Shield | `6301e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Kite Shield | `63025:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Kite Shield | `6302a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Kite Shield | `63031:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Kite Shield | `63036:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Round Shield | `5f8ef:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Heavy Spiked Round Shield | `62ffa:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Round Shield | `7edb9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Round Shield | `7edbf:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Round Shield | `7edc5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Round Shield | `7edcb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Round Shield | `7edd1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Round Shield | `7edd7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Round Shield | `7eddd:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Round Shield | `7ede3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Round Shield | `7ede9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Round Shield | `7edef:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Round Shield | `7edf5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Round Shield | `7edfb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Round Shield | `7ee01:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Round Shield | `7ee07:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Spiked Round Shield | `7ee0d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Body Shield | `5f8ed:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Heavy Splinted Body Shield | `62ff6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Body Shield | `7ed6a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Body Shield | `7ed6e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Body Shield | `7ed72:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Body Shield | `7ed76:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Body Shield | `7ed7a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Body Shield | `7ed7e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Body Shield | `7ed82:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Body Shield | `7ed86:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Body Shield | `7ed8a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Body Shield | `7ed8e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Body Shield | `7ed93:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Kite Shield | `20de6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Kite Shield | `20de7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Kite Shield | `5f8ee:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Heavy Splinted Kite Shield | `63007:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Kite Shield | `6300c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Kite Shield | `63011:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Kite Shield | `63017:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Kite Shield | `63020:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Kite Shield | `63023:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Kite Shield | `6302c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Kite Shield | `6302f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Kite Shield | `63038:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Round Shield | `5f8ea:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Heavy Splinted Round Shield | `62ffd:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Round Shield | `7edb7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Round Shield | `7edbd:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Round Shield | `7edc3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Round Shield | `7edc9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Round Shield | `7edcf:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Round Shield | `7edd5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Round Shield | `7eddb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Round Shield | `7ede1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Round Shield | `7ede7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Round Shield | `7eded:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Round Shield | `7edf3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Round Shield | `7edf9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Round Shield | `7edff:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Round Shield | `7ee05:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Splinted Round Shield | `7ee0b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59154:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59155:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59156:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59157:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59158:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59159:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5915a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5915b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5915c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5915d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5915e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5915f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59160:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59161:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59162:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59163:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59164:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59165:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59166:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |

### Heavy Target Shield to Hunter Bracers

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Heavy Target Shield | `59167:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59168:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59169:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5916a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5916b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5916c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5916d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5916e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5916f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59170:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59171:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59172:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59173:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59174:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59175:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59176:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59177:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59178:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59179:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5917a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5917b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5917c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5917d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5917e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5917f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59180:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59181:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59182:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59183:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59185:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59186:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59187:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59188:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `59189:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5918a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5918b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5918c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heavy Target Shield | `5f8eb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Hedge Knight Armor | `da2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Hedge Knight Armor | `dd6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hedge Knight Boots | `da1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Hedge Knight Boots | `dd5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hedge Knight Gauntlets | `da3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Hedge Knight Gauntlets | `dd7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hedge Knight Helmet | `da4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Hedge Knight Helmet | `dd8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Helm of Yngol | `1090fd:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Helmet of the Old Gods | `109093:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heroic Imperial Armor | `5a1d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra Imperial shape beyond one heavy set and one light set. Not found and not made. |
| Heroic Imperial Armor | `5a7b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heroic Imperial Boots | `5a1c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra Imperial shape beyond one heavy set and one light set. Not found and not made. |
| Heroic Imperial Boots | `5a7a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heroic Imperial Bracers | `5a1e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra Imperial shape beyond one heavy set and one light set. Not found and not made. |
| Heroic Imperial Bracers | `5a7c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heroic Imperial Helmet | `5a7d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heroic Imperial Helmet | `8c651:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra Imperial shape beyond one heavy set and one light set. Not found and not made. |
| Heroic Stormcloak Armor | `ab70:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heroic Stormcloak Boots | `ab71:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heroic Stormcloak Gauntlets | `ab6f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Heroic Stormcloak Helmet | `ab6e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hevnoraak | `109105:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hide Armor | `adbd5:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hide Boots | `adbd4:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hide Bracers | `adbd6:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hide Buckler | `21475:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Hide Buckler | `21485:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hide Helmet | `adbd7:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hide Shield | `10e94d:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Highwayman Mail | `2327f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Highwayman Mail | `23282:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hjaalmarch Guard Cloak | `80e:MoreCraftableEquipment_CloaksandCapes.esp` | Liverywright | Duplicate row of Hjaalmarch Guard Cloak. One row stays. This reference is here if the second copy is wanted back. |
| Hjaalmarch Guard's Armor | `10fb09:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hjaalmarch Guard's Armor | `8b2:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Hjaalmarch Guard's Helmet | `10fb12:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hjaalmarch Guard's Helmet | `133:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hjaalmarch Guard's Helmet | `8bb:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Hjaalmarch Guard's Shield | `10fb1a:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hjaalmarch Guard's Shield | `8c2:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Hlardfen | `f21c:ZIA_Complete Pack.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hollow Blade | `216e1:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Hollow Blade | `216e2:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Honed Ancient Nord Battleaxe | `1082c6:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Honed Ancient Nord Greatsword | `1082c8:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Honed Ancient Nord Sword | `1082ca:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Honed Draugr War Axe | `1082cc:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Honed Falmer Double Axe | `3abd0:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Honed Falmer Double Axe | `3abd1:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Honed Nordic War Pick | `3a104:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Honed Nordic War Pick | `3a105:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Honed Silver Battle Staff | `b74716:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Honed Silver Battle Staff | `c7470a:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Honed Silver Battleaxe | `b74718:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Honed Silver Battleaxe | `c74715:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Honed Silver Longsword | `b74715:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Honed Silver Longsword | `c74704:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Honed Silver Scimitar | `b7471b:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Honed Silver Scimitar | `c7471b:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Honed Silver War Axe | `b74719:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Honed Silver War Axe | `c74714:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Honed Steel Nordic Spear | `3abce:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Honed Steel Nordic Spear | `3abcf:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Honey Nut Treat | `9b4:Gourmet.esp` | Confectioner | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Honorblade of Whiterun | `40ea1:SkyrimSewers.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hooded Steel Helmet | `12b:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hooded Steel Helmet | `12d:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Horker Loaf | `9b5:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Horker Stew | `9eb:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Horksbane | `3a9e3:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Horse Haunch | `a09:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Hot Blood | `22c8c:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hot Blood | `22c8d:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Housecarl's Greatsword | `216e8:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Housecarl's Greatsword | `216e9:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hunter Armor | `3888:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Hunter Armor | `388d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hunter Boots | `3886:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Hunter Boots | `388a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Hunter Bracers | `3889:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Hunter Bracers | `388c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |

### Hunting Bow to Karliah's Armor

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Hunting Bow | `10e448:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ice Blade of the Monarch | `272f5:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Icebreaker | `947c:ZIA_Complete Pack.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Armor | `150:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Battlelord Hood | `151:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Boots | `eb7ec:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Bow | `108d05:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Bow | `8fd:MoreCraftableEquipment.esp` | Woodwright | Extra Imperial shape beyond one heavy set and one light set. Not found and not made. |
| Imperial Bracer | `5938:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Bracer | `5939:DIS_Heavy_Legion.esp` | Platewright | Extra Imperial shape beyond one heavy set and one light set. Not found and not made. |
| Imperial Bracers | `eb7f0:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Buckler | `21476:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra Imperial shape beyond one heavy set and one light set. Not found and not made. |
| Imperial Buckler | `21486:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Captain's Helmet | `10e86f:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Captain's Helmet | `8cb:MoreCraftableEquipment.esp` | Platewright | Extra Imperial shape beyond one heavy set and one light set. Not found and not made. |
| Imperial Chainmail | `186f:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Chainmail | `53c7:DIS_Heavy_Legion.esp` | Platewright | Extra Imperial shape beyond one heavy set and one light set. Not found and not made. |
| Imperial Chainmail | `8c9:MoreCraftableEquipment.esp` | Platewright | Extra Imperial shape beyond one heavy set and one light set. Not found and not made. |
| Imperial Chainmail | `908:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Cleric Armor | `d:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Ebony Sword | `b7470b:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Ebony Sword | `c7472d:Immersive Weapons.esp` | Edgewright | Extra Imperial shape beyond one heavy set and one light set. Not found and not made. |
| Imperial General's  Bracers | `1879:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial General's Armor | `1878:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial General's Boots | `1877:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial General's Helmet | `187a:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial General's Shield | `1870:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Heavy Shield | `eb7f3:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Helmet | `eb7f2:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Helmet Medium | `5940:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Helmet Medium | `5941:DIS_Heavy_Legion.esp` | Platewright | Extra Imperial shape beyond one heavy set and one light set. Not found and not made. |
| Imperial Knight Cuirass | `6aa0a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra Imperial shape beyond one heavy set and one light set. Not found and not made. |
| Imperial Knight Cuirass | `6aa0e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Knight Greaves | `6aa0b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra Imperial shape beyond one heavy set and one light set. Not found and not made. |
| Imperial Knight Greaves | `6aa0f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Knight Helmet | `6aa0c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra Imperial shape beyond one heavy set and one light set. Not found and not made. |
| Imperial Knight Helmet | `6aa10:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Knight Vambraces | `6aa0d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra Imperial shape beyond one heavy set and one light set. Not found and not made. |
| Imperial Knight Vambraces | `6aa11:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Legate Armor | `5935:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Legate Helmet | `10e86e:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Legate Helmet | `8ca:MoreCraftableEquipment.esp` | Platewright | Extra Imperial shape beyond one heavy set and one light set. Not found and not made. |
| Imperial Light Armor | `10e871:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Light Boots | `10e870:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Light Bracers | `10e872:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Light Helmet | `10e873:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Light Shield | `10e874:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Priest Armor | `6e:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Soldier's Armor | `eb7ee:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Sword | `1082c4:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Imperial Sword | `8fe:MoreCraftableEquipment.esp` | Edgewright | Extra Imperial shape beyond one heavy set and one light set. Not found and not made. |
| Improved Bonemold Armor | `3ab29:Dragonborn.esm` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Improved Bonemold Armor | `3ab2e:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Improved Bonemold Boots | `3ab28:Dragonborn.esm` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Improved Bonemold Boots | `3ab2d:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Improved Bonemold Gauntlets | `3ab2a:Dragonborn.esm` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Improved Bonemold Gauntlets | `3ab2f:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Improved Bonemold Helmet | `3ab2b:Dragonborn.esm` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Improved Bonemold Helmet | `3ab30:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Improved Bonemold Shield | `3ab2c:Dragonborn.esm` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Improved Bonemold Shield | `3ab31:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Armor | `85dc5:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Battleaxe | `adb79:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Boots | `adb89:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Buckler | `21477:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Iron Buckler | `21487:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Club | `c74719:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Iron Club | `c7473f:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Cutlass | `b7472c:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Cutlass | `c74717:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Iron Dagger | `adb7e:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Double Axe | `441017:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Iron Double Axe | `44101f:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Fur Gauntlets | `86:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Gauntlets | `adb92:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Greatsword | `adb7f:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Helmet | `adb93:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Hunter's Spear | `22f0:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Iron Hunter's Spear | `22f1:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Ingot | `18cb0:Dragonborn.esm` |  | Duplicate smelt or tan row for Iron Ingot. One row stays. |
| Iron Ingot | `272c4:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Iron Ingot. One row stays. |
| Iron Ingot | `272c7:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Iron Ingot. One row stays. |
| Iron Ingot | `272d9:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Iron Ingot. One row stays. |
| Iron Ingot | `272e3:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Iron Ingot. One row stays. |
| Iron Ingot | `272e4:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Iron Ingot. One row stays. |
| Iron Ingot | `272eb:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Iron Ingot. One row stays. |
| Iron Ingot | `2732c:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Iron Ingot. One row stays. |
| Iron Ingot | `2734b:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Iron Ingot. One row stays. |
| Iron Ingot | `2b403:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Iron Ingot. One row stays. |
| Iron Ingot | `3ec7c:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Iron Ingot. One row stays. |
| Iron Ingot | `3ec82:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Iron Ingot. One row stays. |
| Iron Ingot | `42d57:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Iron Ingot. One row stays. |
| Iron Katana | `b7472a:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Katana | `c74728:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Iron Mace | `adb80:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Nodachi | `b74727:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Nodachi | `c74727:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Iron Scimitar | `b7472b:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Scimitar | `c7471d:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Iron Shield | `85dc7:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Sword | `adb77:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Tanto | `b7472e:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Tanto | `c7472a:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Iron Wakizashi | `b7472d:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Wakizashi | `c74729:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Iron War Axe | `85dc6:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Iron Warhammer | `eb85d:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ironhand Gauntlets | `1090f1:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Jazbay Crostata | `9b6:Gourmet.esp` | Confectioner | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Jazbay Dumpling | `9b7:Gourmet.esp` | Confectioner | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Jelly Dumpling | `9b8:Gourmet.esp` | Confectioner | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Juniper Berry Crostata | `9b9:Gourmet.esp` | Confectioner | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Juniper Berry Dumpling | `9ba:Gourmet.esp` | Confectioner | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Justice | `8f08:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Justiciar Changdao | `941dc5:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Justiciar Knife | `491dc1:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Justiciar Saber | `94185b:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Karliah's Armor | `8e1:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Karliah's Armor | `90e:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |

### Karliah's Boots to Light Spiked Kite Shield

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Karliah's Boots | `8e0:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Karliah's Boots | `90d:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Karliah's Gloves | `8e2:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Karliah's Gloves | `90f:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Karliah's Hood | `8e3:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Karliah's Hood | `910:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Kazogal's Glee | `f223:ZIA_Complete Pack.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Knight's Broadsword | `216fe:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Knight's Broadsword | `21700:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Knight's Claymore | `216ff:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Knight's Claymore | `21701:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Konahrik | `109103:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Krosis | `1090fe:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Kumakumi Armor | `8c6:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Kumakumi Armor | `8c7:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Kumakumi Helmet | `884:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Kumakumi Helmet | `885:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Leather | `10cc6b:Skyrim.esm` |  | Duplicate smelt or tan row for Leather. One row stays. |
| Leather | `10d159:Skyrim.esm` |  | Duplicate smelt or tan row for Leather. One row stays. |
| Leather | `14636:Dawnguard.esm` |  | Duplicate smelt or tan row for Leather. One row stays. |
| Leather | `14637:Dawnguard.esm` |  | Duplicate smelt or tan row for Leather. One row stays. |
| Leather | `7866b:Skyrim.esm` |  | Duplicate smelt or tan row for Leather. One row stays. |
| Leather | `78b48:Skyrim.esm` |  | Duplicate smelt or tan row for Leather. One row stays. |
| Leather | `78b49:Skyrim.esm` |  | Duplicate smelt or tan row for Leather. One row stays. |
| Leather | `78b54:Skyrim.esm` |  | Duplicate smelt or tan row for Leather. One row stays. |
| Leather | `da0c06:Update.esm` |  | Duplicate smelt or tan row for Leather. One row stays. |
| Leather | `da0c07:Update.esm` |  | Duplicate smelt or tan row for Leather. One row stays. |
| Leather | `da0c09:Update.esm` |  | Duplicate smelt or tan row for Leather. One row stays. |
| Leather | `eb0ac:Skyrim.esm` |  | Duplicate smelt or tan row for Leather. One row stays. |
| Leather | `eb0ad:Skyrim.esm` |  | Duplicate smelt or tan row for Leather. One row stays. |
| Leather | `eb0ae:Skyrim.esm` |  | Duplicate smelt or tan row for Leather. One row stays. |
| Leather | `eb0af:Skyrim.esm` |  | Duplicate smelt or tan row for Leather. One row stays. |
| Leather | `eb0b0:Skyrim.esm` |  | Duplicate smelt or tan row for Leather. One row stays. |
| Leather | `eb0b1:Skyrim.esm` |  | Duplicate smelt or tan row for Leather. One row stays. |
| Leather | `eb0b2:Skyrim.esm` |  | Duplicate smelt or tan row for Leather. One row stays. |
| Leather Armor | `adb9e:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Leather Boots | `adb9d:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Leather Bracers | `adbac:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Leather Cape | `818:MoreCraftableEquipment_CloaksandCapes.esp` | Haberdasher | Duplicate row of Leather Cape. One row stays. This reference is here if the second copy is wanted back. |
| Leather Doublet | `1d5b7:CommonClothes.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Leather Doublet | `1d5b8:CommonClothes.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Leather Doublet | `3388:CommonClothes.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Leather Doublet | `3389:CommonClothes.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Leather Doublet | `338a:CommonClothes.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Leather Helmet | `adbd3:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Lifida Armor | `88c:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Lifida Armor | `88d:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Jorrvaskr Shield | `590db:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Jorrvaskr Shield | `5d7a7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Light Jorrvaskr Shield | `5d7a8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Jorrvaskr Shield | `5d7aa:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Jorrvaskr Shield | `5d7ab:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Jorrvaskr Shield | `5d7ac:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Jorrvaskr Shield | `5d7ad:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Jorrvaskr Shield | `5d7ae:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Mercenary Shield | `811:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Mercenary Shield | `94f:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Light Painted Body Shield | `20dd7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Light Painted Body Shield | `20df7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Body Shield | `20df8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Body Shield | `20df9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Body Shield | `20dfa:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Body Shield | `20dfb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Body Shield | `20dfc:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Body Shield | `20dfd:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Body Shield | `20dfe:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Body Shield | `7ed65:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Body Shield | `7ed66:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Body Shield | `7ed67:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Body Shield | `7ed68:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Kite Shield | `20ddc:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Light Painted Kite Shield | `20ddd:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Kite Shield | `20dde:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Kite Shield | `63005:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Kite Shield | `6300f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Kite Shield | `63014:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Kite Shield | `6301a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Kite Shield | `6301d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Kite Shield | `63026:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Kite Shield | `63029:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Kite Shield | `63032:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Kite Shield | `63035:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Round Shield | `20dd9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Light Painted Round Shield | `62ff9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Round Shield | `7edba:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Round Shield | `7edc0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Round Shield | `7edc6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Round Shield | `7edcc:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Round Shield | `7edd2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Round Shield | `7edd8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Round Shield | `7edde:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Round Shield | `7ede4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Round Shield | `7edea:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Round Shield | `7edf0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Round Shield | `7edf6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Round Shield | `7edfc:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Round Shield | `7ee02:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Round Shield | `7ee08:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Painted Round Shield | `7ee0e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Skyforge Shield | `214a8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Light Skyforge Shield | `214b1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Body Shield | `5f8f7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Light Spiked Body Shield | `62ff5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Body Shield | `7ed6b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Body Shield | `7ed6f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Body Shield | `7ed73:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Body Shield | `7ed77:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Body Shield | `7ed7b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Body Shield | `7ed7f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Body Shield | `7ed83:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Body Shield | `7ed87:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Body Shield | `7ed8b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Body Shield | `7ed8f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Body Shield | `7ed92:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Kite Shield | `20de3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Kite Shield | `20de4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Kite Shield | `5f8f3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Light Spiked Kite Shield | `63008:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Kite Shield | `6300d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |

### Light Spiked Kite Shield to Light Target Shield

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Light Spiked Kite Shield | `63012:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Kite Shield | `63018:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Kite Shield | `6301f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Kite Shield | `63024:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Kite Shield | `6302b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Kite Shield | `63030:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Kite Shield | `63037:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Round Shield | `5f8f6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Light Spiked Round Shield | `62ffc:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Round Shield | `7edb8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Round Shield | `7edbe:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Round Shield | `7edc4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Round Shield | `7edca:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Round Shield | `7edd0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Round Shield | `7edd6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Round Shield | `7eddc:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Round Shield | `7ede2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Round Shield | `7ede8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Round Shield | `7edee:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Round Shield | `7edf4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Round Shield | `7edfa:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Round Shield | `7ee00:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Round Shield | `7ee06:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Spiked Round Shield | `7ee0c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Body Shield | `5f8f5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Light Splinted Body Shield | `62ff7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Body Shield | `7ed69:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Body Shield | `7ed6d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Body Shield | `7ed71:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Body Shield | `7ed75:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Body Shield | `7ed79:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Body Shield | `7ed7d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Body Shield | `7ed81:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Body Shield | `7ed85:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Body Shield | `7ed89:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Body Shield | `7ed8d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Body Shield | `7ed94:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Kite Shield | `20de9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Kite Shield | `20dea:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Kite Shield | `5f8f2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Light Splinted Kite Shield | `63006:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Kite Shield | `6300a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Kite Shield | `6300b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Kite Shield | `63016:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Kite Shield | `63021:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Kite Shield | `63022:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Kite Shield | `6302d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Kite Shield | `6302e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Kite Shield | `63039:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Round Shield | `5f8f4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Light Splinted Round Shield | `62ffb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Round Shield | `7edb6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Round Shield | `7edbc:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Round Shield | `7edc2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Round Shield | `7edc8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Round Shield | `7edce:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Round Shield | `7edd4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Round Shield | `7edda:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Round Shield | `7ede0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Round Shield | `7ede6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Round Shield | `7edec:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Round Shield | `7edf2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Round Shield | `7edf8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Round Shield | `7edfe:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Round Shield | `7ee04:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Splinted Round Shield | `7ee0a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `5f8ec:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Light Target Shield | `62a5b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a5c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a5d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a5e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a5f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a60:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a61:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a62:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a63:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a64:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a65:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a66:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a67:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a68:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a69:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a6a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a6b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a6c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a6d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a6e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a6f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a70:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a71:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a72:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a73:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a74:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a75:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a76:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a77:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a78:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a79:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a7a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a7b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a7c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a7d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a7e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a7f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a80:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a81:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a82:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a83:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a84:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a85:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a86:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a87:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a88:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a89:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a8a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a8b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a8c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a8d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a8e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |

### Light Target Shield to Mzual

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Light Target Shield | `62a8f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a90:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a91:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Light Target Shield | `62a92:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Linen Cape (Black) | `805:MoreCraftableEquipment_CloaksandCapes.esp` | Haberdasher | Duplicate row of Linen Cape (Black). One row stays. This reference is here if the second copy is wanted back. |
| Linen Cape (Blue) | `801:MoreCraftableEquipment_CloaksandCapes.esp` | Haberdasher | Duplicate row of Linen Cape (Blue). One row stays. This reference is here if the second copy is wanted back. |
| Linen Cape (Green) | `802:MoreCraftableEquipment_CloaksandCapes.esp` | Haberdasher | Duplicate row of Linen Cape (Green). One row stays. This reference is here if the second copy is wanted back. |
| Linen Cape (Purple) | `803:MoreCraftableEquipment_CloaksandCapes.esp` | Haberdasher | Duplicate row of Linen Cape (Purple). One row stays. This reference is here if the second copy is wanted back. |
| Linen Cape (Red) | `800:MoreCraftableEquipment_CloaksandCapes.esp` | Haberdasher | Duplicate row of Linen Cape (Red). One row stays. This reference is here if the second copy is wanted back. |
| Linen Cape (White) | `806:MoreCraftableEquipment_CloaksandCapes.esp` | Haberdasher | Duplicate row of Linen Cape (White). One row stays. This reference is here if the second copy is wanted back. |
| Linen Cape (Yellow) | `804:MoreCraftableEquipment_CloaksandCapes.esp` | Haberdasher | Duplicate row of Linen Cape (Yellow). One row stays. This reference is here if the second copy is wanted back. |
| Linwe's Armor | `108cba:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Linwe's Boots | `108cb9:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Linwe's Gloves | `108cbb:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Linwe's Hood | `108cbc:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Long Bow | `10e449:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mace of Aevar Stone-Singer | `44482d:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mace of Molag Bal | `108ffb:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mace of Molag Bal | `478de:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Mace of Molag Bal | `478df:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mahayi Armor | `838:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mahayi Armor | `851:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Mahayi Armor(NoCoat) | `f18:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mahayi Armor(NoCoat) | `f19:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Mahayi Bezubands | `898:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mahayi Bezubands | `89a:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Mahayi Boots | `899:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mahayi Boots | `89b:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Mahayi Helmet | `839:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mahayi Helmet | `852:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Mail Tunic | `3385:CommonClothes.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Mail Tunic | `33ba:CommonClothes.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mail and Hide Armor | `1d5b9:CommonClothes.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mail and Hide Armor | `1d5bb:CommonClothes.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Mail and Jacket | `3387:CommonClothes.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Mail and Jacket | `33bc:CommonClothes.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mail and Surcoat | `3386:CommonClothes.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Mail and Surcoat | `33bb:CommonClothes.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Malacath's Cleaver | `216e5:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mammoth Cheese Fondue | `9bc:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Mammoth Steak | `9bd:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Mammoth Stew | `9be:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Mantle of the Silver Hand | `2306a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mantle of the Silver Hand | `2306b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mantle of the Silver Hand | `2854b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Mantle of the Silver Hand | `2854c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Markarth Guard Cloak | `80f:MoreCraftableEquipment_CloaksandCapes.esp` | Liverywright | Duplicate row of Markarth Guard Cloak. One row stays. This reference is here if the second copy is wanted back. |
| Markarth Guard's Armor | `10fb0a:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Markarth Guard's Armor | `8b3:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Markarth Guard's Helmet | `10fb14:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Markarth Guard's Helmet | `8bd:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Markarth Guard's Shield | `10fb1b:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Markarth Guard's Shield | `8c3:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Markarth Ranger Helmet | `134:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Masque of Clavicus Vile | `30fde:ZIA_Complete Pack.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Masque of Clavicus Vile | `335a7:ZIA_Complete Pack.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Masque of Clavicus Vile | `37655:ZIA_Complete Pack.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Masque of Clavicus Vile | `37656:ZIA_Complete Pack.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Masque of Clavicus Vile | `37657:ZIA_Complete Pack.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Masque of Clavicus Vile | `37658:ZIA_Complete Pack.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Masque of Clavicus Vile | `37659:ZIA_Complete Pack.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Masque of Clavicus Vile | `3765a:ZIA_Complete Pack.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Masque of Clavicus Vile | `37664:ZIA_Complete Pack.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Masque of Clavicus Vile | `37665:ZIA_Complete Pack.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Masque of Clavicus Vile | `37666:ZIA_Complete Pack.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Masque of Clavicus Vile | `37667:ZIA_Complete Pack.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Masque of Clavicus Vile | `37668:ZIA_Complete Pack.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Masque of Clavicus Vile | `37669:ZIA_Complete Pack.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Masque of Clavicus Vile | `3766a:ZIA_Complete Pack.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Masque of Clavicus Vile | `3766b:ZIA_Complete Pack.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Masque of Clavicus Vile | `3766c:ZIA_Complete Pack.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Masque of Clavicus Vile | `3766d:ZIA_Complete Pack.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Masque of Clavicus Vile | `3766e:ZIA_Complete Pack.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Masque of Clavicus Vile | `3766f:ZIA_Complete Pack.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Mehrunes' Razor | `108ffa:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mehrunes' Razor | `478e1:Immersive Weapons.esp` | Edgewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Mehrunes' Razor | `478e2:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Memnos Shield | `950:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Memnos Shield | `951:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mercenary Armor | `5a0d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Mercenary Armor | `5a10:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mercenary Boots | `5a0c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Mercenary Boots | `5a0f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mercenary Cutlass | `80f:YokuWeapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mercenary Cutlass | `849:YokuWeapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Mercenary Gauntlets | `5a0e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Mercenary Gauntlets | `5a11:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mighty Steel Greatsword | `a1113:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Mighty Steel Greatsword | `a1114:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Minor Staff of Turning | `1776f:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (TurnLesserUndead). Not found and not made. |
| Minor Staff of the Sun | `bae2f:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (DLC1SunFire). Not found and not made. |
| Miraak | `ec36b:ZIA_Complete Pack.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Miraak | `ec36c:ZIA_Complete Pack.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Miraak's Boots | `ec36a:ZIA_Complete Pack.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Miraak's Gloves | `ec369:ZIA_Complete Pack.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Miraak's Robes | `ec367:ZIA_Complete Pack.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Miraak's Sword | `1e10f:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Miraak's Sword | `1e110:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Miraak's Sword | `1e111:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mirror Armor | `921:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Mirror Armor | `925:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mirror Bezubands | `923:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Mirror Bezubands | `927:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mirror Boots | `922:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Mirror Boots | `926:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mirror Helmet | `924:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Mirror Helmet | `928:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Morag Tong Armor | `3a32a:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Morag Tong Armor | `871:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Morag Tong Boots | `3a329:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Morag Tong Boots | `870:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Morag Tong Bracers | `3a32b:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Morag Tong Bracers | `872:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Morag Tong Hood | `3a32c:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Morag Tong Hood | `873:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Morokei | `109107:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mournbringer | `40ea0:SkyrimSewers.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Mushroom Stew | `9c3:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Mzual | `9481:ZIA_Complete Pack.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |

### N'Toussain to Old Helmet

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| N'Toussain | `8a6:YokuWeapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nahkriin | `109100:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nettlebane | `10c434:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Armor | `108cc0:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Armor | `108cc1:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Armor | `108cc2:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Blade | `108caf:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Blade | `108cb0:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Blade | `108cb1:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Blade | `108cb2:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Blade | `108cb3:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Blade | `478e4:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nightingale Blade | `478e5:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Boots | `108cbd:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Boots | `108cbe:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Boots | `108cbf:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Bow | `108cb4:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Bow | `108cb5:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Bow | `108cb6:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Bow | `108cb7:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Bow | `108cb8:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Bow | `478e7:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nightingale Bow | `478e9:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Gloves | `108cc3:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Gloves | `108cc4:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Gloves | `108cc5:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Hood | `108cc6:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Hood | `108cc7:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nightingale Hood | `108cc8:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Noble Claymore | `96101c:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Noble Claymore | `96101e:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Noble Sword | `96101d:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Noble Sword | `96101f:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nord Heavy Spectacle Helmet | `3ed1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nord Heavy Spectacle Helmet | `3ee0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nord Hero Armor | `193:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nord Hero Axestaff | `394b:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nord Hero Axestaff | `394e:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nord Hero Battleaxe | `e49:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nord Hero Battleaxe | `f46c8:Skyrim.esm` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nord Hero Bow | `108cfd:Skyrim.esm` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nord Hero Bow | `e4a:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nord Hero Double Axe | `441025:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nord Hero Double Axe | `441027:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nord Hero Greatsword | `e4b:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nord Hero Greatsword | `f46c9:Skyrim.esm` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nord Hero Helmet | `192:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nord Hero Sword | `e4c:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nord Hero Sword | `f46ca:Skyrim.esm` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nord Hero War Axe | `e4d:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nord Hero War Axe | `f46cb:Skyrim.esm` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nord Light Spectacle Helmet | `3ed7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nord Light Spectacle Helmet | `3ee2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nord Mail Hauberk | `3ecd:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nord Mail Hauberk | `3edc:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nord Mail Heavy Boots | `3ecc:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nord Mail Heavy Boots | `3edb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nord Mail Heavy Bracers | `3ece:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nord Mail Heavy Bracers | `3edd:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nord Mail Heavy Coif | `3ecf:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nord Mail Heavy Coif | `3ede:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nord Mail Light Boots | `3ed2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nord Mail Light Boots | `3ed8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nord Mail Light Bracers | `3ed4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nord Mail Light Bracers | `3eda:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nord Mail Light Helmet | `3ed5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nord Mail Light Helmet | `3ee1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nord Mail Shirt | `3ed3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nord Mail Shirt | `3ed9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Battleaxe | `3a9db:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Bow | `3a9dc:Dragonborn.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Carved Armor | `3a9d7:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Carved Boots | `3a9d6:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Carved Gauntlets | `3a9d8:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Carved Helmet | `3a9d9:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Dagger | `3a9dd:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Dwemer Blade | `490d76:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nordic Dwemer Blade | `940d7e:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Dwemer Shield | `214a2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nordic Dwemer Shield | `214ab:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Ebony Light Shield | `214a3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nordic Ebony Light Shield | `214ac:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Ebony Shield | `214a4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nordic Ebony Shield | `214ad:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Greatsword | `3a9de:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Iron Plates | `33b9:CommonClothes.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Mace | `3a9df:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Moonstone Shield | `214a5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nordic Moonstone Shield | `214ae:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Orichalcum Light Shield | `214a6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nordic Orichalcum Light Shield | `214af:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Orichalcum Shield | `214a7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nordic Orichalcum Shield | `214b0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Scrimshaw Bow | `2ac2:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nordic Scrimshaw Bow | `2ac3:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Shield | `3a9da:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Sword | `3a9e0:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic War Axe | `3a9e1:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic War Pick | `23771:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Nordic War Pick | `23772:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Nordic Warhammer | `3a9e2:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Notched Pickaxe | `10910c:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Officer's Sword | `12ff:DIS_Heavy_Legion.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Oiled Mail Hauberk | `338b:CommonClothes.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Oiled Mail Hauberk | `33bd:CommonClothes.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Oiled Mail and Hide Armor | `1d5ba:CommonClothes.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Oiled Mail and Hide Armor | `1d5bc:CommonClothes.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Oiled Mail and Jacket | `338c:CommonClothes.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Oiled Mail and Jacket | `33be:CommonClothes.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Okin | `10910b:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Old Armor | `5ec5:DIS_Heavy_Legion.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Old Armor | `5ec6:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Old Boots | `5ec3:DIS_Heavy_Legion.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Old Boots | `5ec4:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Old Captain Helmet | `6efe:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Old Captain Helmet | `6eff:DIS_Heavy_Legion.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Old Gauntlets | `5ec7:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Old Gauntlets | `5ec8:DIS_Heavy_Legion.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Old Helmet | `5ec9:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |

### Old Helmet to Paladin Gauntlets

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Old Helmet | `5eca:DIS_Heavy_Legion.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Old Helmet | `6f00:DIS_Heavy_Legion.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Old Shield | `5ecb:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Old Shield | `5ecc:DIS_Heavy_Legion.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Orcish Armor | `eb7fa:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Battleaxe | `f46a3:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Boots | `eb7f8:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Bow | `108d06:Skyrim.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Buckler | `21478:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Orcish Buckler | `21488:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Crippler Spear | `2857:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Orcish Crippler Spear | `2858:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Dagger | `f46a4:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Executor Armor | `1ad:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Executor Boots | `1ae:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Executor Gloves | `1ac:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Executor Helmet | `c1:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Gauntlets | `eb7fb:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Greatsword | `f46a5:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Helmet | `eb800:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Longsword | `b74713:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Longsword | `c74705:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Orcish Mace | `f46a6:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Masked Helmet | `21f7f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Orcish Masked Helmet | `21f80:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Quarterstaff | `9406:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Orcish Quarterstaff | `9407:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Saber | `20d64:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Orcish Saber | `2d65:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Shield | `eb801:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Sword | `f46a7:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish War Axe | `f46a8:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orcish Warhammer | `f46a9:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orgnum's Dagger | `330d67:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orgnum's Dagger | `33d66:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Orichalcum Ingot | `272cf:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Orichalcum Ingot. One row stays. |
| Orichalcum Ingot | `27313:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Orichalcum Ingot. One row stays. |
| Orichalcum Ingot | `27351:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Orichalcum Ingot. One row stays. |
| Orichalcum Ingot | `27355:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Orichalcum Ingot. One row stays. |
| Orichalcum Ingot | `27360:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Orichalcum Ingot. One row stays. |
| Orichalcum Ingot | `2780f:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Orichalcum Ingot. One row stays. |
| Orichalcum Ingot | `2b405:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Orichalcum Ingot. One row stays. |
| Orichalcum Ingot | `2cef1:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Orichalcum Ingot. One row stays. |
| Orichalcum Ingot | `3ec89:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Orichalcum Ingot. One row stays. |
| Ornate Alik'r Scimitar | `490d81:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ornate Alik'r Scimitar | `940d79:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ornate Khajiit Bow | `b473:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ornate Khajiit Bow | `b474:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ornate Maul | `216ea:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ornate Maul | `216eb:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Orsimer Cheiftan Bow | `ca05:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Orsimer Cheiftan Bow | `cf68:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Otar | `109106:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Outrunner Armor | `83a:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Outrunner Armor | `853:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Outrunner Boots | `8a1:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Outrunner Boots | `8a3:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Outrunner Cannons | `8a0:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Outrunner Cannons | `8a2:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Outrunner Helm | `83b:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Outrunner Helm | `854:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Padded Fur Hood | `bc99b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Padded Fur Hood | `bc99d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Padded Fur Hood - Black | `22ff:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Padded Fur Hood - Black | `2301:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Padded Fur Hood - White | `1d91:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Padded Fur Hood - White | `48e6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Padded Fur Mantle | `48e4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Padded Fur Mantle | `53b4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Padded Fur Mantle - Black | `48e5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Padded Fur Mantle - Black | `53b6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Padded Fur Mantle - White | `1d92:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Padded Fur Mantle - White | `53b8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Painted Hide Shield | `62fff:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Painted Hide Shield | `63001:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Hide Shield | `7ed98:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Hide Shield | `7ed9f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Hide Shield | `7edaa:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Iron Shield | `63000:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Painted Iron Shield | `63002:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Iron Shield | `7ed95:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Iron Shield | `7ed97:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Iron Shield | `7ed9b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Iron Shield | `7ed9d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Iron Shield | `7eda0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Iron Shield | `7eda2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Iron Shield | `7eda4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Iron Shield | `7eda6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Iron Shield | `7eda8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Iron Shield | `7eda9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Iron Shield | `7edad:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Iron Shield | `7edaf:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Iron Shield | `7edb1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Iron Shield | `7edb3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Iron Shield | `7edb4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Spiked Targe | `62ffe:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Painted Spiked Targe | `63003:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Spiked Targe | `7ed96:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Spiked Targe | `7ed99:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Spiked Targe | `7ed9a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Spiked Targe | `7ed9c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Spiked Targe | `7ed9e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Spiked Targe | `7eda1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Spiked Targe | `7eda3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Spiked Targe | `7eda5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Spiked Targe | `7eda7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Spiked Targe | `7edab:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Spiked Targe | `7edac:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Spiked Targe | `7edae:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Spiked Targe | `7edb0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Spiked Targe | `7edb2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Painted Spiked Targe | `7edb5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Paladin Armor | `ab6b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Paladin Armor | `ab6d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Paladin Barbut | `22fa:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Paladin Barbut | `ab69:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Paladin Boots | `22f7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Paladin Boots | `ab6c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Paladin Gauntlets | `22f9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |

### Paladin Gauntlets to Refined Malachite

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Paladin Gauntlets | `ab6a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Paladin Great Helm | `3dee:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Paladin Great Helm | `3def:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Paladin Shield | `22fb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Paladin Shield | `ab68:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Pale Guard Cloak | `80c:MoreCraftableEquipment_CloaksandCapes.esp` | Liverywright | Duplicate row of Pale Guard Cloak. One row stays. This reference is here if the second copy is wanted back. |
| Pale Guard's Armor | `10fb0d:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Pale Guard's Armor | `8b6:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Pale Guard's Helmet | `10fb13:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Pale Guard's Helmet | `8bc:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Pale Guard's Shield | `10fb1c:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Pale Guard's Shield | `8c4:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Pale Ranger Helmet | `136:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Pelt of Karhu | `2ba5f3:WindhelmSSE.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| PenUmbra | `977d65:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Penitus Oculatus Armor | `10fb05:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Penitus Oculatus Boots | `10fb04:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Penitus Oculatus Bracers | `10fb06:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Penitus Oculatus Helmet | `10fb07:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Penitus Oculatus Shield | `1872:DIS_Heavy_Legion.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Penitus Oculatus Sword | `12fe:DIS_Heavy_Legion.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Pheasant Roast | `9c6:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Pheasant Stew | `9c7:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Phoenix Ninjato | `79d64:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Phoenix Ninjato | `79d65:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Plated Jarl Robe | `b5:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Poacher's Axe | `109418:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Pokeblade | `216ee:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Pokeblade | `216ef:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Potato Bread | `9c9:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Potato Soup | `9ca:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Practice Arrow | `3f1ee:Immersive Weapons.esp` | Woodwright | Extra ammunition or an extra crossbow. Plain arrows, plain bolts, and one crossbow per metal stay. |
| Predator's Grace | `1090f0:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Primitive Nord Heavy Boots | `5a45:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Primitive Nord Heavy Boots | `5a4d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Primitive Nord Heavy Cuirass | `5a46:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Primitive Nord Heavy Cuirass | `5a4e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Primitive Nord Heavy Gauntlets | `5a47:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Primitive Nord Heavy Gauntlets | `5a4f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Primitive Nord Heavy Helmet | `5a48:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Primitive Nord Heavy Helmet | `5a50:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Primitive Nord Light Boots | `5a49:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Primitive Nord Light Boots | `5a51:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Primitive Nord Light Cuirass | `5a4a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Primitive Nord Light Cuirass | `5a52:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Primitive Nord Light Gauntlets | `5a4b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Primitive Nord Light Gauntlets | `5a53:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Primitive Nord Light Hood | `5a4c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Primitive Nord Light Hood | `5a54:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Quarterstaff | `58c1:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Quarterstaff | `58c2:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Quicksilver Ingot | `272b0:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Quicksilver Ingot. One row stays. |
| Quicksilver Ingot | `272c0:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Quicksilver Ingot. One row stays. |
| Quicksilver Ingot | `272c2:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Quicksilver Ingot. One row stays. |
| Quicksilver Ingot | `272d0:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Quicksilver Ingot. One row stays. |
| Quicksilver Ingot | `272da:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Quicksilver Ingot. One row stays. |
| Quicksilver Ingot | `272ed:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Quicksilver Ingot. One row stays. |
| Quicksilver Ingot | `2730d:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Quicksilver Ingot. One row stays. |
| Quicksilver Ingot | `27310:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Quicksilver Ingot. One row stays. |
| Quicksilver Ingot | `27349:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Quicksilver Ingot. One row stays. |
| Quicksilver Ingot | `27352:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Quicksilver Ingot. One row stays. |
| Quicksilver Ingot | `27361:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Quicksilver Ingot. One row stays. |
| Quicksilver Ingot | `27362:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Quicksilver Ingot. One row stays. |
| Quicksilver Ingot | `27363:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Quicksilver Ingot. One row stays. |
| Quicksilver Ingot | `27364:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Quicksilver Ingot. One row stays. |
| Quicksilver Ingot | `27365:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Quicksilver Ingot. One row stays. |
| Quicksilver Ingot | `27366:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Quicksilver Ingot. One row stays. |
| Quicksilver Ingot | `46dfe:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Quicksilver Ingot. One row stays. |
| Ra-Gada Armor | `834:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ra-Gada Armor | `855:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ra-Gada Bezubands | `835:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ra-Gada Bezubands | `857:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ra-Gada Boots | `836:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ra-Gada Boots | `858:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ra-Gada Helmet | `837:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ra-Gada Helmet | `856:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Rabbit Haunch | `9cb:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Rabbit Stew | `9cc:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Rahgot | `109101:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ranger Armor | `5a73:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ranger Armor | `5a77:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ranger Boots | `5a72:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ranger Boots | `5a76:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ranger Bracers | `5a74:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ranger Bracers | `5a78:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ranger Hood | `5a75:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ranger Hood | `5a79:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Red Eagle's Bane | `1090dc:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Red Eagle's Fury | `1090db:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Redguard Knight Heavy Boots | `da5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Redguard Knight Heavy Boots | `dd9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Redguard Knight Heavy Coif | `da7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Redguard Knight Heavy Coif | `ddb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Redguard Knight Heavy Gauntlets | `da9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Redguard Knight Heavy Gauntlets | `ddd:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Redguard Knight Heavy Mail | `dad:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Redguard Knight Heavy Mail | `de1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Redguard Knight Light Boots | `da6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Redguard Knight Light Boots | `dda:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Redguard Knight Light Coif | `da8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Redguard Knight Light Coif | `ddc:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Redguard Knight Light Gauntlets | `daa:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Redguard Knight Light Gauntlets | `dde:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Redguard Knight Light Mail | `dae:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Redguard Knight Light Mail | `de2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Refined Malachite | `272b5:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `272b6:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `272d8:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `272df:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `272ea:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `27300:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `27303:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `27304:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `2730e:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `2730f:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `27314:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `2731a:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `27328:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `27329:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |

### Refined Malachite to Riekling Footwraps Bloody

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Refined Malachite | `2732a:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `2732b:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `2732e:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `27339:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `2733f:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `27359:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `2cef4:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `3ec86:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `42292:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `478d6:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Malachite | `478d9:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Malachite. One row stays. |
| Refined Moonstone | `272be:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Moonstone. One row stays. |
| Refined Moonstone | `272e9:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Moonstone. One row stays. |
| Refined Moonstone | `272f0:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Moonstone. One row stays. |
| Refined Moonstone | `272f1:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Moonstone. One row stays. |
| Refined Moonstone | `272f8:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Moonstone. One row stays. |
| Refined Moonstone | `272fa:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Moonstone. One row stays. |
| Refined Moonstone | `27306:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Moonstone. One row stays. |
| Refined Moonstone | `27309:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Moonstone. One row stays. |
| Refined Moonstone | `2730a:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Moonstone. One row stays. |
| Refined Moonstone | `2730b:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Moonstone. One row stays. |
| Refined Moonstone | `27327:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Moonstone. One row stays. |
| Refined Moonstone | `2733a:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Moonstone. One row stays. |
| Refined Moonstone | `2cef3:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Moonstone. One row stays. |
| Refined Moonstone | `3ec7d:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Moonstone. One row stays. |
| Refined Moonstone | `3ec85:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Moonstone. One row stays. |
| Refined Moonstone | `4228f:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Moonstone. One row stays. |
| Refined Moonstone | `42291:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Moonstone. One row stays. |
| Refined Moonstone | `44848:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Moonstone. One row stays. |
| Refined Moonstone | `46dfd:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Refined Moonstone. One row stays. |
| Regent's Longsword | `12c8:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Regent's Longsword | `12c9:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riders Blade | `216f0:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Riders Blade | `216f1:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Ancient Falmer Cuirass | `bfed2:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Ancient Falmer Cuirass | `bfed3:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Ancient Falmer Cuirass Alternate | `bfed4:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Ancient Falmer Cuirass Alternate | `bfed5:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Ancient Nord Armor | `bff08:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Ancient Nord Armor | `bff09:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Ancient Nord Gauntlets | `bff0a:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Ancient Nord Gauntlets | `bff0b:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Bandages Arms | `bfedb:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Bandages Head | `bfeed:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Bandit Fur Armor Sleeves | `bff32:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Bandit Fur Armor Sleeves | `bff33:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Bandit Fur Armour, Sleeveless | `6cc02:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Bandit Fur Armour, Sleeveless | `bfe6d:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Bandit Fur Bracers | `bfe63:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Bandit Fur Bracers | `bfe64:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Bandit Fur Cloak | `6cc03:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Bandit Fur Cloak | `bfe6c:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Bandit Fur Kilt | `6cc01:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Bandit Fur Kilt | `bfe6b:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Bandit Fur Kilt&Cloak | `bff34:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Bandit Fur Kilt&Cloak | `bff35:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Bandit Fur Shoes | `bff38:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Bandit Fur Shoes | `bff39:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Blacksmith's Apron | `bfee0:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Blacksmith's Apron | `bfee1:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Bone Club | `9e772:Playable Rieklings.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Bone Helmet | `9e773:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Bone Helmet | `9e774:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Bone Helmet | `9e776:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Bone Helmet | `9e777:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Chef's Tunic | `bfee2:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Chief Fur Armour | `19f96:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Chief Fur Armour | `19fa4:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Chief Fur Cloak | `23a0b:Playable Rieklings.esp` | Haberdasher | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Chief Fur Cloak | `659f:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Chief Fur Iron Armour | `19fa5:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Chief Grassless Helmet | `19f9e:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Chief Grassless Helmet | `19fb1:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Chief Helmet | `19fb0:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Claws | `c33c:Playable Rieklings.esp` | Edgewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Cloth Foot Wraps | `19f91:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Cloth Foot Wraps | `19fa6:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Cloth Hand Wraps | `19f90:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Cloth Hand Wraps | `19fa7:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Clothes | `bfedc:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Clothes | `bfede:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Clothes | `bfee6:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Clothes | `bfee7:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Clothes | `bfee8:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Clothes | `bfee9:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Clothes | `bfeea:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Clothes | `bfeeb:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Clothes | `bfeec:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Clothes | `bfef3:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Clothes | `bfef4:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Curved Horns Skull Grassless Helmet | `19f9c:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Curved Horns Skull Grassless Helmet | `19faf:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Curved Horns Skull Helmet | `19f9b:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Curved Horns Skull Helmet | `19fae:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Dawnguard Armor | `bfeca:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Dawnguard Armor | `bfecb:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Dawnguard Armor | `bfecc:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Dawnguard Armor | `bfecd:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Dawnguard Armor | `bfece:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Dawnguard Armor | `bfecf:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Dawnguard Armor | `bfed0:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Dawnguard Armor | `bfed1:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Dawnguard Heavy Armor | `bfec6:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Dawnguard Heavy Armor | `bfec7:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Dawnguard Heavy Armor | `bfec8:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Dawnguard Heavy Armor | `bfec9:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Embellished Robes | `bfef1:Playable Rieklings.esp` | Liverywright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Execution Hood | `bff05:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Execution Hood | `bff06:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Executioner's Hood | `bfee3:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Executioner's Robes | `bfee4:Playable Rieklings.esp` | Liverywright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Falmer Armour | `69d28:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Falmer Armour | `bfe67:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Falmer Boots | `69d2a:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Falmer Boots | `bfe68:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Falmer Bracers | `69d29:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Falmer Bracers | `bfe69:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Fine Armguards | `bfef0:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Footwraps Bloody | `bfef8:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |

### Riekling Forsworn Armour to Riekling Steel Armor

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Riekling Forsworn Armour | `69d2b:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Forsworn Armour | `bfe65:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Forsworn Boots | `69d2f:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Forsworn Boots | `bfe6a:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Forsworn Bracers | `69d2c:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Forsworn Bracers | `bfe66:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Fur Armour | `19f9f:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Fur Boots | `19fa9:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Fur Cloak | `23a0c:Playable Rieklings.esp` | Haberdasher | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Fur Gauntlets | `19fa8:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Fur Iron Armour | `19f95:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Fur Iron Armour | `19fa3:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling General Carius' Armor | `bfed6:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling General Carius' Armor | `bfed7:Playable Rieklings.esp` | Haberdasher | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling General Tullius' Armor | `bfed8:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling General Tullius' Armor | `bfed9:Playable Rieklings.esp` | Haberdasher | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Gilded Wristguards | `bfeef:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Guard's Armor Falkreath | `bfe6e:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Guard's Armor Falkreath | `bfe6f:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Guard's Armor Hjaalmarch | `bfe70:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Guard's Armor Hjaalmarch | `bfe71:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Guard's Armor Markarth | `bfe72:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Guard's Armor Markarth | `bfe73:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Guard's Armor Pale | `bfe78:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Guard's Armor Pale | `bfe79:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Guard's Armor Riften | `bfe74:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Guard's Armor Riften | `bfe75:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Guard's Armor Solitude | `bfe76:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Guard's Armor Solitude | `bfe77:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Guard's Armor Whiterun | `bfe7a:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Guard's Armor Whiterun | `bfe7b:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Guard's Armor Winterhold | `bfe7c:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Guard's Armor Winterhold | `bfe7d:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Hide Armor | `bfe7e:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Hide Armor | `bfe7f:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Hide Bracers | `bfe80:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Hide Bracers | `bfe81:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Horned Helmet | `19faa:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Hornless Helmet | `19f98:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Hornless Helmet | `19fab:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Imperial Armor | `bfe82:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Imperial Armor | `bfe83:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Imperial Bracers | `bfe84:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Imperial Bracers | `bfe85:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Imperial Light Armor | `bfe86:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Imperial Light Armor | `bfe87:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Imperial Light Bracers | `bfe88:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Imperial Light Bracers | `bfe89:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Imperial Steel Gauntlets | `bfea4:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Imperial Steel Gauntlets | `bfea5:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Imperial Studded Armor | `bfe8a:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Imperial Studded Armor | `bfe8b:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Iron Armor | `bfe8e:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Iron Armor | `bfe8f:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Iron Armour | `19f93:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Iron Armour | `19fa0:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Iron Banded Armor | `bfe8c:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Iron Banded Armor | `bfe8d:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Leather Armor | `bfe90:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Leather Armor | `bfe91:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Leather Bracers | `bfe92:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Leather Bracers | `bfe93:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling LoinCloth 1 | `19f92:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling LoinCloth 1 | `19fa1:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling LoinCloth 1a | `babbc:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling LoinCloth 1a | `babbe:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling LoinCloth 2 | `19f94:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling LoinCloth 2 | `19fa2:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling LoinCloth 2a | `babbd:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling LoinCloth 2a | `babbf:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Long Spear | `40e0a:Playable Rieklings.esp` | Woodwright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Long Spear | `40e0b:Playable Rieklings.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Miner's Clothes | `bfef5:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Miner's Clothes | `bfef6:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Moth Priest Blindfold | `bff03:Playable Rieklings.esp` | Liverywright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Moth Priest Sandals | `bff04:Playable Rieklings.esp` | Liverywright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Mourner's Clothes | `bfef7:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Noble Clothes | `bfeee:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Penitus Oculatus Armor | `bfe94:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Penitus Oculatus Armor | `bfe95:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Penitus Oculatus Bracers | `bfe96:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Penitus Oculatus Bracers | `bfe97:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Prisoner's Cuffs | `bff07:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Ragged Bloody Trousers | `bfefa:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Ragged Robes | `bfedf:Playable Rieklings.esp` | Liverywright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Ragged Trousers | `bfef9:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Refined Tunic | `bfef2:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Roughspun Bloody Tunic | `bfefd:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Roughspun Tunic | `bfefc:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Savior's Hide | `bfebc:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Savior's Hide | `bfebd:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Scaled Armor | `bfe98:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Scaled Armor | `bfe99:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Scaled Bracers | `bfe9c:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Scaled Bracers | `bfe9d:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Scaled Horn Armor | `bfe9a:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Scaled Horn Armor | `bfe9b:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Shoes | `bfedd:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Short Spear | `bab90:Playable Rieklings.esp` | Woodwright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Short Spear | `bab91:Playable Rieklings.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Shrouded Armor | `bfebe:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Shrouded Armor | `bfebf:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Shrouded Armor Sleeveless | `bfec4:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Shrouded Armor Sleeveless | `bfec5:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Shrouded Cowl | `bfec0:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Shrouded Cowl | `bfec1:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Shrouded Cowl Maskless | `bfec2:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Shrouded Cowl Maskless | `bfec3:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Shrouded Shoes | `c0374:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Skull Grassless Helmet | `19f9a:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Skull Grassless Helmet | `19fad:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Skull Helmet | `19f99:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Skull Helmet | `19fac:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Spear | `19f3d:Playable Rieklings.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Spear | `19f3e:Playable Rieklings.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Spear Thrower | `bab8c:Playable Rieklings.esp` | Woodwright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Spear Thrower | `bab8d:Playable Rieklings.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Steel Armor | `bfe9e:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Steel Armor | `bfe9f:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |

### Riekling Steel Armor to Seadog Gauntlets

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Riekling Steel Armor | `bfea0:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Steel Armor | `bfea1:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Steel Nordic Gauntlets | `bfea2:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Steel Nordic Gauntlets | `bfea3:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Stormcloak Cuirass | `bfea8:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Stormcloak Cuirass | `bfea9:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Stormcloak Cuirass | `bfeaa:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Stormcloak Cuirass | `bfeab:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Stormcloak Officer Armor | `bfea6:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Stormcloak Officer Armor | `bfea7:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Studded Armor | `bfeac:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Studded Armor | `bfead:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Tavern Clothes | `bff00:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Thieves Guild Armor | `bfeae:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Thieves Guild Armor | `bfeaf:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Thieves Guild Gauntlets | `bfeb0:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Thieves Guild Gauntlets | `bfeb1:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Thieves Guild Gray Armor | `bfeb6:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Thieves Guild Gray Armor | `bfeb7:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Thieves Guild Gray Gauntlets | `bfeb8:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Thieves Guild Gray Gauntlets | `bfeb9:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Thieves Guild Master's Armor | `bfeb2:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Thieves Guild Master's Armor | `bfeb3:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Thieves Guild Master's Gauntlets | `bfeb4:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Thieves Guild Master's Gauntlets | `bfeb5:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Tsun's Armor | `bfeba:Playable Rieklings.esp` | Platewright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Tsun's Armor | `bfebb:Playable Rieklings.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riekling Ulfric's Bracers | `bfefe:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Vampire Robes | `bff02:Playable Rieklings.esp` | Liverywright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riekling Wedding Sandals | `bfeff:Playable Rieklings.esp` | Haberdasher | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Riften Guard Cloak | `810:MoreCraftableEquipment_CloaksandCapes.esp` | Liverywright | Duplicate row of Riften Guard Cloak. One row stays. This reference is here if the second copy is wanted back. |
| Riften Guard's Armor | `10fb0b:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riften Guard's Armor | `8b4:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Riften Guard's Helmet | `10fb15:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riften Guard's Helmet | `8be:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Riften Guard's Shield | `10fb1d:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Riften Guard's Shield | `8c5:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Riften Ranger Helmet | `132:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ringmail Armor | `2331a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ringmail Armor | `2333b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ringmail Boots | `23319:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ringmail Boots | `2333a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ringmail Bracers | `2331b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ringmail Bracers | `2333c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ringmail Hood | `2331c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ringmail Hood | `2333d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ritual Armor of Boethiah | `21f93:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Ritual Armor of Boethiah | `21f99:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ritual Boots of Boethiah | `21f92:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Ritual Boots of Boethiah | `21f98:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ritual Gauntlets of Boethiah | `21f94:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Ritual Gauntlets of Boethiah | `21f9a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ritual Helm of Boethiah | `21f95:Hothtrooper44_ArmorCompilation.esp` | Platewright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Ritual Helm of Boethiah | `21f9b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ritual Mask of Boethiah | `21f96:Hothtrooper44_ArmorCompilation.esp` | Haberdasher | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Ritual Shroud of Boethiah | `21f97:Hothtrooper44_ArmorCompilation.esp` | Haberdasher | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Roasted Carrots | `9a5:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Roasted Glowing Mushroom | `9c2:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Roasted Mushrooms | `9c0:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Roasted Wild Mushrooms | `9c1:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Roasted Yams | `999:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Robed Iron Armor | `3384:CommonClothes.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Robed Iron Armor | `33b7:CommonClothes.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Iron Armor | `33b8:CommonClothes.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Iron Armor | `43e8:CommonClothes.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Robed Iron Armor | `c7:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Iron Armor | `d1:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Iron Armor | `d2:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Iron Armor | `d3:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Iron Armor | `d4:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Iron Armor | `d5:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Iron Armor | `d6:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Iron Armor | `d7:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Iron Armor | `d8:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Plate Armor | `187:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Plate Armor | `188:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Plate Armor | `189:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Plate Armor | `18a:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Plate Armor | `18b:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Plate Armor | `18c:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Plate Armor | `18d:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Plate Armor | `18e:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Plate Armor | `18f:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Steel Armor | `b0:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Steel Armor | `c9:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Steel Armor | `ca:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Steel Armor | `cb:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Steel Armor | `cc:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Steel Armor | `cd:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Steel Armor | `ce:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Steel Armor | `cf:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Robed Steel Armor | `d0:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Ruby | `46dfc:Immersive Weapons.esp` |  | Breaks down a weapon this file cuts, so its input is never found or made, and it would hand any Platewright Gold Ore or a gem at novice. Not found and not made. |
| Ruby Gemstone Bow | `2acc:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Ruby Gemstone Bow | `2acf:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Rueful Axe | `478ea:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Rueful Axe | `478eb:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Salmon Steak | `9cd:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Sapphire | `46dfa:Immersive Weapons.esp` |  | Breaks down a weapon this file cuts, so its input is never found or made, and it would hand any Platewright Gold Ore or a gem at novice. Not found and not made. |
| Sapphire Gemstone Bow | `2aca:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Sapphire Gemstone Bow | `2acd:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Savior's Hide | `108ff6:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Scaled Armor | `eb84b:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Scaled Boots | `eb836:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Scaled Bracers | `eb84c:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Scaled Helmet | `eb851:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Scaled Iron | `b2:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Scholar of Stendarr | `14:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Scholar of Stendarr Gauntlets | `2f:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Scimitar | `10fdf6:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Scimitar | `8ff:MoreCraftableEquipment.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Seadog Armor | `2864:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Seadog Armor | `286e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Seadog Boots | `2863:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Seadog Boots | `286f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Seadog Feathered Tricorne | `2867:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Seadog Feathered Tricorne | `2871:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Seadog Gauntlets | `2865:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Seadog Gauntlets | `2872:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |

### Seadog Tricorne to Soldier's Broadsword

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Seadog Tricorne | `2866:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Seadog Tricorne | `2870:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Seeker Arrow | `49232a:Immersive Weapons.esp` | Woodwright | Extra ammunition or an extra crossbow. Plain arrows, plain bolts, and one crossbow per metal stay. |
| Seeker Changdao | `490d7f:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Seeker Changdao | `940d7c:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Seeker Knife | `490d80:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Seeker Knife | `940d7d:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Seeker Saber | `9412f4:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Seeker Saber | `9412f5:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Sentinelese Nimcha | `810:YokuWeapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Sentinelese Nimcha | `84a:YokuWeapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Serpent-Scale Armor | `931:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Serpent-Scale Armor | `936:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Serpent-Scale Bezubands | `933:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Serpent-Scale Bezubands | `938:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Serpent-Scale Boots | `932:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Serpent-Scale Boots | `937:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Serpent-Scale Helmet | `934:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Serpent-Scale Helmet | `939:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Shadowsting | `b7470a:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Shaman Light Boots | `230b4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Shaman Light Boots | `230b5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Shaman Light Cap | `230b2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Shaman Light Cap | `230b6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Shaman Light Gloves | `230b3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Shaman Light Gloves | `230b7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Shaman Light Robe | `230b1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Shaman Light Robe | `230b8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Shardslayer | `40ea2:SkyrimSewers.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Shellbug Helmet | `12f58:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Shellbug Helmet | `145c2:Dawnguard.esm` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Shield of Sithis | `2147d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Shield of Sithis | `2148d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Shield of Ysgramor | `2147f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Shield of Ysgramor | `2148f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Shield of Ysgramor | `460ec:ZIA_Complete Pack.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Shiv | `9ff:MoreCraftableEquipment.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Shrouded Armor | `104db0:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Shrouded Armor | `85a:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Shrouded Armor | `9d3:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Shrouded Boots | `104daf:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Shrouded Boots | `859:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Shrouded Boots | `9d4:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Shrouded Cowl | `104db2:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Shrouded Cowl Maskless | `903:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Shrouded Gloves | `104db1:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Shrouded Gloves | `85c:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Shrouded Gloves | `9d6:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Shrouded Masked Cowl | `85e:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Shrouded Masked Cowl | `9d7:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Shrouded Short-Sleeved Armor | `85b:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Shrouded Short-Sleeved Armor | `9d8:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Silver Battle Staff | `c74730:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Silver Battle Staff | `c74735:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Silver Battleaxe | `c74731:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Silver Hawk Bow | `b9d9:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Silver Hawk Bow | `b9da:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Silver Ingot | `272c1:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Silver Ingot. One row stays. |
| Silver Ingot | `272c3:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Silver Ingot. One row stays. |
| Silver Ingot | `272ca:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Silver Ingot. One row stays. |
| Silver Ingot | `272d1:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Silver Ingot. One row stays. |
| Silver Ingot | `272d5:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Silver Ingot. One row stays. |
| Silver Ingot | `272db:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Silver Ingot. One row stays. |
| Silver Ingot | `272e0:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Silver Ingot. One row stays. |
| Silver Ingot | `272e1:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Silver Ingot. One row stays. |
| Silver Ingot | `272ee:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Silver Ingot. One row stays. |
| Silver Ingot | `3ec7f:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Silver Ingot. One row stays. |
| Silver Ingot | `3ec83:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Silver Ingot. One row stays. |
| Silver Katana | `b7471a:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Silver Katana | `c7473a:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Silver Longsword | `c7472e:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Silver Longsword | `c74734:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Silver Nodachi | `b74714:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Silver Nodachi | `c74739:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Silver Scimitar | `c74733:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Silver Scimitar | `c74738:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Silver Tanto | `b7471d:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Silver Tanto | `c7473c:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Silver Wakizashi | `b7471c:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Silver Wakizashi | `c7473b:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Silver War Axe | `c74732:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Silverwind | `947b:ZIA_Complete Pack.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Sithis Buckler | `21479:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Sithis Buckler | `21489:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Sithis's Blade | `272fc:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Sithis's Blade | `272fe:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Sithis's Razor | `272fd:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Sithis's Razor | `272ff:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Sixth House Bell Hammer | `37364:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Sixth House Bell Hammer | `38b75:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Skaal Boots | `904:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Skaal Boots | `95e:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Skaal Coat | `905:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Skaal Coat | `95f:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Skaal Gloves | `906:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Skaal Gloves | `960:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Skaal Hat | `907:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Skaal Hat | `961:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Skull Double Axe | `441015:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Skull Double Axe | `44101d:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Skyforge Steel Battleaxe | `f5e:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Skyforge Steel Dagger | `91e:MoreCraftableEquipment.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Skyforge Steel Greatsword | `f5f:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Skyforge Steel Sword | `f60:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Skyforge Steel War Axe | `f61:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Slaughterfish Steak | `9cf:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Snow Bear Armor | `2331e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Snow Bear Armor | `2333f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Snow Bear Boots | `2331d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Snow Bear Boots | `2333e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Snow Bear Bracers | `2331f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Snow Bear Bracers | `23340:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Snow Bear Helmet | `23320:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Snow Bear Helmet | `23341:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Snow Bear Shield | `23321:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Snow Bear Shield | `23342:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Snowberry Crostata | `9d0:Gourmet.esp` | Confectioner | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Snowberry Dumpling | `9d1:Gourmet.esp` | Confectioner | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Soldier's Broadsword | `48bb:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |

### Soldier's Broadsword to Staff of Paralysis

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Soldier's Broadsword | `48bd:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Solitude Guard Cloak | `811:MoreCraftableEquipment_CloaksandCapes.esp` | Liverywright | Duplicate row of Solitude Guard Cloak. One row stays. This reference is here if the second copy is wanted back. |
| Solitude Guard's Armor | `10fb0c:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Solitude Guard's Armor | `8b5:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Solitude Guard's Helmet | `10fb11:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Solitude Guard's Helmet | `131:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Solitude Guard's Helmet | `8ba:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Solitude Guard's Shield | `10fb1e:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Solitude Guard's Shield | `8c6:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Son of Skyrim Curiass | `69:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Son of Skyrim boots | `65:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Son of Skyrim gauntlets | `64:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Sorrow Daito | `1d9a:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Sorrow Daito | `1d9b:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Sorrow Katana | `6bf5:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Sorrow Katana | `6bf7:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Sorrow Tanto | `4360:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Sorrow Tanto | `4363:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Soulrender | `3aa9a:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Spearblade | `216f8:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Spearblade | `216f9:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Spell Tome: Conjure Boar | `bff25:Playable Rieklings.esp` |  | Extra Riekling spell tome off a forge, the same as the Riekling spear tomes. Making a spell tome is not forge work. Not found and not made. |
| Spell Tome: Conjure Mounted Riekling | `bff2a:Playable Rieklings.esp` |  | Extra Riekling spell tome off a forge, the same as the Riekling spear tomes. Making a spell tome is not forge work. Not found and not made. |
| Spell Tome: Conjure Riekling Melee | `bff28:Playable Rieklings.esp` |  | Extra Riekling spell tome off a forge, the same as the Riekling spear tomes. Making a spell tome is not forge work. Not found and not made. |
| Spell Tome: Conjure Riekling Range | `bff29:Playable Rieklings.esp` |  | Extra Riekling spell tome off a forge, the same as the Riekling spear tomes. Making a spell tome is not forge work. Not found and not made. |
| Spell Tome: Riekling Spear Missle | `bff27:Playable Rieklings.esp` | Woodwright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Spell Tome: Riekling Spear Spray | `bff26:Playable Rieklings.esp` | Woodwright | Extra Riekling copy of someone else's gear, or a spare piece. Not found and not made. |
| Spellbinder Crimson Armor | `d176:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Spellbinder Crimson Armor | `d17a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Spellbinder Crimson Boots | `d175:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Spellbinder Crimson Boots | `d179:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Spellbinder Crimson Gauntlets | `d177:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Spellbinder Crimson Gauntlets | `d17b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Spellbinder Crimson Helmet | `d178:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Spellbinder Crimson Helmet | `d17c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Spellbinder Runic Armor | `d17e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Spellbinder Runic Armor | `d182:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Spellbinder Runic Boots | `d17d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Spellbinder Runic Boots | `d181:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Spellbinder Runic Gauntlets | `d17f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Spellbinder Runic Gauntlets | `d183:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Spellbinder Runic Helmet | `d180:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Spellbinder Runic Helmet | `d184:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Spellbreaker | `108ff7:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Spellbreaker | `74b3:ZIA_Complete Pack.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Splitter | `216fa:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Splitter | `216fb:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Springsteel Bow | `2abe:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Springsteel Bow | `2abf:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Staff of Arctic Blast | `2a816e:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Des_Frost2_Spell_ArcticBlast). Not found and not made. |
| Staff of Arctic Frost | `2a8177:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Des_Frost4_Spell_ArcticFrost). Not found and not made. |
| Staff of Atronach Marks | `d1e99:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Con_Curse2_Spell_AtronachMark). Not found and not made. |
| Staff of Automaton Breaking | `1a793b:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Res_Peace3_Spell_DustInTheClockwork). Not found and not made. |
| Staff of Banishing | `1774a:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Con_Banish3_Spell_BanishDaedra). Not found and not made. |
| Staff of Blaze | `d1e92:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Des_Fire1_Spell_Blaze_NPC). Not found and not made. |
| Staff of Bolides | `d1e79:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Des_Fire3_Spell_Bolide_NPC). Not found and not made. |
| Staff of Bombardment | `d1e7f:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Des_Fire4_Spell_Bombardment_NPC). Not found and not made. |
| Staff of Bravery | `17b5e4:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Rally4_Spell_Bravery). Not found and not made. |
| Staff of Calm | `1774b:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Calm2_Spell_Calm). Not found and not made. |
| Staff of Chain Lightning | `1774c:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Des_Shock3_Spell_ChainLightning). Not found and not made. |
| Staff of Charged Storms | `2a8174:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Des_Shock3_Spell_ChargedStorm). Not found and not made. |
| Staff of Command | `2a817c:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Command2_Spell_Command). Not found and not made. |
| Staff of Command | `d1e87:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Ill_Command4_Spell_MindControl). Not found and not made. |
| Staff of Corpse Explosion | `d1e9b:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Con_Corpse3_Spell_CorpseExplosion). Not found and not made. |
| Staff of Corrosion | `2a8164:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Alt_Baleful3_Spell_DamageEquipment). Not found and not made. |
| Staff of Courage | `17752:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Rally1_Spell_Courage). Not found and not made. |
| Staff of Crackling | `d1e67:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Des_Shock1_Spell_Crackle_NPC). Not found and not made. |
| Staff of Crying Eyes | `2a817b:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Shadow1_Spell_CryingEye). Not found and not made. |
| Staff of Daedric Command | `1774d:Dragonborn.esm` | Bladebinder | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Staff of Death | `d1e8a:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Res_Necro3_Spell_FingerOfDeath). Not found and not made. |
| Staff of Decomposition | `d1e8c:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Res_Necro4_Spell_Decompose). Not found and not made. |
| Staff of Disintegration | `2a8189:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Res_Necro3_Spell_DestroyLiving). Not found and not made. |
| Staff of Domination | `2a8186:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Command4_Spell_Dominate). Not found and not made. |
| Staff of Dragon's Teeth | `d1e75:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Des_Fire2_Spell_DragonsTeeth_NPC). Not found and not made. |
| Staff of Dread Zombies | `17753:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Con_Reanimate4_Spell). Not found and not made. |
| Staff of Electrospheres | `d1e7a:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Des_Shock3_Spell_Electrosphere_NPC). Not found and not made. |
| Staff of Empathic Agony | `d1e85:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Ill_PassthroughDmg4_Spell_EmpathicAgony). Not found and not made. |
| Staff of Entombing | `d1e6a:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Alt_CrowdControl4_Spell_Entomb). Not found and not made. |
| Staff of Expulsion | `17754:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Con_Banish4_Spell_ExpelDaedra). Not found and not made. |
| Staff of Fear | `17755:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Fear2_Spell_Fear). Not found and not made. |
| Staff of Fireballs | `17756:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Des_Fire3_Spell_Fireball). Not found and not made. |
| Staff of Fireblooms | `d1e7d:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Des_Fire4_Spell_Firebloom). Not found and not made. |
| Staff of Firehand | `2a8170:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Des_Fire3_Spell_Firehand). Not found and not made. |
| Staff of Flame Darts | `2a8171:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Des_Fire3_Spell_FlameDarts). Not found and not made. |
| Staff of Flesh | `d1e90:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Con_Heal1_Spell_AzureReconstruction). Not found and not made. |
| Staff of Fractures | `d1e76:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Des_Frost2_Spell_Fracture_NPC). Not found and not made. |
| Staff of Frenzy | `17759:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Fury3_Spell_Frenzy). Not found and not made. |
| Staff of Frostblooms | `2a8178:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Des_Frost4_Spell_Frostbloom). Not found and not made. |
| Staff of Frosthand | `2a8172:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Des_Frost3_Spell_Frosthand). Not found and not made. |
| Staff of Fury | `1775b:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Fury1_Spell_Fury). Not found and not made. |
| Staff of Ganking | `1a792f:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Con_Summon3_Spell_Gank). Not found and not made. |
| Staff of Greater Reanimation | `17769:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Con_Reanimate3_Spell). Not found and not made. |
| Staff of Hailstones | `d1e68:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Des_Frost1_Spell_Hailstone_NPC). Not found and not made. |
| Staff of Horsemanship | `2a8163:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Alt_BuffOther2_Spell_HasteMount). Not found and not made. |
| Staff of Hrormir's Misdirection | `1a7937:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Ill_Invis4_Spell_HrormirsMisdirection). Not found and not made. |
| Staff of Hush | `2c16a7:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Antimage2_Spell_Hush). Not found and not made. |
| Staff of Ice Prisms | `161633:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Des_Frost4_Spell_IcePrism_NPC). Not found and not made. |
| Staff of Ice Shards | `2a8173:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Des_Frost3_Spell_IceShards). Not found and not made. |
| Staff of Ice Shivs | `d1e7b:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Des_Frost3_Spell_IceShiv_NPC). Not found and not made. |
| Staff of Illusions | `2a817d:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Simulacrum2_Spell_Simulacrum). Not found and not made. |
| Staff of Illusory Flames | `d1e81:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Ill_TempDmg2_Spell_IllusoryFlames). Not found and not made. |
| Staff of Illusory Pyres | `d1e9f:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Ill_TempDmg3_Spell_IllusoryPyre). Not found and not made. |
| Staff of Imprisonment | `d1e8f:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Alt_CrowdControl3_Spell_TharnsPrison). Not found and not made. |
| Staff of Incendiary Flows | `10c70a:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Des_Fire3_Spell_IncendiaryFlow_NPC). Not found and not made. |
| Staff of Inspiration | `17765:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Rally3_Spell_Rally). Not found and not made. |
| Staff of Lesser Reanimation | `17764:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Con_Reanimate1_Spell). Not found and not made. |
| Staff of Lightning Grasp | `2a816f:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Des_Shock2_Spell_LightningGrasp). Not found and not made. |
| Staff of Lockblasting | `d1e6b:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Alt_Unlock4_Spell_DetonateLock). Not found and not made. |
| Staff of Magelight | `17762:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Alt_Light2_Spell_Magelight). Not found and not made. |
| Staff of Mending | `1775d:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Res_HealOther3_Spell). Not found and not made. |
| Staff of Mind Vision | `d1e82:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Ill_Vision2_Spell_MindVision). Not found and not made. |
| Staff of Monarch Mark | `161624:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Con_Curse4_Spell_MonarchMark). Not found and not made. |
| Staff of Mourning | `2a816d:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Con_Undead4_Spell_ConjureDreadShade). Not found and not made. |
| Staff of Mute | `2a817e:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Antimage3_Spell_Mute). Not found and not made. |
| Staff of Nature's Balance | `d1e8d:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Res_Peace4_Spell_NaturesBalance). Not found and not made. |
| Staff of Necroplagues | `d1ea0:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Res_Disease2_Spell_Necroplague). Not found and not made. |
| Staff of Pain | `d1e9e:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Ill_PassthroughDmg3_Spell_FigmentOfPain). Not found and not made. |
| Staff of Panic | `17b5e3:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Fear3_Spell_Panic). Not found and not made. |
| Staff of Paralysis | `17763:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Alt_Paralyze4_Spell_Paralyze). Not found and not made. |

### Staff of Perilous Paths to Steel Ingot

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Staff of Perilous Paths | `d1e98:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Alt_CrowdControl2_Spell_PerilousPath). Not found and not made. |
| Staff of Poisoned Chalice | `1a793f:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Res_HealCurse4_Spell_PoisonedChalice). Not found and not made. |
| Staff of Purge Magic | `2a8185:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Antimage4_Spell_PurgeMagic). Not found and not made. |
| Staff of Rage | `17b5e5:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Fury4_Spell_Rage). Not found and not made. |
| Staff of Reanimation | `17766:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Con_Reanimate2_Spell). Not found and not made. |
| Staff of Rift Bolts | `d1e77:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Des_Shock2_Spell_RiftBolt_NPC). Not found and not made. |
| Staff of Ruin | `d1e8b:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Res_Tap3_Spell_Ruin). Not found and not made. |
| Staff of Scattershocks | `d1e7c:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Des_Shock3_Spell_Scattershock_NPC). Not found and not made. |
| Staff of Scorching Hands | `d1e9d:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Des_Fire4_Spell_ScorchingHands_NPC). Not found and not made. |
| Staff of Shadowbond | `d1e84:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Ill_Invis3_Spell_Shadowbond). Not found and not made. |
| Staff of Shadows | `d1e93:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Ill_Simulacrum1_Spell_PaleShadow). Not found and not made. |
| Staff of Shockblooms | `2a8179:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Des_Shock4_Spell_Shockbloom). Not found and not made. |
| Staff of Silvery Barbs | `1a7933:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Ill_Antimage1_Spell_SilveryBarbs). Not found and not made. |
| Staff of Skyfall | `d1e8e:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Alt_Telekinesis2_Spell_DropZone). Not found and not made. |
| Staff of Slaying | `d1e89:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Res_Necro2_Spell_SlayLiving). Not found and not made. |
| Staff of Sleet Storms | `d1e7d:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Des_Frost4_Spell_SleetStorm_NPC). Not found and not made. |
| Staff of Soothe | `17b5e1:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Calm3_Spell_Soothe). Not found and not made. |
| Staff of Stormhand | `2a8175:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Des_Shock3_Spell_Stormhand). Not found and not made. |
| Staff of Subjugation | `17b5e2:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Command3_Spell_Subjugate). Not found and not made. |
| Staff of Summoning Runes | `d1e91:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Con_Summon3_Spell_SummoningRune). Not found and not made. |
| Staff of Taldam's Scorcher | `d1e78:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Des_Fire2_Spell_TaldamsScorcher). Not found and not made. |
| Staff of Tears | `2a818b:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Res_Tap4_Spell_Enervate). Not found and not made. |
| Staff of Thundercracks | `d1e78:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Des_Shock2_Spell_Thundercrack_NPC). Not found and not made. |
| Staff of Thundering Grasp | `2a817a:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Des_Shock4_Spell_ThunderingGrasp). Not found and not made. |
| Staff of Undermining | `d1e97:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Alt_CrowdControl3_Spell_Undermine). Not found and not made. |
| Staff of Vanquishment | `1776a:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Fear4_Spell_Rout). Not found and not made. |
| Staff of Vipers | `2a818a:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Res_Poison2_Spell_Viperbolt). Not found and not made. |
| Staff of Vulnerability | `2a8165:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Alt_Breach3_Spell_WeaknessToElements). Not found and not made. |
| Staff of Welling Blood | `d1e94:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Res_Blood2_Spell_WellingBlood). Not found and not made. |
| Staff of Whispers | `d1e83:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Ill_Command3_Spell_CompellingWhispers). Not found and not made. |
| Staff of Wildfire | `2a8176:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Des_Fire4_Spell_Wildfire). Not found and not made. |
| Staff of Wilting | `d1e95:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Res_Disease3_Spell_HorridWilting). Not found and not made. |
| Staff of Withering | `d1e69:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Alt_CrowdControl2_Spell_Wither). Not found and not made. |
| Staff of Wizard Rend | `2a8181:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Antimage4_Spell_WizardRend). Not found and not made. |
| Staff of the Ancestors | `d4350:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Con_Undead3_Spell_ConjureGloomWraith). Not found and not made. |
| Staff of the Avenging Wraith | `d1e66:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Con_Ghost4_Spell_ConjureAvengingWraith). Not found and not made. |
| Staff of the Cat Totem | `d1e6d:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Con_Spirit2_Spell_ConjureCatTotem). Not found and not made. |
| Staff of the Clouds | `d1e7e:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Des_Shock4_Spell_LightningStrike). Not found and not made. |
| Staff of the Creeping Cold | `d1e74:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Des_Frost2_Spell_CreepingCold_NPC). Not found and not made. |
| Staff of the Daedra | `2a816a:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Staff of the Damned | `2a8180:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_TempDamage3_Spell_DiscordantWail). Not found and not made. |
| Staff of the Deadeye Captain | `d1e9a:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Con_Undead2_Spell_ConjureDeadeyeCaptain). Not found and not made. |
| Staff of the Dremora Champion | `d1e70:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Con_Dremora4_Spell_ConjureDremoraChampion_NPC). Not found and not made. |
| Staff of the Dremora Churl | `d1e6c:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Con_Dremora2_Spell_ConjureDremoraChurl_NPC). Not found and not made. |
| Staff of the Dremora Honor Guard | `d1e71:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Con_Dremora4_Spell_ConjureDremoraHonorGuard_NPC). Not found and not made. |
| Staff of the Dremora Pit Fighter | `d1e6e:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Con_Dremora3_Spell_ConjureDremoraPitFighter_NPC). Not found and not made. |
| Staff of the Familiar | `1774e:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Con_Familiar1_Spell_ConjureFamiliar). Not found and not made. |
| Staff of the Feline Familiar | `2a8169:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Con_Familiar3_Spell_ConjureFelineFamiliar). Not found and not made. |
| Staff of the Flame Atronach | `1774f:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Con_Atronach2_Spell_ConjureFlameAtronach). Not found and not made. |
| Staff of the Flame Wall | `17770:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Des_Fire4_Spell_WallOfFlames). Not found and not made. |
| Staff of the Frost Atronach | `17750:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Con_Atronach3_Spell_ConjureFrostAtronach). Not found and not made. |
| Staff of the Frost Wall | `17771:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Des_Frost4_Spell_WallOfFrost). Not found and not made. |
| Staff of the Healing Hand | `1775c:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Res_HealOther2_Spell). Not found and not made. |
| Staff of the Herne | `d1e72:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Con_Dremora4_Spell_ConjureHerne_NPC). Not found and not made. |
| Staff of the Lamb | `d1e96:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Res_HealCurse2_Spell_LambOfMara). Not found and not made. |
| Staff of the Leech Seed | `d1e88:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Res_Poison2_Spell_LeechSeed). Not found and not made. |
| Staff of the Major Daedra | `2a816b:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Staff of the Minor Daedra | `2a8168:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Staff of the Oathbound | `d1e9c:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Con_Ghost4_Spell_OathboundGuardian). Not found and not made. |
| Staff of the Seidkona | `10983d:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Ill_Simulacrum4_Spell_Seidstone). Not found and not made. |
| Staff of the Shadow Legion | `2a8187:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Ill_Simulacrum4_Spell_ShadowLegion). Not found and not made. |
| Staff of the Silent | `d1e80:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Ill_Antimage2_Spell_CurseOfTheSilent). Not found and not made. |
| Staff of the Storm Atronach | `17751:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Con_Atronach4_Spell_ConjureStormAtronach). Not found and not made. |
| Staff of the Storm Wall | `17772:Dragonborn.esm` | Bladebinder | Staff whose spell is not in the college book (ODN_Des_Shock4_Spell_WallOfStorms). Not found and not made. |
| Staff of the Sun | `bae30:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Res_Sun3_Spell_VampiresBane). Not found and not made. |
| Staff of the Ursine Familiar | `2a816c:Odin - Skyrim Magic Overhaul.esp` | Bladebinder | Staff whose spell is not in the college book (ODN_Con_Familiar4_Spell_ConjureUrsineFamiliar). Not found and not made. |
| Staff of the Xivilai Lord | `d1e73:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Con_Xivilai4_Spell_ConjureXivilaiLord_NPC). Not found and not made. |
| Staff of the Xivilai Sorcerer | `d1e6f:Apocalypse - Magic of Skyrim.esp` | Bladebinder | Staff whose spell is not in the college book (WB_Con_Xivilai3_Spell_ConjureXivilaiSorcerer_NPC). Not found and not made. |
| Stalhrim Armor | `38ea4:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stalhrim Battleaxe | `3a9c5:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stalhrim Boots | `38ea3:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stalhrim Bow | `3a9c6:Dragonborn.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stalhrim Dagger | `3a9c7:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stalhrim Gauntlets | `38ea5:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stalhrim Greatsword | `3a9c8:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stalhrim Helmet | `38ea6:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stalhrim Light Armor | `38ea8:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stalhrim Light Boots | `38ea7:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stalhrim Light Bracers | `38ea9:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stalhrim Light Helmet | `38eaa:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stalhrim Mace | `3a9c9:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stalhrim Shield | `38eab:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stalhrim Sword | `3a9ca:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stalhrim War Axe | `3a9cb:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stalhrim Warhammer | `3a9cc:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stalker Armor | `25:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steamed Mudcrab Legs | `9bf:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Steel Armor | `14c08:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Armor | `eb853:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Armor | `f6f2b:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Armor | `f6f2c:Skyrim.esm` | Platewright | Duplicate row of Steel Armor. One row stays. This reference is here if the second copy is wanted back. |
| Steel Battle Staff | `b74720:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Battle Staff | `c7470b:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Steel Battleaxe | `f46aa:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Buckler | `2147a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Steel Buckler | `2148a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Club | `c74718:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Steel Club | `c74740:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Cuffed Boots | `dd974:Skyrim.esm` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Steel Cuffed Boots | `eb852:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Cutlass | `b74724:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Cutlass | `c74716:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Steel Dagger | `f46ab:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Fur Gauntlets | `155:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Fur Gloves | `154:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Greatsword | `f46ac:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Helmet | `eb855:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Horned Helmet | `f6f2f:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Horned Helmet | `f6f30:Skyrim.esm` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Steel Imperial Gauntlets | `f6f2d:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Imperial Gauntlets | `f6f2e:Skyrim.esm` | Platewright | Extra Imperial shape beyond one heavy set and one light set. Not found and not made. |
| Steel Ingot | `26d4c:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `272b3:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `272b7:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `272b8:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `272bb:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `272c5:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `272c9:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `272d2:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |

### Steel Ingot to Thieves Guild Gray Boots

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Steel Ingot | `272d4:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `272dc:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `272e2:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `272e5:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `272ef:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `2732f:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `27332:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `27333:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `27334:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `27341:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `27342:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `27343:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `27344:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `27347:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `27348:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `27350:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `27353:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `27354:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `2735c:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `2735d:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `2b404:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `2cef0:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `3a106:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `3abcd:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `3ec80:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `3ec8b:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Ingot | `46dff:Immersive Weapons.esp` |  | Duplicate smelt or tan row for Steel Ingot. One row stays. |
| Steel Katana | `b74722:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Katana | `c74724:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Steel Longsword | `b7471f:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Longsword | `c74706:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Steel Mace | `f46ad:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Nodachi | `b7471e:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Nodachi | `c74723:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Steel Nordic Gauntlets | `dd976:Skyrim.esm` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Steel Nordic Gauntlets | `eb854:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Nordic Spear | `1828:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Steel Nordic Spear | `22f2:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Plate Armor | `eb857:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Plate Boots | `eb856:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Plate Gauntlets | `eb858:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Plate Helmet | `eb859:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Quarterstaff | `791a:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Steel Quarterstaff | `8941:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Scimitar | `b74723:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Scimitar | `c7471c:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Steel Shield | `eb85b:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Shin Boots | `f6f29:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Sword | `f46ae:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Tanto | `b74726:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Tanto | `c74726:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Steel Wakizashi | `b74725:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Wakizashi | `c74725:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Steel War Axe | `f46af:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel War Pick | `216ec:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Steel War Pick | `216ed:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steel Warhammer | `f46b0:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steeled Vigilant | `62:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Steeled Vigilant Hood | `6b:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stone Mace | `83d:YokuWeapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stone Mace | `84d:YokuWeapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Stone Raid Shield | `83c:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stone Raid Shield | `85a:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Stormcloak Cloak | `813:MoreCraftableEquipment_CloaksandCapes.esp` | Liverywright | Duplicate row of Stormcloak Cloak. One row stays. This reference is here if the second copy is wanted back. |
| Stormcloak Cuirass | `10e87a:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stormcloak Cuirass | `10e881:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stormcloak Helmet | `10e87c:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stormcloak Officer Armor | `10e876:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stormcloak Officer Boots | `10e875:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stormcloak Officer Bracers | `10e877:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stormcloak Officer Helmet | `10e878:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stormfang | `3a9e4:Dragonborn.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stormlord Boots | `6a9f4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Stormlord Boots | `6a9f8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stormlord Cuirass | `6a9f5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Stormlord Cuirass | `6a9fb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stormlord Gauntlets | `6a9f6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Stormlord Gauntlets | `6a9f9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stormlord Helmet | `6a9f7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Stormlord Helmet | `6a9fa:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stros M'Kai Scimitar | `94289d:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Stros M'Kai Scimitar | `94289e:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Studded Armor | `dc9f4:Skyrim.esm` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Studded Armor | `eb85c:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Summerset Shadows Armor | `10e87e:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Summerset Shadows Boots | `10e87d:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Summerset Shadows Gloves | `10e87f:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| SummersetShadowsHood | `10e880:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Sweet Roll | `9d2:Gourmet.esp` | Confectioner | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Tapered Wooden Battle Staff | `b74728:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tapered Wooden Battle Staff | `c7470c:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Targe of the Blooded | `109415:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tawagiz Armor | `8d2:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tawagiz Armor | `8d5:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tawagiz Helmet | `8d3:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tawagiz Helmet | `8d4:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Thalmor Plate | `bc:cheddars_mashups.esl` | Haberdasher | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| The Longhammer | `109416:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| The Pale Blade | `1090e9:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| The Pale Blade | `1090ea:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| The Pale Blade | `1090eb:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| The Pale Blade | `1090ec:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| The Pale Blade | `1090ed:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| The Rueful Axe | `108ff9:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Thieves Guild Armor | `104db9:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Thieves Guild Armor | `108cca:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Thieves Guild Armor | `8dd:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Thieves Guild Armor | `90a:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Thieves Guild Boots | `104db7:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Thieves Guild Boots | `108cc9:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Thieves Guild Boots | `8dc:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Thieves Guild Boots | `909:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Thieves Guild Cowl | `8e8:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Thieves Guild Cowl | `915:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Thieves Guild Gloves | `104dba:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Thieves Guild Gloves | `108ccb:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Thieves Guild Gloves | `8de:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Thieves Guild Gloves | `90b:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Thieves Guild Gray Boots | `8e9:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |

### Thieves Guild Gray Boots to Trollsbane Heavy Headdress

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Thieves Guild Gray Boots | `916:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Thieves Guild Gray Cowl | `8ec:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Thieves Guild Gray Cowl | `919:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Thieves Guild Gray Gloves | `8eb:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Thieves Guild Gray Gloves | `918:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Thieves Guild Gray Sleeveless Armor | `8ea:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Thieves Guild Gray Sleeveless Armor | `917:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Thieves Guild Hood | `104dbb:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Thieves Guild Hood | `108ccc:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Thieves Guild Hood | `8df:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Thieves Guild Hood | `90c:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Thresher Maul | `557d64:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Thresher Maul | `557d65:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Thu'um Fahdon | `cdcf8:ZIA_Complete Pack.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tomato Soup | `9d3:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Tombstone Ceremonial Greatsword | `9d68:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tombstone Ceremonial Greatsword | `9d69:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Boots Black | `231da:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Boots Blue | `23191:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Boots Blue | `231db:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Boots Green | `23192:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Boots Green | `231dc:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Boots Red | `23193:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Boots Red | `231dd:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Boots White | `23194:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Boots White | `231de:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Gloves Black | `231df:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Gloves Blue | `23196:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Gloves Blue | `231e0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Gloves Green | `23197:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Gloves Green | `231e1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Gloves Red | `23198:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Gloves Red | `231e2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Gloves White | `23199:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Gloves White | `231e3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Hood Black | `231e4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Hood Blue | `2319b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Hood Blue | `231e5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Hood Green | `2319c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Hood Green | `231e6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Hood Red | `2319d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Hood Red | `231e7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Hood White | `2319e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Hood White | `231e8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Mantle Black | `231a4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Mantle Black | `231ee:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Mantle Blue | `231a5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Mantle Blue | `231ef:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Mantle Green | `231a6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Mantle Green | `231f0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Mantle Red | `231a7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Mantle Red | `231f1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Mantle White | `231a8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Mantle White | `231f2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Robe Black | `231e9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Robe Blue | `231a0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Robe Blue | `231ea:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Robe Green | `231a1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Robe Green | `231eb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Robe Red | `231a2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Robe Red | `231ec:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Heavy Robe White | `231a3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Heavy Robe White | `231ed:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Boots Black | `231f3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Boots Blue | `231aa:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Boots Blue | `231f4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Boots Green | `231ab:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Boots Green | `231f5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Boots Red | `231ac:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Boots Red | `231f6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Boots White | `231ad:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Boots White | `231f7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Gloves Black | `231f8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Gloves Blue | `231af:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Gloves Blue | `231f9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Gloves Green | `231b0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Gloves Green | `231fa:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Gloves Red | `231b1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Gloves Red | `231fb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Gloves White | `231b2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Gloves White | `231fc:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Hood Black | `231fd:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Hood Blue | `231b4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Hood Blue | `231fe:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Hood Green | `231b5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Hood Green | `231ff:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Hood Red | `231b6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Hood Red | `23200:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Hood White | `231b7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Hood White | `23201:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Mantle Black | `231bd:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Mantle Black | `23207:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Mantle Blue | `231be:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Mantle Blue | `23208:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Mantle Green | `231bf:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Mantle Green | `23209:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Mantle Red | `231c0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Mantle Red | `2320a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Mantle White | `231c1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Mantle White | `2320b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Robe Black | `23202:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Robe Blue | `231b9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Robe Blue | `23203:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Robe Green | `231ba:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Robe Green | `23204:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Robe Red | `231bb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Robe Red | `23205:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tribunal Light Robe White | `231bc:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tribunal Light Robe White | `23206:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Trident Blade | `216fc:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Trident Blade | `216fd:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Trollsbane | `1090d9:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Trollsbane Heavy Armor | `2309a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Trollsbane Heavy Armor | `2309d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Trollsbane Heavy Boots | `23095:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Trollsbane Heavy Boots | `2309c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Trollsbane Heavy Gauntlets | `23098:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Trollsbane Heavy Gauntlets | `230a5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Trollsbane Heavy Headdress | `23097:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |

### Trollsbane Heavy Headdress to Warchief Light Headdress

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Trollsbane Heavy Headdress | `2309e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Trollsbane Heavy Helmet | `23099:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Trollsbane Heavy Helmet | `230a1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Trollsbane Heavy Mask | `23096:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Trollsbane Heavy Mask | `230a4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Trollsbane Light Armor | `23091:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Trollsbane Light Armor | `230a0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Trollsbane Light Boots | `2308f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Trollsbane Light Boots | `2309b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Trollsbane Light Bracers | `23090:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Trollsbane Light Bracers | `230a6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Trollsbane Light Headdress | `23092:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Trollsbane Light Headdress | `2309f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Trollsbane Light Helmet | `23094:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Trollsbane Light Helmet | `230a2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Trollsbane Light Mask | `23093:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Trollsbane Light Mask | `230a3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tsun's Armor | `8ee:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tsun's Armor | `91b:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tsun's Boots | `8ed:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tsun's Boots | `91a:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Tsun's Bracers | `8ef:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Tsun's Bracers | `91c:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vaermina Robes | `9dc:MoreCraftableEquipment.esp` | Liverywright | Dragon, Daedric, or Aetherium. Not found and not made. The reference stays here so it can come back for an event. |
| Vagabond Crimson Armor | `db2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vagabond Crimson Armor | `de3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vagabond Crimson Boots | `daf:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vagabond Crimson Boots | `de6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vagabond Crimson Gauntlets | `db5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vagabond Crimson Gauntlets | `de9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vagabond Dusk Armor | `db4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vagabond Dusk Armor | `de5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vagabond Dusk Boots | `db1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vagabond Dusk Boots | `de8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vagabond Dusk Gauntlets | `db7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vagabond Dusk Gauntlets | `deb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vagabond Helmet | `db8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vagabond Helmet | `dec:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vagabond Leather Armor | `db3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vagabond Leather Armor | `de4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vagabond Leather Boots | `db0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vagabond Leather Boots | `de7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vagabond Leather Bracers | `db6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vagabond Leather Bracers | `dea:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Valdr's Lucky Dagger | `1090ee:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Valenwood War Bow | `2ad2:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Valenwood War Bow | `2ad3:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vampire Armor | `86a:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vampire Armor | `86b:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vampire Armor | `86c:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vampire Armor | `e8f1:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vampire Armor | `e8f2:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vampire Armor | `e8f3:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vampire Battlelord | `15d:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vampire Battlemaster | `c:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vampire Battlemaster Boots | `26:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vampire Boots | `11cf9:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vampire Boots | `86e:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vampire Gauntlets | `86f:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vampire Gauntlets | `e8f5:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vampire Plate Gauntlets | `157:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vampire Royal Armor | `86d:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vampire Royal Armor | `e8f4:Dawnguard.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vampire Stalker | `3c:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vanguard Plate Armor | `dbc:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vanguard Plate Armor | `df0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vanguard Plate Boots | `dbb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vanguard Plate Boots | `def:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vanguard Plate Gauntlets | `dbd:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vanguard Plate Gauntlets | `df1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vanguard Plate Helmet | `dbe:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vanguard Plate Helmet | `df2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vanguard Plate Helmet Closed | `dbf:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vanguard Plate Helmet Closed | `df3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vegetable Soup | `9d4:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Venison Chop | `9d5:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Venison Stew | `9d6:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Viking Double Axe | `441012:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Viking Double Axe | `44101a:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Visage of Mzund | `3b040:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vokun | `109102:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Volendrung | `108ff3:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Volendrung | `1e21cd:ZIA_Complete Pack.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Volendrung | `478ed:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Volendrung | `478ee:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Volsung | `1090ff:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vvardenfell Glass Armor | `23323:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vvardenfell Glass Armor | `23344:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vvardenfell Glass Boots | `23322:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vvardenfell Glass Boots | `23343:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vvardenfell Glass Gauntlets | `23324:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vvardenfell Glass Gauntlets | `23345:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vvardenfell Glass Helmet | `23325:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vvardenfell Glass Helmet | `23346:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Vvardenfell Glass Shield | `23326:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Vvardenfell Glass Shield | `23347:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wabba Jackhammer | `394f:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Wabba Jackhammer | `3951:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wabba Jaxe | `3950:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Wabba Jaxe | `3952:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wamsu Bone Armor | `8a:cheddars_mashups.esl` | Platewright | Asks for Dragon Bone, which this file cuts, so nobody could make it. Not found and not made. The reference stays here so it can come back for an event. |
| Wamsu Bone Armor | `8b:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Warchief Heavy Battlecrown | `dc0:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Warchief Heavy Battlecrown | `df4:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Warchief Heavy Bulwark | `dc2:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Warchief Heavy Bulwark | `df6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Warchief Heavy Grips | `dc6:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Warchief Heavy Grips | `dfa:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Warchief Heavy Headdress | `dc8:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Warchief Heavy Headdress | `dfc:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Warchief Heavy Stompers | `dca:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Warchief Heavy Stompers | `dfe:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Warchief Light Battlecrown | `dc1:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Warchief Light Battlecrown | `df5:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Warchief Light Bulwark | `dc3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Warchief Light Bulwark | `df7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Warchief Light Grips | `dc7:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Warchief Light Grips | `dfb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Warchief Light Headdress | `dc9:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |

### Warchief Light Headdress to Zephyr

| Item | Id | Half | Why |
| --- | --- | --- | --- |
| Warchief Light Headdress | `dfd:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Warchief Light Stompers | `dcb:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Warchief Light Stompers | `dff:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Warchief's Might | `3953:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Warchief's Might | `3954:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Werewolf's Bane | `36:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Werewolf's Bane Gloves | `34:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| White Mammoth Recurve Bow | `4e8b:Immersive Weapons.esp` | Woodwright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| White Mammoth Recurve Bow | `4e8c:Immersive Weapons.esp` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Whiterun Guard Cloak | `812:MoreCraftableEquipment_CloaksandCapes.esp` | Liverywright | Duplicate row of Whiterun Guard Cloak. One row stays. This reference is here if the second copy is wanted back. |
| Whiterun Guard's Armor | `10fb0e:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Whiterun Guard's Armor | `8b7:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Whiterun Guard's Helmet | `10fb16:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Whiterun Guard's Helmet | `8bf:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Whiterun Guard's Shield | `10fb1f:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Whiterun Guard's Shield | `8c7:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Whiterun Ranger Helmet | `130:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wicked Dagger | `216b9:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Wicked Dagger | `60d6d:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wicked Scimitar | `216ba:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Wicked Scimitar | `216bb:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wild Hunt Heavy Boots | `23910:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Wild Hunt Heavy Boots | `2392d:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wild Hunt Heavy Cuirass | `23912:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Wild Hunt Heavy Cuirass | `2392f:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wild Hunt Heavy Gauntlets | `23913:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Wild Hunt Heavy Gauntlets | `23930:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wild Hunt Heavy Helm | `23911:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Wild Hunt Heavy Helm | `2392e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wild Hunt Light Boots | `23914:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Wild Hunt Light Boots | `23931:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wild Hunt Light Cuirass | `23915:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Wild Hunt Light Cuirass | `23932:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wild Hunt Light Gauntlets | `23916:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Wild Hunt Light Gauntlets | `23933:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wild Hunt Light Hood | `23917:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Wild Hunt Light Hood | `23934:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wild Mushroom Stew | `9c4:Gourmet.esp` | Hearthcook | Duplicate of the same dish. The other row stays. This reference is here if the second portion is wanted back. |
| Windhelm Guard's Shield | `10fb18:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Windhelm Guard's Shield | `9ee:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Windshear | `1090da:Skyrim.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Winterhold Battlemage Buckler | `2147b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Winterhold Battlemage Buckler | `2148b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Winterhold Battlemage Shield | `2147e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Winterhold Battlemage Shield | `2148e:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Winterhold Guard Cloak | `814:MoreCraftableEquipment_CloaksandCapes.esp` | Liverywright | Duplicate row of Winterhold Guard Cloak. One row stays. This reference is here if the second copy is wanted back. |
| Winterhold Guard's Armor | `10fb0f:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Winterhold Guard's Armor | `8b8:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Winterhold Guard's Helmet | `10fb17:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Winterhold Guard's Helmet | `8c0:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Winterhold Guard's Shield | `10fb20:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Winterhold Guard's Shield | `8c8:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Winterhold Ranger Helmet | `12f:cheddars_mashups.esl` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Witchplate Cuirass | `c695:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Witchplate Cuirass | `c699:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Witchplate Gauntlets | `c697:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Witchplate Gauntlets | `c69b:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Witchplate Greaves | `c696:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Witchplate Greaves | `c69a:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Witchplate Hood | `c698:Hothtrooper44_ArmorCompilation.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Witchplate Hood | `c69c:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Witdrinker | `9479:ZIA_Complete Pack.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wolf Armor | `104dac:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wolf Boots | `104dab:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wolf Claymore | `701009:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Wolf Claymore | `7100d:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wolf Dadao | `700e:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wolf Dadao | `84100b:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Wolf Daito | `961015:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Wolf Daito | `961017:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wolf Gauntlets | `104dad:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wolf Helmet | `104dae:Skyrim.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wolf Katana | `961016:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Wolf Katana | `961718:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wolf Scimitar | `7700c:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Wolf Scimitar | `7710:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wolf Shield | `214b3:Hothtrooper44_ArmorCompilation.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wolf Sword | `7700f:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wooden Battle Staff | `c7470d:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Wooden Battle Staff | `c74741:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wooden Club | `c7471a:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Wooden Club | `c7473e:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wooden Sword | `18601:HearthFires.esm` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Worn Shrouded Cowl | `85d:MoreCraftableEquipment.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Worn Shrouded Cowl | `9d5:MoreCraftableEquipment.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wraith Scythe | `216b8:Immersive Weapons.esp` | Edgewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Wraith Scythe | `6c753:Immersive Weapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wuuthrad | `5739:ZIA_Complete Pack.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Wuuthrad | `a678:ZIA_Complete Pack.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Yokudan Brave-Helm | `94d:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Yokudan Brave-Helm | `94e:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Yokudan Lion-Robes | `94b:YokuWeapons.esp` | Platewright | Extra suit, extra weapon shape, or a named unique. One piece per material and type stays in the open book. This one does not. Not found and not made. |
| Yokudan Lion-Robes | `94c:YokuWeapons.esp` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Yokudan Shotel | `815:YokuWeapons.esp` | Edgewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Zahkriisos | `250e6:Dragonborn.esm` | Platewright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |
| Zephyr | `f37e:Dawnguard.esm` | Woodwright | Temper on the grindstone or the armour table. Repair is a kit. Not found and not made. The reference stays here so it can come back for an event. |

