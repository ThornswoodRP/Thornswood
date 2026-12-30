# Death

The world can kill you. Another person cannot end your character
unless everyone in the scene said yes, out of character, in plain
words, before it happens.

Going down, and getting back up still hurt, is [Injury](injury.md).
This page is the character ending, and the wake when it does not.

## The temple

If nobody agreed, you wake in a temple. That happened. Move on.

The wake is the temple of the hold you died in, or its Hall of the
Dead: Whiterun, Solitude, Windhelm, Markarth, Riften and Falkreath
each have one. Dawnstar, Morthal and Winterhold have neither, so a
death in their holds wakes at the nearest temple or Hall of the Dead
door of the rest. While a [world event](world-events.md) holds a city,
nobody wakes in it: a death in its hold wakes at the nearest door in a
city that is free, and the death log says `ground=held` (#10494).

A worldspace with coordinates of its own (Solstheim, Blackreach, the
Soul Cairn, Sovngarde, Apocrypha, the Forgotten Vale, the arena's
floors) is never measured against the mainland's map. A death there
wakes in the nearest Hall of the Dead, temple or inn in that same
worldspace (Patrick, 5 Oct, #1909). On Solstheim that is the temple
or the Retching Netch in Raven Rock, whichever door is nearer. No
other worldspace of its own has any of the three, so a death in one
wakes where a death in the hold of the door you came in by would
(Patrick, 5 Oct): Blackreach come into from the Reach wakes at
Markarth's temple, the Pit under Windhelm at Windhelm's. The server
writes that door on your character when you press it, so a relog keeps
it. Somebody with no door into that worldspace written down, because
staff brought them there, wakes in the hold they were last in. Only
somebody with no hold written down at all wakes in the Temple of
Kynareth in Whiterun, the fallback, and the death log says why
(`own-world-no-door`, or `own-world-no-hold` when no hold was known
behind the door).

A room is in the hold the load order puts it in. A room it puts in
no hold (a Dawnguard dungeon, a room Thornswood added, a building the
hold table leaves out) is in the hold you were last in before you
went through its door, so a death in a cave off Riften's road wakes
at Riften's temple (#9526). A room's own numbers are never measured
against the mainland's map: they always fell nearest Whiterun.

The temple cleans and closes the cuts, bites and burns you had. A
break, a crooked heal and a disease you already had come with you: the
temple did not set a bone or cure a fever. See [Injury](injury.md) and
[Disease](disease.md).

A wake lands at a door, not in a town you chose: the nine towns you
can choose at [Creation](creation.md) are on the mainland, and a death
on Solstheim wakes in Raven Rock, which is not one of them.

## While you are down

The downed clock is 1 real minute, on the injury page, unless staff
set it otherwise on Death, under Staff, Rules in the Esc menu (#6409). Anybody near can help
you up in it.

If the world did it, and nobody stabilizes you, the wake is the
temple.

If another person did it, that minute is when the question is asked.
The staff in the world are told at once, and can hold the clock while
they ask, then stand you up or let the wake happen (#6409). Silence is
the temple, with the breaks and diseases you already had, and no new
loss.

Give up, on your own panel while you are down, is the temple now, the
same wake the clock gives (#7705).

Inside a [world event](world-events.md#an-event-you-can-die-for-good-in) you
said yes to, both are the end of the character instead, and the clock says so.
In one whose dead rise, you
[rise as one of them](world-events.md#rising-as-one-of-the-dead) first.

## What needs a yes

Before it happens, out of character:

- Death of the character. This is the one that matters.
- Permanent harm. An eye, a hand, a scar they did not choose. A break
  that heals crooked is not this. A crooked heal is on the injury
  page, and it does not need a second agreement.
- Vampirism and lycanthropy. They rewrite a character for good, so
  they sit here and not on the disease list.
- Being cleaned out. Take something. Take a good thing. Emptying a
  house, or a pack, past that needs the yes. The property rule is the
  same one the site already states.
- Being held for hours. A scene with cuffs is a scene. An evening of
  it is not, without the yes.

A demand is not an outcome. Being offered a choice takes nothing by
itself.

There is no switch that turns any of this off for some people and on
for others.

## Staff

Staff can end a character for serious rule breaking, or in an event
its owner agreed to. A world event that asks on a panel before you go in ends it
by itself. A new character is allowed, in the slot it freed.
Nobody else is told.

## The Soul Cairn

A character staff end for good goes to the Soul Cairn, and lives on
there and nowhere else (Patrick, 28 Nov 2026, #7475: "We will use
Soul Cairn as the place for PKs"). At the menu it holds no slot and
says it is dead for good; picking it goes to the Soul Cairn. If it was
in the world when it died, it is taken there at once.

- What it carried stays where it fell, in a knapsack anybody can open, and
  its home, storage and farm are free at once
  ([Property](property.md#when-its-holder-dies-for-good)).
- It arrives at the start of the Soul Cairn, where its wandering souls
  are. A death there wakes there, and so does a death that happened
  while it was away.
- /stuck moves it back a few steps when those steps are in the Soul
  Cairn, and otherwise to where the dead arrive.
- No teleport takes it out, and staff cannot bring it out. Staff can go
  to the Soul Cairn (`/tp soul cairn`) and bring the living in for a
  scene.
- It holds nothing of the living: no office, no staff standing, no
  business, company or place in the line.
- No door from Tamriel leads to the Soul Cairn, and nobody stands in it
  but the dead and whoever staff bring (#7474).
- An admin's /unpk brings it back to the living, where it was taken
  from, and puts it back in a free slot, with what is left in the knapsack
  and every claim nobody else has made since.
- Somebody who dropped out of a world event and died for good there can be
  given back after a friend's prayer at a shrine of Arkay
  ([World events](world-events.md#a-prayer-for-somebody-who-dropped-out)).

## What a kill is worth

A person killing a person counts for nothing. It does not move a
Warrior up a rank. Paying for that kill would be a bounty on the
people this server is for.

A Warrior moves by killing what is not a person, when the killer is a
person and is not themselves. A fall or a fire, where the killer is
yourself, is not a fight. No other profession is credited for a kill.
Killing is not a way to become a tailor.

An animal a hunter can work lies for 15 minutes, so the carcass can be
worked. A bandit, a guard, a draugr and a dragon stand back up after
25 seconds, which is the engine's own delay. No hunter has a verb for
them, and a wake is not written onto them. A temple spawn is for a
person.

## Where this is

The wake is in the server. At the moment of death it writes the
nearest temple. A death in any worldspace of the load order counts as
out of doors for that, the Soul Cairn and the Forgotten Vale too: the
list is read out of the plugins (#1896). Which worldspaces have
coordinates of their own, and the Halls of the Dead, temples and inns
in each, are read out of the plugins too, by
`scripts\dev\Build-WakeTable.js` into `DATA.ownWorlds` (#1909); a
worldspace is in the mainland's coordinates when its doors land within
one cell of the doors they lead to there. The sky over a worldspace of
its own is still measured against the mainland's holds (`climateOf`,
#1909). The public
rules on the site are the yes and the no above, and this page does not
replace that page.

The wounds and the diseases you had come through the wake with you,
on the record the injury page describes. The bleed stops at the death.
Going down is in the server, on the injury page. A person
killing a person already counts for nothing toward a rank. An animal
in the hunt table already lies for 15 minutes.
