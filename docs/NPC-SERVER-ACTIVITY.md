# Shared NPC activity

The server owns the retained winning placed identities and their movement,
combat, health and return timers. The population policy runs before loading,
including later saved-form loads. Main and dev both start this controller:
`game/gamemode.js` starts it when `thornswoodServer` is main or dev (or unset,
which reads as main), since 6e4488e4 on 3 October.

## Contents

- [Who is kept](#who-is-kept)
- [Where the lists come from](#where-the-lists-come-from)
- [How often NPCs are stepped](#how-often-npcs-are-stepped)
- [Walking](#walking)
- [Creatures staff spawn](#creatures-staff-spawn)
- [Fights](#fights)
- [Saves and gamemode reloads](#saves-and-gamemode-reloads)
- [Dungeon tiers and returns](#dungeon-tiers-and-returns)
- [Work hours](#work-hours)
- [What it does not do](#what-it-does-not-do)
- [How it is checked](#how-it-is-checked)

## Who is kept

A cut actor is never made on the server, and since #2468 it is meant never to
be drawn in anybody's game either. Until then each person's game loaded every
placed actor of a cell from the plugins, and the client's world cleaner
removed the ones the server does not own one per frame, so a cut guard or
filler stood there for a moment. `Thornswood-Last.esp` (made from `game/data/last-plugin.recipe`, #2791) overrides
every cut placed actor initially disabled, with no enable parent, built by
`scripts/mods/Build-LastPlugin.py` from this catalogue; the server's reader
skips a disabled reference too (measured on 12 Oct with the built server
addon: 5,038 actors made with the plugin at the end of the load order, none
of them a cut one, against 11,273 without it and without the cut list). The
plugin is the servers' last plugin and ships from this repository like the
content plugin (#2486), so the gamemode no longer hands the server a cut list
of its own (`game/tests/test-2468-last-plugin.js` holds the two together). The
native acceptance run with the plugin and no list, 13 Oct: all 5,072 kept
identities loaded and controlled before and after a gamemode reload, none of
the 9,596 cut ones, peak 1,477 MiB.

The 106-plugin catalogue in [NPC-POPULATION.md](NPC-POPULATION.md), which
`scripts/dev/Build-NpcPopulation.py` writes, inspects
14,668 placements: 4,576 retained and 10,092 excluded. Its counts by hold and
location are there; this page does not repeat them. Named pets and enemies
are cut even without a Unique flag. Fourteen
old Justiciars and the embassy soldier are excluded too. Remnant patrols are
not placed by this catalogue. Traders, outside transport services, ecological
wildlife and generic hostile encounters remain under habitat caps.
Authored corpses are excluded from live encounters.
A placement in a place no door people can use leads into is cut too (#7474):
`reachable_places` walks the load doors from Tamriel and from each world a
kept ride stops in, counting a door only when it is not deleted and does not
start switched off, by its own flag or its enable parent. A way into a dungeon
with tiers (`waysIn` in `game/data/dungeon-tiers.json`) leads into each tier's
copy of the room as well, since the door panel puts people there, and a room
that table names is a dungeon also where Skyrim's own location does not say so
(Fort Dunstad). The Soul Cairn and
its Boneyard are cut whatever door leads in (Patrick, 28 Nov 2026).
The native eligibility filter excludes mannequins and permits retained vampires
and their traders. Humans, profiles and connected identities are protected.

## Where the lists come from

[Population counts and locations](NPC-POPULATION.md),
[exact NPC spawn coordinates](../game/data/NPC-SPAWNS.csv),
[hunting yields and access gates](../game/data/HUNTING-SPOTS.csv),
[existing fishing locations](../game/data/FISHING-SPOTS.csv) and
[hanging game locations](../game/data/HANGING-GAME-SPOTS.csv) come from these inputs.
The existing fishing placements are a source inventory, before the new fishery
allocation, poles, traps and scarce quest gates in the Fisher specification.

The hunting list reads no plugin: it is every retained animal from
`game/data/npc-population.json` with what `game/data/hunts.json` gives for its
body. A population rebuild writes it, and so does
`python scripts/dev/Build-ResourceLocations.py --hunting-only` after a hunt
table rebuild. `game/tests/test-1874-hunting-spots.js` fails the build when it is not
what those two tables say.

## How often NPCs are stepped

Loading advances one candidate every 10 ms. Native record and navigation indexes
are prepared during startup. Navigation preparation shares raw geometry and a
spatial index across overlapping regions, yields after bounded work, and creates
reciprocal portal links only when a route needs them. Background activity continues
with no connections. Nearby activity uses the same authority and state.

An NPC nobody can see that only wanders takes one step every 15 seconds, and
its first step at once (#3181, Patrick's C on 22 Oct 2026: NPCs nobody can see
are updated less often, never paused). Such a step covers up to 15 seconds of
walking, still no further than the next point of its path. Before, the pass
over the cast stepped each of them as fast as its 4 ms every 20 ms allowed,
about every 5 seconds: with nobody on, dev's 4,820 took about 59,000 moving
steps a minute on 22 Oct, and those steps were most of the 0.18 of a core
dev's JavaScript thread was busy. The first try, a step every 4 seconds, was
no fewer steps than that, and the profiles showed it. An NPC in a fight or a flight nobody can see is
stepped every 100 ms, as often as one somebody can see, and one within 4,096
units of somebody is stepped as before. The server's own line in
thornswood.log counts the background steps, with how the NPCs stand, every
10 minutes and every minute while somebody is on (#10742).

Each NPC waits its turn in a queue ordered by when it is due, and a pass takes
only the ones that are due. The first version walked the whole cast in order
and skipped whoever was not due yet. Dev's second profile on 22 Oct, with
4,820 NPCs and nobody on, found that walk cost more than the steps it saved:
`backgroundTick` took 1,984 ms in 120 s, against 593 ms before the change.
With the 15 second turn, dev's third profile (6:35 AM) found 0.129 of a core,
down from 0.191, and about 19,200 moving steps a minute.

The runtime's other tasks run only while they have work. Loading navigation
meshes, searching for walkable ground, preparing an NPC and stepping the NPCs
somebody can see each start when something hands them work, and stop when
their queue is empty. Until 22 Oct each one set its next turn whatever it found,
so with nobody on and every mesh loaded, the mesh task still woke every 2 ms
and the other three every 10 or 100 ms. Dev's 6:35 AM profile put that waking,
its timers and the minute line's count of each run at about 2.5 s of the
15.5 s its JavaScript thread was busy in 120 s (#3181).

The background pass keeps its beat of 20 ms after each pass, and runs on a
beat only when the first NPC in its queue is due by then, or its look at the
merchant purses, once a minute, is. Until 7 Dec 2026 it ran on every beat whatever its queue held, so with every
NPC stationary it still ran 3,000 times a minute: 85 ms a minute of a server
with nobody near, and 8.6 million runs, about 240 s, of the two days the
spoilage and gold scenarios play in the stand-in server (#7738).

## Walking

Movement follows walkable triangles in the local region, on the navigation
surface, and crosses only verified reciprocal edges. Each game moves a server's
NPC with translateTo, which neither falls nor collides, so the height the server
sends is the height everybody sees. A walker found above or below its navmesh,
where it was placed or where something moved it, is set down onto it where it
stands, as the game drops a placed actor onto the floor (#6474: until 27 Nov
2026 a walker kept its placement's height over the navmesh wherever it walked,
and floated up to 96 units above the ground). The minute report's heights line
says how far off each was found and how many stand off it now.
Missing or corrupt geometry, an unsuitable saved position, or a displacement
outside the prepared region pauses activity. The NPC remains loaded and owned by
the server. A reliable stopped snapshot prevents continued walking extrapolation.
Dead, disabled, and immobile NPCs also pause safely.

An NPC the game placed off walkable ground (a goat on a ledge, a horker on a
rock, a deer just past a mesh edge) is set down on the walkable point nearest
its placement, searched out to 8,192 units, the way the game moves an actor
onto its navmesh. It happens only while nobody is within 4,096 units, and only
in a tick that read where everybody is. When that point is past its home
radius, the point becomes its home. An ambush (a base named ...Ambush..., such
as a draugr in a burial alcove) waits where it was placed until somebody comes
within 1,024 units, then walks straight out onto the floor beside it; one more
than 256 units from any floor (a pipe or a ceiling the game empties by script)
stays put. A race that swims and cannot walk (the slaughterfish) moves only over
water triangles, at its height above the bed and never higher than the depth it
was placed at. The searches run a few tiles at a time on their own tick. The
catalogue leaves out the game's test worldspaces and its test and holding
interiors. Issue #2067 has the measurements.

Movement also respects the authored home radius, including local routes on slopes
and inside small home ranges. Dynamic encounters and farm births must pass habitat
and shared density checks before their creation is reported as successful.
Destroyed dynamic identities release their slots; bodies awaiting return retain
theirs.

## Creatures staff spawn

A creature made by `/spawn` or `/spawnat` is outside the habitat caps and is
temporary unless the command ends in `keep` (#2623, Djinn, 17 Oct: "A creature
spawned by a staff member should never be made permanent unless we want to
make it permanent"). Its private marker `thornswoodNpcCommanded` is
`{run}` for a temporary one, naming the run of the server it was made in
(`serverRunId`, kept across a gamemode reload), or `{keep:true}`. A temporary
one's body lies the normal time when it dies (a hunted animal
`HUNT_TUNING.bodySeconds`, anything else the engine's 25 seconds, never a kept
spawn's 45 minutes), so it can be skinned and looted; when the engine would
stand it up, `mp.onRespawn` refuses that and it is taken out of the world. One
still standing from an
earlier run is not admitted at the next start: `removeSpawned` marks its
record deleted, destroys it, and the population and the runtime (`forget`)
let go of its id. The plain `true` every spawn carried before is read as
temporary, since nobody chose to keep it, so those go the first time the
gamemode loads with this change, a deploy included. Whether a creature that
dies is temporary is read off its own marker (`isTemporarySpawn`), so one
that dies in the seconds after a gamemode reload is removed too. Who may add
`keep` to `/spawn` is the one switch `SPAWN_KEEP_WHO`: `'playtester'` (testers
and staff, Djinn's choice on 17 Oct) or `'staff'`.

## Fights

Native inherited aggression, confidence, and current faction membership inform
target selection. Common membership and ally or friend reactions suppress
spontaneous hostility. An NPC whose AI data has the aggro radius on also
fights a person inside the larger of its warn or attack and attack radius,
whatever its aggression, as the game itself does (#6493): an Aggressive
skeever has no Enemy faction toward people, and it attacks them through its
radius (1,500 units). The warn radius alone starts no fight. Accepted damage can provoke temporary retaliation.
Confidence zero flees along safe local navigation. Targets are read again before
an attack; disconnected human identities and profiles are protected immediately.
Being hostile is not enough: an NPC has to notice a person first
([Sight and hearing](#sight-and-hearing)).
Melee uses owned equipped weapons, or unarmed damage, with the existing native
reach, cooldown, damage, block, health, and death pipeline. Health, death, attack,
and terminal stop messages are reliable. Ordinary movement is unreliable, with
one message per directly connected observer.

### Sight and hearing

An NPC fights or flees a person once it sees or hears them (#10552, Patrick, 27
December 2026). It sees somebody upright from 1,200 units and somebody crouched
from 450, within 70 degrees of where it faces. It hears a run from 700, a walk
from 300, and somebody still or crouched from 100, on any side. Points in Sneak
shorten both crouched numbers, and with Light Step nobody crouched is heard at
all. The straight line between the two has to stay on the navmesh, past no shut
gate and no shut door; the end of it may leave the floor where somebody stands
on a rock.

Light is a share of how far it sees: all of it by day and in a lit room, six
tenths out of doors at night, and down to half in a room whose own light is next
to none. A room's light is its record's ambient colour or its lighting
template's. The lamps in it are not counted. A torch in the hand puts somebody in
full light. A spell that blinds an enemy shortens how far it sees, never how far it hears.

One that has neither seen nor heard whom it fights for ten seconds has lost
them. Until then it goes to where it last saw them. After that it looks about
there for twenty seconds, weapon in hand, and then goes back.

### Friends, running and cover

One that takes a blow from a person and lives calls up to three friends of its
own kind from within 1,050 units, by a way that no shut door cuts. Those it
calls do not call in turn. One killed outright calls nobody.

People (bandits and the like, never a boss) run when they are nearly dead, and
sooner when no friend is near; how soon goes by how brave the game made them.
One that gets out of everybody's sight is gone: it counts as beaten for its
dungeon, nobody is paid for it, and it comes back by its own time. One with
nowhere to run fights on, and so does one a Courage or a Rally holds there. The
undead, machines and beasts never give up.

The way to them is looked for twice (#8546): first over the 128 triangles
nearest the enemy, every step, and when that finds nothing, straight for them
over up to 1,024, once a second. With the first search alone an enemy gave up on
somebody a room away.

One that has no way to whoever it fights faces them for three seconds and then
goes where they cannot see it, or as far off as it can. It comes back once there
is a way to them. One that can shoot or cast from where it stands does that.

One a Bulwark struck or bashed stays on them for six seconds, whoever else hits
it.

### Creatures that enemies summon

A creature an enemy's spell summoned is on that enemy's side. It fights whoever
its caster fights, follows the caster when there is nobody to fight, and answers
a blow. It never turns on its caster or its caster's own kind, nor they on it.

### Enemies under command

A spell can put an enemy under somebody's command. While it lasts the enemy
fights as that person's own summon does: it follows them on foot, fights who
attacks them, and never turns on them, their party or their party's creatures.
It stays in its own cell. When the spell ends it forgets those fights, goes home
if it is far from there, and is their enemy again.

### Blows by tier

| Where | What an enemy does |
| --- | --- |
| The open world and tier 1 | swings, and now and then raises its shield |
| Tiers 2 and 3 | power attacks too |
| Tiers 4 and 5 | more of both, and it bashes somebody who holds up a shield |

Which of these it has is what its race's attacks, its weapon and its shield
allow; the engine says so (`mp.getServerNpcMoves`).

Bosses of tiers 4 and 5 have moves of their own, by kind (#10553,
`game/gamemode/npc-boss-moves.ts`):

| Move | What it does |
| --- | --- |
| Call | once, at half its health: the undead raise two of their dead who lie near, others call friends of the whole room |
| Slam | a power attack that throws down everybody close as it lands; a stagger stops it |
| Burst | a dragon priest stands still for a moment and throws everybody back |
| Rush | leaves whoever is in front of it for somebody far off, and strikes them down |
| Guard | stays behind its shield for a while and bashes out of it |
| Fury | in its last quarter of health, power attacks one after another |

### Archers

An NPC that holds a bow or a crossbow, wears arrows or bolts for it and whose
race has a draw in the attack timings shoots (#10192). The engine says so with
`shotRange` in its state, how far that bow carries, which is 2,000 units for
nearly every one. While its target is within that range, further off than a
blow reaches, and in a clear line, the archer stands, turns to them and
shoots: `mp.serverNpcShoot` draws the bow, holds it for a moment and lets the
arrow go, and answers how long that takes. Out of range or out of sight it
walks up as any fighter does. Within reach of a blow it puts the bow away for
the best melee weapon it carries (`spareBlade`, `mp.serverNpcSwapWeapon`), or
shoots on when it has none: a bow strikes for next to nothing, and Falmer,
draugr and skeletons have no blow with one at all. It takes the bow again once its target
is further off than it could run while the bow comes out (1.5 seconds), or
stands where it has no way to them, and when the fight is over.

The server has no walls, only the navmesh, which ends at them. A clear line is
one that runs over joined triangles all the way, past no shut gate, with no
floor on it higher than the line from chest to chest. So over a gap in the
floor or off a ledge an archer walks round until it has a line on the floor.
Whether the arrow hits a person is what that person's own game shows, past
whatever is in its way there; the server counts one hit for an arrow it shot.
Against another NPC the server lands it, with the game's own scatter.

## Saves and gamemode reloads

Authority and private activity progress survive world saves. An NPC's
activity record is written when it is taken on and when a fight or a flight
starts or ends, never as it only wanders (#3180): each write saves the actor's
whole record to disk, and until 22 Oct 2026 every NPC was written every 30
seconds, about 5,000 files every 32 seconds on each server with nobody on.
So after a server restart a wandering NPC starts where it was last written,
inside its home, rather than where it had walked to. Temporary combat
targets are not persisted. Saved faction removals, including an empty faction
list, remain removed after reconstruction.

A gamemode reload in a running server (a gamemode-only dev deploy, #3196)
keeps the engine, its actors and where they stand, and the NPCs carry on
through it (#3296, Patrick's C on #3196: "the NPC runtime also hands its NPCs
straight to the new copy, so they never pause"). The old runtime and
population stop and hand over what they know: each NPC enrolled, owned and
prepared with its state and policy, the navigation meshes read and their tile
index, the `due` queue, the NPCs held off walkable ground and the searches
under way, the habitat counts and the loading cursor. The new ones go on from
that, so no batch is read again, no NPC is owned or configured again and no
mesh is read again; only each merchant's purse is read by the new purse
service. Before, the new runtime took the whole cast back from nothing, about
3 minutes 50 seconds on dev in which the NPCs stood still. What is handed
over is data only: the new load looks each triangle up again in its own
navigation and starts each search again, so nothing of the old load's code
stays in memory. It is taken only when both loads have the same NPC code and
catalogue: a SHA-256 of the population policy, catalogue and runtime blocks
and the NPC SERVER STARTUP block, read from the file that is loading, and of
the catalogue the merchant roles made. Any difference takes the full load and
server.log says "Shared NPC runtime starts over" with the reason; a carried
load says "Shared NPC runtime carried on from the previous gamemode load"
with its counts. `game/tests/test-3296-npc-handover.js` holds all of it. A
server restart still loads the cast from the saved world, as above.

Only unfinished reads need a navigation job (#9718). When two areas use
the same mesh, the second area can reuse the first area's finished mesh.
A rejected record leaves its ID so another area won't repeat the failed
read. When a walker stays on the same triangle, the server reads its three
corners once to check the floor under both positions. It discards those
coordinates at the end of the step.

## Dungeon tiers and returns

Fixed cave and dungeon tiers scale maximum health and outgoing weapon or spell
damage. Tier 1 uses the source baseline, tier 2 uses 1.25 health and 1.10 damage,
tier 3 uses 1.50 health and 1.20 damage, and tier 4 uses 2.00 health and 1.35 damage.
Bandit camps and giant camps have separate source baselines without camp tiers.
Health percentages and return deadlines survive saves. Loading a newer saved
deadline invalidates an older pending return timer. Invalid saved values fail
before publishing resurrection. Native life generations distinguish each actual
return, so missed callbacks cannot award another dressing of the same corpse.
Fishing and hanging racks use shared persisted waits.

## Work hours

An NPC whose policy has `work` keeps its post in those hours (#4641). The
population policy gives every guild trader `{from:8,to:20,radius:128}`
(`SHOP_HOURS`), and nobody else any. The hour comes from the time each step
already read (the runtime's clock is `Date.now`): the fork's GameClock.h
(#8449) makes the game hour the UTC hour, which is also what each person's
sky shows. In the hours, an NPC at its post (within `radius` of its home)
wanders only to points inside the post; one that is not is given the way
back, the nearest triangle whose centre is at the post by the fewest edges,
over the same verified edges and inside the same home range a wander uses,
searched over at most 1,024 triangles. When there is no such way, it wanders
its home range and server.log names it once. Out of the hours it wanders as
before. `game/tests/test-npc-shared-runtime.js` and
`game/tests/test-4641-trader-shop-hours.js` hold it.

## What it does not do

This is shared local activity, melee combat and archery. It does not implement every
vanilla package, doorway transition, flying behavior, or authored sleep schedule; work hours are the guild traders' only.
NPCs without safe local navigation
remain stationary rather than moving through unverified geometry. Merchant
economy, custom quest offers and the new fishery content remain separate
capabilities. Exact guild relocation is deferred.

## How it is checked

Verification uses the native suite, the shared runtime fixtures, and an offline
run against the installed 48-plugin load order. The offline acceptance fixture
requires all retained identities owned and accounted for within five simulated
minutes, actual activity before and after a gamemode reload, no record
rewritten while its mode stays the same, saved sequence recovery, stationary position preservation, and less than 2 GiB RSS. Scheduled
activity callbacks must finish within 50 ms. A single cold native record load is
indivisible and has a separate 100 ms ceiling; it cannot accumulate into a batch.
No game or launcher is started by these checks. A real dev restart and a later
two-person session are separate evidence for persistence and visible agreement.

The original full-cast baseline contained 11,253 native identities. The dev proof
below is the run before the fifteen old Thalmor were removed from the catalogue.
The mannequin-only filter admits 11,388 before the cut; all 5,087 retained source
identities were eligible in that run.
The policy excludes 6,301 native eligible identities
and 9,554 catalogue identities overall. The recorded population run owned all
5,087 before and after reload. After reload, 4,750 were active and 337 remained
safely stationary. All 4,732 eligible identities moved during the final activity
window. Eleven attackers landed accepted attacks before reload. Peak RSS was
1,798.16 MiB, the worst callback 28.46 ms and the worst cold load 9.47 ms.
This final run used the enabled ElysiumEstate.esp file and verified the policy
and encounter tiers before and after reload.
