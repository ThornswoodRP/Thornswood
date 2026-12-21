# World events

Patrick, 21 December 2026: the undead uprising and the cities held by enemies
ship to Main in full, but each stays off until an admin switches it on as an
event in Staff World, on Main and on Dev (#9721, #9722).

## What an event is

`game/data/world-events.json` lists the events. Each has:

- its groups: up to eight points in one world, each with the record its
  member is made from;
- its leash, the tier its members fight at, and how long a body lies;
- its locks: the buildings nobody can claim while it is on, and the holds
  whose city it holds.

## On and off

- Every event starts off. An admin switches it on or off on the Events tab of
  Staff World (Esc, Staff, World, Events). Each switch is in the staff log.
- Switched on, every member of its groups stands at its point, and its
  buildings cannot be claimed or granted.
- A member killed lies its body time and is then gone until the event is
  switched off and on again.
- Switched off, every member is taken out of the world, and its buildings and
  cities open at once.
- The state is kept in `private/world-events.json`, so a restart keeps it. It
  names nobody.

`game/gamemode/world-events.ts` is the block that keeps all of this.
