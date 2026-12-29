<!-- Thank you for sending a change. Fill in the first three parts. The part under
"For the Thornswood team" is the team's own checklist: if you are not on the team,
leave it as it is. CONTRIBUTING.md says how a change gets here. -->

## What changed

<!-- What a person will notice, in plain words, and why. If it fixes a problem, say
what caused it and how you found that out: a log line, a file, the steps. If it
fixes something that used to work, name the last build where it worked, the
first where it did not, and the change between them that broke it. One change
per pull request. -->

## How you checked it

<!-- What you ran or did, and what you saw. "Not checked" is an answer too; leave
nothing blank. -->

## Release note

<!-- What people read about this change in the launcher's News, on the site and
in Discord. A headline of three words or more, then at least one line starting
with "- " directly under it. Plain words: never the banned word, no em dashes, no issue
or pull request numbers, no file or code names, no version in the headline.
"Release note: none" when nobody would notice the change in the game, the
launcher, the site or Discord, or cannot use it yet because the rest of the
feature is still to come: the pull request that lets them use it tells all of
it. The "Release note" check reads it. The headline stands alone only when a
release has no other change, so each "- " line says by itself what changed.
Then say what it is about, in one of the words the News sorts by: Dungeons,
Combat, Magic, Skills, Characters, Crafting, Trade, Homes, Factions, Quests,
Travel, World, Creatures, Menus, Chat, Launcher, Website, Discord, Server or
Other. "Staff only" when only staff can use it: only staff are told. "Dev only"
when it repairs what only Dev ever had: Main is not told. A line about
something else names it, "- [Magic] ...". Leave it empty when the note is none.
The check also looks for the same news in what people were already told. When
yours only sounds alike, add a line "Not a repeat: <why>".
Show it: when the change alters what people look at (a page of the game, the
launcher, the installer or the site), one more line under the headline is a
picture of it. News-Picture.py in scripts/dev puts the picture in place and
prints the line (docs/NEWS-PICTURES.md):
- [What it shows](https://thornswood.net/news-<name>.webp)
When nothing looks different, write "No picture: <why>" on a line of its own
below the note instead. The check asks for one of the two. -->

Release note: 

News area: 

<!-- Only when it adds a line to a log: "New log lines: <who reads them and why
they stay>". A line that is there to find a fault goes in a mark in the code
instead (docs/guide/rules.md, "Temporary tests and logs"). -->

## Before you send it

- [ ] It changes one thing.
- [ ] It removes the cause of the problem, not only what shows of it.
- [ ] I have read LICENSE and LICENSING.md, which say what a contribution is given under.

Whose work: mine
<!-- "Mine" when everything in it is yours. Otherwise name each part that is somebody else's, who it belongs to and how they gave leave (LICENSING.md, contributor term 3). -->

## For the Thornswood team

<!-- Closes #N when it finishes an issue nobody would notice. A fix people would notice
says Refs #N and carries its test task, which moves the issue to Merged on merge.
That issue stays open until a main release puts the fix on the main server, which
closes it with this test task; never close it at the merge, or testers are
sent to look for a fix main lacks. Every open issue named with Refs says which
it is: its test task, or one of these two lines:
No test task for #N: nobody would notice this fix.
More to come on #N: <what is left after this pull request> Main if any playtester can check it with the
normal game (even if a dev command would be quicker); plain words, no numbers,
links, code or "dev":
Test task for #N: <title, at most 45 characters>
Server: Main
Test filters: area=In-Game | race=Any | profession=Any | half=Any | class=Any | hold=Any
1. Plain steps.
What should happen: what the tester sees.
Dev only if it needs staff or dev commands, the dev server, logs, the box or a
setup testers cannot make; developer terms, posted for staff as soon as a build
carries it, and it stays while the fix is on main:
Test task for #N: <title, at most 45 characters>
Server: Dev
Test filters: area=In-Game | race=Any | profession=Any | half=Any | class=Any | hold=Any
Build: <the dev release or commit it needs>
1. Steps with the files, commands and log lines.
What should happen: what each prints or shows.
A pull request that names an open Main or Dev finding and carries no test
task for it says what is true for testers after the merge instead, which the
merge writes on the issue for #known-issues:
Known issue for #N: <title, at most 45 characters>
Server: Main
What happens: ...
Where: ...
How to avoid it: ...
What is being done: ...
or "Known issue for #N: unchanged" when nothing changes for them.
One test task per issue and kind; never post one by hand in Discord. The
check "Test tasks in the pull request" holds every block to the bot's post
rules before the merge; when it is red, edit this body and it runs again.
Test task comments and known-issue text carry no footer: no closing "---" line
and no "Generated by" line.
docs/guide/the-board.md, "Test tasks and known issues". -->

### Which parts it touches, and what runs after the merge

<!-- Tick every part this pull request changes. Each line is one row of the table
in docs/guide/after-a-merge.md, "After a pull request is merged", which says what puts it
out and the few steps still done by hand. -->

- [ ] The launcher (`launcher\app`), the game plugins (`game\plugins`) or anything else in a pack
- [ ] The gamemode on the dev server
- [ ] The gamemode on the live server (`game\gamemode.js`) or the content plugin (`game\content\Thornswood-Content.esp`)
- [ ] The live server build, or the live settings
- [ ] The site's app or `site\public`
- [ ] The public pages (`site\data\site\*.md`)
- [ ] The bot's code or join card art (`bot`)
- [ ] The Discord pictures (`bot\server-*.png`, `bot\invite-splash-*.jpg`, `bot\thornswood-bot-1024.png`)
- [ ] The voice service (`voice\voice-server.js`, `voice\headlines.js`)
- [ ] Only scripts that change how a release is built
- [ ] Docs only

### Before asking for a read

- [ ] It says what the cause was. No band-aids: nothing that notices the damage and undoes it, no retry that hopes a race comes out right, no layer over an earlier band-aid (docs/guide/rules.md, "Fix the cause, no band-aids").
- [ ] If it edits Shell.cs, Checks.cs, Keep.cs, Hold.cs, Updater.cs or Publish-Update.ps1 in a way that blocks others' work, a line went in #dev-coordination about it first, as docs/guide/how-work-moves.md, "Signing, the build check, and the six shared files", says. No line anywhere for opening or merging the pull request itself.
- [ ] If it changes anything in the settled design (docs/guide/settled-design.md), the team agreed it in #staff-updates first.
- [ ] If it fixes something that used to work, it names the last build where it worked, the first where it did not and the change that broke it, and it carries a harness that fails on that first bad build (docs/guide/rules.md, "Fix the cause, no band-aids").
- [ ] Anything it found or left unfinished is on the board (GitHub Issues).
