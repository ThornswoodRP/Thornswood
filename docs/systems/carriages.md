# Carriages and ferries

Fast travel is off. The way between holds is a driver.

The ride is a fade. You are at one stop, you pay, you are at the
other. It is one position change. An animated cart that parents you to
a moving actor is not used: the server does not sync that actor, so
everyone else would watch you stand still, and a save made during the
ride does not reload.

## The fare

You stand within 400 of the driver, the same reach as a notice board,
and press E on them. A panel names every stop that driver goes to, its
hold and its fare, with a Ride button beside each, and the gold you carry.
Ride takes the fare and moves you, and is lit on the stops you can pay
for. Walking away closes the panel. Nothing is typed in the chat.

| Trip | Gold |
| --- | --- |
| A ferry, one stop to another on its water, Solstheim's own ferry included | 10 |
| A carriage to a stop in the same hold | 10 |
| A carriage, one hold to another | 20 |
| The crossing between the mainland and Solstheim, the Northern Maiden between Windhelm and Raven Rock | 40 |

A fare is split in three: a third to the court of the hold you leave, a third
to the court of the hold you arrive in, and a third leaves the world. A ride
inside one hold gives its court one share, and the rest leaves the world
(Patrick, 21 Dec 2026, #9846). The courts' shares go into their coffers
([Offices](offices.md#a-court-on-the-office-pages)).

These are what staff set for every hold. A hold's Jarl or Steward sets what
its own first three are, on the court's Taxes page, which shows staff's
beside them. The crossing is staff's alone.

Decided by Patrick on 4 Oct (#1394): 40 is only that crossing. A ferry
ride between Raven Rock, Skaal Village and Tel Mithryn is 10 like any
other ferry, and a carriage ride inside one hold is 10.

If the gold is not in the pack, you do not move and nothing is taken.
The panel says so and stays open. Dying does not refund a fare already
paid.

A dead person or someone frozen by staff cannot ride. The refusal takes
no fare and does not move them, including when they opened the panel
before dying or being frozen. Rides are refused when the server cannot
verify the current character's state.

The driver is a worker of the hold the stop sits in, and that hold sets
the fare. See [Gold](gold.md)
and [Property](property.md).

The route list is the one the carriage and ferry mod already ships:
a carriage in every hold, ferries on the rivers. A stop that is not on
that list does not take gold and does not move you. The server does
not teleport you a second time on top of the fade.

There is no word that skips the driver. The map does not offer fast
travel.

## What a ride is not

A ride is a person changing holds. It is not a crate, and it does not
pay the company's tenth. Goods go by
[Free Skyrim Trading Company](trading-company.md), which is a job and
a pack, not a seat on the cart.

The fare is not a wage for a profession. Standing at the driver is not
work toward a rank.

## The cities as they are rebuilt

The drivers are patched for the rebuilt city gates, so they stand at
the stop and not inside a wall. A stop that is still wrong is moved
the way a board is moved: somebody stands where it should be. Until
that word exists for a driver, the mod's placement is the placement.

## Where this is

Fast travel is off. The carriage and ferry mod is in the collection.
The patch that keeps drivers out of the rebuilt gates is in the
collection with it.

On the map, look for Solitude Docks at the North Coast ferry and the
Northern Maiden on the pier in Raven Rock. Both dock symbols are visible
before your first visit. Go to the pier to buy passage (#4796).

The server keeps the route list for 46 drivers: 19 standing village
coach drivers, nine seated drivers in the hold capitals, the North Coast, Lake Honrich, Lake
Ilinalta and Solstheim ferries, and the Northern Maiden between
Windhelm and Raven Rock. Pressing E on a driver opens the panel of
that driver's stops and fares (`game/ui/thornswood-ride.js`, #1635). The
normal server activation and the compatibility NPC press resolve the same
server driver. Its confirmed reference is mapped to the current local actor
so the fare panel is that driver's own. The carriage mod's talk is stopped
with every other spoken line (#9995).
Ride takes the fare, puts the two courts' shares toward their coffers
(#9846), and moves you once. A short pack is refused and keeps its gold, and the panel stays
open with the reason. Walking out of reach of the driver closes it.
The fares are the table above.

The stops nobody drives from are the small ferry landings (Frostflow Lighthouse on
the coast, Honeyside on Lake Honrich, Ilinalta's Deep on Lake
Ilinalta, Bujold's Retreat and Northshore Landing on Solstheim). Each puts you
down on the mod's own arrival marker. A village belongs to the hold
the mod files it under, so Whiterun's carriage takes you to Riverwood
or Rorikstead for 10, and every other carriage takes you there for 20.
A village coach driver also offers the ride back. The small ferry landings still require a walk to a driver for the return journey.
Icewater Jetty is not on the list: the mod sails there only for
somebody who talks their way to Castle Volkihar.

The roads near Windstad Manor, Lakeview Manor and Heljarchen Hall have
coach service. The stops are on the existing road markers, outside the
house plots.

The mod's own conversation still opens on the same press, and it does
not ask the ledger. The panel waits for it and opens when it closes.
Its fade does not land: the server refuses a move it did not make and
puts you back where you were.
