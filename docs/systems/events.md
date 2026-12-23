# Events

Something with a time and a place that people sign up for: a market, a
trial, a hunt. People, Events in the Esc menu is where they are, and
staff's page for them is under Staff.

## Who puts one on

Somebody whose role in a business, faction or court has Events
([Factions and businesses](factions.md)). New event is on the page only
for them. They say its name, where it is, what happens there, when it
starts and ends, how many places it has (up to 80) and the gold each
person who comes is given. An event is at most a day long and a year
away. One person has at most ten coming at a time.

It is shown to everybody or only to the group. Only the group and staff
see whose it is: to anybody else it is by the person who sent it in.

A group's event is approved by a Gamemaster or a Loremaster, or by the
Council, before anybody else sees it.

Staff put on events of their own too, and theirs need no approval up to
1,000 gold each. Over that the event waits for the Council.

## Where the gold comes from

The host pays. The gold for every place leaves the host's own pack when
the event is sent in, and is held for it. What is not given goes back to
the host: after the event for the places nobody took, or all of it when
the event is cancelled.

Only an event of staff's own makes new gold. An item can be part of the
reward of a staff event and of no other.

## Being paid

Sign up on the page, or press Going to take yourself off again. After
it starts, staff press the names of who came, and where each finished if
it was a contest, and then give the reward to all of them at once.
Nobody gives one to themselves.

Somebody who is offline is paid when they are next in the world. Each
reward reaches a pack once, whatever the server does in between, and
the Purse page says what it was for.

An event with no reward ends by itself at its end time.

## Being told

The day before, and ten minutes before, the event is announced in the
world and on Discord. One for a group alone is not. One that is moved is announced again for its new
time. Mark on map puts its place on your map, when the host pinned one.

## Where this is

The events are in `events.json` in the server's private folder, written
whole on every change, and nobody's sign-ups are shown to anybody but
staff. The gamemode is `game/gamemode/events-register.ts` and the pages are
`game/ui/thornswood-menu-events.js`. Checked by
`game/tests/test-events-register.js`, and by `game/tests/test-scenario-events.js` over the
whole gamemode.
