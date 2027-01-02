# Offices

A title is not a profession and not a class. Jarl, steward, housecarl,
thane, captain, priest of a named temple, Ambassador, Archmage of the
College.

A champion's title is not an office. It is earned by clearing a tier 5
place, holds nothing and is never taken
([Dungeon loot](dungeon-loot.md#champions-of-a-tier-5-place)).

Most of them are empty. How one comes free is something you find out
in the world, not on a panel.

## Contents

- [Claiming one, and taking one](#claiming-one-and-taking-one)
- [What the server already treats as an office](#what-the-server-already-treats-as-an-office)
- [Guards](#guards)
- [A court on the Office pages](#a-court-on-the-office-pages)
- [Ambassador](#ambassador)
- [Archmage of the College](#archmage-of-the-college)
- [What a hold sets](#what-a-hold-sets)
- [What an office does not do](#what-an-office-does-not-do)
- [Where this is](#where-this-is)

## Claiming one, and taking one

An empty title can be claimed within reason. Captain of a guard nobody
else has claimed. Priest of a temple with nobody in it.

High King is not claimed that way. A hold that already has a Jarl is
not claimed that way. Those are taken, in the world, with the person
who holds them in it. Announcing yourself Jarl of Riften while the
Jarl of Riften is asleep is not taking the chair.

Rules on death and on permanent harm still apply while you take it.
See [Death](death.md).

## What the server already treats as an office

Every office the server knows is a Discord role on the account (Patrick,
15 October, #2551), and the role is the one truth for who may hold it. The
office itself is one character's (Patrick, 16 October: "it's character
based not account based"): the server keeps which one character on the
account holds each office, and only that character acts in it. Every other
character on the account is ordinary.

- The Jarl, or staff, name a character in the Esc menu, and the role is
  set on that character's account; that character holds the office.
- A role given in Discord (staff, for a Jarl) names only an account. Each of its characters sees the office on
  Your Office, in that court under Office in the Esc menu, and the one that presses Hold it here holds it.
  Pressing it on another character moves the office there.
- Without the role there is no office: a role taken away in Discord ends
  the office at once, and the record of which character held it is
  deleted the next time the game reads the roles, so a role given back
  later is held again only when somebody chooses the character.

- **The Jarl** of a hold holds its "Jarl of <Hold>" role, which staff
  give. Raven Rock is led by a councilor, so its role is "Councilor of
  Raven Rock", and the game, the site and the Discord call it that. All
  that is said here of a Jarl is true of the Councilor. Nobody takes the office or picks a hold in the game. A hold has
  one Jarl: if two accounts hold the same hold's Jarl role, neither acts
  as Jarl until staff take it from all but one, and staff are told which
  accounts, in the staff channel.
- **The Court** of a hold is everybody holding its "<Hold> Court" role, its
  Housecarl and Court wizard among them.
  They take its rent gold out of that hold's drop box.
- **The Steward** of a hold holds its "Steward of <Hold>" role. A steward
  is the only one in the world who evicts and sets rent (staff evict and
  set rent too, below), and moves
  their own hold's notice board, and the Jarl of a hold keeps it as its
  steward too. All of it in their own hold only: a building's hold is the
  hold its doors open onto ([Property](property.md), Where this is).
- **The Guards** of a hold hold its "Guard of <Hold>" role (below).

A hold's Court, Steward and Guards are named in the game, and nowhere else
(Patrick, 21 Dec 2026): by its Jarl, for their own hold only, on the court's
Seats and Guards pages under Office in the Esc menu, and by staff, for any
hold, on Courts under Staff, which opens the same pages
([A court on the Office pages](#a-court-on-the-office-pages)). The server asks the site, and the bot's account sets the role in
Discord.
Every change is said in the staff channel with who changed what, and
Discord's audit log keeps it with the reason. Staff hold no office by
being staff. They do end claims and set rent at any building, in any
hold or none, with the same buttons on Doors and rent, under Staff in the Esc menu,
and every press is in the staff log (Patrick,
17 October, #2551; [Property](property.md)). All of it is buttons, and
nothing is typed. See
[Property](property.md) and [Notice boards](noticeboards.md).

The roles are made for the nine holds of Skyrim and for Raven Rock
(Patrick, 16 October): "Councilor of Raven Rock" (The Infamous
Storyteller, 23 December), "Raven Rock Court", "Steward of Raven Rock" and
"Guard of Raven Rock". Raven Rock is a hold like the nine
in Discord too (#3317): it has a "Citizen of Raven Rock" role and a category
of its own, with its announcements, town, court and guard channels
([Discord](discord.md#raven-rock)). Its board, its drop box and its jail
answer to them like any hold's.

The roles are read by their exact names, so one renamed in Discord alone
gives its office to nobody. The bot remembers each role by its id: it does
not make a second one beside a renamed role, and it tells staff the name
the game reads.

The [Merchant's Guild](merchants-guild.md) is the merchant NPCs.
It has no joinable roll or factor appointment for people.

A steward is not staff. Staff are the Discord roles named on
[Voice](voice.md): Owner, Gamemaster, Dev, Loremaster, Moderator.
A steward does not grant a quest. Guild traders do. See
[Custom quests](quests.md). The rare mine is one of those quests,
and the seam is on [Miner](classes/miner.md).

## Guards

A guard is a person in a guard's office, of one hold. There are no NPC
guards (Patrick, 11 October, #502). A guard of a hold has the cells of
that hold's jail, and no other hold's: at a cell door, or looking at
one from outside the cell, the lock key locks or unlocks that cell. A
cell's lock is the same for everybody (#9062): locked, it is locked for
the hold's guards too until one of them unlocks it, and anybody else has
to pick the lock, which opens it for everybody. A cell has no latch on
the inside. A cell no guard has turned is as the game ships it.

Two cells have a second way out, a loose grate: one in Dragonsreach
Dungeon and one in The Bulwark Jail. The grate locks and unlocks with its
cell's gate, whichever of the two the guard turns (#10363). Picking either
lock unlocks both exits for everyone. The guard's ledger clears the cell
and the guard can lock it again from either side (#11279).

A locked cell has an Apprentice lock (#10364). Without Pick locks the game
says “Lockpicking skill required.” before you can spend a pick. Once you
buy Pick locks on the Unlocks tab you can open it with a lockpick, or with Ondusi's
Opening or Unhinging if they know the spell, from either side.

Each hold's jail is read from the world: Dragonsreach Dungeon, Castle
Dour Dungeon, Riften Jail, Windhelm Barracks, Cidhna Mine, Falkreath
Jail, Morthal Jail, Dawnstar Jail, The Chill and The Bulwark Jail.
Claiming the jail building does not touch its cells.

Who holds the building and who locks its cells are separate (#502):

- Only the Steward of the hold claims its jail, as they claim its palace
  (Patrick, 23 December 2026, see
  [property](property.md#city-entrances-palaces-and-jails)). It does not
  count as their one property. Its holder gains no authority over actual
  cell locks: those remain controlled by that hold's guards. A claim made
  before the rule stays until it lapses or is evicted.
- There is no timer, on a cell or on any other lock: it stays locked, over
  a restart too, until somebody opens it or the claim on it ends (Patrick,
  28 Dec 2026, #10717). Whoever is locked in stays until a guard of that
  hold unlocks the cell, or until they pick the lock, which is allowed.
- The game's own jail keys open nothing: the world does not hand one
  out, so none lies on a table and none comes out of a chest.
- `/stuck` does not move anybody out of a jail while a guard has a cell
  there locked, apart from that hold's guards. It says so, and `/helpme`
  still reaches staff.
- Dying in a cell wakes you out of the jail, where dying anywhere in
  that hold wakes you: its temple, Falkreath's Hall of the Dead, or for
  Morthal, Dawnstar and Winterhold, which have neither, the nearest temple
  or hall of the dead ([Death](death.md)).

A guard of a hold also takes down any post but a proclamation on that
hold's notice board, and on no other hold's board, and so does that hold's
Jarl. Only a guard pins a wanted poster there. At the hold's drop box a
guard is anybody: what they put in and what is left for them (Patrick,
21 Dec). See [Notice boards](noticeboards.md).

A guard holds the hold's "Guard of <Hold>" role, which its Jarl gives
and takes (Patrick, 15 October, #2551) on the court's Guards page in the Esc
menu, and so do staff on Courts. A Jarl names and
removes only their own hold's guards, themselves included.

The Guard role is also what puts handcuffs on (#2573). A guard of a hold
with Prisoner's Cuffs in their pack looks at somebody in a place of that
hold and presses Cuff (T, or its key on Settings). Bound, that person
cannot fight, draw a weapon or take the cuffs off, and they still walk,
talk, open doors and use menus. They stay bound through a logout, a
restart and a death, until any guard of any hold looks at them and presses
the same key, which then says Uncuff and takes no pair (Patrick, 27 Dec
2026). Putting the cuffs on from the pack, facing somebody, does the same as
the key. Anybody else who does that is told only a hold's guards can.

Cuffs are a made thing (Patrick, 23 Dec 2026, #10365). A smith forges a
pair from two iron ingots and a leather strip, novice Edgewright work, and
a guard gets them from a smith: nobody is given a pair, on taking the
office or later. Each use takes one pair, which is gone when the cuffs come
off. Nothing in the game moves a cuffed person into a
cell: one who will not walk in is a matter for the guards, in roleplay
(Patrick, 21 Dec 2026, #9747).

## A court on the Office pages

A hold's court is a group like a business or a faction, with the same
coffer, board, events and chat ([Factions and businesses](factions.md)), and
pages of its own (Patrick, 21 Dec 2026, #9846). What an office lets somebody do
in a hold is a tab of that hold's court, not a page beside it (Patrick, 28 Dec
2026, #10717). Nobody outside the
court and its guards is sent them, apart from staff.

| Page | What is on it | Who sees it |
| --- | --- | --- |
| Seats | The Jarl, Steward, Housecarl, Court wizard and Thanes. The Jarl and staff name, change and remove | The court and its guards |
| Guards | Each guard, their rank, whether they are on shift and their hours this week. The Jarl and staff add, rank and remove | The court and its guards |
| Coffer | The hold's gold, what fares, board fees and taxes brought in over 7 days, and the history | The court |
| Taxes | The four taxes, the fares that leave the hold, and who owes tax | The court. The Jarl sets the taxes, the Jarl or the Steward the fares |
| Board | The court's proclamations on the hold's board, and the court's own notes | The court; a guard reads the proclamations |
| Jails | Each cell of the hold's jail: locked or open, who is in it, who locked it, and Lock and Unlock from within 15 m | The guards. The Jarl reads it |
| Places | Every place of the hold somebody can claim, its rent and who holds it, and giving it, taking it back or evicting | The Jarl and the Steward |
| Notice Board | Where the hold's board stands, moving it, and its fees | The Jarl and the Steward |
| Drop Box | What is in the hold's drop box, taken at the board only | The court |

- **Seats.** One Steward, one Housecarl and one Court wizard to a hold. A
  Housecarl and a Court wizard hold the "<Hold> Court" role. A Thane is an
  honour only: the Jarl names as many as twenty, and it gives no role, no page and
  no power.
- **Guards.** Captain, Guard or Recruit is a word on the page and changes
  nothing a guard may do. A guard presses Start shift and End shift. A shift
  also ends when they leave the world, lose the role or the server stops.
  Who is on shift shows on Online.
- **The coffer** is one chest in the Jarl's hall, which the Jarl or the
  Steward picks standing at it. Raven Rock has no hall, so its coffer is a
  chest its Jarl has claimed. Until one is picked the gold waits and the page
  says how much. The Jarl and the Steward pay in and out at the chest, wages
  among it. Its lock can be picked and the gold stolen, and the history then
  says gold is missing, never who took it.
- **Taxes.** A share of each stall sale, a share of what a guild trader pays
  somebody, and gold a week for a claimed building and for a farm plot. Staff
  set the least and the most of each under Fares and fees, at first 0 to 20%,
  0 to 10% and 0 to 50 gold, and the Jarl picks inside that. A farm plot goes
  by the building's limits. Each is 0 until a Jarl sets it. A hold with no
  Jarl keeps the taxes it had, and its gold waits in the coffer.
- **A sales tax comes out of the sale**: the seller is handed the rest. A
  weekly tax works like rent. It adds up as owed, is paid at the hold's drop
  box after any rent, and stays owed until it is paid.
- **A proclamation** goes on the hold's board in the court's name, free, until
  it is taken down, for 7 days or for 30. The court's page says who wrote it.
- **The hall board.** The Jarl or the Steward can also stand a board in the
  hall for the court's own notes, as a faction does in its hall.

## Ambassador

One, for the embassy in Solitude. Keeps the roll of 20, of whom 6 may
be armed. The embassy operates separately from Haafingar's steward. See [The Imperial Embassy](embassy.md).

Not in the server. The word is not a command yet. Until it is, an
admin writes the roll with `/embassy`.

## Archmage of the College

The person who holds the College, not the master perk named Archmage.
A master mage does not receive this title with the rank. Study in the
halls does not require it. Holding the doors does. See
[Magic and the College](magic.md).

In the server, whoever holds the Hall of the Elements is the Archmage.
Their page under Office in the Esc menu names up to five Master
Wizards and the College's members (issue 10546). The perk is the
profession, and it is the third school plus the right to teach.

## What a hold sets

A hold sets its own titles beyond jarl and steward, what each of those
titles may do, how many people hold one, and what they are paid. The
pay is gold that already exists. A hold does not mint it.

Housecarl, thane, captain, priest, and a guard are that list. The
server does not set their pay, and it sets no powers for any of them but a
guard's and the Court's, above. A guard is not a bounty and is not
staff.

Jarl and steward stay the offices the server already runs. A hold does
not turn eviction, rent, the box or the board off.

## What an office does not do

It does not grant a recipe, a spell, a class verb, or a rank. It does
not mint coin. A Jarl who wants gold takes it from the court's coffer,
which holds the fares, the board fees and the taxes, from the hold's drop box,
which holds what people put in, or from somebody under the theft rule. The hold's ledger is a record only: only the
payouts on the trading company page, a job's reward and a letter's 15
leave it. See
[Notice boards](noticeboards.md), the drop box.

## Where this is

The Jarl, the Court, the Steward and the Guards are in the server,
including eviction, rent, the box, the board and the jail. Each is a
Discord role (`bot\Apply-Discord.py` makes them, never hoisted, and never
deletes them), which the site reads with the other roles and hands the
game server for each profile (`/api/allowed`); the game reads every
office through one function, `officeOf` in the property block. The court's
pages are `game/gamemode/courts.ts` and `game/ui/thornswood-menu-court.js`:
who holds each seat, by the character that holds it (named when in the world,
and by profile with its name when not), or an account none of whose
characters holds it yet, with Remove, which asks twice, and a list of the
people in the world to name. Titles, ranks, shifts and taxes are kept in
`private\courts.json`; the coffer's gold and the taxes owed are in the
property register. Naming another character of an
account that already holds the role moves the office there, and Discord
is not asked. Anybody whose account holds a role that this character does
not hold sees it with Hold it here, which asks first, on Your Office, in that
court under Office in the Esc menu. A row shows the profile beside the name, so two
characters with one name are told apart. Naming and Remove send the change
to the site (`/api/office`), which checks the Jarl's role, or the staff
role, again and sets the role in Discord with the bot's token; the game
reads the roles back at once and writes the page again. On the Places page a
steward sees their hold's buildings and stalls, the door they
opened last on top, who holds each and the rent owed there, with
Give, Take Back, Evict, Set Rent and No Rent, and Rent Paid beside each person who owes
there, the holder or somebody who held it before (#3893, #3895), but never on their own rent, which the hold's other officer or staff settles (#4866); and their own hold's board, moved to where
the steward stands. A steward no longer marks a container as a hold's
box: the drop box on the board is the only one (Patrick, 15 Oct, #2298). Evict and moving a
board ask for a second press. Office confirmations last five seconds and
reset after an attempted send, another Office action, a page redraw or closing
the panel. The Court, a Steward and a guard each see
which hold they serve and what it lets them do, and a guard which jail
they keep. A Jarl whose role another account holds too sees that they
do not act, and why. The server checks every press again and answers in
the chat. Captain of anything but a guard, and priest, are the public rules and
no command. A guard's cells are in the server (#502): the cells guards
turned are `private\law.json`, and the jails are `game\data\jails.json`,
read out of the load order by `scripts\dev\Build-JailTable.py`.
Ambassador is this plan and no command.
