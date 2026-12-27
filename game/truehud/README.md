# TrueHUD, as Thornswood builds it

TrueHUD - HUD Additions is Ersh's SKSE plugin, in the collection as Nexus mod
62775. Its source is at https://github.com/ersh1/TrueHUD under the GNU GPL
version 3 or later, with a modding exception and a linking exception (its
`COPYING` and `EXCEPTIONS`). Thornswood ships its own build of that source
with two changes: both faults in the pack popup (#4555) are in its code and no
setting removes them, and Thornswood shows no bars or names over anybody, which
a setting alone would let a person turn back on. `records/truehud-recent-loot.md` has the
measurements. Patrick chose this on 6 December 2026 (answer A on #4555).

## What is here

| File | What it is |
|---|---|
| `upstream.json` | Ersh's repository and the commit built, and the CommonLibSSE-NG and vcpkg commits it builds against |
| `0001-recent-loot-anchor-and-width.patch` | The pack popup fix, applied to that commit |
| `0002-no-bars-over-others.patch` | No bars, names or numbers over anybody else, and no boss bars, applied after it |

The source of the build is that commit with the patch applied. Both are
public, which is what the GPL asks of anybody who hands out the build.

## The changes

- The recent loot widget, and the combined widget beside it, are anchored on
  the visible screen. TrueHUD read the visible rectangle and never used it, so
  its anchors measured the 16:9 stage drawn in the middle of the screen, and
  an anchor of 1 sat short of the right edge on any wider screen.
- Each recent loot band is sized to its item's name, up to the 250 wide band
  the widget draws. Before, every band was 250 wide, whatever the name.
- No health, magicka or stamina bar, no name and no damage number over any
  other person, enemy or boss, and no boss bar at the top of the screen.
  Patrick decided on 16 December 2026: no bars and no names over any person,
  boss or enemy, anywhere on the screen, and nobody may turn them back on. After both inis are
  read, the actor info bars, the boss bars and the floating text are switched
  off and Skyrim's own enemy bar stays hidden. AddActorInfoBar and
  AddBossInfoBar return at once while those are off, so a call from another
  mod (True Directional Movement, Precision and others use TrueHUD's API)
  adds nothing either. A person's own bars and recent loot still read the
  ini.

Only `TrueHUD.dll` changes. The widget files, the plugin and the settings stay
as the collection installs them.

A patch reaches main before its build can be recorded: truehud.yml puts
main's build on its Release, and `scripts/release/New-TrueHudRecord.ps1`
writes `records/truehud-build.json` from it in a second change. Until then
`Sync-TrueHud.ps1` refuses to put any TrueHUD.dll in, so no release ships the
older build in place of the newer patches.

## How it is built

`.github/workflows/truehud.yml` builds it on GitHub's Windows runner when
anything here changes: it takes the commit named in `upstream.json`, applies
the patches in name order, builds `TrueHUD.dll` with CommonLibSSE-NG and vcpkg at
their commits, and lists the file by sha256 in `truehud-build.json`. Beside it
goes `TrueHUD-licences.zip`: TrueHUD's `EXCEPTIONS`, CommonLibSSE-NG's (it is
GPL-3.0-or-later with the same two exceptions since 7.0.0, and keeps the MIT
notice of the code it began from), OpenVR's, which CommonLibSSE-NG builds in,
and the copyright file of each vcpkg library built into the file. They have to
go with every copy of it, and the list holds each one's sha256 too. A build of main
also signs an attestation of that list and puts all three on the Release
`truehud-<commit>`.

To change the build, change the patch: make the change in a clone of Ersh's
repository at the commit in `upstream.json`, then `git format-patch -1` into
this folder. Update `upstream.json` when the build moves to a newer commit of
Ersh's, and take the patch out once his release carries the change.
