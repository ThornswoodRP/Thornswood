# Rebuilding onto the 7essxf collection (a record, 27 September 2026)

This page is a record of one pull request, #648, merged on 27 September 2026,
which moved Thornswood from the old Nexus collection `ombo2a` onto `7essxf`.
It says what that change did and what the repository held that day. It is not
how things are now: the collection's revisions since, and how a new one goes
from Nexus to a release, are in [COLLECTION-REVISIONS.md](COLLECTION-REVISIONS.md).

## What is different on main since

Read the sections below with these in mind. Each corrects something the
record says about its own day.

- Two things Thornswood ships or builds now depend on the collection, where
  the record says nothing does:
  - `Thornswood-Last.esp`, built against the collection's load order. It
    copies records out of the collection's plugins, so no repository or
    release holds it: each machine makes it from its recipe,
    `game/data/last-plugin.recipe`, and its own copies of those plugins
    (#2791, LICENSING.md point 3). `game/content/Thornswood-Content.esp` is
    still the only plugin file in the repository.
  - 122 outfit meshes built in BodySlide from collection mods (Common
    Clothes' travel clothes, More Craftable Equipment's executioner), which
    shipped as Thornswood's until Thornswood built them itself (#1259).
    The signed list in build-1.3.312 names those 122. Only thornswood.net
    sends the files, after sign-in (#4571). The rest of the outfits in
    `records/generated-outfits.txt` and the body and animation files are
    tracked in #10582.
- For a merge release, `scripts/release/Build-GameFiles.ps1` now starts with
  an empty folder (#7876). It takes only the two Tavern font files,
  `skyrimPlatform.ts` and `MpClientPlugin.pex` from the previous build's
  verified archive. The installer gets its reference lists from the same plugin
  order as the server. A collection change no longer needs a new copy
  of the ship PC's profile for those lists.
- `Fix-QuickLoot.ps1`, `Enable-MCM.ps1` and `Add-McmShortcut.ps1` are retired
  (#1179): each stops with a message and installs nothing, and the
  collection's load order and mod list now do what they did. They are in
  `scripts/oneoff` since #5892, and nothing on the rebuild needs them, so the
  record's section asking to check them before running is gone from this
  page.
- The launcher's `Firewall.cs` is no longer in the tree (#911). What the
  record says about NirnLab UI Platform holds for `launcher/app/OwnGame.cs`
  only.

The rest of this page is the record as it was written.

## The record

The old Nexus collection `ombo2a` is replaced by the rebuilt Nexus Vortex
collection, slug `7essxf`, at
`https://www.nexusmods.com/games/skyrimspecialedition/collections/7essxf`, for
Steam Skyrim SE 1.6.1170. This page records what changed in the repository, what
was audited for removal and why, and the steps that can only run on the shipping
machine.

Patrick's split, and how this PR fits it:

- Pre-collection work promotes to main separately on the ship PC (a main Ship
  plus the deploys). This PR is not required for that promote and does not touch
  the live main feed.
- The new collection work stays dev-only: it is meant to go out with
  `Ship.ps1 -Channel dev` after this lands, then be promoted later.

## What this PR changes

- `launcher/app/Config.cs` `Config.Collection`, the launcher's shipped fallback
  address, now points at `7essxf`. The live `collectionUrl` in the feed still
  points at `ombo2a` until `Set-Collection.ps1` is run on the ship PC, which is
  the step that reaches every launcher.
- The slug and URL are swapped everywhere else they were hardcoded: the
  `LoadOrder.ps1` and `Check-CollectionRules.ps1` tooling, the collection-slug
  and revision tests, and the docs (`SERVER.md`, `FEED.md`, `CLEAN-INSTALL-RUN.md`,
  `OWNERSHIP.md`, `THIRD-PARTY.md`).
- `THIRD-PARTY.md` now records Thornswood Content 1.2 (was 1.1.0), with a note
  to re-measure its files on the ship PC once 7essxf is installed.

## Load-order and plugin fixtures: baked on the ship PC, not in this repo

There are no checked-in client or server plugin lists to update. The server's
list is written by `scripts/deploy/Deploy-Gamemode.ps1` into the engine build tree
(`Where.ps1 ServerSettings`, `build\dist\server\server-settings.json`), and the
reference `plugins.txt` lives under the ship PC's `Profile`. Both are derived
from Vortex's deployment of the installed collection, which does not exist on a
cloud runner, and no live `Plugins.txt` was attached to this task. So the load
order for the new mod set has to be baked on the ship PC after 7essxf is
installed. The steps are under "On the ship PC" below.

## Why a fresh installer already carries no duplicate or conflicting mod patches

This was the main worry behind the cleanup, and the shipping path already
answers it by construction rather than by a hand-kept list:

- A pack leaves out every file Vortex deployed: `Publish-Update.ps1` reads
  Vortex's own deployment record (`Get-ShipOwnGameCollection` in
  `Ship-Rules.ps1`, backed by `Profile\OwnGame\files.txt` origin `V`). The
  installer's game files are Velopack's package since #4824, built by
  `scripts/release/Build-GameFiles.ps1` from dev's last release, whose files
  were held to those rules when it was published, with this checkout's own
  files over it, so no file of the collection goes in. Until #4824 the old
  installer's builder left them out the same way, by the same record.
- Because the exclusion is driven by what Vortex actually deployed, every mod
  the rebuilt 7essxf list adds (the JK's city expansions, Container
  Distribution Framework, SKSE Menu Framework, imGui Icons, and the rest) stops
  being carried the moment Vortex provides it, with no code change here.
- `scripts/release/Ship-Rules.ps1` already treats the script extender, NirnLab
  UI Platform, other people's frameworks and tools, and Bethesda's own files as
  never-shipped. The SKSE note there already reads "it is in the collection now,
  so shipping it again would be redistributing somebody's mod and doing it twice."
- `scripts/release/optional-packs.txt` is empty, so no optional patch pack ships.
- The only plugin checked into the repo is Thornswood's own
  `game/content/Thornswood-Content.esp`. There are no hand-made hotfix copies of
  collection plugins in the tree to remove.

So nothing was removed from the shipped installer or launcher, because there was
no hardcoded, collection-provided patch bundled in them to remove. The exclusion
is already collection-driven and self-correcting.

## What is deliberately kept

- `launcher/app/Enforce.cs` rewrites
  `OpenAnimationReplacer.ini` on every Play (its `SkyrimSoulsRE.ini` rules went
  with #4691: Skyrim Souls RE left the collection in revision 2). This is not made redundant by the
  collection carrying those files: both mods rewrite their own ini on exit, so a
  value shipped in the collection does not survive a session. The class exists
  for exactly that reason and stays.
- The `OwnGame` foreign and skip rules (`launcher/app/OwnGame.cs`) and
  `Firewall.cs` (no longer in the tree) treatment of NirnLab UI Platform are unchanged. NirnLab is a
  standing question for the owners and this PR does not settle it.

## On the ship PC, after this lands

Run in order on the machine with the curated Vortex install, after installing or
updating the 7essxf collection in Vortex. None of this touches the live main
feed; the dev Ship is separate.

```
# 1. Point config.json and the feed at 7essxf, then push the feed. This also
#    updates the live feed's collectionUrl and sends it to the VPS (#907).
.\scripts\ops\Set-Collection.ps1 -Url "https://www.nexusmods.com/games/skyrimspecialedition/collections/7essxf"

# 2. Re-bake the server load order from the installed collection's plugin list.
#    It keeps the order the server already runs and puts new plugins on the
#    end; it stops, saying which, on one that cannot go there.
.\scripts\deploy\Deploy-Gamemode.ps1 -Vortex

# 3. Confirm the collection's plugin rules hold the reference list's order.
.\scripts\mods\Check-CollectionRules.ps1

# 4. Push the server load order to the VPS.
.\scripts\release\Publish-Server.ps1

# 5. Dev-channel ship of the launcher and pack changes (separate from a main ship).
.\scripts\release\Ship.ps1 -Channel dev "Point the launcher at the rebuilt 7essxf collection"

# 6. Re-measure Thornswood Content 1.2's files for THIRD-PARTY.md.
```
