# Light plugin form ids stored under a light order that moved

Issue #1715, measured on 5 October 2026. Every light plugin form id the live
and the dev world have stored, which plugin and record each one was stored
for, and whether it still names that record. Since #6237 (16 November) the
saves keep every such id by its plugin's name, so what is below is how the
ids drifted before that, and "Live's beard named McmRecorder.esp (#7318)" is
the one that drifted last.

## Why an id can drift

A light plugin's forms have ids `0xFE000000 | (light index << 12) | local id`.
The light index is the plugin's place among the light plugins the game loads:
the Skyrim.ccc ones in Data first (`_ResourcePack.esl` is light index 0), then
the plugin list's. Until the engine loads light plugins, the server leaves them
out of its load order (`scripts\deploy\Deploy-Gamemode.ps1`), so nothing held
the light order to one answer: each machine had whatever Vortex and LOOT gave
it. The server stores the id the client sends (a character's head parts, in
`appearanceDump.headpartIds`), so a stored light id names the right record only
while the light order is the one it was stored under.

## The light orders the game used

From the 133 session logs the 5 October measurement read (24 September to
5 October), each with the light list the game wrote to
`thornswood-plugins-light.txt` in that session. Ten different light orders:

| Light list | Light plugins | `_ResourcePack.esl` | KhisartinBeards.esp | HammerHair.esp |
| --- | --- | --- | --- | --- |
| 1591C2319952 | 43 | 0 | 0x22 | 0x1E |
| 205F8519A84C | 53 | 0 | 0x27 | 0x1B |
| 545C0B26371C | 54 | 0 | 0x29 | 0x24 |
| 77D42F5BD5AA | 42 | not loaded | 0x21 | 0x1D |
| 7CDDE011B954 | 43 | 0 | 0x20 | 0x1C |
| 885E9FAF4F2F | 43 | 0 | 0x1E | 0x19 |
| 9E6D5DE3A1ED | 52 | 0 | 0x26 | 0x21 |
| A63BDF188CA4 | 54 | 0 | 0x29 | 0x25 |
| B6C5A7A5DF34 | 42 | not loaded | 0x1F | 0x1B |
| E6B27D27E717 | 41 | not loaded | 0x1E | 0x1A |

The light list is named by the first twelve hex digits of its hash, as the
measurement keyed it. Different machines used different lists on the same
day. The main sessions of 5 October that name a character used
A63BDF188CA4, and so did a dev session at 12:01; the last dev session that
day, at 12:17, used 205F8519A84C. On 24 to 26 September the dev sessions
used B6C5A7A5DF34, 7CDDE011B954, 77D42F5BD5AA and 1591C2319952.

## Every stored light id

A scan of every change form in both world folders (`world\changeForms` under
the live and the dev server root) for numbers in the light range. The
measurement kept seven of its matches as form ids, every one a head part in a
character's appearance; the scan's other matches were not at an id field.

| World | Record | Field | Stored id | Light index | Local id | Stored for | Record type |
| --- | --- | --- | --- | --- | --- | --- | --- |
| live | `a.json` | headpartIds[7] | 0xFE029827 | 0x29 | 0x827 | KhisartinBeards.esp | HDPT |
| live | `a.json` | headpartIds[8] | 0xFE029838 | 0x29 | 0x838 | KhisartinBeards.esp | HDPT |
| dev | `6.json` | headpartIds[5] | 0xFE01CBD6 | 0x1C | 0xBD6 | HammerHair.esp | HDPT |
| dev | `6.json` | headpartIds[6] | 0xFE01CBD8 | 0x1C | 0xBD8 | HammerHair.esp | HDPT |
| dev | `6.json` | headpartIds[7] | 0xFE01CBD7 | 0x1C | 0xBD7 | HammerHair.esp | HDPT |
| dev | `7.json` | headpartIds[7] | 0xFE020827 | 0x20 | 0x827 | KhisartinBeards.esp | HDPT |
| dev | `7.json` | headpartIds[8] | 0xFE020838 | 0x20 | 0x838 | KhisartinBeards.esp | HDPT |

How each was tied to its plugin: a measured light list puts that plugin at
that light index, and that plugin has a head part record (HDPT) at that local
id (read from the plugins' own records). It is the only one that fits. Live's
`a.json` belongs to profile 1035774629, whose sessions on 5 October were main
sessions on A63BDF188CA4, where KhisartinBeards.esp is 0x29 (issue #1930).
Dev's `6.json` (written 24 September, 22:42) has three ids at 0x1C with local
ids 0xBD6 to 0xBD8: only 7CDDE011B954 puts HammerHair.esp at 0x1C, and
HammerHair.esp has head parts at all three. Dev's `7.json` (written
25 September, 10:50; profile 787062656 by issue #1930) has two at 0x20 with
local ids 0x827 and 0x838: only 7CDDE011B954 puts KhisartinBeards.esp at
0x20, and it has head parts at both. HammerHair.esp has a head part at
0x827 too, but it is at 0x20 in no measured list and has none at 0x838.

## Which have drifted

Against the light order each server's clients use now:

- **Live: 2 stored, 0 drifted.** Both are KhisartinBeards.esp at 0x29, its
  index in the main sessions of 5 October.
- **Dev: 5 stored, 5 drifted.** HammerHair.esp is 0x1B and KhisartinBeards.esp
  0x27 in the last dev light order, so the three HammerHair.esp ids at 0x1C
  and the two KhisartinBeards.esp ids at 0x20 name other plugins' forms. The
  measurement of 5 October read light index 0x20 there as
  RaceMenuMorphsHIMBO.esp, whose only record is a quest, so 0xFE020827 names
  nothing at all.
- Live's two would drift the same way on a server whose light order is dev's:
  KhisartinBeards.esp is 0x29 on one and 0x27 on the other.

The plugins involved: KhisartinBeards.esp and HammerHair.esp. 487 playable
head parts come from light plugins (HammerHair.esp 416, KhisartinBeards.esp
60, AwBaldandShavedHair.esp 11, issue #1930), so every character that picks
one stores an id that moves with the light order.

## What was done about it in October

With an engine that loads light plugins (`"lightPlugins": true` in
`records\server-build.json`), Deploy-Gamemode lists them, the server's light
order is kept from deploy to deploy the way its full order is
(`scripts\deploy\ServerOrder.ps1`), the manifest publishes it as `light`, and
the launcher holds every machine's list to it (Scan names the first light
plugin out of place, Fix puts the list into the server's whole order, and
Publish-Update ships the pack's list that way). Ids already stored under
another order were to be moved once by hand with a script,
`Move-LightFormIds.ps1`, and a light plugin taken out of the order was to be
followed by the same script. Nothing ran it on live.

## Live's beard named McmRecorder.esp (#7318)

Main's server refused to start on build-1.3.136 (27 November, #7316) because
a character's saved appearance named the head part `827:McmRecorder.esp`, and
McmRecorder.esp had just left the collection. McmRecorder.esp has no head
parts at all. Measured from the records:

- Live's `a.json` stored the beard `0xFE029827` on 5 October: KhisartinBeards.esp
  at light index 0x29, local id 0x827, a head part (the table above).
- The load order the servers run from 16 November (`records\load-order.json`
  from #6273, revision 8, read with the light flags of
  `tests\fixtures\dev-load-order-2924.json`) puts KhisartinBeards.esp at light
  index 0x28 and McmRecorder.esp at 0x29. It is the same until revision 13
  took McmRecorder.esp out.
- On 16 November live's world moved to MongoDB, and the move wrote each raw id
  by the plugin the server then had at its place (#6237). `0xFE029827` became
  `827:McmRecorder.esp`.

So the beard was saved as a place under the October light order and read
under a later one. When main's light order moved between 5 October and
16 November is not measured (the server log of those deploys is gone); either
way the old saves kept places, and nothing moved them.

None of that path is left. Every save is written by plugin as it is made
(the fork's StableIds, #6237), so a light order that moves no longer moves
anything saved. A change form that still holds a raw plugin id stops the load
and names it instead of being read as whatever is at that place now (#7489),
the move itself is gone from the engine (fork #243), and both worlds were set
aside at the wipe of 29 November. `Move-LightFormIds.ps1` and its harness went
with #7318, since there is no raw light id left for it to move.

## Why what is stored now names the right plugin

The client sends the server the runtime id its own game gives a head part,
and the server writes it down by the plugin that owns that id in the
server's order (`unit\StableIdsTest.cpp` in the fork: "a load order change
keeps every item, spell, head part, race and made id on the same form" picks
`827:Beards.esl` and reads it back after the light order moved). That names
the plugin that holds the head part as long as the client's order is the
server's:

- **Held on every machine.** Scan names the first light plugin out of the
  server's order and Fix puts the list into it; the pack ships its list in that
  order (`tests\test-load-order.ps1`). The client's own check compares its light
  list with the manifest's (`loadOrderCheck.ts` in the fork), and the front
  plugin reports it to the server as `/loadorderlight`, which tells the person
  in one sentence and, with `thornswoodLoadOrderRefuse` on, ends the session
  once the report arrives (`tests\test-load-order-refusal.js`).
- **A plugin taken out of the order** moves nothing saved. What came from that
  plugin itself is dropped only when the deploy agent names it in
  `forgetPlugins` (from `records\collection-dropped.json`, #7316); otherwise
  the server refuses to start and names the form, the field and the plugin.
