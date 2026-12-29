# Notice boards

One board a town. You stand at it to read it, to post and to take a job,
and nobody reads a board from anywhere else (Patrick, 28 Dec, #10715).
Staff do: they read and post on every board from Notice Boards, under
Staff in the Esc menu.

## Contents

- [Where a board is](#where-a-board-is)
- [The drop box](#the-drop-box)
- [A notice and a job](#a-notice-and-a-job)
- [What the board shows](#what-the-board-shows)
- [Taking, handing back, taking down](#taking-handing-back-taking-down)
- [Where this is](#where-this-is)

## Where a board is

The object is the message board. One stands at every board, wherever
the server has it: indoors or out, in Skyrim or on Solstheim. The server
stands it, and its drop box, as its own references that every game is
sent (#2516): a board in Tamriel at once, one in any other cell or
worldspace the first time somebody is there. Until 12 Oct each game put
its own copies down, and lost them in cells that were not loaded, so it
kept putting new ones down at the person. You are at it when you are
within 400 of that board. Click the board: E on the board itself opens
it, and nothing else does. E on a person beside it, or on anything else
near it, is answered by that, not the board (Patrick, 12 Oct, #2298:
clicking the board does only the board).

The board is Thornswood's own, built from Skyrim's own pieces (#2298):
two Windhelm sign posts, a face of stockade planks between two log
rails, a gable of shingle boards, a candle lantern on a bracket, and
notices nailed to it. On a shelf on its right post sits the hold's drop
box. It is about 3.5 metres tall and 4.4 wide with the shelf.
Neither mesh ships (#2827): they are put together from Bethesda's, so
the launcher makes both on each machine from that machine's own game
archives before every Play (`launcher/app/MadeFromGame.cs`), byte for
byte. `scripts/mods/Build-NoticeBoard.py` writes the recipe it follows,
`launcher/app/FromGameBoard.cs`, on a machine with the game.

The hold's Court, its Steward, its Jarl and staff move it, with Move the board
on the board itself and nowhere else (Patrick, 28 Dec 2026, #10727). Staff who
hold none of those offices enter a reason first, which goes on the staff
record. The panel closes and the board and its box are drawn on the ground
they aim at while they walk about, turned as they are now. Q and E turn it: a
tap is 5 degrees, and held it keeps turning. A left click puts it down exactly
where it is drawn, and Escape leaves it where it was. Others see it move when
it is put down. The server checks who they are again then, refuses a spot more
than 1,024 units from them, and keeps the cell or worldspace, the point and the
facing; a later seeding does not put a moved board back. The carrying is
`game/gamemode/placing.ts`, and a group's hall board uses it too.

On the Dev server staff have a second button there, Use this place on the live
server too (Patrick, 28 Dec 2026, #10727). It says what it does, asks for a
reason, and moves the same hold's board on the live server to where Dev's
stands, turned the same way, at once: no release and no restart. Its papers
stay on it. A Court has no such button, and neither has a group's hall board,
because groups are each server's own. Every hold has its one board on both
servers, so there is always one to move. A place the live server does not have
is refused, and so is a room inside a building it has no board in yet, since a
board is stood beside something the server already has there; the button says
so, and staff move it at the board itself. Dev writes nothing on the live
server: it asks the site, which checks that the person is staff who may act on
claims on both, and the live server checks its own list again, moves its own
board and writes it in its own staff record.

Solitude, Whiterun, Windhelm, Riften and Markarth are walled cities, each
its own worldspace inside the walls, and their boards stand inside them:
their spots were read there, which the game's own people placed nearby,
and Solitude's own ground, measured on 15 Oct (#2516). Until then all
nine were sent as Tamriel, so inside those cities no board ever stood.
Falkreath, Morthal, Dawnstar and Winterhold are open towns in Tamriel.

The nine mainland towns have a spot each: Solitude, Whiterun, Riften,
Windhelm, Markarth, Falkreath, Morthal, Dawnstar, Winterhold. Raven
Rock's board starts at that town's inn, The Retching Netch, where
Geldis Sadri stands, until somebody moves it somewhere better. Ten
boards: one in each of the nine towns of [Creation](creation.md), and
Raven Rock's, which is not a starting town.

## The drop box

The hold's drop box stands on the shelf on the board's right post, an
iron strongbox with a coin slot (Patrick, 12 Oct, #2298). E on the box
opens the box's own panel, and only the box: E on the board opens the
board. You use it standing at the board, within 400 of it. The server
stands the box beside its board and turns it with the board, and what is
in it is the server's own record, never a chest's contents.

The box opens like a chest: what is in it for you on one side and your
pack on the other, with the kinds of thing along the top and a box to
find one by name. Pick a line and take it or put it in, or press Take
all shown for every line the list is showing.

What goes in:

- Gold. Gold you put in pays what you owe on your rent first, rent you
  still owe on a place you no longer hold before the rest (#3893).
- Something left for somebody who was not there to take it. You pick it
  from your pack and write who it is for. It costs 20 gold, and the
  person collects it here.
- What a parcel, a market stall or a ship was still holding when its
  time was up, for whoever it belongs to.
- What you owe the hold in weekly tax: gold you put in pays that after your
  rent, and it goes on to the court's coffer (#9846).

A sealed letter for you that no courier has taken is on the box's list too,
to collect there yourself; the courier's pay goes back to whoever wrote it.

Fares and board fees never go in. The court's share of each goes into the
court's coffer ([Offices](offices.md#a-court-on-the-office-pages)), and the
rest leaves the world.

Who sees and takes what:

- Anybody sees what they put in themselves, gold included, and what is
  there for them: only the gold they added, never the box's total. They
  may take back what they put in, rent included, and then that rent is
  owed again. Rent gold is never shown to anybody outside the court.
- The hold's Guards are anybody here (Patrick, 21 Dec): what they put in
  and what is left for them, and nothing else.
- The hold's Court sees and takes rent gold, a market stall's rent and the
  court's share of the fees, besides its own.
- The Steward and the Jarl, each by the hold's Discord role (#2551), see
  everything in it and may take anything, fares included. An officer
  taking gold somebody paid rent with leaves the rent paid.
- Records are the Jarl's and the Steward's: every deposit and every take,
  by character name, what, how much, and when, newest first, with the
  fares under one line a driver that opens. Rent a steward was handed in
  person and marked paid on the Door page is in the same record (#3895).

Paying rent through the box never moves the rent clock, and neither does
taking the gold back (#3891): the next rent falls due when it would have.

Nothing about the box is typed. The panel's buttons send the server lines
nobody is told to type (Patrick, 4 Oct).

## A notice and a job

Every post has a title and a body (Patrick, 15 Oct, #2554). The board is
a wall of papers, each pinned up as what it is, with its buttons beside
it. Pin a note is the first of them. It asks for a title, up to 60 characters,
the body, up to 600, and Job or Notice. Both the title and the body are
needed. The server checks both lengths as well as the page, and refuses
an empty or too long one with a plain line before any gold is taken.

Posting keeps the title and body as written, including colons,
backslashes, line breaks, repeated spaces and indentation. A refused
post leaves that draft in the form. If you reach another hold's board
before the post arrives, nothing is posted and no gold is taken.

A notice defaults to 20 gold. It is read only. There is nothing to take.
A Steward sets all five fees at their own board, with Board fees: notice,
job, letter, parcel and haul. Board takings shows the Steward what was
posted in the last 7 days, the fees it paid and what of that went to the
court.

A job defaults to 30 gold and its reward, a whole number of gold above nothing,
taken together. The fee is the board's. The reward is held on the
hold's ledger, the way a haul's pay is held, until the person who posted
the job says it is done with Say it is done, under Posted in My jobs, at that board. Then
the whole reward goes to whoever took it. The server does not judge
whether a job was done; its poster says so.

A wanted poster names a person, what they are wanted for, a written bounty
and whether they are wanted alive. Only a Guard of the hold pins one, at
that hold's board, and it goes up in the hold's name (Patrick, 21 Dec).
Pinning one costs the board's job fee. The bounty is agreed and settled in
character. Whoever goes after it takes it like a job. Under Taken bounties a
guard, Steward or staff member marks it Settled, which removes the paper and
transfers no gold, or puts it back up for somebody else. Existing posters
whose rewards were held before this change retain their original payout.
The game does not detect crimes or use Skyrim's own bounty system.

The fee and a job's reward are taken from the pack before it goes up. If
the gold is not there, nothing is posted. They are counted on that
hold's ledger. See [Gold](gold.md) and [Property](property.md).

Posts from before titles were not converted: the board shipped only to
dev, and in alpha nothing is carried over.

The fees are the same for everybody. The [Merchant's Guild](merchants-guild.md)
is the NPC traders; people cannot join it for a discount.

A proclamation is the hold's own paper. Its Court or its Jarl posts it,
under the hold's name and at no fee, until it is taken down or for 7 or 30
days, whichever they pick. A Guard cannot take one down.

Somebody with a business can post for it: a job, a haul or its price list,
each in the business's name. There is one price list a business, and
pinning it again puts up the new one. Every price on it can be changed as
it is pinned.

A haul is a job with a pay and a destination, and a posting fee of its own.
The pay is extra. See
[Free Skyrim Trading Company](trading-company.md).

A letter is a job with one character at the other end. You post it
from the board's panel: Write a letter, with who it is for and the
words. The words are the letter, up to 600 characters.

Who it is for is picked, not typed (Patrick, 30 Nov, #4834): the list
is your friends, the characters whose names you know (#7476), and two
with the same name show their profile beside it. The letter is for that
one character, by its profile, so somebody else who carries the same
name is not it. A friend who is not in the world can be written to.
With no friends yet, the panel says so and offers no letter.

It costs 35 gold up front. 20 is the default letter fee. Fees are split between the court's coffer and gold removed from circulation. The default split is 50/50, configurable for each hold and post type.
15 is the courier's pay, and it is held
the way a haul's pay is held. If the gold is not there, nothing is
posted.

The courier does not read it. The wall shows who it is for, not the
words. Take takes it the way it takes a job. One taker. Looking at
the named person, within the trade reach, about 10 metres, the
courier's look prompt shows E, Hand over a letter. E hands them the
words and pays the courier the 15. The row is there only while you
carry a letter for the character you are looking at. Anybody else is
refused, the letter stays with the courier and nothing is paid, and the
refusal names them only if the courier knows their name. The server
does not judge what the letter says. It checks the character. A
letter for a character that ends is for nobody, since the profile
comes back as a new character: its sender takes it down for the 15.

A letter handed to you stays with you. The words are kept so you can read
them again, a parcel's letter too, until you delete them (Patrick, 21 Dec),
also when whoever wrote it is gone.

Hand it back puts the letter back on the board. Take down, by the
sender, before it is delivered, returns the 15 and keeps the board fee. A
letter somebody has taken stays up until they hand it back or deliver
it. There is no cooldown. The sender's gold is the limit.

You post from the board. A notice sent from the other side of the
province is not a notice. A letter is the same: you write it standing
there.

A parcel is a letter with something in it (#4560). Send a parcel, on
the board's panel, asks which friend it is for, as a letter does, what goes in it, picked from your
pack (not gold, and nothing you are wearing), how many, a letter to go
with it, and the courier's pay. It costs 20 for the board and the pay
you name, at least 15 (Patrick, 12 Nov), held the way a haul's pay is.
The gold and what you picked leave your pack together, and the parcel
is on the board once your pack is saved; if they are not there, nothing
is posted and nothing is taken. While it is up, what is in it is held
with the parcel on the hold's ledger, never in your pack and never in
the drop box.

The wall shows a sealed parcel and who it is for. It is taken like a
letter and handed over the same way, face to face: looking at the
character it is for within about 10 metres, E hands it over. What is in it goes into
their pack, and the parcel comes off the board once their pack is saved
with it. The courier's pay comes out of the ledger then. A server that
stops between the two never loses it or makes two: it is still on the
board for the courier to hand over, or it is in the recipient's pack and
delivered. Taken down before it is carried, by you or by a guard or the
Jarl, the pay comes back to you and what was in it goes into this
hold's drop box under your name, where you take it back like anything
you put in. While it is going into somebody's pack it cannot be put back
or taken down.

## What the board shows

Clicking the board shows the one you are standing at. That is the only way
to read it: away from the board the server sends none of its papers.

The newest 40 that are still up are on it, and every proclamation still in
force however old it is. Older ones stay in the book. Find on every paper
narrows the board to the papers with those words. A bounty somebody has
taken comes off the wall and is under Taken bounties.

A paper shows its title, the first lines of its body, a job's reward, who
posted it and when. Regular readers see Taken; guards, Stewards and staff can see the taker's name.
Clicking a paper opens it:
its whole body, and Take on a job.
A letter says it is a letter, and names who it is for.

## Taking, handing back, taking down

Take, beside a job at the board, puts it on your list. A notice cannot
be taken. A job already taken cannot be taken again. My jobs is your
list: under Taken, every job you have taken in every town, and under
Posted, the ones you put up here and who took them. The taken ones are
on Quests in the Esc menu too, each with its words and the board it came
from, and Hand it back works there from anywhere.

Hand it back, at the board you took it from, puts it
on the board again, its reward still held. The server records who
took it and when. It does not decide whether a job was done. Say it is
done, on the poster's own job once somebody has taken it, pays the
taker the whole reward out of the ledger and takes the job down; a taker
who is away is paid when they are next in the world. A letter's 15 is
paid when it is delivered to the named person, from gold the sender
already put up.

Take down asks for a second fresh press within five seconds, naming the
post and board. A held key does not confirm. A changed board or post,
another action, editing a field, or closing the panel cancels it. If the
post changes before the request arrives, review the current board and
confirm again. Nothing is retried automatically.

Take down is the poster's. The fee is not refunded, and a job's
reward comes back to the poster. A job somebody has taken stays up until
they hand it back.

A guard of the hold takes down any post on its board, taken or not
(#502), except a proclamation, and so do its Steward, its Jarl (#2551) and
staff, who take down a proclamation as well: Take down a paper, then the
paper. The fee is not refunded. Gold the post was holding goes back
to whoever posted it: a job's reward, a letter's 15, a haul's pay. When they are away it
is held for them and handed over when they are back. Whoever had taken
it is told it is off their list. At another hold's board a guard or a
Jarl is anybody. See [Offices](offices.md).

A guard or Steward of the hold, or staff, may take down a wanted poster.
Its fee is not refunded. Existing posters with escrow return that
held reward to their poster. New written bounties do not have escrow.

## Where this is

The board is a panel, `game/ui/thornswood-board.js`. Stand at the message
board and click it. Every button above is on it, the ones that belong to
an office only for whoever holds it, and the server asks again on every
press. Walking away closes it, and what was being written is still there
the next time. The box is `game/ui/thornswood-box.js`. Both are the
property block's in `game/gamemode/property.ts`. A
steward of the hold moves its board from the panel or from Notice board,
under Office in the Esc menu. See
[Offices](offices.md).

Staff's page is Notice Boards, under Staff, World in the Esc menu
(`game/ui/thornswood-menu-staff-boards.js`): the ten boards, every paper on
the one picked, Write a notice on that board or on all ten, and Take it
down with a reason. It needs the World staff permission, asked again on
every press. TP to it puts staff in front of a board, facing it, needs the
permission to go to people and places, and is in the staff log. Moving a
board is not on this page: staff move it at the board, with Move the board.

Nothing on a board is typed (Patrick, 4 Oct: nothing people do is a
chat command). The panel and the menu send the server lines nobody is told to
type, and no help text names them.

The court share goes into the court's coffer and the remainder leaves circulation.
A steward moves one of the ten boards; any other name is refused.

Letters are in the server and on the panels (#1595): Write a letter
on the board's panel, the 35, the 600 characters, the sealed letter on
the wall and the panels, Take, Hand it back, the 15 back on Take
down, and Hand over the letter on the look prompt, which pays the
courier the 15 out of the ledger it was held on. A letter is for one
character, picked from the sender's friends and kept by profile
(#4834). The prompt's row comes from the server's list of who is near
you, which marks the character you carry a letter for; the key sends
the id the crosshair gives, the same as Trade, and the server checks
the character, the reach and the place again. The key is E, Skyrim's own Activate,
wherever it is bound: which key was asked on #1595, and E is the
suggested answer, because every letter is already taken and U, the
other key on a person, is Let sleep here, which can be up at the same
time. Nothing is typed for a letter, and no help text names a line
for one.

Parcels are in the server and on the panel (#4560): Send a parcel on the
board's panel with the pack's stacks from the server, the 20 and a pay of
15 or more, the stack held on the parcel, Take, Hand it back, Hand over
on the look prompt into the recipient's pack, the courier paid once that
pack is saved, and a take down sending the stack to the drop box for its
sender. Each move of the stack is one pack written with a receipt and the
register written only once that pack is saved (#4901). Nothing is typed.

A letter that was handed over keeps its words on its board's own list in the
register, and deleting it takes them out; `lettersView` in the property block is the reader's own
list, which the server sends with everything else about them. The Esc menu's
inbox does not show it yet.

Hauls are in the server, on the panel: Ask for a haul, the 30 fee and
the pay on the ledger, the pay and the destination on the wall, and
Delivered under On the road at the destination. A haul handed
back is not open again: it comes down, and its pay goes back to the
poster. A steward sees Take down on every haul. There is no command
for any of it. See [Free Skyrim Trading Company](trading-company.md).

Ten boards are seeded, and each one is that hold's drop box. Raven
Rock's is at The Retching Netch, where Geldis Sadri stands, and its
message board object goes down on that spot. Nobody has yet checked
in the game that it stands clear of him; a steward can walk it to a
better one (#1597). Pressing E on
a person or an NPC near a board answers them, not the board. Solitude's
spot was corrected from a walked coordinate and still wants somebody
to stand on it. There is no guild membership discount.
