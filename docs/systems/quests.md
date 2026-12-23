# Custom quests

Patrick expanded the requirements on 12 October 2026: six distinct merchant
roles per hold, different quests by hold and role, work at all four ranks,
coverage for every class and profession, and Master work for every half and
magic school. [Six trades in each hold](merchant-expansion.md) records that
contract and the implementation order. The tables below describe the older
authored work; they are no longer a restriction against adding quests.

Guild work offered by each trader has Offered and Taken tabs. Completed work shows its live return wait. Leaving work starts a configurable wait (one hour by default); any longer supply interval or outstanding-goods obligation is still enforced. Admins can set each kill reward for new takers or current takers through Staff Rules, Quests. New payments are minted when work is verified, within the existing shared account allowance for expanded work.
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
them. Staff do not. A supply quest comes from any trader who buys the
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

## Dungeon work

From tier 3 up a dungeon has work from the guild (Patrick, 6 December
2026: tier 3 is the first tier with quest lines, short ones like
fetching something, and tier 4 has bigger storied ones, some needing a
key, a clue or an earlier quest to get in). A trader of the guild gives
it, as any other work, and no new kind of NPC is added. Each is done
once per account, for a set gold, and turned in to the trader who gave
it. The work is done when the character opens the end chest the work
names, in that tier, while holding it. From tier 2 up an end chest stays
shut until its room's boss is beaten ([Dungeon loot](dungeon-loot.md)),
so opening it is beating the place. A chest that is still resting counts
too; only its pay waits.

| Work | Trader | Where | Gold |
| --- | --- | --- | --- |
| The carving in the sanctum | Whiterun Enchanter | Bleak Falls Barrow, tier 3: the end chest in the sanctum | 60 |
| The deep barrow | Whiterun Enchanter | Bleak Falls Barrow, tier 4: the end chest in the sanctum | 150 |

The deep barrow follows the carving. It is not offered before the carving
is finished on the account, and the door of Bleak Falls Barrow refuses
tier 4 until then, saying which work comes first. The carving is the way
in.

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
