# Market stalls

A stall in a town's market is somewhere to sell from. Its hold's Steward assigns it to a character and sets a weekly gold rent. Buyers can shop while the keeper is away, including offline.

It is not a shop. A shop is a claimed building and a notice on the
hold's board ([Property](property.md), A shop). It is not the
Merchant's Guild either, whose traders are the hold's
([Merchant's Guild](merchants-guild.md)). And it is not a trade window:
a [Trade](trade.md) is two people agreeing on one swap, and a stall is
a counter of goods with prices on them while its keeper tends it.

## Where the stalls are

The stalls are the ones already standing in the towns' markets. Nobody
puts up a new one and nobody moves one. Which stalls there are is read
out of the game's own records, the same way the woodworking benches and
the stations are placed ([Where the stations stand](station-placement.md)).

A stall is one of the market counters Skyrim's cities have, wherever the
game stands one in a town: in a city's market, at Solitude's docks, in
Winterhold's or Granite Hill's square. A counter in somebody's yard is
that house's, not the market's, and a counter out on a road is in no
town; neither is a stall. On 26 October that came to 50 stalls: 12 in
Windhelm, 11 in Solitude, 7 in Riften, 7 in Winterhold, 6 in Whiterun,
3 in Markarth, 2 in Granite Hill and 2 in Markarth Side.

Stand at a stall's counter and a line names the lock key, X unless you
changed it: Market stall. Press it and the stall's panel opens. Nothing
is typed. Walk away and the panel closes.

## Claiming one

A free stall is assigned by the Steward of its hold using the character's name. The same Steward sets the weekly rent. The owner sees the next payment time and can pay it at the stall once due. The gold goes to the hold's drop box. The stall keeps a recent visitors and sales list with stranger names protected.

The keeping lapses 14 real days after the last time its keeper opened
its panel. Tending it keeps it. A keeper can also let it go, with Let
the stall go.

## Laying out goods

The keeper's panel has their pack beside the stall. Pick a piece, say how many,
name a price and press Lay it out. The pieces leave the pack, and are on
the stall once the pack is saved without them, in a moment. Gold is never laid out; gold is a price. Worn pieces are not
offered. Every other piece is, however many different things the pack holds
([#10884](https://github.com/ThornswoodRP/Thornswood/issues/10884)).

A price is for one piece, and it is either:

- a number of gold; or
- a number of something else, such as 2 Iron Ingot.

To ask for goods, type part of its name in Find, and what it finds
joins the list beside every price. Gold is never on that list.

A hold may tax stall sales. Its share comes out of the gold price, and the
keeper is handed the rest ([Offices](offices.md#a-court-on-the-office-pages)).
A sale for goods is not taxed.

An item has no gold price of its own ([Gold](gold.md)). The panel never
suggests one: every price on a stall is its keeper's.

A stall holds 24 lines, like a trade. The same piece laid out again at
the same price joins its line; a piece that differs, a key to another
house or a sword with a different temper, is a line of its own, and it
crosses to the buyer as it is.

The keeper changes a line's price with Set price, or ticks several and
sets one price on all of them, and takes goods back
into the pack with Take back.

## Buying

Anybody else at the stall sees its wares, each with its price, and
whether the keeper is here. The keeper is not named to them:
whoever is standing at the stall is who sells there.

Buy takes the price out of the buyer's pack, gold or the goods named,
and puts the piece in it, in one change to that pack. Once the pack is
saved that way the keeper is told in their chat what sold, and the price
goes into the keeper's pack, because the keeper is standing there. A
buyer's pack that was not saved with the sale puts the piece back on the
stall, and nothing was bought.

Buy sells only at the price the buyer was shown. When the keeper has
changed it since the buyer opened the stall, the buy is refused with the
new price, and nothing moves until the buyer presses Buy again.

A stall can sell while its keeper is away. The price waits in the durable stall register until the keeper's pack can receive it. A goods price shows the buyer how many they carry.

## When a keeping ends

A keeping ends when it lapses, when its keeper lets it go, when a
steward or staff end it, or when the keeper's character is deleted or
reset.
The stall is free at once.

What was on it goes into the hold's drop box on the notice board
([Notice boards](noticeboards.md), The drop box), for its keeper, who
takes it back there like anything they put in themselves. A stall is
kept by the character who claimed it, so a character that is reset ends
its stalls too, and their goods go in for the person, who takes them
back there. When the person is deleted, it goes in with no name on it,
for the hold's officers to hand out, the way the box keeps the coin of a
deleted character.

## Stewards and staff

A steward of the stall's hold (its Steward or its Jarl, by the Discord
role) sees who keeps the stall and until when, and has End this claim on
the stall's panel. So do staff, at any
stall, and each such press is one line in the staff log as an eviction,
naming the stall, the way a staff eviction at a door is
([Property](property.md), Stewards and rent). The Steward can set the weekly rent for this hold.

## Where this is

The book of stalls is `game/market-stalls.js`: who keeps each stall,
what is on it, at what price, and the words the panel sends. The
gamemode carries it, bundled by
`scripts/dev/Build-MarketStallsGamemode.js`, and the stalls themselves
are tables that `scripts/dev/Build-MarketStallTables.js` writes. The market stalls
block in `game/gamemode.js` is the world's side of it: the packs and
purses a sale moves, who stands where, the panel, and the drop box. The
register is `private/market-stalls.json`. The panel is
`game/ui/thornswood-stall.js`, and the lock key's line at a stall is in
`game/plugins/thornswood-front.js` (`stallNow`). The lines the panel
sends are in [Chat commands](commands.md), and no help names them.

The order of every move is written so a failure or a restart never makes
or loses a piece or a coin (#5908). A lay-out, a sale and a take back are
each a row in the book, written before the pack is touched; the pack is
written once, with the engine's receipt, and the book lands the move (the
goods on the stall, the price owed to the keeper, the line off the stall)
only once the engine says the pack was saved with it. A pack that was not
saved lands nothing, and what was on its way goes back on the stall. A
price owed to a keeper is paid into their pack the same way, and stays
owed in the book until their pack is saved with it. What goes to a drop box carries a
receipt the box keeps, so it never goes in twice.

`tests/test-3160-market-stalls.js` drives every rule above through the
real property and market stalls blocks, and
`tests/test-5908-stalls-pack-first.js` holds a pack's save back and
restarts the server between each step.

Which stalls there are is `game/data/market-stalls.json`, one row a
stall with the middle of its counter and how near counts as at the
stall: anywhere round the counter and an arm beyond it. Where two stalls
stand side by side, the nearer one is the one at hand.
`scripts/dev/Build-MarketStalls.py` writes it out of the plugins, and
its header says the rule, and the table lists every counter it left
out and why.
