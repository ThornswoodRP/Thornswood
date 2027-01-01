# Merchant's Guild

Patrick's 12 October requirement is one Smith, Woodworker, Tailor, Enchanter,
Cook and Alchemist in each of the ten book holds, 60 guild NPCs total, each
with its own trade table and hold-specific quest work. See
[Six trades in each hold](merchant-expansion.md). That is the roster the
server runs: 60 guild traders, one of each trade in every hold.

The Merchant's Guild is the merchant NPCs of each hold. People cannot
join it. There is no membership roll, join fee, dues, factor appointment,
strike command or membership discount. Corrected by Patrick on 2 October
2026. Earlier requirements for those systems are withdrawn.

Each hold's traders use that hold's submitted price lists. A merchant
has no profession verb and no recipes. The NPCs remain under server
authority. Each hold has one guild site, recorded below. A later walk
can move a spot. Traders are not relocated by that record. Their current
numbers and placements are on [People who are not people](npcs.md).

A person's shop is a claim, as [Property](property.md) says. Anyone may
post at the board or trade with an NPC. Notice and job fees stay 20 and
30 gold for everybody. Two people still agree their own price when they
[trade](trade.md).

A dead or disabled guild trader cannot open trading or accept a purchase,
sale, supply or quest action. An open panel closes when the trader becomes
unavailable. The server checks their current state for each action; an
unreadable state refuses the action without moving goods or gold.

## What the traders charge

A guild trader buys and sells at the hold's price. The numbers come
from the price lists in faction and business books, submitted at
that hold's drop box. See
[Factions and businesses](factions.md) and [Property](property.md).

Only a line with both a buy and a sell price sets a trader's prices
(Patrick, 12 Nov 2026). For each item, the buy price is the average
of the buy prices on those lines submitted to that hold, and the sell
price is the average of the sell prices on the same lines, so a trader
never pays more for an item than it sells it for. 0 is free, and it
counts. The average is rounded to the nearest gold. A half rounds up.

A line with one side blank stays on the group's Prices page, but no
trader uses it. A book line cannot buy above its own sell: the
book refuses it when the price is set. Two names for the same item,
such as Iron Ingot and Iron Ingots, are one item.

A hold with no line of its own for an item uses the other holds'
prices, buy and sell together, never one side alone. A hold that did
submit its own uses that, so two holds can differ.

An item whose only lines are one-sided, anywhere, is not traded by the
guild until someone submits a line with both.

Staff can set what one trader buys and sells an item at (Patrick,
21 Dec 2026). That price has both sides, the buy never above the sell,
and holds at that trader alone until the next price list is submitted
to its hold's box, which puts every trader of that hold back on the
lists. Emptying both prices puts the item back at once.

## The trader's purse

Each guild trader starts with 250 gold. It is once, when that trader
is first stood up. After that the purse
changes through trading, and through gold an admin puts in or takes out
on the Merchant's Guild page. It never refills by itself. They do not
receive the starting 40. An empty purse refuses a buy. An empty shelf
refuses a sale.

Nothing caps what a trader pays (Patrick, 6 Dec 2026, #4815). A price
list that is the only one at a hold for an item sets that hold's price,
so one high line can empty a trader's purse in a single sale. Other
books' lists for the same item at that hold average it down.

They start with gold and no goods. Stock is what they have bought, and
what an admin puts on the shelf. The gold and goods an admin adds are
made new, what an admin takes is gone, and each change is in the trade
log and the staff record (Patrick, 21 Dec 2026). Nobody's pack is
touched, and a trader who is finishing a trade is changed only after it.
The quests they give are on [Custom quests](quests.md). A supply
quest pays out of this same purse. A scene quest does not. Its gold
is created, at the amount written on that quest, and it does not
run out. A guild commission does not either: its pay is new gold at
the reward prices staff set, and the trader's purse is the same
after it (#6180, [the quest catalogue](merchant-quest-catalogue.md#commission-pay)). A letter is not a quest of theirs. The sender pays the
courier, on the notice board.

The work menu shows offers the person can take now. Work whose rank or
other requirements are not met, or whose cooldown is still running, stays
out of the menu. If there is no new work, the trader says they have nothing
for the person at the moment. Accepted work keeps its return and leave
controls, including work that needs recovery. The server checks every
request again; hiding an offer does not change who can accept it.

## The staff page

Esc, Staff, Economy, Merchant's Guild, for whoever has the Rules
permission. It lists the 60 traders with their town, hold, purse and
wares, by hold, by trade or by name. A picked trader shows where its
prices come from, each ware with how many it has and what it buys and
sells it at, and the quests it gives. Staff change the prices; only an
admin changes the purse and the wares. Everything typed is saved
together with Save, on the shelf as the page showed it: when the trader
traded meanwhile, the server refuses it and shows the shelf again.

Guild work pay, on the same page, is what guild commissions pay for each
good (`/book reward`). Quests opens [the quest editor](quests.md#quests-staff-write).

The server's half is `game/gamemode/staff-guild.ts`, the page
`game/ui/thornswood-menu-guild.js`. The prices staff set are in the
books' own file, beside the submitted lists.

## Talk in the shop

A trader's panel also says what talk in the shop is of that day: a
dungeon with a pick of tiers, where it is, and which tiers its door
offers. See [Dungeon loot](dungeon-loot.md#how-a-place-is-found) (#8113).

## Guild sites

One spot a hold, taken from the notice-board seeds. Raven Rock's board
is seeded at the town inn, at Geldis Sadri on the trader list, and its
site is the same spot. A later walk
can move any of these. Traders are not relocated by this list.

| Hold | Book hold | Spot |
| --- | --- | --- |
| Haafingar | solitude | Solitude, the notice board |
| Whiterun | whiterun | Whiterun, the notice board |
| the Rift | riften | Riften, the notice board |
| Eastmarch | windhelm | Windhelm, the notice board |
| the Reach | markarth | Markarth, the notice board |
| Falkreath | falkreath | Falkreath, the notice board |
| Hjaalmarch | morthal | Morthal, the notice board |
| the Pale | dawnstar | Dawnstar, the notice board |
| Winterhold | winterhold | Winterhold, the notice board |
| Solstheim | ravenrock | Raven Rock, the town inn, at Geldis Sadri |

## Where this is

The hold's box is the drop box on its notice board, and guild ledgers
are that hold's business. A price list is not an item put in the box.
Someone with Prices stands at the board and submits a copy, and the average of those copies is kept for that
hold. A failed save keeps both the previous saved file and the
previous live prices. Failed book edits, disbands and membership saves
also restore the previous live state. Empty buy and sell columns keep
their positions; zero is a free offer. Prices must fit the server's
whole-gold inventory range, from 0 through 2,147,483,647.

An unreadable book, invalid permission relationship or submission without
its matching book prevents the book service from loading. A reload revokes
the old service before checking the saved state, including any retained
reference to that service. It does not start an empty ledger. Renaming a
book or editing its prices keeps its earlier submitted copy valid.

Posting is 20 and 30 for everybody. Rent is the only debt the box pays
down. The 60 guild traders receive their one-time 250 balance and empty
stock the first time the server stands each of them up. The authoritative
ledger is in the private folder, with atomic replacement, integrity checking
and a record of references not yet initialized. The per-NPC property mirrors
it. A lost NPC save restores the ledger balance, including zero, rather than
handing out 250 again. Missing or damaged ledger state refuses service.
The installed plugins account for 160 identities, including 100 retired
traders. An older world can also have accounts for up to 97 traders from
the plugins removed in revision 7 (#9569, #10781). Their placements and
bases are recorded in `game/data/merchant-retired.json`. An existing account
keeps its own balance, stock and commissions. A transfer already waiting
on a save can finish by its original reference and receipt. The server
never looks up an actor for it or gives that account a new purse. A fresh
world has no such accounts. An unknown reference or a changed base still
stops startup.

Eight of the 60 are Skyrim's own townspeople of Morthal, Dawnstar, Winterhold and
Falkreath, whom the roster names for a trade: those towns had too few
vendors of their own once the world additions left the collection (#9569). The
opening merchant total is 15,000 gold across the 60 guild traders. The
server's minute report lists the verified count and first-time grants.
Failed startup revokes the new service; paths into served resources, including
Windows junctions, are refused before any ledger is written.

Buying and selling use the hold's submitted price. The trader's purse
falls when it buys and rises when it sells. Purchased goods stay on that
trader's shelf. An empty purse refuses a buy. An empty shelf refuses a
sale. A supply turn-in is five of an item at that same buy price, paid
from the same purse. Each character waits six hours after its completed
supply before that trader offers the same supply again.
Woodworker collection supplies accept woodworking stock, such as firewood
and the instruments their recipes use. Imported ingots, leather and other
trades' materials remain available for ordinary buying and selling, but do
not count as woodworking collection turn-ins.
Scene quests and guild commissions are not paid from the purse.

The person must be the authenticated character and within 400 of that
trader in the same place. Press E on the trader, then use the panel's
buy, sell or supply buttons. The panel requests the trade; the server
checks its price, reach, purse, stock and character identity. People
cannot join, and there is no due or discount.

Settlement uses the native inventory comparison and exact saved receipts. The
engine validates the complete resulting inventory with the same count,
byte and metadata checks it uses for mutation. The complete offer is
saved in the private ledger before outgoing goods or
gold are removed. Incoming payment or goods wait for that exact debit
to be saved. The purse and shelf then change together in the ledger,
and the incoming inventory is credited. Completion waits for its exact
saved receipt. Other inventory earned or spent during the save is kept.
A trader buys, shelves and sells only the plain piece its price book
prices (#4721): no condition or quality tier in its name, no enchantment,
temper, soul or poison, and not worn on the body. Such a piece stays in the
pack, and the panel and the sale line name it. A commission turn-in takes
plain pieces the same way. Food's days left, and salted or smoked, are
the food's own freshness, not another piece: such food is sold, shelved and
aged as [Spoilage](spoilage.md) says (#8118). A reload resumes the saved offer without paying twice. The record limit is
512 KiB. Before removing anything, the server reserves space for both
recovery inventory snapshots at their full 128 KiB limits. After the
outgoing inventory is saved, its redundant snapshots are retired in the
same durable commit as the merchant's purse and stock. A trade whose
complete recovery record cannot fit is refused before anything is taken.

At most 25 transfers may wait across the server, including offline
characters and unloaded traders. One person and one trader may each
have only one pending transfer. An older unresolved record without a
verified character identity prevents new admission. A definite refused
debit frees its reservation; an uncertain result keeps it. An uncertain
ledger write stops the current service until the ledger is loaded again.

The native writer flushes a new exclusive temporary file and replaces the
private ledger before acknowledging it. It refuses served-directory
aliases and linked ledger files. Startup and reload revoke old trading
services before checking the server channel or loading new state. The
ordinary NPC property is a projection of the private ledger and cannot
replace it as the authority.

Exact counts and places are in [Merchant trader counts](merchant-traders.md).
Pressing E on a trader opens the panel. It opens on the guild's work, or on
the trade where that trader has no work, with the trader's purse at the
top for everybody. Each price says whose list it is off, this hold's own
or the mean of the others'. Food shows the days it has left. Somebody on
staff who may read the trade log has a Sales record there too: that
trader's last 40 finished trades and paid commissions, who, what and how
much, kept in `private/merchant-sales.json`. The two CWGuardTemplates
quartermasters are priced: the Imperial one as Haafingar, the Stormcloak
one as Eastmarch. Their cell is not in a hold. The guild site for each
hold is below. A later walk can move a spot. Traders are not moved by it.
