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

## Why it sits short of the right edge on a wide screen

Read from the source at the commit above (6 December 2026).

- `TrueHUDMenu` loads its movie with `LoadMovieEx` and no scale mode, so it
  gets `kShowAll` (the default of `BSScaleformManager::LoadMovie_Impl` in
  CommonLibSSE). The 16:9 stage is drawn centred at full height, and a wider
  screen shows space beyond both side edges of the stage.
- `RecentLoot::UpdatePosition` in `src/Widgets/RecentLoot.cpp` reads the
  visible frame rectangle into `rect` and never uses it. It anchors the widget
  at the movie's own stage width times `fRecentLootX`, and its height times
  `fRecentLootY`. `PlayerWidget::UpdatePosition` does the same for its
  combined widget.
- So `fRecentLootX` = 1 is the right edge of the centred 16:9 stage, not of
  the screen. At the reported 2576 by 1078 that is
  0.5 + 0.5 x (16/9) / (2576/1078) = 0.872 of the way across, which is where
  the screenshot on #613 shows the boxes end (about 81 to 87% across). On a
  16:9 screen the stage is the screen, which is why it looks right there.
- No value of `fRecentLootX` is right for every screen, because the same value
  lands in a different place at each aspect ratio.

The fix is in `UpdatePosition`: anchor at `rect.left + width x X` and
`rect.top + height x Y` of the visible rectangle, in both widgets.

## Why the boxes are wide

`TrueHUD_RecentLootEntry.as` sets the item's text field to
`textAutoSize = "shrink"`: the field and the box behind it keep the width drawn
in the entry symbol in `swf/TrueHUD_Widgets.fla`, and a long name shrinks its
text to fit instead of the box growing or shrinking with the name. Nothing in
the code sizes the box, so a box that fits its name needs a named background
in that symbol and a line in `updateName` that sizes it to `ItemText.textWidth`.

## What the permissions allow

From the mod's page, "Credits and distribution permission" (read 26
November 2026):

- Upload: "You are not allowed to upload this file to other sites under any
  circumstances." So neither Thornswood's site nor its launcher may carry a
  copy of the Nexus file or its `settings.ini`, changed or not.
- Modification: "You must get permission from me before you are allowed to
  modify my files to improve it."
- Assets: they may be used with credit, but not in anything sold.

The source repository is licensed differently (read 6 December 2026): its
`COPYING` is the GNU GPL version 3, and `EXCEPTIONS` adds a modding exception
and a linking exception. The GPL lets anyone change the source and hand out a
build of it, with its source, under the same licence. The page's terms are about
the files uploaded to Nexus. Whether Thornswood ships its own GPL build against
the page's request to ask first is a decision for the owner, on #4555.

## Options for the popup

Both causes are in TrueHUD's code, so the fix is a changed TrueHUD: the
anchor fix above and a box that fits its name. Either it goes to Ersh as a
change to the mod and Thornswood updates to his release, or Thornswood builds
its own copy from the GPL source and ships that in place of the Nexus file.
Changing `fRecentLootX` or `fRecentLootScale` for each screen does not remove
either cause.
