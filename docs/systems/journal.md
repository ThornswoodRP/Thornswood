# Journals

Your character keeps the journals you write. You can share a page with
a friend or bind a whole journal into a book to give away or sell.

## How many

12 journals. 60 pages in one journal. 4,000 letters on a page. A
journal's name and a page's name are 60 characters each. A page past
its limit is not saved and never cut short: the count under the page
turns red and says Too long to save, and the words stay on the page.

People, Journal in the Esc menu opens them, and everything on this
page is done there. Your journals are on the left, the open one's
pages beside them, and the page itself on the right. New journal and
New page start one, and the name of what is open is written where it
stands in its list. Nothing is typed into the chat.

## Writing

The tools above the page make bold, italic, underlined and struck out
words, two sizes of heading, lists, boxes to tick, quotes, lines
across, left, centre and right, five inks, four sizes and three
hands. Date writes the game's own date. Read only view hides the
tools and keeps the page from being changed until it is pressed
again.

A page saves itself when the writing stops, and before another page,
journal or tab is opened. If it could not be saved, the count under
the page says Not saved, and leaving it asks first. Backslashes,
colons, repeated spaces, Unicode and line breaks are kept as written.
If the page is thrown away or taken from you while you write in it,
your words stay on the screen to be copied until you leave them.

If New page, New journal, Delete or Leave cannot be sent or queued,
the title and words stay open for editing. Even after Discard and
Continue, a new page or journal opens only when it arrives. If you
write more while waiting, you stay on your draft and can open the
new entry from the list.

Map pin puts where you are standing on the page. Press the pin to see
it with the nearest places round it, to open the world map there, or
to leave a marker. One page has one pin, and rubbing it out of the
words takes it away.

Delete takes the journal and all its pages, after a question that
names it.

If a new journal, a new name, a share or a Delete could not be saved,
the chat says so and the page shows the journals as they are kept. A
friend is told of a share only once it is saved
([#11155](https://github.com/ThornswoodRP/Thornswood/issues/11155)).

## Making a book

Stand by a writing desk, open one of your own journals in **J** and
choose **Writing Desk**. Try the desk at the Riften Fishery or one
of the [four desks at the College](station-placement.md#writing-desks-4-23-dec-2026-4672).
Bring one Roll of Paper from a [Haberdasher](professions/tailor/haberdasher.md)
and one Inkwell from a [Charburner](professions/woodworker/charburner.md)
for each book, including the first.

**Bind Journal** waits for all your edits to save. If an answer is
missing after ten seconds, the desk names the page. Open it, check
what you wrote and press **Retry Save** to send that page again.
The journal never retries on its own. If the server couldn’t confirm
a save, the words may still be visible. Review them and save the page
again before you bind it. If a new name was refused, the journal
shows its saved name. At the desk, check the name and choose **Use
saved name** to bind under it, or return to the journal to rename it.
You can still copy a book from your pack.

**Bind Journal** puts a book in your pack under the journal's title.
Check every saved page first, including pages added by friends. The
book keeps the titles, words and line breaks. Map pins, type styles
and sharing permissions stay in the journal. If the words are too
long for one book, split them between journals. The desk checks the
length before taking either supply.

Open a book in your pack to read it. Anyone carrying it can use
**Copy** at a writing desk. Every copy has the same number and reads
the same. If you edit or delete the journal later, the books already
in circulation keep their words. Bind the revised journal to make
a new book with its own number.

## Who else can read the journal

The original stays private until you share it. You share with a friend, or with an office
you belong to, and with nobody else. See [Friends](friends.md). Press
Share, then pick what they get:

- **Whole journal:** every page in the journal, and every page added
  to it later, as long as it stays shared.
- **This page:** that page and no other.

And what they can do with it:

| Access | What it lets them do |
| --- | --- |
| Read | Read the page as it is now, so a page you correct is corrected for them. |
| Read and write | Change it too, and add pages to a whole journal. |
| Read, write and share | Also share it with a friend of theirs. |
| Write only | Add pages to a whole journal, and correct those, without seeing what others wrote. |

Everybody who has it is listed in the same box. What each can do is
changed there, and **Take away** ends it for that one person or, set
to Nobody, for that office. A page also shared on its own stays shared
until it is taken away there. An office's share follows who is in the
office now.

A friend who is offline can be picked. What you share appears under
Shared with me while you are in the world, and waits until you are
back when you leave. Somebody you shared a whole journal with can
leave it. Removing a friend ends every share with them.

## Factions and businesses

A group's pages are not in the journal. They are in the Esc menu under the group's
name: see [Factions and businesses](factions.md). A group does not use one
of the 12 journals.

## Where this is

The server keeps journals on your character. Bound books survive a
restart in a separate file for each book number under
`private/written-books`. The reader accepts up to 48,000 bytes of
UTF-8 including titles, line breaks and escaped punctuation. The
buttons send the commands for you (#1630).

A hold's notice board is on [Notice boards](noticeboards.md).
