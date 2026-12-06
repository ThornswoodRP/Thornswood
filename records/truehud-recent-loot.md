# TrueHUD recent loot: settings, source defaults and permissions

The recent loot widget runs on TrueHUD's own defaults because Thornswood
ships no override. The evidence here covers the popup reported in #4555 and
the default-settings investigation in #6019.

## The mod

- TrueHUD - HUD Additions, by Ersh: Nexus mod 62775, file 798218, the main
  file in `records/collection.json`. The page gives version 1.1.10, last
  updated 31 August 2026 (read 26 November 2026).
- Source: https://github.com/ersh1/TrueHUD at commit
  727e051f5b1935c2981e858d8145752a3e688675, the newest on its default branch
  when read. The repository has no tags or releases, so nothing there names
  1.1.10.
- Read the pinned 1.1.10 package from the local Vortex cache on 4 December
  2026. The archive SHA-256 is
  `ad10182e0806c47998bc6bf7badd34b8160c9ff008b85b796245e031a77ceed5`.
  Its `TrueHUD.esl` matches the SHA-256 in `records/collection-plugins.json`.
  The archive's 4,510-byte `MCM/Config/TrueHUD/settings.ini` has SHA-256
  `d04b5352641f974358881bf5b8b9eb6f058f3e1621d6754dbb920497a589e227`,
  matching both Vortex staging and the Main installation on the same PC.
  The cache supplied this package directly. #6993 tracks the separate
  ability to inspect an INI in a collection file on the runner.

## Where it reads the settings

`Settings::ReadSettings` in `src/Settings.cpp` reads two INI files, in this
order, each one overriding the values before it:

1. `Data/MCM/Config/TrueHUD/settings.ini`, the defaults the mod ships for
   MCM Helper.
2. `Data/MCM/Settings/TrueHUD.ini`, what a person saved in the mod's menu.

A key missing from both keeps the value compiled into `src/Settings.h`.
The second file is one machine's saved menu, which Ship already keeps out of
what ships (`Test-ShipOneMachine` in `scripts/release/Ship-Rules.ps1`).

## The keys

The General section switches the widget on. The Fallback column comes from
`src/Settings.h`. The Shipped column comes from the pinned INI, with `1`
and `0` written as true and false for boolean settings.

| Section | Key | Fallback | Shipped | What it does |
| --- | --- | --- | --- | --- |
| General | bEnableRecentLoot | true | true | The widget is on |
| RecentLoot | bRecentLootHideVanillaMessage | true | true | Hides the game's own "added" message |
| RecentLoot | bRecentLootHideInInventoryMenus | false | true | Hides the widget while an inventory menu is open |
| RecentLoot | bRecentLootHideInCraftingMenus | false | false | Hides the widget while a crafting menu is open |
| RecentLoot | uRecentLootMaxMessageCount | 10 | 10 | Most rows shown at once |
| RecentLoot | fRecentLootMessageDuration | 5.0 | 5 | Seconds a row stays |
| RecentLoot | fRecentLootScale | 1.0 | 1 | Size of the widget |
| RecentLoot | bRecentLootUseHUDOpacity | true | true | Uses the game's HUD opacity |
| RecentLoot | fRecentLootOpacity | 1.0 | 1 | Opacity when the HUD's is not used |
| RecentLoot | uRecentLootListDirection | 0 | 0 | 0 is up, 1 is down (`VerticalDirection`) |
| RecentLoot | fRecentLootX | 1.0 | 1 | Horizontal anchor |
| RecentLoot | fRecentLootY | 0.85 | 0.85 | Vertical anchor |

There is no key for the width of a row or for fitting a row to its text.
A change to either is a change to the mod itself, which the permissions
below do not allow without asking.

## What the permissions allow

From the mod's page, "Credits and distribution permission" (read 26
November 2026):

- Upload: "You are not allowed to upload this file to other sites under any
  circumstances." So neither Thornswood's site nor its launcher may carry a
  copy of `settings.ini`, changed or not.
- Modification: "You must get permission from me before you are allowed to
  modify my files to improve it." So a changed copy of the mod's own
  `settings.ini` needs Ersh's permission first.
- Assets: they may be used with credit, but not in anything sold.

## Options for the popup

- Use the existing TrueHUD menu to test a smaller widget and a different X/Y
  anchor. Scale shrinks the text and icons with the boxes. Compare the result
  at 16:9 and on the 21:9 layout from the report before selecting a default.
- An original, optional launcher preset could place only the approved scale
  and anchor keys in the local `Data/MCM/Settings/TrueHUD.ini` on request.
  It would preserve other keys and any values the person already set. This
  uses TrueHUD's existing per-user settings file and keeps the archive and
  its default INI intact. The shipping rule still excludes that local file.
- Keeping text and icons at their present size while making only the boxes
  narrower or fitting them to each item name takes a widget change. That can
  go upstream to Ersh, or use an original Thornswood widget. TrueHUD reads
  the two settings paths above and supplies no independent row-width key.
