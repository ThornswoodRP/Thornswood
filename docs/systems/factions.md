# Factions and businesses

A group's own pages, in the Esc menu under the group's name. A business or
a faction has its people, their roles, its prices, a coffer, a board, its
events and a chat for when nobody is standing together.

It is not the [Free Skyrim Trading Company](trading-company.md) and it is
not a hold's [Merchant's Guild](merchants-guild.md), which is the NPC
traders and cannot be joined.

The server keeps a group, not any one character. It survives a restart, and
it is still there when the owner is away.

## Contents

- [Who can see it](#who-can-see-it)
- [Named factions](#named-factions)
- [Founding one from a party](#founding-one-from-a-party)
- [The faction's roles in Discord](#the-factions-roles-in-discord)
- [Starting one](#starting-one)
- [Overview](#overview)
- [Roles](#roles)
- [The people](#the-people)
- [The coffer](#the-coffer)
- [The board](#the-board)
- [Events](#events)
- [The price list](#the-price-list)
- [The chat](#the-chat)
- [Where this is](#where-this-is)

## Who can see it

The pages are there for a character in the group, and for whoever may start
one: an account that holds Business Owner, a faction's Leader role or Dev.
Nobody else is shown that the group exists (Patrick, 21 Dec 2026). Staff
have every group on one page, Businesses and Factions, under Staff.

A person sees only the pages their role opens: Overview, People, Roles,
Prices, Coffer, Board, Events and Chat.
The [Trading Company](trading-company.md#its-pages) also has Hauls and
Ships.

One business and one faction is the most a character is in at once (Patrick,
21 Dec 2026). A character who was in more before then keeps them.

## Named factions

There are sixteen factions, each with a Leader role in Discord (the
faction's short name and "Leader", such as Companions Leader). The names
live in `bot/factions.json`, and each one's place in 4E 205 is in
`lore/factions.md`. Applying is Apply: Faction Leader in Discord. Accepting
one gives that faction's Leader role, which is already there: the
application does not make a new Discord role. A faction has one leader.
No GM or staff member (Loremaster, Discord Moderator, or any other staff role) may hold an in-game RP role with faction leadership, such as a Jarl or a faction lead.
A big faction that needs a Leader role of its own comes through that
application, as Other. A smaller one is [founded in the
game](#founding-one-from-a-party) and has no role in Discord.
The Daedric Cults are waited for that way (Patrick, 13 December, issue
8583): their Leader role is Daedric Cults Leader, the name the game's
Daedric spell list reads, so their members learn that list
([Magic](magic.md)) once the role is held.

Each faction has one group, and it is its Leader's (#3317, Patrick, 22
Oct). Whoever holds the faction's Leader role in Discord owns it. When the
role goes to somebody else, the group and its coffer go with it: the first
time one of the new Leader's characters is in the world, they own it. The
old Leader stays a member until the new one removes them. Staff do not hand
a faction on; giving the role in Discord is how it moves. While two
accounts hold the same Leader role, neither owns it, as with a Jarl role
two accounts hold.

## Founding one from a party

Five or more of a party found a faction of their own, and staff approve it
(Patrick, 27 Dec 2026, #10471). It costs nothing.

1. The party's leader presses Found a Faction on the Party page. With fewer
   than five in the party the button is off and says so.
2. They pick its kind, name it and say what it is for.
3. Everybody standing with them is asked, and has 45 seconds. Once five have
   agreed, the leader among them, and stand together, the leader sends it to
   staff.
4. A Gamemaster, a Loremaster or the Council approves it or refuses it, on
   Businesses and Factions under Staff. Nobody answers a request they are
   part of. A refusal says why. The leader changes the name or what it is for
   and sends it again at once; another kind needs the five to agree again.
5. Approved, it is the leader's faction with everybody who agreed in it. It
   can't be approved once fewer than five of them are free to join, and the
   staff page says who is not.

The leader is told each answer in the game, or the next time they are in it.

| Kind | What it gives |
| --- | --- |
| Bandit Gang | Its people are bandits: they may claim the bandit camps |
| Daedric Cult | It may claim the places of the Daedric Cults, and its people learn their [spells](magic.md) |
| Other | Neither |

It works as any other faction does, with these differences:

- It has no role and no channel in Discord, so no Discord Officer either.
- It is one character's, not an account's. An account leads one at most, and
  nobody on staff leads one.
- Hand Over, beside a member on People, offers it to that member, who has 45
  seconds to accept. Staff can hand it on too.
- A new name goes to staff first. The old one stays until they approve it.
- It goes on with fewer than five. It is over once none of its people was in
  the world for 30 days, or when its owner disbands it. Its name is free
  again, its places are nobody's from that moment, and the gold stays in the
  coffer's chest.

### Places

It may hold as many places as it can clear and keep, by the rules on
[Property](property.md#dungeons-and-camps-that-may-be-claimed). A bandit camp
nobody holds is a gang's at once. Any other place, and any place somebody
holds, is its once staff approve. The place is its owner's to lock and to give
up, everybody in it passes the doors, and it goes with the faction to a new
owner. People outside read "a bandit gang" where its own people read its name.

## The faction's roles in Discord

People join and leave a faction in the game, and nowhere else (Patrick, 21
Dec 2026). The bot sets the Discord roles from it:

- everybody in the faction holds its member role, such as Companions, which
  opens the faction's channels;
- a member whose role in the group holds Discord Officer has its Officer
  role too, such as Companions Officer.

Leaving, being removed or the faction being disbanded takes them away
again. The role is the account's, so two characters of one account in one
faction hold it together, and it goes when the last of them leaves. A role
somebody was given before, who is not in the group, is left alone: the
Leader takes them in, or staff take the role. The dev server sets no role.
A business has no role in Discord.

## Starting one

New group is the last page under Office. Business Owner may start one business,
and name it. A second is refused. It is the account's, so another character
on the same account does not get a second, and any character on that account
opens it as its owner. A Dev may start one business without holding
Business Owner.

A faction's Leader may start that faction's group, and name it, once. It
needs the Leader role, whoever starts it, Dev or staff included.

## Overview

The group's name, a short name, its motto and its logo: a letter or a sigil
in the colours picked there. The owner also picks its hall, one of the
buildings the owner holds, and who is taken in: by invite, anybody may ask,
or closed. A role with Look sets all of it. Rename and Disband are the
owner's; Disband asks first.

A picture can stand in for the letter or the sigil. Send a picture says to
send it in the Thornswood Discord with `/logo`, from the account the
character is on. The bot cuts it to a square and puts it in #staff-updates,
where staff press Approve or Refuse, and the page says which it is at. An
approved one shows within five minutes, to the group only. Remove takes it
off, and the letter or the sigil is back.

## Roles

The owner makes the roles and says what each may do, on a table: a row for
each role and a tick for each thing.

A member whose role holds Roles reaches only as far as what they hold
themselves. They can tick only what they hold, and they cannot change,
rename, or move anyone onto or off a role that holds something they lack.
What they cannot reach is greyed out.

| Tick | What it allows |
| --- | --- |
| Read | The prices, the people, the board and the chat |
| Speak | Write in the chat |
| Prices | Add, change and remove a price, and submit the list |
| Invite | Invite somebody, and remove somebody who is not the owner |
| Roles | Make a role, rename it, set its ticks and who is on it |
| See coffer | The coffer's gold, its history and whether it is locked, from anywhere |
| Take gold | Take gold out at the coffer, and pay somebody |
| Storage | Lock and unlock the coffer's chest |
| Board | Pin notes, and take any down |
| Events | Put on an event for the group |
| Look | The name, motto, logo and hall |
| Discord Officer | Holds the faction's Officer role in Discord. A faction only |

A person who has just joined is on the role Member, which starts with Read
and Speak.

Staff have every tick on every group but two: Take gold and Storage never
come from a staff role. Staff can rename, remove somebody, disband, and
hand a business to a character who is already a member and has no other
business. A faction is not handed on: it moves with its Leader role.

When somebody's account is deleted at their request, the game lets go of
their characters at its next start (#2351): they leave every group, their
notes, their lines in the chat and their names in a coffer's history go,
and a business one of them owns is disbanded. Staff who are told the group
wants to keep it hand it to another member first. A faction stays, with no
owner, until whoever holds its Leader role next comes in.

When the owner's Discord account no longer holds Business Owner (or the Dev
role, for a business a Dev started), the business is frozen until the role
is back (#4305). The group, its members and its chat stay, and its gold
stays in its chest. Nobody can set or submit its prices, and the lists it
left in the holds' boxes stop counting in what the traders charge, though
they stay in the boxes. The Prices page says it is frozen. Once the account
holds the role again, its lists count again. The game reads this from the
same role list the site sends the door, so it follows the role within about
half a minute, and a list the site did not send freezes nothing. Staff can
still hand a frozen business to a member whose account holds the role.

## The people

40 members, counting the owner. A 41st is refused.

Each row is the character, their role, and whether they are in the world,
or when they last left it. A character who has never left yet has no time
on the row.

Invite somebody near you lists the people standing by, and asks the one you
pick. The offer stands for 45 seconds and can be taken back. It comes up on
their screen as a prompt, which names the group, with Accept and Refuse. Until they
accept, they are not told anything else about it. When anybody may ask,
every member can bring somebody in. The answer to an invite, the Asked
list and a refusal name somebody you know and call anybody else Stranger,
as the buttons do ([#10882](https://github.com/ThornswoodRP/Thornswood/issues/10882)).

Leave is on your own row. The owner does not leave; they disband.

## The coffer

Every group's bank is called the coffer. It is the gold in one chest in the
world (Patrick, 21 Dec 2026). The owner picks which: standing at a chest
they have claimed, or at one of the house's own chests in a building they
hold, they press Make this the coffer. It is locked from then on, and it is
the group's and no longer their own storage.

Gold is paid in and taken out only while standing at the chest: with the
buttons on the Coffer page, or by hand with the chest open. Anybody in the
group may pay in. Taking out and Pay out, which pays wages to a member
standing there, need Take gold. Everywhere else the page shows the balance
and the history to whoever may see the coffer.

It is a chest like any other. Somebody who picks its lock can take what is
in it, and what is taken is gone from the balance. The history says how
much gold went missing and when, and never who took it.

The coffer goes with a faction to its new Leader. When a group is
disbanded, or picks another chest, what is in the old one stays in it.

## The board

Notes for the group, up to 30: a title and what it says. Pinning needs
Board. A note can also be on the board in the hall, where anybody can read
it; that tick is on to begin with. Whoever pinned a note takes it down, and
so does anybody with Board.

A member with Board puts the hall's board up from the same page: they stand
in the hall, where it should be, and press Put the hall board here. Pressed
again elsewhere in the hall it moves, and Take the hall board down is beside
it. E on it opens the notes marked for the hall, for anybody. It does not
say whose board it is; only the notes do. It comes down when the group picks
another hall, loses the building or is disbanded.

## Events

A role with Events puts on an event for the group, for everybody or for the
group only. It goes to staff like any other event, and shows on the Events
page once a Gamemaster or a Loremaster approves it. An event for the group
only is not shown to anybody else. Its gold is the one's who puts it on: see
[Events](events.md).

## The price list

Each line is a name they type, a buy price, and a sell price. A blank buy
means the group does not buy it. A blank sell means they do not sell it. A
price is a whole number of gold. 0 is free. 100 lines. A 101st is refused.

The list does not move gold and it does not move items. A sale is still a
[trade](trade.md), or coin handed over. The list is what they agreed before
anyone meets.

Someone with Prices who stands at a hold's notice board, which is its drop
box, can submit the list there, from the board's panel or the Prices page.
The box is on [Property](property.md). The submission is a copy. A later
one from the same group replaces the earlier one in that hold, and a list
can be submitted to more than one hold. The
[Merchant's Guild](merchants-guild.md) of that hold averages the copies it
has. Each trader buys and sells from their own purse, at that average: see
[The trader's purse](merchants-guild.md#the-traders-purse).

## The chat

It is how the group asks a question when they are not in the same place. It
is out of character. A line is drawn in the chat box in brackets with the
group's name, the same way `/ooc` is, and on the group's Chat page. It does
not float above a head and it does not use the local distances on
[Text chat](chat.md): everybody in the group who is in the world can read
it, wherever they are. It is not voice.

A line longer than 300 characters is cut to 300. The last 50 lines are
kept, and they survive a restart. Speak is for writing, Read for seeing.

A personal text mute, on [Voice](voice.md), hides that person's lines here
too, for you only. A staff silence stops them writing here at all, for
everybody.

## Where this is

All of it is in the server, and every step is a button on the pages. The
group itself is the books block (`game/gamemode/groups.ts`, with `game/gamemode/founding.ts` for one a
party founded and what waits for staff), kept in
`private\books.json` with what Discord was last told of each faction. The
coffer, the board and the pages every kind of group shares are the office
block (`game/gamemode/office.ts`), kept in `private\office.json`; a coffer's
balance is read off the chest and kept nowhere. What E on a hall's board
opens is `game/ui/thornswood-hallboard.js`. The pages are
`game/ui/thornswood-menu-group.js` and `thornswood-menu-business.js`, and
each button sends one `/group-v1` line, which nobody types and no help
names (#1630).

The server asks the site to set a faction's member and Officer roles
(`/api/faction`) after every change, and again with each new list for any
the site could not set. The Leader role goes the other way, from Discord to
the game.

Staff seats read Owner, Gamemaster, Dev, Loremaster, and Moderator
off the Discord account. Business Owner and the faction Leader roles
are read the same way; the site sends each Leader role with the
profiles of the account that holds it (`factionLeaderProfiles`), and
leaves out a Leader role two accounts hold. It also sends, for each
faction, the profiles of every account that holds its member, Officer or
Leader role (`factionProfiles`, #8110): a faction is a role that has a
Leader role of the same name. The game reads it for the Legends only a
faction may fight for and the base the winner keeps
([A faction's Legend](dungeon-loot.md#a-factions-legend)). A Dev may found one
business. Any other staff seat founds a business only when the
account also holds Business Owner. One business is capped on the
account, and one book on each faction.
