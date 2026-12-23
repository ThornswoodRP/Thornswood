# Trade

Two people, standing together, swapping what they are holding. It is
not a haul and it is not the Merchant's Guild. Those are
[Free Skyrim Trading Company](trading-company.md) and
[Merchant's Guild](merchants-guild.md). Gold does not buy a rank. See
[Gold](gold.md).

## How it starts

Look at them and press H, or press Trade beside them on the Online page
in the Esc menu. A prompt appears on their screen with Accept and
Refuse, the same prompt a friend request uses. Nobody types a command
to offer or to answer. The offer stands for 45 seconds.

You have to be within about 10 metres. 700 units. A trade that
carries on across Skyrim is a post office, and it is refused.

One trade at a time. If either of you is already in one, the new one
does not start. Asking while you are in one brings its window back
up, in case it was closed.

## The panel

The window shows the names of what you are holding, using the decoded
content name for each exact item record. This includes Hammer, whose
localized string index can otherwise look like the letters .J. A piece's
own name still takes precedence. An unknown localized name or unknown
plugin localization uses the spaced editor id; proven unlocalized text
keeps its written name. SteelSword falls back to Steel Sword.

What you are holding is grouped. The groups are Gold, Weapons, Armor
and clothes, Ammunition, Potions and food, Ingredients, Books and
notes, Keys, Miscellaneous, Soul gems, Scrolls, Lights, and Other.
Chips along the top narrow the list to one group, and a find box
narrows it by name. The type is the same size as the rest of the
panels, large enough to read at the distance the window sits.

At most 200 matching pack lines are shown at once. A notice gives
the shown and matching counts when the list is longer; Find and the
category chips can narrow it to a later item. A search with no hits
says there are no matches.

Each piece you are holding is its own line, under its own name. Two
pieces of one thing that differ are two lines: a key to Breezehome and
a key to Honeyside, a sword at 85% and a plain one. An enchantment, a
poison, a soul or a temper is not part of a name, so it is said after
it, as in Steel Dagger (enchanted), and an enchanted dagger never reads
the same as a plain one. The same piece held more than once is one
line with its count, whether or not one of them is worn.

Beside an available piece, enter a quantity and press Add, or press Add 1,
Add 5, Add 10 or All. An empty quantity sends one. A
line that is fully offered, an assigned quest item, or an item beyond the
offer limit remains in the pack with the reason it cannot be offered.
In your offer, Take back takes the entire line back. Take takes the entered
quantity, and Take 1 takes one. Gold shows what you carry,
Set for the typed amount, All for all held gold, and None.

Unsent gold amounts and row counts stay in their boxes through updates
to the same trade, with the editing cursor kept in place. Set, All and
None submit the amount; later server views show what is actually offered,
including after a refusal. Closing the trade or starting another one
clears its drafts, search and category. A draft never carries to another
trade, even when the person has the same name.

## What goes on the table

The buttons on the panel put a thing up, with a count, and Set puts
up gold. What goes up is the piece on that line, and the other person
sees it on the table under the same name. You cannot put up more gold
than you are holding. Each side can put up 48 lines. A person uses
the buttons; nobody types a command for any of it.

Both press Agree. Agreement applies only to the offer shown when it was pressed.
If a change crosses that press, the window is refreshed and you are asked to
read both piles and press Agree again. A change to the company's payout in
a sale also asks both of you to read the trade again. Any change to either pile clears both
confirmations. The window highlights changed lines and displays each person's
acceptance status. A one-sided offer displays a gift warning in the same
window. One side does not get to swap a sword for a worse one
after the other has already agreed.

Walk away, or Escape, ends it. Nothing has moved until both have
confirmed.

A thing crosses as it is, and it is the piece that was put up, never
another of the same thing. A key or a deed still names its house, a
piece keeps the condition on its name, and an enchanted piece keeps
its enchantment and its charge. What stays in your pack keeps what it
had, and so does everything the other person was already holding. A
piece you were wearing arrives in their pack, not on them.

If neither person changes a pile or newly agrees for 3 minutes, it
ends. The header displays the remaining time. A newly accepted approval restarts that full wait. Pressing Agree again
after already agreeing, a refused approval, or just refreshing the
window does not restart it. The idle check is every 2 seconds, and an
approval cannot revive a trade after its wait has elapsed. When either
person goes down, leaves the server, or moves out of reach, the trade
ends and the remaining party keeps their items. Distance and connection
are rechecked every quarter-second while the trade stands, and again
before purchases or other changes, while going down closes it at once.

A trade is a conversation. It is not saved. A restart does not
remember the piles. Past trades shows the character's recent completed
receipts, up to ten with older receipts removed if the record reaches its
size limit. Receipt details record what that character gave and received,
and company sale details when applicable. Failed and cancelled offers
leave no completed receipt.

## A sale out of Skyrim

Somebody the [Free Skyrim Trading Company](trading-company.md) has
taken on sees one more button, Buy for the company. Pressed, the
trade is the company buying: what the other person puts up leaves
Skyrim instead of crossing, and the gold the worker puts up is the
price. Both see the split before they agree. Pressing it again makes
it an ordinary trade. Either way both confirmations are cleared.

## Staff watching

Somebody on staff who may read the trade log can open a trade two people
are in, with `/watchtrade <person>`. They see both piles and
who has agreed as it changes, and can touch none of it. It closes with the
trade. The two are not told, and every watch is one line on the staff
record with both names (Patrick, 21 Dec).

## Where this is

The offer, the prompt, the names, one line a piece, the groups, the
buttons, the distance, the two confirmations, the 48 lines, the 3
minutes, the gold check, and the piece put up crossing as it is are
in the server. H and Trade under Online in the Esc menu offer it. Accept and
Refuse on that prompt are what a person presses. So are Agree, Walk
away and Buy for the company. The key and the buttons send the server
the `/trade` commands. Agree sends `/trade agree <offer-version>` for
the displayed offer. Legacy `/trade ok` requests refresh the window
and ask for a fresh click. The separate verb also keeps a versioned
click from becoming an approval if the server returns to older code.
