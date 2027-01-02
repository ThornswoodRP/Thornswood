# The Thornswood Discord

How the Thornswood Discord is planned, how `Apply-Discord.ps1` applies a
change to the plan, why it is shaped that way, and the handful of things a bot
is not allowed to do for you.

## A change to the plan reaches Discord, and nothing else does

The Discord is set up. `Apply-Discord.ps1` applies what the repository
changed in the plan since its last run, and touches nothing else (#6961).
The box keeps a record of the plan it last applied
(`C:\Thornswood-Bot\data\discord-applied.json`). A run compares the plan
with that record and asks Discord only for what differs: one role's
overwrite on one channel, a topic, a post whose words changed, a new channel
put straight under the one the plan has above it. Whatever the plan did not
change stays as the live server has it, hand edits included, and the run
lists where the live server differs from the plan there, so a hand edit
worth keeping can be written into the plan. When the plan has not changed,
Discord is asked nothing. The record moves on only when the whole run went
through, so what Discord refused is asked for again next time.

```
pwsh scripts/vps/Box-Run.ps1 -Line 'Apply-Discord'
```

`-Check` says what it would change, and `-Audit` reads the live server
against the plan, with who changed channels, permissions and roles in
Discord's audit log over the last week. It also lists every forum post
with its pictures and link, and prints in full the posts of each forum the
plan marks `read=True` (#lawspeakers-saga), each message with its author and
when it was last edited, so the laws written there are read off the server
and nobody pastes them. `-Record` writes the plan as the
record and asks Discord nothing: once, when there is no record and `-Audit`
says the live server is the plan. It never writes over a record.

`-Pictures` puts up the server's icon, banner and invite background and the
bot's own picture from this folder, and does nothing else. It prints the
address of each picture that was up first. `scripts/dev/Build-Logo.py` makes
the four files.

Until 26 Nov 2026 every run made the live server the whole plan, because
nothing said what the last one had applied, so a run for one change undid
every hand edit: that morning's run put 48 channels and categories back in
order, took Member's own member-list group away and replaced the
`#general-chat` permissions set by hand. That build is still there as
`-Whole`, for a server made from nothing, and the gate never runs it.

## The shape of it

`docs/systems/discord.md` is the whole layout: every category, channel and
role in order, who sees, talks and posts in each, and what each was before.
It is made from the builder's plan (`python3.12 bot/Apply-Discord.py
--layout`) and `test-3317-layout.py` fails when the two differ, so read it
there rather than here. `Apply-Discord.ps1 -OnBox -Audit` says where the live
server differs from it. What follows is only what the bot itself depends on.

The sidebar reads in the order somebody meets it (#3317, Patrick, 22 Oct,
page card q-3317-discord-order, A): Start Here, Tickets, Information,
Roleplay Guide, Applications, Out of Character, In Character, a category per
faction, a category per hold, Playtesters, Staff, and the staff spaces.
Somebody who joins sees `#rules` and `#welcome-travelers`, talks in
neither, and sees nothing else (THE GATE in the builder; Patrick, 12 Nov
2026). Reacting with ✅ to the bot's message in `#rules`, the one that starts
**React here for the Member role**, gives Member (`bot_rules_gate.py`,
#5841), and the reaction is the record that they are 18 or over and accept
the rules. Member reads the rest of Start Here, Tickets, Information, the
Roleplay Guide and Applications, and applies there. Playtester, given when a
playtest application is approved, opens everything else that is not staff.

### Member, from the rules reaction

The bot posts its message in `#rules` and reacts to it itself, so there is
something to press. Adding the reaction gives Member and taking it off takes
Member off; each goes to the site's record of who accepted the rules against
the Discord id, with a line on the staff inbox's Done tab. A reaction added or taken off
while the bot was down reaches no event, so every start reads who has
reacted and sets Member to match: given to everybody who reacted, taken from
everybody else who holds it, apart from Playtesters and staff, whose own
roles open more. The message is apart from the rules' own words, so a
`-Posts` run that writes those again leaves it and its reactions alone.
`RULES_CHANNEL` and `MEMBER_ROLE` in `bot.env.json` name the channel and the
role when they are not `rules` and `Member`. The bot's role has to sit above
Member and hold Manage Roles; the log says so when it does not.

### Tickets and Applications

Choose any kind in the consolidated `#tickets` panel. The three remaining
application channels provide links to it (the historical fallback desks are
listed in `TICKET_DESKS` in `bot_core.py`).

| Channel | Category | What it opens |
|---|---|---|
| `#tickets` | Tickets | Private help, reporting and all applications |
| `#apply-to-playtest` | Applications | The playtest application |
| `#apply-for-a-seat` | Applications | Jarl and Faction Leader, listing only open seats |
| `#apply-for-staff` | Applications | Gamemaster, Loremaster, Moderator, Dev, Content Creator |

Each ticket opens a private thread off its channel that only the person and
the roles pulled into that kind can read. Faction Leader tickets go only to
the role IDs in `UPPER_STAFF_ROLES` (the council: Owner, Co-Owner and each
lead, whose IDs `-Audit` prints as the `-UpperStaffRoles` line); empty means
the ticket is refused. They were all in one dropdown in one channel, which
the builder retires with the old closed ticket log (the Retired section of
`docs/systems/discord.md`); `-Prune` leaves a channel while a thread in it is
still open, so no open ticket goes with it.

`#ticket-log`, in Staff, is every closed ticket with a link back to it, and
the whole of any ticket whose private thread would not open. It has to stay
the council's only, because a report about somebody lands there when its
thread fails. The bot checks the channel's permissions rather than its name,
and passes over a log anybody else can read.

Installing and connecting problems are a ticket, not a public forum. Half of
them involve somebody's machine, their paths, or their account, and none of
that belongs in a channel everybody reads. The old public bug forum and
log channel are gone; the builder still names both (`make=False`, see
`docs/systems/discord.md`) so that a prune never deletes a channel of either
name and no run makes them again.

### Out of Character

Members can post in `#roleplay-connections` to find people for scenes and
character ties. The Roleplay connections pings button in `#welcome` lets
people opt into meetup notifications from staff.

One general, `#general-chat`: a second one only ever splits the same
conversation in half. Its topic is written by the builder, from the plan.
`#welcome-travelers` is
where the join cards go, and the server's system channel points at it. The
card is a file, so the builder gives the bot Attach Files in that channel's
overwrite for the bot (#2341).

The General and AFK voice rooms are here, since the Voice category went
(Patrick, 22 Oct). Proximity voice is in the launcher, so these are for
before, after, and whoever is not in the world. AFK is the server's real AFK
channel, so Discord moves people into it after five minutes of silence.
The Support voice, where a ticket goes when typing is slower than talking, is
in the Support category, open to playtesters and staff; the support staff's
own room there is Support Staff.

`#game-rules` is in Roleplay Guide and carries the nine in-world rules, read
out of the "In the World" part of `site\data\site\rules.md`, the /rules page,
so the two cannot disagree.

### The holds

`#choose-your-hold` in In Character has the bot's hold buttons, where a
Member opens as many holds as they like and presses one again to close it
(#7053). Each hold then has a category of its own:
`#<hold>-announcements`, the hold's hall, `#<hold>-court`, `#<hold>-guard`
and a `<Hold> Court` voice room. A hold's Citizen role opens its category.

### The ping buttons

`#welcome` has the bot's two ping buttons (`bot_pings.py`, moved there from
under the holds on 12 Nov 2026), so every Member can press them. Updates
Pings is pinged when the bot posts a change to the live server in `#updates`,
and Announcements Pings when it warns of a live game server restart in
`#announcements`. Staff who took a role are pinged on the staff side as well:
Updates Pings for a dev release in `#staff-news`, Announcements Pings for a
dev server restart in `#staff-updates` (Patrick, 15 Nov 2026). Pressing one
again takes the role off. Patrick renamed the channels and the roles on 28 Nov
2026: `#updates` was called news and `#announcements` was called updates, and the bot
renamed News Pings and Updates Pings to match, so each kept its holders.

### The factions

Each of the sixteen factions in `factions.json` has a category of its own
(#3317, Patrick, 22 Oct; page card q-3317-faction-category, C):
`#<faction>-announcements` (its members read; the Leader and Officers post),
the faction's chat, `#<faction>-leadership` (the Leader and Officers) and a
voice room. The faction's member role opens its category.

People join and leave a faction in the game only (Patrick, 21 Dec 2026,
docs/systems/factions.md). The game tells the site who is in the faction's
book, and the site sets the member role, and `<short> Officer` for those whose
role in the book holds Discord Officer, with the bot's token (`changeFaction`
in `site/lib/members.js`). The seats channels the Leaders' buttons were in are
retired: the bot takes the buttons down when it starts (`bot_panels_down.py`)
and `-Prune` deletes the channels.

`/logo` sends the logo picture of somebody's business, faction or hold
(`bot_logos.py`, #9838), after they press Send a picture on its Overview page
in the game. The bot cuts it to 128 pixels square and posts it in
`#staff-updates` with Approve and Refuse, which only staff may press. The site
holds whose turn it is and the approved picture until the game takes it
(`site/lib/logos.js`). Anybody may run `/logo`; with no picture asked for, it
says where to press.

### Testing

The Playtesters category (Testing until #3317): `#test-tasks` (a forum),
`#known-issues`, `#test-findings` (a forum, renamed from the old test results
channel on 11 October) and the Playtester Voice room, with
`#playtester-announcements`, `#playtester-rules`, `#playtest-sessions` and
`#playtester-chat`. Playtesters and staff see it, and nobody else. The bot
finds the three testing channels by these names.

`#test-tasks` replaced an older test channel, deleted in the channel cleanup
and on the builder's retired list so a re-run does not bring it back. Until
11 October `#test-tasks` carried the Live smoke checklist
(dated sessions with Pass, Fail, Skip and Fail-known rows, `/live-smoke`).
Patrick's card of that day took all of it out.

**Test tasks.** One thread per test task, from a title and a body, tagged
Main or Dev. Main, the default, goes to `#test-tasks` for testers on main;
Dev goes to the staff-only `#dev-test-tasks` (below), for something someone
on dev has to measure. `#test-tasks` itself only ever holds Main (Patrick,
#2276). On 12 Oct Patrick gave hand posts the Dev choice back, now that Dev
has a forum of its own; #2413 had made them Main only.

    /test-task title body area race profession half character_class hold [tag]

Use Any for a character or location requirement that does not restrict the task.
The five area tags are Launcher, Installer, Discord, Website and In-Game.
Run `/test-queue` to combine area, race, profession, profession half, class
and hold filters. Choosing a specific value includes tasks open to Any.
Typing Any shows tasks that have no restriction for that field.
Only roles already allowed to post test tasks can run `/test-task`.

Somebody who may post in either forum can also start a post there with
Discord's own editor (#8829). `/test-queue` lists it once it has the forum's
server tag, one area tag and a right Test filters line. Until then the bot
keeps one note on the post that says what is missing, looks again every five
minutes, and changes the note when the post is right. It never changes the
post, its tags or its replies. Its notes are in `data\direct-tasks.json`.

    python bot.py --env-file C:\Thornswood-Bot\bot.env.json --post-task --title "..." --body-file task.txt [--tag Dev]

Who may post is `TEST_TASK_ROLES` in `bot.env.json`, by role id (preferred) or
name, Owner, Dev, Lead Gamemaster and Lead GM by default. A `bot.env.json`
that still carries `LIVE_SMOKE_ADMIN_ROLES` is read for it. A thread already
open under the same title is handed back rather than made twice.

**Known issues and test tasks, from the board** (Patrick, 11 Oct: "it is
supposed to be automatic as we add things and fix things"). Three forums are
kept from `ThornswoodRP/Thornswood`, every five minutes (`KNOWN_ISSUES_EVERY`,
never under a minute), with a token for that repository's issues: the one
the box admin service's App makes every half hour into
`C:\Thornswood-Admin\for-bot\github-token.json` (`GITHUB_TOKEN_FILE`), issues
write on Thornswood alone (#5184). The old `GITHUB_TOKEN` in `bot.env.json`
is no longer read (#6073): it expired. Reading them is all these forums need; the token
also needs issues write, for the comments the bot leaves on an issue and for
Report a problem below, which files new ones. No token, none is kept, said
once in the log.

- `#known-issues`, read only: one post per open issue labelled Dev Findings
  or Main Findings whose fix has not landed yet, tagged Dev or Main
  (Patrick, 22 Oct). Its fix has landed once the issue has a `Test task:`
  comment or is in Merged: done-on-merge.yml's comment on it, `Pull request #N
  merged (...)` written by the workflow, which comes with the card's Merged
  (since #5185 nobody moves a card by hand, and no `board:` label goes
  on). Then it is not a known issue and its post goes at once. A merged pull request alone does
  not take a post down (#3140): when any merged pull request that named the
  issue did, a measuring step on the scripts finding, partial fixes and a
  `Refs` written by mistake kept bugs people still meet off the list. Each
  post taken down says why in the log. Its title and body are the issue's
  last comment that starts `Known issue:`: a summary of a few words, whole
  and at most 45 characters, then in plain words what happens, where, how
  to avoid it, and what is being done about it. With no such comment there
  is no post: the bot never writes a post's words itself, and the issue
  gets one comment saying what to write (Patrick, 12 Nov, after posts went
  up as the issue title cut mid-sentence over "Known on Main. The team is
  working on it"). No issue number and no link, because testers have no
  GitHub. On the next pass after the issue is no longer an open finding,
  a close as completed (shipped, with or without a Dev receipt) deletes
  the post, an archived one too; any other close (not planned, a
  duplicate), its label taken off, a move to another repository or a
  deletion archives it with its replies (#8242), and the issue reopened or
  labelled again brings the same post back. The log says which, `known
  issues: deleted the post for #N:` or `archived the post for #N:`.
  Its tag says where it was found and stays Dev or Main as before.
- `#test-tasks`: one post for each issue closed as fixed from the day this
  began, always tagged Main. Its title and body are the issue's last
  `Test task:` comment that is not `Server: Dev`, written when a main
  release carries the fix (a newer Dev one beside it does not hide it):

      Test task: <what to try, at most 45 characters>
      <numbered steps in the game, then what should happen>

  A closed issue also gets a post when its latest `Test task:` comment was
  written after that day, however long ago it closed. A fixed issue with no
  such comment gets no post, finding or not: until 12 Nov a fixed finding
  got its title cut to 45 characters over "Check it on main", which told a
  tester nothing. Nothing in a post is cut or filled in: `Test task:` with
  nothing after the colon, a known issue with nothing under its title, and
  a `#test-tasks` or `#known-issues` post over 2000 characters are refused
  like any other rule, and the issue is told why. A reopened issue loses its test task and comes
  back to `#known-issues` if it is still a finding. The bot archives its
  tracked post, preserving replies, when the issue closes as not planned,
  a duplicate or another explicit non-completed reason. If the issue is
  later marked completed, the bot can restore the same unchanged test task
  it archived. Revised instructions pass the same Main task checks, then get
  a new active post. Older instructions and replies stay archived. A revised
  post carries an issue number and a unique receipt. If Discord does not
  confirm creation, the bot keeps checking for that receipt before recording
  the post. It does not send another copy while the outcome is uncertain.
  Staff close a test task in Discord once it is confirmed.
  A tester's mark on a post's first message is written on its issue
  (#8126, `bot_marks.py`): a white check mark from a playtester or staff
  member writes `Checked: passed`, which takes the post down, and a red
  cross files the finding and writes `Checked: failed` naming it, both with
  who, when and the post's replies. The same holds in `#dev-test-tasks`.
  The bot reads every page. If the replies run over 6,000 characters, both
  copies show the newest replies in order and count the earlier ones left
  in the Discord post. Empty replies have their own count (#11018).
  Each mark is written once (`test-marks.json` in the data folder), and
  each time the bot connects it writes the marks made while it was away.
- `#dev-test-tasks`, in Staff and seen only by staff (Patrick, 12 Oct): one
  post per issue from its last `Test task:` comment that has `Server: Dev`
  straight under its first line, tagged Dev. That is a check only a dev can do: it
  needs staff or dev commands, the dev server, logs, the box, or a setup
  testers cannot make (Patrick, 22 Oct). The post is made as soon as the
  comment is there, open issue or closed, and it stays when the issue
  closes, because a dev check can still be wanted while the fix is on main.
  A newer Main `Test task:` comment beside it, such as the one written
  when a main release closes the issue, leaves it up. It goes when the comment is
  taken back; staff close it once it is done. An issue can have both: its
  Dev post here and its Main one in `#test-tasks` once it closes. The post is deleted when it goes, so what was measured belongs
  on the issue.

  A dev post is written for developers, who have GitHub (Patrick, 12 Oct):
  it links the issue and says its state and labels, links every pull request
  of this repository that mentions the issue and is merged or still open,
  and every commit of this repository that names it (both read from the
  issue's timeline, which the same issues token reads; a commit there can be
  a branch commit as well as a merge), names the build it needs from a
  `Build:` line in the comment or the issue (a dev release id or a gamemode
  commit), links the comment, and then gives the whole test task. That
  comment may be written in developer terms, with file names, log lines,
  commands and what each should print. Nothing is cut: Discord takes 2000
  characters in a message, so the rest goes in follow-up messages in the
  post, in order, kept in step when the comment changes (their ids are in
  the record's `more`). The links are as of the last change to the issue.
  `#test-tasks` posts stay exactly as they were: the test task alone, plain
  words, no numbers, links or code, because testers are not developers. A Dev test task posted by hand (`/test-task` with the tag Dev) also
  lands here; it belongs to no issue, so the bot leaves it for staff to close.

**One post per issue, never two** (Patrick, 22 Oct, after duplicates in all
three forums). Before it makes a post, the bot looks for a post of its own
with that title among the open and the closed ones, and takes that one up:
until 22 Oct only open posts were looked at, so a post staff closed, or one
Discord closed after quiet days, was made again whenever its record was lost.
A test task taken back (its comment edited so the first line no longer
starts `Test task:`) takes its post down. The Claude Code line GitHub puts
under a comment a Claude writes never shows in a post. To find and remove
duplicates already there, with the bot running or stopped:

    python bot.py --env-file C:\Thornswood-Bot\bot.env.json --forum-check           (says what it would delete)
    python bot.py --env-file C:\Thornswood-Bot\bot.env.json --forum-check --apply   (deletes them)

Of two posts with one title it keeps the one an issue owns (or the oldest)
and deletes the rest; two issues owning one title are said and left, to be
fixed on the issues.

**When an issue is closed** (Patrick, 11 Oct): dev is where the team checks
that nothing breaks the game, and main is where testers test, since we are in
alpha. So a fix people would notice is closed, with its `Test task:` comment,
when it reaches main, not when its pull request merges or when it reaches
dev. The bot posts a test task the moment the issue closes, so closing it
earlier sends testers to look for a fix main does not have. That is why every
test task in `#test-tasks` is tagged Main. Write `Server: Main` (or no
`Server:` line) under `Test task:` for testers on main, and `Server: Dev`
only for a check only a dev can do, which sends it to `#dev-test-tasks` for
staff. If a playtester could do it with the normal game once it is on
main, it is Main, even when a dev command would make it quicker (#613's
forge re-cost, Patrick, 22 Oct). An issue has one dev post, so a newer
`Server: Dev` comment replaces the one before it. The line never shows in the post. `Server: Dev`
counts only on a comment written from the day `#dev-test-tasks` began (the
bot's first pass that finds it, `dev_since` in `data\known-issues.json`), so
the comments written before that, which all carried a `Server:` line, stay in
`#test-tasks`. Under `Known issue:` the line still sets the tag.

A rewritten `Known issue:` or `Test task:` comment edits its post (title,
body and tag) on the next pass. Comments are read only for an issue GitHub
says changed since the last pass, or whose record was made with an older
form of the post: each record in `data\known-issues.json` holds the form it
was written with (`TASK_FORM` and `KNOWN_FORM` in `bot_github.py`). When the way a
post is written changes, that number goes up by one, and on the first pass
after the bot is updated every older post is written again, once. Form 2
(11 Oct) is test tasks tagged Main and both plain lines saying main. A test
task posted by hand with
`--post-task` can be given to its issue so it is kept up to date too, with
the bot stopped (the running bot holds the file in memory):

    python bot.py --adopt-task --issue N --thread <post id>

Which post is which issue is kept in `data\known-issues.json`, written
straight after each post, and a post is matched back by its title among the
bot's own, so neither a restart nor a crash between a post and its save posts
twice.

If the GitHub token is unavailable or that saved index cannot be read, the
existing watcher pauses and checks again at its usual interval. It logs the
blocking reason and attempts one staff warning per episode. Repairing the
prerequisite resumes forum and public-list updates without restarting the
bot. Broken JSON and nonobject indexes are never treated as empty, and a
readability probe never replaces unsaved live metadata. The local recovery
checks are in `bot\tests\test-5514-forum-prerequisite-recovery.py`.

**Report a problem** (Patrick, 21 Oct, #3155). Testers file a problem on the
board themselves, from two places, and each one becomes an issue in
`ThornswoodRP/Thornswood` labelled `Tester report` and `area: triage`
(`PROBLEM_LABELS`), never Main or Dev Findings, so it does not go public in
`#known-issues` until somebody on the team looks at it and labels it.

- In the game: Report a problem at the end of Getting help on the help panel
  (F7), a box and Send. The gamemode sends it to the site's
  `/api/report/game` as kind `problem`, with the character, the cell and the
  position; the site adds the Discord account and the launcher session open
  on that server, and writes it to `data\for-bot\inbox.json` like a
  `/report`. `watch_problems` reads that inbox every `REPORTS_EVERY` seconds,
  files each problem once, oldest first, and says it in the staff channel
  with its number. Which rows are filed is kept in
  `data\problems-filed.json`, written after each one, so a stop part way never
  files one twice; a record that will not read files nothing until it does.
  A GitHub refusal stops that look and is said once in the log.
- In Discord: the Report a problem post the bot makes and pins in
  `#test-findings` (`PROBLEM_CHANNEL`), with a button that opens a form:
  what went wrong, what they were doing and where, and which server. Only
  playtesters (`TESTER_ROLES`, Playtester by default) and staff may use it,
  five an hour each. The bot files the issue at once and answers only them.
  The pin needs Manage Threads, which the bot has through Administrator.
  If the forum requires a tag, the panel uses its first available tag. A
  required-tag forum with no available tag gets a repair message in the log
  and no post. `bot\tests\test-5241-problem-panel-tag.py` checks creation,
  restart reuse, Discord refusals and the library's tag-ID serialization.
- `#test-findings`' tags: the plan gives it the five area tags (Launcher,
  Installer, Discord, Website, In-Game), open to everyone (#9530). A run of
  Apply-Discord adds one that is missing and opens one marked for moderators
  only, since a forum that requires a tag takes no post from a tester who
  can pick none. Every other tag, its id and the forum's require setting
  stay as set in Discord; `-Check` says what a run would change.
  `bot\tests\test-9530-findings-tags.py` checks it.

The logs are never copied into the issue. They reach the site from the
launcher when the game closes, as they always have, and the issue links the
hub's Sessions page at that session (`/sessions?find=<session>`). The
repository is public, so nothing that says who sent a report or where they
stood goes in the issue: no Discord id, not even in a link (#7820), and no
name, profile, cell or position (#5505). A problem from the game names its
row in the site's inbox by id (`report i...`), which the Inbox on the hub
shows beside the character and place, and which goes at 365 days with the
other reports. A problem from Discord has no row there; the bot's post for
it in the staff channel names the sender beside the issue's number. Either
way that post links the account's sessions by Discord id, which is where a
report from Discord, or one with no open session, sends staff. What the
tester typed goes into the
issue inside a `<pre>` block, so nothing in it can mention anybody or turn
into markup. `bot\tests\test-3155-problems.py` holds the bot's half and
`tests\test-3155-report-problem.js` the game's and the site's, and
`bot\tests\test-5505-report-issue-private.py` that nothing of who or where
reaches the issue.

**The hub's inbox follows the ticket or the issue** (Patrick, 23 Dec,
#10140). A ticket's row holds its thread and a problem's row its issue.
`watch_inbox` (`bot_inbox.py`) looks at the threads every minute and at the
issues every `KNOWN_ISSUES_EVERY` seconds, and tells the site which opened or
closed, so closing either marks its row done and opening it again puts the
row back. A ticket Discord put away by itself after a quiet week was not
closed by anybody, so its row stays new.
`bot\tests\test-10140-inbox-done.py` holds the bot's half and
`site\tests\test-10140-inbox-done.js` the site's.

**Suggestions and test findings** (#8125, #11278). `watch_posts`
(`bot_posts.py`) reads the three forums every
`KNOWN_ISSUES_EVERY` seconds and files each new post once, oldest first, as
an issue labelled `Suggestion` (#suggestions, `SUGGESTIONS_CHANNEL`) or
`Tester report` (#test-findings and #dev-test-findings), with `triage` and the `area:` label each of
the post's forum tags names by its name (a tag called Launcher gives
`area: Launcher`). A post whose tags name no area gets one from its title,
by `area-label.yml`. For the two public forums the issue holds the post's words in a `<pre>` block, with
Discord ids and email addresses left out, the forum and the post's title as
the way back, and never who wrote it: a link to the post would be a run of
Discord ids on a public board. The bot's own posts are not filed, and one
person's posts are filed five an hour; more wait on the forum for the next
hour.

The private `#dev-test-findings` forum (`DEV_FINDINGS_CHANNEL`) also gets
`Dev Findings`. Public issues use a fixed topic and a short receipt. Search
the Dev forum for the issue number in the bot's answer to find the original.
Titles, posts, replies, files and private links stay off GitHub. On edits and
replies the bot points staff back to Discord. If every issue has closed,
the next update gets a new issue with the same privacy rules. The two
reports filed by hand before this change match by receipt even if renamed.

The post is answered with its issue at once, and again whenever the issue's
outcome changes: closed as done,
closed without the change, closed as a duplicate, or opened again. Once every
issue a post is on is closed and the post has been told, the post is
archived, so the forum's open list is what is still being worked on (Patrick,
6 Dec 2026); an answer after that, for an issue opened again, brings it back
up. `KEPT_UP` names the posts that stay up even when done: Kaltec's findings
in #test-findings, at Patrick's word. The board
is read as one list of the issues changed since the last pass.
`data\forum-posts.json` is the record, written after every step. A post is
marked as being filed before GitHub is asked, and the mark goes into the
issue as an HTML comment, so a stop between GitHub making the issue and the
record holding its number finds that issue by its mark rather than filing a
second. A refusal from GitHub or Discord is said once in the staff channel
and the post waits, filed or answered as soon as it is taken. Discord giving
a post's words as empty means the bot's Message Content Intent is off, and is
said once the same way. The posts the team had filed by hand before this are
in `ON_THE_BOARD`, by forum and title, with their issues, and are answered
like the rest. `bot\tests\test-8125-forum-posts.py` holds all of it,
restarts included.

**The one-time setup.** Moving a server from the old shape is the only channel
change the bot makes, Patrick's explicit exception for these three changes. It
runs only when asked, never on a start:

    python bot.py --env-file C:\Thornswood-Bot\bot.env.json --setup-channels           (preview, changes nothing)
    python bot.py --env-file C:\Thornswood-Bot\bot.env.json --setup-channels --apply   (does it, once)

It turns `#test-tasks` into a forum with the Dev and Main tags. Discord cannot
convert a text channel to a forum, so when it refuses, a new forum is made in
the same category and position with the old channel's permission overwrites,
and the old channel is renamed with `-archive` on the end, with sending
switched off for everyone but the bot. Nothing is deleted. It renames the old
test results channel to `#test-findings`, and makes the `#known-issues` forum
beside it, seen by the same people and read only for all but the bot. A server
set up before `#known-issues` was a forum gets that one step on its next
apply: the old text channel is deleted when it holds only the bot's own posts
(otherwise renamed with `-archive` on the end and locked), and the forum takes
the name. A finished apply is written to `data\channel-setup.json` and a
second run does nothing; an apply that stopped part way does only what is left.

The third step (Patrick, 12 Oct) makes the `#dev-test-tasks` forum, tagged
Dev, in the category whose id is `DEV_TASKS_CATEGORY` (the Staff category,
1549254990110134374, by default; the builder has since moved it into the
Dev space by its `was` line, and the bot finds it by id, so the move keeps
it), with that category's permission overwrites
copied, so the same staff see it, and the bot's own overwrite from
`#test-tasks` with the forum rights on (see it, post, reply, delete its posts,
read them back). A server set up before gets this step alone on its next
apply. Its id goes into `data\channel-setup.json` as `dev_tasks_id`, and the
bot finds the forum by that id from then on, never by its name: a rename
keeps it, and no second one is made. A forum of that name already in the
category is taken as it is, with the Dev tag and the bot's rights added. If
the recorded forum is deleted, the bot says so in its log once and posts no
dev test tasks until the next apply makes it again. `Apply-Discord.py` names
it in the Dev space with `make=False` and in its never-delete list, so
`-Prune` leaves it. `test-testing-channels.py` holds all of this.

### The site's known issues

The site's Known Issues page (`/known`) is written from the issue board, so it
cannot go stale (Patrick, #3140). The bot writes it into
`data\from-bot\lists.json` under the site's folder (`PUBLIC_LISTS_FILE`),
which the site makes and reads, after every pass over the board (every five
minutes, `KNOWN_ISSUES_EVERY`), the whole file at once.

- The known list is the `#known-issues` posts above, word for word, with where
  each was found. Nothing is typed into the site for it.
- An em dash, or the word for the people who play that docs/guide/rules.md
  bans in its Words section, keeps a known issue off, since the site shows it
  to anybody. The issue gets one comment naming the rule, the same as a test
  task; fixing the comment puts it up at the next pass.
- What GitHub hides in a comment, a note between `<!--` and `-->` that a
  program left there, is never part of the words.
- A list the bot could not read on a pass is left out of the file rather than
  written empty, and the site says the list could not be read rather than
  showing nothing. The bot writes the folder with Modify rights that
  `Bot-Service.ps1` gives it, and `Install-Bot.ps1` stops if the site has not
  made the folder yet.

### Staff

**Report and action copies.** The report and moderation watchers keep their
confirmed message IDs in `data\report-posts.json` and
`data\moderation-posts.json`, and keeps shrine prayer receipts in
`data\prayer-posts.json`. Unacknowledged input from while the bot was down
is delivered on the next pass. A burst can share one summary message; its
copy stays until the last retained source item expires.

Copies made before #6803 had no saved message ID. Once per source, the first
time a watcher reads that source whole, it reads the staff channel for its
own posts before 25 Nov 2026 at 09:53:11 UTC, when #6803 merged. A post
must have the source's heading and no receipt or copy reference (#4308).
Unreadable or ambiguous posts are left alone and the scan stays incomplete.
A copy of a row still held is written into the index as
`old:<source>:<message id>` and goes when that row goes; one whose row is
gone is deleted then. Every other post is left alone and counted in
`bot.log`. `data\report-copies-looked.json` and
`data\moderation-copies-looked.json` mark the look done, and only when
nothing failed; otherwise it runs again at the next start.

Before sending, each watcher saves a pending attempt with an opaque copy
reference. That reference is the small footer on the staff message, without
account or report IDs. A failed receipt save or an uncertain network answer
is recovered by finding that exact bot-owned reference in its original
channel. Empty, inaccessible or incomplete history never permits a blind
resend. An unresolved attempt holds newer copies from that source and names
the reference in the log for review. A final Discord refusal can follow a
retry of an accepted send, so it leaves the attempt pending. Missing channel
access detected before a send leaves the copy eligible for a later pass.
Unreadable indexes expose counts only, and unreadable or incomplete source
files cannot remove saved private copies. The local regression is
`bot\tests\test-4247-staff-copy-receipts.py`.

Failed-session alerts use that same delivery protocol in their existing
`data\trouble-posts.json` store (#4943). A missing channel or permission found
before sending can recover on a later pass. A source admission marker in the
same store keeps newly observed alerts eligible across a restart without
replaying historical startup rows; it is not proof of delivery. Uncertain sends remain pending
for exact-reference reconciliation or manual review; they do not count as
delivered and are not blindly resent. Existing startup backlog suppression,
legacy confirmed receipts and cleanup when the source session expires stay
in place. Malformed source data cannot prove expiry. The local watcher
regression is `bot\tests\test-4943-trouble-receipts.py`.

`#staff-news` (the staff news channel until #3317, then staff-announcements
until 15 Nov 2026; dev releases are posted here, the staff side of
`#updates`), `#council-decisions`, `#staff-updates` (dev server restarts, the
staff side of `#announcements`, and the watchdog), `#staff-general`,
`#council`, `#ticket-log` and a Staff Room. Invisible to everybody else, and
`#council` and `#ticket-log` are the council's only. `#dev-test-tasks` (a
forum the bot keeps, see Testing above) and `#dev-test-findings` are in the
Dev space, one of the six staff spaces (Dev, Gamemasters, Lore, Moderation,
Support, Content), each its category's ranks and the council's.

A staff notice can be filed as an issue labelled `notice: staff`, its body
the notice: the bot says it in `#staff-updates` within a minute, comments and
closes the issue, and the label `notice: take back` takes it out again
(#5187). That is how `scripts\ops\Say-Staff.ps1` posts from a machine with
no ssh to the box. The issue is public, so a notice that must stay with
staff goes over ssh.

A notice for everybody is the same, labelled `notice: updates` or
`notice: announcements` (#7523): the bot posts it in that channel with no
sender in front and no pings, adds `notice: pin` to pin its first message,
and `notice: take back` deletes what it became. A line holding only
`<!-- next message -->` starts another message, each under 2,000
characters, and a message may start with one site picture,
`[its description](https://thornswood.net/news-<name>.png)` as
docs/NEWS-PICTURES.md names them: the bot sends it as a file carrying that
description, which screen readers read out, and waits until the site serves
it. This is how the team posts a changelog, a flyer with its text or a
pinned guide without pasting it by hand. Labelled `notice: discord`
instead, the body's first line is `Where:` and the link of a channel or forum
post of the server (right click, Copy Link), and the notice goes there: a
flyer's text goes in the post the flyer is in. Labelled `notice: event`,
the body's first four lines are `Name:`, `Starts:` and `Ends:` (times with
their offset, like `2026-11-29T14:00-07:00`) and `Where:`, and the rest is
what the event says: the bot makes it a Discord Event, which shows at the top
of the server with a countdown.

Three staff channels of before (dev notes, deploys and reports) are gone, and
like the old bug forum the builder keeps their names so that a prune cannot
take a channel of that name and no run makes them again.

## Roles

Top of the list downwards, as `docs/systems/discord.md` has them with their
colours and every permission. They are Thornswood's own names rather than
job titles, because "Moderator" sitting beside "Jarl of Whiterun" reads like
two different servers stitched together.

| Role | What it means |
|---|---|
| Owner | Runs the place, and makes the final call with Co-Owner. Administrator |
| Co-Owner | Makes the final call with Owner. Administrator |
| Lead Dev | Leads the developers; on the council |
| Lead Gamemaster | Leads the gamemasters; on the council |
| Lead Loremaster | Leads the loremasters; on the council |
| Lead Moderator | Leads the moderators; on the council |
| Lead Content Creator | Leads Thornswood's own content; on the council |
| Lead Support | Leads support; on the council |
| Dev | Builds the game, the launcher, the site and the bot |
| Gamemaster | Runs scenes and events in the world |
| Loremaster | Makes and watches the lore |
| Trial Gamemaster | A gamemaster on trial; where every accepted GM starts |
| Moderator | Moderates the Discord only |
| Content Creator | Thornswood's own social media and content |
| Support | Answers help tickets and playtest applications, and gives Playtester |
| Clanker | Every bot in the server, shown in a group of its own under staff. A build gives it to each bot, those added later too |
| Jarl of *hold*, Councilor of Raven Rock | Holds that hold. Ten of them, one each: the nine holds and Raven Rock, which a councilor leads |
| *Faction* Leader | Leads that faction, one for each of the sixteen |
| Server Booster | Boosted the server. Discord's own role, never made here |
| Patreon | Patreon gives and takes it, never made here |
| Playtester | Plays the main build. Opens the Discord past Information |
| Thalmor Boot-Licker, Talos Worshiper, Milk Drinker | The three Patreon tiers |
| Citizen of *hold* | Opens that hold's channels. Picked in `#choose-your-hold`, as many as somebody wants (#7053); not where a character lives in the game |
| *Hold* Court, Steward of *hold*, Guard of *hold* | The offices that hold's Jarl, or staff, give in the game (#2551): an officer at its drop box; its Steward; its Guards. Three for each of the nine holds and Raven Rock, never hoisted, so they never show as a group of their own. In the game one character of the account holds each |
| *Faction*, *Faction* Officer | A faction's members and its Officers, as its book in the game has them |
| Business Owner | Owns a business book in the game. Support gives it |
| Member | Reacted to the rules in `#rules`, which the bot gives it for. Reads Start Here, Tickets, Information, the Roleplay Guide and Applications |
| Banned | What the site keys a ban off. No permissions, not hoisted |
| Updates Pings, Announcements Pings | Made by the bot, never here, and handed out by its buttons in `#welcome`. They are in the builder's list for their place in the order and nothing else |

The council is Owner, Co-Owner and the six leads. It talks and posts in
every read only channel and sees every staff space. "Everybody on staff" in
the plan is the council and every rank under a lead: they see the Staff
category, and each rank sees its own space. Every hold's channels open to the
council, Dev, Gamemaster, Trial Gamemaster, Loremaster and Moderator as well
as the hold's own roles, and every faction's to the council, Gamemaster,
Trial Gamemaster and Loremaster.

To the bot, staff is the `STAFF_ROLES` roles in `bot.env.json` (Owner,
Co-Owner, Lead Dev, Lead Gamemaster, Lead Loremaster, Lead Moderator, Lead
Content Creator, Lead Support, Gamemaster, Dev, Loremaster and Moderator by
default), as set in `bot_core.py`, matched by id or name, and nothing else. Closing a ticket, with
`/close` or the Close ticket button, and skipping the one open ticket rule
and the cooldown take one of them. Trial Gamemaster, Support and Content
Creator are not in it. Faction Leader tickets are pulled to the role IDs in
`UPPER_STAFF_ROLES` only (Install-Bot `-UpperStaffRoles`: the council's IDs,
which `-Audit` prints as that line). Names are ignored. Empty or unset
refuses the ticket. `/close` on a Faction Leader thread also lets through a
member holding one of those IDs; `is_staff` is unchanged, so they still wait
out the ticket limits. The Manage Threads that the council, Gamemaster, Trial
Gamemaster, Moderator and Support carry used to count as staff there, and it
no longer does (#1342). `test-staff-gate.py` runs every staff and admin
command and button as somebody who is not staff for it, and fails on any new
one whose gate is not written down in it.

Both close a ticket and nothing else: a thread off a `TICKET_CHANNEL`
channel, where the panel opens them. In any other thread, a `#test-tasks`
post or a `#tales` post, they answer that they only work inside a ticket
and archive and write down nothing (#1776, `test-1776-close-tickets-only.py`).

A closed ticket is kept for 365 days and then the bot deletes the thread
(#2353, `TICKET_KEEP_DAYS`, `tests/test-2353-ticket-keeping.py`). When it
closed is Discord's own archive time, so opening a ticket again and closing it
starts the year over, and a ticket nobody closed ages from when Discord
archived it after a week with nothing said. Every hour the bot asks Discord
for the closed private threads in each `TICKET_CHANNEL` channel and deletes
those it opened that closed more than a year ago, one `closed tickets:` line
in bot.log each. Threads a Gamemaster opened there by hand are never touched.
The bot's own messages in the `TICKET_LOG` channels (`#ticket-log`, and an old
log left under the name it had before #3317) go the same way, 365 days after each was posted (#3634): a whole
ticket that went there because its thread would not open, and the Closed line
written at each close, which names the thread and so the person who opened
it. The Closed line goes a year after that close, with the thread it points
at. One `ticket log:` line in bot.log says how many went from each channel.

Staff roles are job titles on purpose. Thane, Steward, Warden and Housecarl are
all things somebody should be able to play, and a moderator wearing one makes
every in-world use of the word ambiguous.

The hold roles grant nothing in Discord. Somebody playing a Jarl still needs
Member to get through the door, which means a Jarl can be banned like anyone
else without unpicking their title first. In the game they are the offices
(#2551): the site reads them with the other roles, and the game reads the
Jarl, the Court, the Steward and the Guards of each hold from them and
nothing else. The builder never deletes any of them (KEEP). The running bot
makes any Jarl or office role that is missing when it starts
(`ensure_office_roles`), so they exist without a build, which would ask for
the token at a prompt. It keeps each one's id in `data\office-roles.json`, so
one that somebody renamed in Discord is not taken for missing: no second one
is made, and the staff channel is told once which name the game reads. A new
name goes in the plan, with the old one in `ROLE_WAS`: a build renames the
role, and takes off an empty one left under the old name. In the game the office is held by one character of the
account: the one named there, or the one its holder chooses on the Office page
of the Esc menu.

The offices are given and taken in the game only (Patrick, 21 Dec 2026): a
Jarl names their own hold's on the court's pages in the Esc menu, and staff any
hold's on Courts. The site sets the role with the bot's token and the
reason in Discord's audit log. If two accounts hold the same hold's Jarl role,
neither names anybody until staff take it from all but one. Each change comes
to the staff channel, with who changed what, through the site's
`moderation.log`, and so do two accounts holding one Jarl role and the end of
that (`office_text`).
Staff ending a claim or setting or taking off the rent at a building's door
(#2551) comes from the game's own `moderation.log` as `evict`, `rent` and
`norent`, said like the other staff actions with the building and its hold.
`test-2551-hold-offices.py` holds the roles and the staff channel's lines, and
`test-role-panels-down.py` the old buttons coming down.

Twenty hold roles, a seat and a Citizen role for each of the nine holds and
Raven Rock, sounds like a lot for a small server. Discord only shows a
hoisted group in the member list when somebody in it is online, so the empty
ones stay invisible until they are not.

Owner and Co-Owner are administrators. The six leads hold the council set:
they time out, kick, ban, delete, manage threads, events and nicknames, read
the audit log, and give their own category's roles (Manage Roles).
Moderator can time out, kick, ban and delete. Gamemaster and Trial
Gamemaster can time out, delete and manage threads but not ban. Support
holds Manage Roles, to give Playtester, and Manage Threads. The rest hold
nothing of their own; `docs/systems/discord.md` lists each set in full.

Give the people testing with you **Playtester**. That role is access.play,
and it is what opens the game. **Member** comes before it: the bot gives it
when somebody reacts to the rules in `#rules`, so nobody gives it by hand.
Then the person picks a hold.

## The three things the bot cannot do

1. **Turn on Community.** Server Settings, Enable Community. Without it there
   are no forum channels, no announcement channel and no rules screen. Run
   `Apply-Discord.ps1 -Whole` again afterwards and the text channels standing in for
   forums are replaced with real ones. That takes `-Prune`, and only an empty
   one is replaced: the forum is made first and the text channel deleted
   after, so a forum Discord refuses leaves the channel. One with a message
   or an open thread in it stays, named with why (#4492).

2. **Point the rules screen at the rules.** Community, then Safety Setup. That
   is what makes people accept the rules before they can type.

3. **Hand Member out on join.** It cannot, and it does not need to. Discord
   has no default-role setting; the bot gives Member when somebody reacts
   to the rules in `#rules`. Playtester (access.play) is what opens the
   game.

## Changing the words later

`content.py` holds every read only post. Edit it and its change line, and
the next `Apply-Discord` run writes that post and its Changelog thread, and
no other post (#6961). Each post is edited where it stands,
and a post whose words have not changed is left alone, so a run shows new
messages nowhere and moves nothing (26 Nov 2026: until then every run
deleted all 15 posts and sent them again, and each went under what the bot
keeps in its channel). Only a post that needs more messages than it has
sends any. What the bot keeps in a doc channel goes under the words: the
"started a thread" line of its Changelog thread is taken away, since the
post's last line links the thread, and the ping buttons in `#welcome` are
sent again under the words. The Member reaction message in `#rules` is
the bot's own: when the rules' words are newer than it, the bot's next
start sends it again under them and carries everybody who reacted to the
old one in `rules-carried.json`, so nobody loses Member (Patrick's B on
q-6891-rules-reaction-move). The run and the audit say where it sits until
then.
From a session with no box key, a cloud thread included, the deploy gate runs
it on the box (#6874):

```
pwsh scripts/vps/Box-Run.ps1 -Line 'Apply-Discord'
```

It runs with `-OnBox`, where the record is, and asks for nothing: it runs on the VPS with the token the running bot
already holds in `C:\Thornswood-Bot\bot.env.json`, so anybody with the VPS key
can run it and the token never leaves the box (#2519, #2341). The running bot
has the smaller permission set, so a change that needs Administrator is named
under "did not manage" until the bot's role has it again.

## Reading what the live server really allows

The plan only says what a channel the build makes gets, and much of the live
server was gated by hand. `Apply-Discord.ps1 -OnBox -Audit` reads the live
server and changes nothing (#3317). It says the bot's own permissions against
the running set, each role's permissions against the plan, who holds each
staff rank, anybody holding two ranks of one staff category, every planned
category and channel whose overwrites differ from what its mode gives, and the
channels the plan does not name. Each difference starts `DIFFERS`, and the
last line counts them. Run it before and after any change to roles or access.

## How the bot's code is laid out

`bot.py` is the start: what the bot does, the settings it reads, and the few
lines that run it. The bot itself is in the modules `bot.py` imports, one area
each, all beside it in `bot\` (#5357): `bot_base.py` (where its files are and
the roots it trusts, loaded first), `bot_core.py` (its settings, its client,
the log and what every part uses), then joins, holds, the staff channel,
reports, tickets, the Member reaction in `#rules`, hold offices, factions, the testing channels, the GitHub
reads, the forums' post text, rules and passes, the site's lists, staff
notices, release news, the watchdog, Report a problem, the posts in
#suggestions and #test-findings, staff in the world,
the heartbeat, the uptime ping, `on_ready`, the by-hand jobs and deletion
requests. Each module imports what it uses from the ones before it, by name,
so the build check's name check (ruff, `F821`) still reads every name the bot
uses. `bot.py`'s import lines are the one list of them: `Install-Bot.ps1` and
`App-Part.ps1` send what it imports (`scripts\deploy\Bot-Code.ps1`), and
nothing else.

The harnesses see the bot as one set of names, as it was when it was one
file: `bot\harness_bot.py`'s `whole()` reads a name from the module that has
it, and a name a harness stands in for (`log`, `client`, a record's path) is
put in every module that uses it. Harnesses that read the code itself read
all of it, `harness_bot.source()`, `tests\bot-files.js` or `tests\BotFiles.ps1`.
`whole()` also gives a harness that names no `THORNSWOOD_BOT_DATA` a data
folder of its own under the temp folder before the bot loads, so no harness
writes `roots.pem` into the checkout's `bot\` folder (#7924). Outside `bot\`,
nothing imports the bot but through `whole()`
(`bot\tests\test-7924-bot-data-own.py` holds that).

## Running the bot's tests

The bot and its tests support Python 3.11 and 3.12. Use 3.12 to match the
live bot and cloud test setup. On 3.13 and newer, `discord.py` needs
`audioop-lts`, which is not in the hash-locked requirements.
On a Windows PC with more than one Python installed, plain `python` is
whichever comes first on PATH (on One that is 3.9), so run them with the
launcher:

    py -3.12 bot\tests\test-testing-channels.py

With the libraries from `bot\requirements.txt`. On an older Python, bot.py
and every test stop at once and say so, rather than failing somewhere deep in
a test (#2276). The check is `_pyguard.py`, imported first by bot.py and by
every `test-*.py`, and Install-Bot.ps1 sends it with bot.py.
`test-python-version.py` holds that.

## Putting a bot change on the VPS

A merged change to the bot's files goes on by itself (#5187): the merge's
Release carries `discord.zip`, its Deployment to **Discord bot** is applied
by the box's deploy agent the way `-CodeOnly` below does it, libraries
included when `requirements.txt` changed, and the old files go back when the
bot does not say it is watching its server. `docs/DEPLOY-AGENT.md` has how.
What follows is the hand way, for a box without the agent or a change that is
not merged.

From a checkout of main that has just been pulled, never from a copy of the
repository that was downloaded earlier:

    git checkout main
    git pull
    .\scripts\deploy\Install-Bot.ps1 -CodeOnly

The pull comes first because a deploy sends what the commit holds. A stale
folder sends the bot as it was before the change and says nothing about it,
and the same folder builds the Discord as it was before the change if
`Apply-Discord.ps1` is run from it. That is how a live smoke went out of a
folder in Downloads that had not been pulled for days.

`-CodeOnly` stages the code beside the running bot and checks it there, then
stops the service, renames the new files in, starts it again by its name and
waits for it to say it is watching the server. If it does not, the old files
go back and it is started on those. Python, the libraries, the token and the
service itself are left alone.

So a library moved in `requirements.txt`, by a Dependabot pull request or by
hand, does not reach the box with `-CodeOnly`: that sends the file and leaves
`py-libs` as it was. The full run, `.\scripts\deploy\Install-Bot.ps1 -NoToken`,
installs the pinned versions into a new `py-libs` and swaps it in with the
code, so a bump that stops the bot from starting puts the old libraries back.
The pull request build only parses the bot; the nightly runs its harnesses.
So before merging a bump, install the new pins and run `bot\tests\test-*.py` on
them, the way [Setting up a machine](../docs/guide/set-up-a-machine.md#setting-up-a-machine)
installs them (#1401).

What goes up with it, every file, as `Install-Bot.ps1` packs them into the
bot's artifact (the WHAT IT SENDS paragraph at the top of that script names
the same, and `tests\test-4391-bot-install-files.ps1` holds the three
together): `bot.py`; the `bot_*.py` modules `bot.py` imports
(`scripts\deploy\Bot-Code.ps1` reads them from its import lines);
`_pyguard.py`, the Python version check `bot.py` imports first, and
`trust.py`, the roots the bot trusts, two helpers the bot cannot start
without; `card.py` and its artwork, `assets\join-card.png`; the channel ids,
`staff-channel.txt`, `dev-channel.txt` and `news-channel.txt`;
`requirements.txt`; `factions.json`, the named factions the Faction Leader
form reads from beside itself; `NoteRules.cs`, the release note rules from
`tools\ReleaseNotes`, which the bot asks for a pull request's note through
pwsh's Add-Type (#6004); and `BotService.cs`, the service's program,
which a full run puts in `service`. A file the bot reads and this list does
not name is a file that is only ever on main, never on the box.

Nothing else stays in the bot's folder (#1184). It holds what that list sends
and what is the bot's own: `bot.env.json`, `thornswood-deploy.json` (the
record of what runs there), `data`, `service`, `webhooks`, `py-libs`, and,
until a full run moves them into `data` or takes them off, the log, the
records and the old loop's `run.ps1` and `roll-log.ps1` from before the
service. Every run moves anything else there aside into `.prev-<stamp>`, with
the code it replaced, and names each one; `Get-ThornswoodBotOwned` in
`scripts\vps\Bot-Service.ps1` is that rule. `-PutBack` puts them back with
that code, and they leave the box with that `.prev` folder two deploys later.
So a file copied in by hand, `backfill.py` or `redraw.py` for a run of it,
is copied from the repository for that run, and the next install moves it
aside, rather than sitting on the bot's import path from then on.

The bot's log is `C:\Thornswood-Bot\data\bot.log`: in the data folder under
the bot's folder, the one folder its account writes, rather than beside the
code where it used to be. Every `-CodeOnly` run leaves that file on the box,
empty if the bot has not written to it yet, so the path is always something to
look at. `.\scripts\vps\Show-BotLog.ps1` reads whichever of the two files the
bot is really writing, which on a box whose service program is older is still
the one beside the code.

Those paths are on the VPS, not on the machine you run the deploy from, so
`Test-Path C:\Thornswood-Bot\data\bot.log` there answers for a folder that
machine does not have. `Show-BotLog.ps1` and `.\scripts\vps\Get-Logs.ps1` are
how to look at them.

You do not have to check by hand at all. Once the swap has answered, every
run asks the box itself and prints one line per file, under the heading
"What the box has, at the folder the swap moved them to":

```text
asked of THORNSWOOD-VPS, where the bot runs from C:\Thornswood-Bot
Test-Path C:\Thornswood-Bot\bot.py  True
Test-Path C:\Thornswood-Bot\card.py  True
Test-Path C:\Thornswood-Bot\data\bot.log  True
```

A run that ends green has printed True for every file it sent and for
`data\bot.log`. A file that is not there turns the run red and names it by
its full path on the box, so a swap that says SWAP OK while something is
missing from the install root cannot pass for a good deploy. If a line says
False, that is the box talking and it is worth looking at; a False you typed
yourself on the deploy machine is only that machine saying it has no such
folder.

## Release notes posting themselves

Since #5187 a release's news is posted when the release is deployed. The box's
deploy agent leaves each deployed Release's notes in
`C:\Thornswood-Deploys\for-bot`, and the bot posts each release once: a
release the dev server runs in #staff-news (`dev-channel.txt`), a main release
in #updates (`news-channel.txt`, by id; the channel was called news until 28
Nov 2026). A dev post covers every build since the one that server ran before,
and notes too long for it go with it as a text file. A main post is the
update's own note (`main-news-1.3.<n>`, #10489): the number of changes in each
area, and every one of them in the file with it. What only staff can use is
said in #staff-news alone, and the day's changes to the website and Discord
are one post at 6 PM. What follows is how a Ship posts, which still holds
for a release the agent does not deploy.

The build makes a webhook in `#updates` and saves it to `news-webhook.txt` beside
these files. `Ship.ps1` calls `Publish-Discord.ps1` at the end of every
release, which reads the newest entry out of `version.json` and posts it.

The same entry goes to `thornswood.net/news` at the same moment, from the same
source, so the launcher, the site and the Discord cannot disagree about what
shipped.

`news-webhook.txt` is a one way address into that one channel. It is not a
password and it cannot read anything, but anybody holding it can post as
Thornswood, so do not put it in the repository or paste it anywhere.

## Being told when the bot or the VPS stops, from outside

The watchdog on the VPS tells #staff-updates when something there dies,
and One watches the site from outside (issue #448). Neither can say anything
when the whole VPS is off or cut off while One is off too. So the bot pings an
outside uptime monitor once a minute while it is on Discord, and when the
pings stop for five minutes the monitor emails you (issue #449). That covers
a bot that stopped, hung or lost Discord, and a VPS that went down.

The monitor is **Cronitor** (cronitor.io): its free plan needs no card, keeps
five checks, and you sign in with GitHub. The bot only needs a web address to
ping, so healthchecks.io (free, no card, signs in by an emailed link) works the
same way if Cronitor ever does not suit.

Once, on One:

1. Go to cronitor.io, Sign up, **Sign up with GitHub**, and sign in as
   EvilPatrick06. If it offers a trial that asks for a card, pick the free
   plan instead; it needs none.
2. Make a new monitor of the kind **Heartbeat**. Name it `Thornswood bot`.
   Expected every **5 minutes**, grace period **5 minutes**. Cronitor's
   free Hacker plan lists its fastest check frequency as 5 minutes
   (https://cronitor.io/pricing), so do not set this to 1 minute. The bot
   still pings about once a minute, which is inside that window.
3. Alerts: leave the default notification list, which emails the address on
   the account. To hear it in Discord as well, add a Discord webhook to that
   list; the monitor posts it itself, so it arrives even when the VPS is
   down.
4. Save, then copy the monitor's ping address (its telemetry URL, starting
   `https://cronitor.link/p/`). It is a secret: whoever has it can keep the
   monitor quiet. Do not paste it anywhere but the prompt below.
5. From the repository folder, once the pull request that added this is
   merged and pulled:

   ```
   .\scripts\deploy\Install-Bot.ps1 -NoToken
   .\scripts\deploy\Install-Bot.ps1 -SetPing
   ```

   The first is the full run, which installs the service and sends the
   bot code that pings. -CodeOnly refuses until that service exists. The
   second asks for the address hidden, puts it in
   `C:\Thornswood-Bot\bot.env.json` as `PING_URL` over ssh's standard
   input, restarts the bot by name, and prints the bot's first line about
   it: `reached the outside monitor` is right. The monitor's page then
   shows a ping a minute.

To stop it, run `-SetPing` again and type `off`, then pause or delete the
check on the monitor, or it emails you that the bot went quiet. A full
`Install-Bot.ps1` run keeps the address. The bot says in `bot.log` once when a
ping fails and once when they work again, never the address; a slow or dead
monitor never holds up anything the bot does on Discord.

## Community setup, field by field

These three are on the Enable Community screen, which only a person can go
through. Take what it offers for the last two: the next `Apply-Discord.ps1`
run moves them.

| Field | On the Enable Community screen | After the build |
|---|---|---|
| Rules or guidelines channel | `#rules` | leave it |
| Community Updates Channel | `#general-chat`, because nothing else exists yet | `#staff-updates`, set by the build |
| Safety Notifications Channel | `#general-chat` | `#staff-updates`, set by the build |

Both of the last two carry Discord's notices about your own server, moderation
and safety among them and some of it about specific people, so they do not
belong in a channel everybody reads, and they are notices, so they go where
staff notices go: `#staff-updates`, never `#staff-general`, which is for talk.
`Apply-Discord.py` finds `#staff-updates` by the id in `bot\staff-channel.txt`,
the same one the bot speaks in, and says under "did not manage" when it could
not move them. `-Check` says `would change` when either one points anywhere
else.

**Server description.** This is what shows in the embed whenever somebody
pastes your invite link anywhere, so it is worth more than it looks:

> A Skyrim roleplay server set in 4E 205, after the Civil War and the Dragon
> Crisis. The holds are rebuilding while the Jarls choose a new High King.
> Free, with Skyrim Special Edition. Ages 18+.

## Onboarding

Server Settings, Onboarding. This is the thing that turns a wall of channels
into a door. `Build-Onboarding.py` sets it with the bot, from the rows it was
written out in (issue #427, the board's "Discord onboarding, field by field"),
so the words live in one file and every role and channel is looked up by name
on the server when it runs:

    .\scripts\deploy\Set-DiscordOnboarding.ps1 -Check    says what it would set, changes nothing
    .\scripts\deploy\Set-DiscordOnboarding.ps1 -Off      writes it, leaves it off for Preview
    .\scripts\deploy\Set-DiscordOnboarding.ps1           writes it and switches it on

Run `-Check` first, every time. It names every channel Discord would refuse
and why, and sends nothing while anything fails. The bot needs Manage Server
and Manage Roles for the write, which it has: it keeps Administrator (#3317,
Patrick, 22 Oct 2026).

Discord will not switch onboarding on until it has **at least 7 default
channels and at least 5 of them that everybody can post in**, and it only
takes channels everybody can see. Read only channels do not count toward the
five.

What it sets, in `Build-Onboarding.py`'s own channel names:

- **Default channels**: `welcome` `rules` `start-here` `news`, read only,
  and `general` `media` `character-introductions` `tales`
  `rp-appreciation`, where people talk. Nine, five writable, which is exactly
  the minimum.
- **What are you here for?** Pick several, optional, channels only: Roleplay
  shows `tales`, Just playing `general`, I want to help test
  `apply-to-playtest` (testing starts with an application), I make
  videos `media`.

`Build-Onboarding.py` still names `general` and `test-these`, which the server
no longer has: they are `#general-chat` and `#test-tasks` now. It looks every
channel up by name on the server, so `-Check` names both and sends nothing
until the script is caught up. That is its own change and its own issue on the
board. And a `-Whole` `Apply-Discord.ps1` build switches Onboarding off again
(`ONBOARDING_WHY` in `Apply-Discord.py`), because the plan gates the server
with the rules reaction in `#rules` instead and Discord refuses that gate
on two channels while Onboarding is on.
- **Which hold does your character call home?** Only with `-GrantMember`. Pick
  one, members must answer. Each hold gives Member and its own Citizen role,
  which opens that hold's channel; Not decided yet gives Member only. Off by
  default, because Member comes from the rules reaction in `#rules`
  (`bot_rules_gate.py`), and a hold is picked in
  `#choose-your-hold` after that.
- **Rules and age.** `-Rules` and `-Age` each add one required question, off
  by default until it is decided that they belong here (entry 181).

It never hands out anything but Member and the Citizen roles, and refuses one
that carries a power such as Administrator or Manage Roles. The role that opens
the game is given by a person when an application is accepted. The Server
Guide (the welcome sign, the to do list and the resource pages) has no bot
side, so it stays a by hand step.

Then walk it: Server Settings, Onboarding, **Preview** at the top right, and
check every answer gives the role you meant.
