# Temperature and weather

One meter. 0 is freezing. 100 is as hot as it goes. 50 is comfortable.
It moves both ways, toward whatever the place is worth.

## Contents

- [What you see](#what-you-see)
- [What it costs](#what-it-costs)
- [How fast it moves](#how-fast-it-moves)
- [The place](#the-place)
- [Weather, wind, night, height](#weather-wind-night-height)
- [Moving and standing still](#moving-and-standing-still)
- [Storms on the road](#storms-on-the-road)
- [The season and the sky](#the-season-and-the-sky)
- [On the map](#on-the-map)
- [Fire](#fire)
- [Water](#water)
- [Clothing](#clothing)
- [A meal](#a-meal)
- [Where this is](#where-this-is)

## What you see

| Reading | Word |
| --- | --- |
| Under 15 | Freezing |
| Under 30 | Cold |
| Under 42 | Chilly |
| 42 to 58 | Fine |
| Up to 70 | Warm |
| Up to 85 | Hot |
| Above 85 | Burning |

The Body page in the Esc menu says the reading, whether you are warming or
cooling, the target, the roof, the night, the fire, what weather and
height are worth, what your clothes are worth against everyday clothes,
and every worn piece it can see, with what each is worth.

## What it costs

Cost is a distance from 50.

| Distance | Band | On the meter | Cold | Heat |
| --- | --- | --- | --- | --- |
| Under 20 | Fine | about 30 to 70 | Nothing | Nothing |
| 20 | Weary | about 30 or 70 | -20% stamina recovery, -2 speed | -15% stamina recovery |
| 30 | Bad | about 20 or 80 | -40% stamina recovery, -6 speed, -20 stamina | -35% stamina recovery, -20% magicka recovery, -15 stamina |
| 40 | Spent | 10 or below, or 90 or above | -60% stamina recovery, -12 speed, -40 stamina, -25 health | -55% stamina recovery, -40% magicka recovery, -35 stamina |

Heat does not take health. Freezing can. Cold at weary or worse also
speeds hunger and thirst. See [Hunger](hunger.md) and [Thirst](thirst.md).

## How fast it moves

Warming covers half the remaining gap in 30 seconds. Cooling covers
half the gap in 90 seconds. In winter, under the sky, cooling is a
quarter faster: half the gap in 72 seconds. A roof ignores the
winter, the same way it ignores the sky. Warming is the same in every
season. A fire is obvious while you stand in it.
Snow is not an emergency in the first few seconds. An unknown place is
comfortable. A room nobody has classified is not a trap.

The reading on screen moves while you stand there. Every record the
server writes says where the reading is heading and how fast, and the
bar runs that curve itself between records; each new record starts it
again from the server's own reading (#6479). Before, the bar showed the
last record, and the server writes one when something changes or every
20 seconds, so at a fire the number jumped every 20 seconds.

The fire is measured on screen every frame. Near a fire, the record also
carries the fires around you and where the reading heads at every 25
units from one, worked out by the server; the bar takes how far the
nearest of them is from where the game draws you that frame and heads
between those steps, so walking up to a fire or away from it moves the
number as you walk. The water, the roof, the snow underfoot, the weather
and the night are asked ten times a second, and the server hears the
moment one of them changes.

It does not move while you are logged out. You come back at the reading
you left with, and it moves from there toward wherever you are standing.
The place you logged out in is not where you spent the time away, so
logging out in the snow does not bring you back freezing (#3154).

## The place

These are the targets for somebody in everyday clothes, something on the
body and something on the feet, before fire and weather. Bare skin is
colder than this (see [Clothing](#clothing)).

| Place | Target |
| --- | --- |
| Indoors | 58 |
| Outdoors, nothing falling | 40 |
| Rain | 34 |
| Wading, about waist deep or less | 26 |
| Snow on the ground | 16 |
| Swimming | 8 |

A roof stops weather, night, wind and height. A campfire is not a roof.

Snow is the ground under your feet, read in your game from the land's own
material (the one footsteps are played from): deep snow on a clear day is
the snow place, and a snowfall on a bare road is outdoors with the falling
snow on top (#4653). Snow underfoot wins over rain falling.

## Weather, wind, night, height

Only with no roof. Degrees on or off the place.

| Factor | Worth |
| --- | --- |
| Wind, up to a full gale | as much as 14 colder, scaled by that weather's own wind, and half of that inside a town |
| Snow falling | 6 colder, on top of the place |
| Rain falling | 4 colder |
| Overcast | 1 colder |
| A clear day, not at night | 4 warmer |
| Night | 6 colder |
| Height above 6,000 units | 1.2 colder per thousand, and no more than 14 |

Wind is scaled against this load order's weather table, not against
255. The blizzard `SkyrimStormSnow` is the check that the wind byte is
still the wind. The aurora flag on a weather is ignored.

The tundra is near zero. Ivarstead is about 3,000. High Hrothgar is
about 12,000. The Throat of the World is past 25,000, and the cap of
14 means the summit does not get colder than that from height alone.

Open blizzard is the worst place there is: snow's 16, less a gale's 14
and the falling snow's 6, is 0 before clothes, as cold as the meter
goes. Swimming in it is 0 as well.

Rain and swimming leave you wet for 3 minutes after you are under a
roof or out of the water. The exposure from rain or from the water
place fades across those 3 minutes. It does not snap off at the door.

Wet clothes keep half their warmth: in the rain or the water what you
wear is worth half, and it comes back across the 3 minutes as you dry.
A fire dries you 4 times as fast at its feet, falling to no faster at
its reach of 300, so a minute at a hearth is a dry coat (#6479).

Inside a town the walls and the houses break the wind: it takes half
of what it takes in the open. The town is the game's own answer, the
same one a bedroll on the road reads. A roof keeps all of it off.

A tent keeps off the wind and what falls: inside one there is no wind,
no snow, rain or cloud on you, and rain is the open air, so you dry
off in there across the 3 minutes. Night, height and the season still
reach you, because a tent is not a house or a fire. Every tent placed
in the world counts: the Nordic and Imperial camp tents, the Falmer
huts and the Riekling tents, each with the box its model fills, turned
and scaled the way it stands. The server measures it every second from
where it has you (#6479). A blizzard or a storm does not slow you in a
tent either.

## Moving and standing still

Running warms you 3, and so does working: a swing, a craft or a
gather counts for 2 minutes. Standing still for a minute out of doors
cools you 2; under a roof or in a tent it costs nothing. The server reads it every
second from where it has you, so nothing the client says can change it
(#6479).

There is no temperature by hold. The Pale is cold when it is high, it
is night, and it is snowing.

## Storms on the road

A blizzard or a heavy storm makes travel 15% slower while you are out
in it with no roof over you. That is 15 off a speed of 100, on top of
anything the cold already takes. Under a roof it stops at once.

The cold and the wet are the lines above: a blizzard is snow, falling
snow and the wind; a heavy storm is rain. The right gear is what keeps
those out, the same as any other weather. No coat takes away the
slowdown, because that is the storm and not the cold.

A storm is a rainy or snowy weather whose record is named a storm.
The weather record has no storm mark of its own, and its wind and kind
cannot tell one: in this load order a heavy storm and overcast rain
both blow at 85 and both are rain. The names can: `SkyrimStormRain`
and `SkyrimStormSnow` are storms, and `SkyrimOvercastRain` and
`SkyrimOvercastSnow` are not. Of the skies the season rolls, the
storms are Cathedral's storm rain and its three storm snows, so about
half of rain and over half of snow is a storm. The Body page in the Esc menu says
so when you are in one. The slowdown is on the person, and that covers
all travel there is: nobody can ride a horse here (a press on a horse
goes to the server, which answers it with nothing), so you cross a
storm on foot.

## The season and the sky

The season is the one on [Farmer](classes/farmer.md): four of them, 7
real days each, one for the whole province. It changes three things:
the outdoor target, the sky, and in winter how fast you cool (above).
It does not pick a single sky and hold it for the week. It also
changes what a harvest gives: a quarter more in summer and a quarter
less in winter, on [Farmer](classes/farmer.md),
[Gatherer](classes/gatherer.md) and [Fisher](classes/fisher.md).

A season shifts the outdoor target, before clothing, fire, and the
sky. Indoors ignores it, the same way a roof ignores the sky.

| Season | On an outdoor target |
| --- | --- |
| Spring | 0 |
| Summer | 4 warmer |
| Autumn | 2 colder |
| Winter | 6 colder |

The sky is a roll. Clear, cloudy, rain, and snow can all come up in
every season. Winter makes snow more likely. It does not make snow
certain, and a clear winter day is still a clear day. Summer makes
snow rare. It does not forbid it.

The chances are out of 100.

| Season | Clear | Cloudy | Rain | Snow |
| --- | --- | --- | --- | --- |
| Spring | 30 | 30 | 35 | 5 |
| Summer | 40 | 30 | 28 | 2 |
| Autumn | 25 | 30 | 35 | 10 |
| Winter | 20 | 35 | 25 | 20 |

A snowy climate moves 10 from clear onto snow. Clear does not go
under 10. If it would, the rest comes off rain. Winterhold, the Pale,
and the high mountains are the snowy climates. A mild climate moves 5
from snow onto clear, and snow may land on 0. Whiterun, the Rift, and
Falkreath are the mild climates. Every other climate uses the table
as it is written.

### Where one climate ends and the next begins

Each square of the map, 4,096 units a side, has one climate (Patrick,
20 Dec 2026, A on q-8984-climate-edges; #8984). A square is the high
mountains when most of its land is above 6,000 units, the same height
the table above uses. Any other square of Tamriel has the climate of
the hold capital nearest the square's middle, and any other square of
Solstheim has Solstheim's own. The walled cities lie in Tamriel's
squares. So the sky changes only when you walk into a square of
another climate, never with a step up or down a slope. Before, the
climate was your own height and the capital nearest your step, read
every second and a half, and a walk along a slope near 6,000 units
changed the sky three times in three seconds. `scripts/dev/Build-ClimateCells.py`
reads the mountain squares out of the land in the plugins.

A new climate under the sky you already have forces nothing: the sky
on screen is already that one.

One roll is one climate, and everybody standing in it has that sky.
It lasts 20 to 60 real minutes, a whole number of minutes, each
length as likely as the others. Then it rolls again. The next sky is
not announced.

A sky whose weather is still loading is not considered applied. Once
that weather is available, the same shared sky is applied without a new
roll. A sky already applied is left alone on unchanged frames.

The sky stays the shared one through a door (#6487). Indoors keeps the
sky of the climate you walked in from, and follows that climate's next
roll while you are inside, so the door back out shows the sky the room
had. A login loads with today's roll for where the character stands,
not the sky they had when they logged out. The meter still reads no
sky under a roof. A worldspace with its own sky (below) is the one
place the shared sky is let go.

The records are Cathedral Weathers, the mod already in the collection.
Each record is already clear, cloudy, rain, or snow, which is what
the meter reads. A season mod that follows the game's months, or that
turns winter into snow and summer into sun, is not this roll. The 7
days are real days, and a week of one sky is not the point.

### Worldspaces with their own sky

The season and the roll are the province's: Tamriel and Solstheim.
Solstheim is one climate of its own and has the season like the rest.

Some places are worldspaces with coordinates of their own, off the
province's map: Blackreach, the Soul Cairn and the Boneyard, Sovngarde,
Apocrypha, the Forgotten Vale, the arena's floors, and the caves the
game lays out as worldspaces of their own. They are the same list a
death there wakes by (#1909). In them:

- The server forces no sky. The game's own weather for that place
  stays.
- That weather counts on the meter like any other.
- The season does not shift the outdoor target, and winter does not
  cool faster.
- A chest there is not cold storage by its climate or its height.
  Winter still keeps food in every chest, there too (see
  [Spoilage](spoilage.md)).

Until #4319 each of these got the roll of whichever hold capital its
own numbers fell nearest on the mainland's map, Whiterun's for the
Soul Cairn, and the season with it.

Falling snow is still the snow line in the table above, 6 colder, on
top of the season. A clear winter day does not take that 6. The snow
place, target 16, is standing in snow on the ground. A clear sky over
bare ground is not that place.

## On the map

The map menu shows a strip at the top while it is open (#3156, Patrick's
C of 22 Oct 2026):

- The date, the game's own: the day and the month are today's in UTC,
  and the year is 4E 205 in 2026, turning with the real year. No day of
  the week, because the game counts that on its own for each person.
- The season, the next one, and how long until it turns.
- The server clock: the box's own time, Mountain time, which is the
  clock staff give times in. Your own clock beside it when your zone is
  different.

The season does not follow the date's month. Frostfall can be spring.

## Fire

At your feet a fire adds 34. At 300 units it adds nothing. Forges,
smelters, cooking spits and campfires count, including Embers XD.
Unlit versions do not.

The server measures how far the nearest fire is from where it has you,
out of a table of every lit fire placed in the load order (#4940), every
second, and changes your target once you are 25 units nearer or further
or step into or out of reach (#6479). What the client says about a fire
is not taken, so typing a fire changes nothing.

A master woodworker's fire or kiln adds 48 at your feet and still
nothing at 300. A blizzard still applies. The fire does not delete the
weather.

Standing in the coals deals about 7 health a second. That is the flame,
not the meter. You can read Burning and also be on fire.

A forge's own fire burns like any other flame (#7483). Its heat for the
smith is where the smith stands, which only warms: using a forge, a
smelter or a cooking spit never sets you alight.

Being on fire supplies the same 34 warmth as a normal fire at your feet,
even after you leave the coals or catch fire from someone else. It uses the
stronger of that heat and a nearby fire, rather than adding both. The target
changes with the fire; the reading still follows the half-gap curve above.
When the fire ends, its warmth ends too. A delayed reading counts only the
time that fire was active. Time logged out gains no warmth from it.

The Body page names a fire on you separately from a nearby fire and its
distance. Its current reading, target and worn pieces are the server's
snapshot when Needs opens or you press Read again.

The server takes "I am on fire" only from someone it measures in a flame's
coals, or who caught fire from someone else (#4722). Anyone else saying it
burns nobody and warms nobody.

Fire spreads. Someone burning sets alight anyone in the same cell
within about two paces (220 units). The caught burn lasts 5 seconds
unless they stay next to the person who is alight. It does not run
through a town.

People nearby see flames on the person who is burning, including when
that person comes into view after the fire began. The flames stop when
that fire ends. An old fire does not return after death, a disconnect,
or a server restart.

## Water

Only while swimming or wading. Wading follows a placed water plane's actual
rotation and scale. Its surface must be above the feet and less than 70 game
units above them; standing beside its transformed edge or above its surface
is dry. A reference whose current transform cannot be read supplies no guessed
water footprint.

| Class | On top of the water place |
| --- | --- |
| Lava | +90. It is not water |
| Puddle | +12 |
| Still water | +10 |
| Marsh | +6 |
| Deep water, the sea, most lakes | 0 |
| A river | -5 |
| Ice | -8 |

There is no general ice water. The cold-named records are Dawnguard's
Frostreach. The sea off Dawnstar is the same water as the sea off
Riften. A freezing swim is the weather, the hour and the height on top
of being in the water.

## Clothing

Every piece you wear is worth degrees of its own, by what it covers, what
it is made of and how heavy it is: the share of a person below, times the
material and its weight, times 60. Each part of you counts once, by the
warmest piece on it, and the parts add up, so two pieces are warmer than
one (#6479).

The place targets are for everyday clothes, cloth on the body and on the
feet, which are worth 10. What you wear is measured against that.

| What you wear | Worth |
| --- | --- |
| Nothing | 0, so 10 colder than everyday clothes |
| Cloth boots alone | 2 |
| A cloth shirt alone | 8 |
| A shirt and boots | 10 |
| A shirt, boots and a cloth hood | 14 |
| Hide armour and cloth boots | 18 |
| A steel cuirass and cloth boots | 15 |
| A steel cuirass and steel boots | 17 |
| Fur head to toe | 33 |

So indoors is 58 in everyday clothes and 48 bare, a clear day is 44
dressed and 34 bare, and the snow's 16 is 38 in fur head to toe, before
the weather.

Every worn piece counts on its own.

| Slot | Share of a dressed person |
| --- | --- |
| Body | 0.26 |
| Pelvis | 0.09 |
| Head | 0.10 |
| Back, a cloak | 0.10 |
| Feet | 0.07 |
| Calves | 0.05 |
| Hands | 0.05 |
| Chest | 0.05 |
| Legs | 0.04 |
| Neck | 0.04 |
| Arms | 0.04 |
| Hair | 0.03 |
| Shoulders | 0.03 |
| Circlet | 0.01 |
| Ears | 0.01 |

| Material | How well it keeps weather out |
| --- | --- |
| Fur | 1.00 |
| Leather | 0.75 |
| Light armour | 0.55 |
| Cloth | 0.50 |
| Heavy armour | 0.45 |
| None | 0 |

An unknown material counts as cloth. Everything together is capped at
0.80 of a person, 48 degrees.

Weight adds to the material, because you are warmer in heavier things: a
piece's weight over the share of a person it covers, counted from 15 (a
shirt and shoes, which gain nothing) and in full at 150 (a steel cuirass
is 135, most plate is past it), adds up to 0.45. So a steel cuirass keeps
out 0.85, more than a shirt and less than fur, Daedric plate 0.90, and a
piece of metal that weighs nothing is still the 0.45 of heavy armour. The
weight is the armour record's own.

Less than everyday clothes is colder anywhere, a roof and a fire
included. More counts in full up to 50 and at a quarter past it, so fur
keeps the snow off, makes a room warm rather than hot (63 in fur head to
toe), and makes a forge hotter than a shirt does. Bare skin at a forge
is cooler still. An unknown place is comfortable whatever you wear.

Clothes count from the moment they go on or come off. The time before is
counted in what you wore then.

A master tailor's garment woven for warmth ignores 4 degrees of
exposure on top of the table, and does not weigh more than clothing.
It does not replace fur. The tailor can weave a garment for hidden
armour instead, which is not this meter. See
[Tailor](professions/tailor.md).

A bad burn, from [Injury](injury.md), one that has taken 30 health or
more, means everything you wear counts at half for warmth until the burn
heals. The server is not told where the fire touched, and the flames
cover the whole body, so it is everything worn and not one part.

The server reads equipment. A piece handed to the client inside its own
game and never seen by the server cannot count. The Body page in the Esc menu
says so.

## A meal

A soup, stew or chowder warms: the target is 4 degrees warmer for 20
minutes, or 30 minutes for a fine one. Other cooked food gives no
warmth of its own, and a cook's extra ingredient at the pot gives
stamina or the disease guard instead. One help at a time: a later
meal's help replaces the one before it.

Of the four festival feasts, only the Saturalia Spice Cake warms: 8
degrees warmer for 10 minutes, or 15 minutes for a fine one. The First
Planting Loaf, the Midyear Jazbay Tart and the Harvest's End Roast give
stamina or the guard, not warmth. See [Food](food.md).

A cup of tea warms you 3 for 10 minutes. An ale or a mead warms you 4
as it goes down, and that is gone in 3 minutes (#6479).

## Where this is

The place targets, the weather numbers, the fire of 34 at 300 units,
the water classes, the clothing table, the 60 degrees a whole person
is worth, the cap of 0.80, the quarter past 50, everyday clothes' 10,
the weight of what you wear, the settle times, the fire and the tents
measured every second, the on-fire damage, the spread, and the Body page in the Esc menu are in
the server. The bar on screen runs the server's curve between records
and measures the fire every frame from the fires the server sends.

In it: the season shift on an outdoor target, the roll of the sky, the
winter's quarter faster cooling under the sky (#3144), the
master woodworker's 48, the master tailor's 4 degrees, the cold link
into hunger and thirst, the 3 minutes of wet, a storm's 15% on
the road, the bad burn halving what is worn, and a meal's warmth.
