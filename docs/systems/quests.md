# Custom quests

Patrick expanded the requirements on 12 October 2026: six distinct merchant
roles per hold, different quests by hold and role, work at all four ranks,
coverage for every class and profession, and Master work for every half and
magic school. [Six trades in each hold](merchant-expansion.md) records that
contract and the implementation order. The tables below describe the older
authored work; they are no longer a restriction against adding quests.

Guild work offered by each trader has Offered and Taken tabs. Completed work shows its live return wait. Leaving work starts a configurable wait (one hour by default); any longer supply interval or outstanding-goods obligation is still enforced. Staff set each kill reward, the wait, and which quests are offered on [the Quests page](#quests-staff-write). New payments are minted when work is verified, within the existing shared account allowance for expanded work.
The expanded roster and quest catalogue are not released yet.

Quests this server runs. The vanilla quests are stopped, so a vanilla
quest journal does not open. The offer, the turn-in, and the unlock
are the server's. The vanilla quests themselves, and the gate, door and
arrival talk in them, are stopped from starting in each person's game by
`Thornswood-Last.esp` (#2468), except the creature voices; so are the
collection's own mod quests with that kind of talk
(`game/data/last-plugin-policy.json`), and every other mod quest with a
spoken line, found in the mods' records on each content build (#9995).

The server runs the scripts of a game quest too, since the engine
change of 7 December 2026 (#8191, #8192): the quest's own, its
aliases' and its stage pieces. It runs them for a quest that starts
with the game, for one a script on the server starts, and for one that
was running when the server last saved. With the vanilla quests
stopped, that leaves the creature voices and the collection's mod
quests that start with the game and are not stopped. Dialogue, scenes,
packages and perks run nothing on the server. Which scripts it can run
is `records/papyrus-events.json`, and the crime table
([People who are not people](npcs.md)) judges each quest piece by the
quest it belongs to (#8866).

A trader of that hold's [Merchant's Guild](merchants-guild.md) gives
them, the ones [staff write](#quests-staff-write) included. A supply quest comes from any trader who buys the
goods. Each scarce and scene quest in the tables below has one trader,
named in its Trader column, and no other trader offers it, not one of
the same trade and not another in the same hold.
[Appointed specialists for original work](merchant-legacy-offers.md)
and [Merchant retrieval work](merchant-retrieval-work.md) give each
one's exact reference. The traders are the actors
on [People who are not people](npcs.md). You speak to the trader.
The server accepts the goods, because the actor's own scripts do
not run.

A new character's first errand, from the Cook of the town they start in, is
not one of these. It pays nothing and moves no goods, and it is on
[Creation](creation.md), under The first steps (#3166).

## Contents

- [What they are for](#what-they-are-for)
- [Quests staff write](#quests-staff-write)
- [Work for mages](#work-for-mages)
- [Dungeon work](#dungeon-work)
- [Who may take one](#who-may-take-one)
- [The cooldown](#the-cooldown)
- [Where this is](#where-this-is)

## What they are for

A supply quest moves goods. The trader asks for a count of an item
that hold already buys. The item is one on the price lists submitted
to that hold's box. There is no second list. The count is 5. The
cooldown is 6 hours. You bring it. The trader pays that hold's
buy price for the count, out of the trader's own purse, through the
same transfer as a sale to that trader. If the purse
cannot cover 5, the trader does not offer the quest. If no trader
buys the item, there is no supply quest for it. Prices are on
[Merchant's Guild](merchants-guild.md).

A scarce quest opens a place that is otherwise shut. The trader asks
for a count of the scarce item. The place holds more than that count.
You may take the asked amount and the extra. You turn in the asked
amount. The extra stays in your pack. Then the place shuts for you
until the cooldown ends.

Until the turn-in, the extra is not yours. Walking away returns the
remaining goods up to the recorded draw and shuts the place. Spending
some or all of that draw does not trap the open work. Missing goods start
that work's normal cooldown, so leaving cannot refresh a spent draw.
Giving back the whole draw, or leaving before drawing anything, starts
no cooldown.
You cannot take more from the place while the quest is unfinished.

The rare mine is this second kind. Ebony, the gems, stalhrim, and
heart stone are one place each, a building: ebony is Raven Rock Mine,
stalhrim and emerald are Kolbjorn Barrow, heart stone is Coldcinder
Cave, ruby is White Ridge Sanctum, sapphire and amethyst are
Highpoint Tower, garnet is Fort Frostmoth, and diamond is White Ridge
Barrow. A swing at a gem's place gives the flawless gem one time in
five. Every vein of that seam inside the building is the
place, and the same seam anywhere else stays shut. The trader's quest
opens it and the cooldown below shuts it again. Nothing else opens
it. See [Miner](classes/miner.md). The rank on the seam still
applies. These are the rest. A place holds
more than the asked count. You keep the extra. The rank on the work
still applies.

| Quest | Who | Ask | The place holds | Cooldown | Trader |
| --- | --- | --- | --- | --- | --- |
| The ebony | Miner, master | 4 ebony ore | 12 | 24 hours | Solstheim Smith |
| A gem | Miner, master | 2 of the gem they name | 6 | 24 hours | Solstheim Enchanter |
| The stalhrim | Miner, master | 3 stalhrim | 8 | 24 hours | Solstheim Smith |
| The heart stone | Miner, master | 3 heart stone | 8 | 24 hours | Solstheim Smith |
| The longfin | Fisher, master | 2 Abecean longfin | 8 spots | 12 hours | Haafingar Alchemist |
| The pearl bed | Fisher, expert | 1 pearl | 3 spots | 8 hours | Solstheim Enchanter |
| The crimson | Gatherer | 3 crimson nirnroot | 8 | 12 hours | Winterhold Alchemist |
| The mammoth ground | Hunter, master | Dress 1 mammoth | 3 mammoths | 24 hours | Whiterun Cook |
| The orchard | Farmer, expert | 4 apples | 10 | 12 hours | Whiterun Cook |
| The geode | Enchanter | 2 petty soul gems | 6 | 12 hours | Winterhold Enchanter |

A scene quest is a deed, not a purchase. The trader does not buy
food, cooked meals, ore, or anything a person made. Those prices
stay with the people who sell them. A supply quest is the purchase.
Most scene quests are a retrieval, the same kind as the signet. The
others are a kill. The server can already see both: the quest item
in your pack, or the death.

The gold is the amount written on that quest. It is created when
you finish. It does not come out of the trader's 250, and it does
not run out. The same cooldown rules apply. These are open to
anyone. On a kill, what the body drops stays in your pack. You sell
that to a person, at their price. The quest does not take it.

A letter is not one of these. Letters are posted on the notice
board, and the sender pays the courier. See
[Notice boards](noticeboards.md). The dispatch below is the guild's
case, not a letter a person wrote.

| Quest | What the server checks | Gold | Cooldown | Trader |
| --- | --- | --- | --- | --- |
| The satchel | A satchel in a sack they name, by a road in this hold. | 20 | 3 hours | Whiterun Woodworker |
| The ledger | A book on a shelf they name. It grants no skill. | 30 | 6 hours | Whiterun Enchanter |
| The signet | A ring in a chest they name. | 40 | 8 hours | Whiterun Smith |
| The locket | A locket in an urn they name. | 45 | 10 hours | Falkreath Tailor |
| The case | A sealed case in a strongbox they name. It does not open. | 50 | 8 hours | Whiterun Tailor |
| The dispatch | That same kind of case, in a chest in this hold, handed to the trader in a hold they name. | 60 | 12 hours | Whiterun Cook, handed to the Eastmarch Cook |
| The seal | A stamp in a chest in a ruin they name. | 70 | 14 hours | Whiterun Alchemist |
| A wolf | You kill a wolf in the place they name in this hold. | 25 | 3 hours | Whiterun Tailor |
| A sabre cat | You kill a sabre cat in the place they name. | 40 | 6 hours | Eastmarch Tailor |
| The camp | You kill three different bandits in the camp they name. | 45 | 6 hours | Whiterun Smith |
| A bear | You kill a bear in the place they name. | 50 | 8 hours | Rift Tailor |
| The barrow | You kill a skeleton in the barrow they name. | 60 | 10 hours | Falkreath Smith |
| A giant | You kill a giant in this hold. | 100 | 18 hours | Whiterun Smith |

A retrieval is one item. It is not a craft, not food, not ore, and
it is not sold. You bring it back and it is taken. Walk away before
the turn-in and it goes back into that container. The cooldown does
not start. You do not keep a second one.

An interior place is its cell. Exterior places use the exact source objects
and bounded ground specified in [Custom quest places](quest-locations.md);
a runtime worldspace alone never names a whole quest area. A kill outside
the named place does not count. A retrieval
from anywhere else is not the item. A dragon is not on this list.
A richer deed waits longer. Another scene can be added the same
way: a retrieval, or a kill the server can check, a set amount of
gold, and its own cooldown. It still does not buy goods.

## Quests staff write

Gamemasters and Loremasters write quests in the game, on Esc, Staff,
Content, Quests (Patrick, 21 Dec 2026). The page lists every guild quest.
A quest has a name, a text, the guild trader who gives it, who it is for,
up to 12 steps done in order, a reward and the hours before the same
person may take it again. The steps are:

| Step | It is done when |
| --- | --- |
| Talk to | they press E on that NPC |
| Bring | they hand over the goods: to the trader who gave it, in the trader's window, or to the NPC an earlier "Send to another NPC" step named, with E |
| Go to | they are inside the place, or within about 30 m of it outdoors |
| Kill | that many of the creature died, anywhere or at the place the last "Go to" step named |
| Send to another NPC | they press E on that NPC, who has the quest from then on |
| Use an item | they eat, drink or read it |
| Wait a time | the time has passed, up to 7 days |

An NPC is chosen from the traders or picked by looking: the menu shuts,
and the next NPC staff press E on is the one. A kill step offers only
creatures the world keeps, each by name, and "Any" of a kind such as
bandits or wolves. "Where I stand" marks the spot under the staff
member's feet.

The last step pays. The gold is made new and never comes out of a purse,
and up to 8 kinds of item can go with it, 1 to 1,000 of each. A quest whose rewards
are worth over 1,000 gold, in gold or items, is saved but offered to
nobody until a Council member says yes on the page, and a changed reward
over that waits again. An item counts for the gold in its own Skyrim
record. That number is only this check's yardstick and is never shown.

Whoever takes a quest keeps it as it was that day: staff changing it, or
deleting it, changes it for who takes it next. The one exception is the
reward of a kill quest while Kill rewards says "Everyone, live". The
switch at the top stops every guild quest being offered, and each quest
has its own; whoever holds one finishes it.

A party's kill counts for everybody in the party who took the quest and
is near: in the same place, within 4,096 units (about 60 m) of the body.
That holds for the kill quests in the game's files too.

"Test it on me" runs the quest on the staff member, saved or not. Nothing
is taken, a wait passes at once, and nothing is paid.

What somebody holds is on their Quests page, with the step they are on,
and can be marked on the map and the compass when the quest and the step
say so. A mark goes on to the next step's place. A finished one is listed
there for thirty days, the newest twenty.

The quests are in `staff-quests.json` in the server's private folder. A
file that cannot be read offers none of them and is never written over.
What each person holds is on their character, with their pack in one
save. The engine is `game/gamemode/written-quests.ts`, the page's half on
the server `game/gamemode/staff-quests.ts`, and the page
`game/ui/thornswood-menu-quest-editor.js`.

## Work for mages

The guild's traders have 60 jobs only a mage can do: three for each
school at each rank, spread over all ten holds (Patrick, 28 December
2026, issue 10545). Each is on its own trader's card, for a Mage who
holds that school at that rank. The steps are ones no staff quest has:

| Step | It is done when |
| --- | --- |
| Write | they make a tome or a scroll of the school and rank asked at a writing desk while holding the job; the very ones they wrote are then handed over |
| Cast | they cast the spell asked at the place, within about 30 m of it outdoors or anywhere in the room indoors; a scroll counts too |
| Kill with a spell | the last blow on the creature was a spell of that school |
| Kill with a creature you called | the last blow was from something they called up or raised |
| Heal | a healing spell of theirs lands on somebody else who is hurt; each person counts once a day |

A creature a spell made counts for no kill.

| Rank | Gold |
| --- | --- |
| Novice | 15 |
| Advanced | 35 |
| Expert | 60 |
| Master | 100 |

A job for a tome or a scroll also pays what each piece is worth: the
good's reward price, which staff set with `/book reward`
([Commission pay](merchant-quest-catalogue.md#commission-pay)). A tome starts
at 15, 30, 60 and 120 gold by rank, a scroll at 8, 15, 30 and 60. A job
comes back a day after it is paid, and one account earns at most 150
gold a day from all of them, what is held but not finished included. The
worth of what they wrote is not in that count.

Staff see the jobs on the Quests page under Magic and can turn each one
off there. The jobs are in `game/data/mage-work.json`;
`scripts/dev/Build-MerchantTables.js` makes the gamemode's table of
them. They took the place of the five Master parcels that asked a mage
for helmets, shields, armour and robes.

## Dungeon work

From tier 3 up a dungeon has work from the guild (Patrick, 6 December
2026: tier 3 is the first tier with quest lines, short ones like
fetching something, and tier 4 has bigger storied ones, some needing a
key, a clue or an earlier quest to get in). A trader of the guild gives
it, as any other work, and no new kind of NPC is added; the broken oath
below is the one exception. Each is done
once per account, for a set gold, and turned in to the trader who gave
it. The work is done when the character opens the end chest the work
names, in that tier, while holding it. In a party the chest counts for
everybody of the party who holds the work and stands near, as a kill does. From tier 2 up an end chest stays
shut until its room's boss is beaten ([Dungeon loot](dungeon-loot.md)),
so opening it is beating the place. A chest somebody already emptied counts
too; only its pay waits for the dungeon to open again.

| Work | Trader | Where | Gold |
| --- | --- | --- | --- |
| The carving in the sanctum | Whiterun Enchanter | Bleak Falls Barrow, tier 3: the end chest in the sanctum | 60 |
| The deep barrow | Whiterun Enchanter | Bleak Falls Barrow, tier 4: the end chest in the sanctum | 150 |
| The broken oath | Army Lieutenant, on the road below White River Watch | White River Watch, tier 3: the end chest in the upper chamber | 40 to 70, a steel or orcish weapon and a piece of armour |

### Every tier 3 and 4 dungeon has work

Every dungeon that offers tier 3 or tier 4 has one work of the guild for each
of the two (#10510). They are rows of `game/data/dungeon-work.json`, each given
by a trader in the town of the dungeon's own hold: 60 gold at tier 3 and 150 at
tier 4, as Bleak Falls Barrow pays. A row says what the trader tells; what
guards the end chest, the pay and where to return come from the tier table and
the traders' list. The work is one of these:

- beat what guards the end chest and open it;
- defeat a number of the enemies there, in that tier, and at some tier 4
  places open the end chest as well;
- bring back what lies in the end chest: a guild satchel, ledger, signet,
  locket, seal, case or dispatch. It goes into the pack as the chest opens and
  is handed over at the turn-in. It cannot be dropped, sold or stored, and it
  goes back when the work is left.

While the work is not done, its mark on the map is the dungeon's door; once it
is done, the mark is the trader. A dungeon that gets a tier 3 or 4 later needs
a row in that file, and `game/tests/test-1621-quest-state.js` fails until it
has one.

### The Army's lieutenant

The broken oath (#9578) is the Skyrim Army's own, about the soldiers who
deserted. The Army Lieutenant stands on the road where the path up to White
River Watch begins, and E on them opens the same panel a trader has with only
the work on it: they trade nothing. They stay where they stand, take no part
in a fight and cannot be killed, like a village's coach driver. Patrick
allowed this one giver outside the guild, for this quest only (27 December
2026); game/data/quest-givers.json holds them. The gold, the weapon and the
piece of armour are drawn when the work is turned in. The deserter
lieutenant's body holds the ledger they stole, and handing that in with the
work pays 25 gold more.

### In order

The deep barrow follows the carving. It is not offered before the carving
is finished on the account, and the door of Bleak Falls Barrow refuses
tier 4 until then, saying which work comes first. The carving is the way
in. The tier 4 of six other places waits for their tier 3 work the same way:
Movarth's Lair, Volunruud, Fellglow Keep, Knifepoint Ridge, Mzinchaleft and
Halldir's Cairn.

### The Golden Claw

The claw door before the sanctum of Bleak Falls Barrow opens only for
somebody carrying the Golden Claw ([Dungeon loot](dungeon-loot.md)), at
every tier. In Skyrim the claw came from Arvel the Swift, who is cut
here. Patrick, 10 December 2026: "have it be one of the Merchant's Guild
Quests ... one of the warrior quests, and you can only get one claw per
character, and then non-warriors could buy it so they can do that dungeon
as well". Buying is from a person (Patrick, 13 December 2026): a trader
never sells a claw from its own stock, only one somebody sold it, at the
hold's price book like any other good.

| Work | Trader | Who | What it asks | Pays |
| --- | --- | --- | --- | --- |
| The Golden Claw | Whiterun Smith (Adrianne, Warmaiden's) | Novice Warrior and up | Defeat three of anything in Bleak Falls Barrow's halls above the sanctum, at any tier | 20 gold and the Golden Claw |

Unlike the other lessons, it is once per character, not once per
account, so each of a person's characters can earn its own. A character
that has done it, or carries a claw, is not offered it.

## Who may take one

The quest names the gates. It may require a class, a profession or
one half of it, and a race. A line it leaves blank is open. A quest
that names none of them is open to anyone who can speak to that
trader.

One copy at a time. You cannot take it again while it is open, and
you cannot take it again during the cooldown. The cooldown is yours,
across all your characters on that server: while one of them holds a
quest or waits on it, none of the others can take it. The daily gold
limit on the new guild jobs is shared by all your characters the same
way. Another person can hold the same quest.

## The cooldown

Each quest has its own cooldown. It starts when you finish. A richer
reward waits longer. The hours are written on that quest. There is
not one wait for every quest.

## Where this is

Scarce quests and scene quests from the tables above are in the
server. The counts, the cooldowns, and the lineup are those tables.
Supply is available on Dev through the merchant panel: look at a
trader and use the interaction button, then choose a supply turn-in.
The offer is five goods the hold already buys, paid from that trader's
finite purse, with a six-hour cooldown after completion. The server
checks the character, reach, submitted price, goods and purse before
accepting it. Goods and payment persist through reconnects and restarts.

The trader panel implements the four miner offers: ebony, a chosen gem,
stalhrim, and heart stone. It shows their places, draw limits, required
returns, progress, rank gates and personal cooldowns. Choose a gem before
taking its work. Turn in the required goods to finish, or give back what
you still carry of the draw to leave. If anything is missing, its normal
cooldown applies. These inventory steps require the
native transaction that saves the quest, inventory and receipt together.
An unfinished merchant transfer or unsaved inventory receipt holds them
until its exact save acknowledgement; no reward is inferred from a timer.
Six kill contracts are implemented for the selected wolf, sabre cat, bandit
camp, bear, barrow and giant sources. They count distinct authored lives
inside their named places and retain that history through reconnects and
restarts. Progress saves separately from inventory, so an outstanding goods
save does not discard a later kill. Rewards still wait for the inventory
save acknowledgement and are paid once with the completed quest.
These bindings await the matching native engine and gamemode release;
implementation does not establish availability on either server.
The [pearl bed](merchant-pearl-bed.md) is connected to its three selected sources, with Expert Fisher and pole rules and existing shared stock. The [seven retrievals](merchant-retrieval-work.md) connect exact specialists, source items and fixed rewards. The [mammoth ground](merchant-mammoth-work.md) now uses its three existing bodies, normal Master hunting goods and exact one-body return. The [orchard](merchant-orchard-work.md) connects its ten trees through existing Farmer claims, sowing, seasonal growth and complete harvest yields. Source implementation is not a deployment record.
Scene gold is created when the quest is finished. It is not taken
from a trader's purse. Walking
away returns what remains of the draw. Missing goods start its normal
cooldown; a full return does not. The rank on
a scarce row still applies.

The four miner rows are bound to the buildings named above, by each
building's cell, and every other vein of those seams is shut. The
cooldown is the server's, one for each person and quest, stamped at
the turn-in. The open quests, what each has drawn or killed, and the
cooldowns are kept on the character, so a restart of the server keeps
them. When a character's quests cannot be read, nothing is written
over them and their quest steps are refused until it is put right.
The remaining scarce places and scene objects have been selected in
[Custom quest places](quest-locations.md), with exact source references,
counts, cooldowns and the distinction between existing sources and the
dedicated markers now authored in Content. The existing Farmer orchard interaction is bound in source; availability still requires the merged sections to be delivered. A dragon is not a bounty.

The [crimson work](merchant-crimson-work.md) now connects its eight existing Blackreach plants to the Winterhold Alchemist, using the original Gatherer rules, shared ten-minute returns, ask 3/cap 8 and 12-hour personal rest. No orchard planting or cultivation mechanics are included. Source activation still requires a release.

The [geode work](merchant-geode-work.md) connects six existing Blackreach deposits, requiring Enchanter standing and yielding empty petty soul gems. Its ask 2/cap 6 and 12-hour personal rest follow the original table; selected sources share a documented thirty-minute return. Source implementation is not a deployment record.

The [longfin work](merchant-longfin-work.md) connects eight dedicated sea markers to Haafingar's Alchemist. Master Fishers with suitable poles draw one fish per shared four-hour return, up to eight per open quest. Returning consumes two, keeps extras and starts a twelve-hour rest. Original clams remain independent. It is live only once the matching Content is delivered and the runtime activated.
