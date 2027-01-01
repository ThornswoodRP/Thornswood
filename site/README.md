# The site

## What it is

The Thornswood website, https://thornswood.net, as plain node with nothing to
install from npm: `server.js` starts it, and `lib\` holds the rest, one module
per area (#5357). Each module says at its top what it holds, and `server.js`
names them in the order they load. It serves the public pages
(`data\site\*.md`), the news, the installer download and the member pages
behind the password, and after a Discord sign in, the admin hub and its two
prose pages (`data\tests.md`, `data\help.md`). It is also the door: the game servers and
the launchers ask it who may play (`/api/allowed`, and `/dev/api/allowed` for
the dev server), and it answers from the Discord roles in its config.
`public\` holds the pages and the art it serves as they are.

The Sessions page uses dated UTC times for starts, ends, chat, last played
and staff receipts. Chat downloads carry the same explicit zone. The bot's
failed-session alerts also name UTC and the year. New launcher log records
use invariant UTC stamps ending in `Z`; the retention reader accepts those
and older local stamps together. Log headings distinguish UTC from older
server or PC local stamps without an offset. An old repeated local hour
cannot be disambiguated after the fact; its original text remains intact.

Discord errors are read by their JSON code. Unknown Member (10007) can prove
that an account is absent, and Unknown Ban (10026) can prove it is not banned.
Other 404s remain failed lookups. The member list is read 1000 at a time
until a page comes back short, and only that whole list can also prove
absence; a list with a page that failed is no list. These checks keep linked character
ownership intact when Discord cannot be read.

These are what ask it for something other than a page, and each of them stops
working while the site is down. `/api/play/join` is the launcher's question
before every launch; when the site does not answer, a yes from the last 72
hours still starts the game (`GraceHours` in `launcher\app\Door.cs`) and nothing
else does.

Admin API changes to a written page, an inbox row or an uploaded file record
the verified actor's name and account ID alongside the page key, report ID
or filename in the moderation log (#4939). Page and report contents stay in
their original stores. The log records a committed file deletion even if a
later metadata save fails. A successful retry that only removes the file's
listing has its own action. A refused write or unchanged retry adds no
success record.

A row in the hub's Inbox is `new`, `taken` (somebody in the game has it) or
`closed`, which the hub shows on its Done tab (#10140). Staff press Done, or
the row is done by itself when what it follows closes: a ticket's Discord
thread (`thread`) or a problem's issue on the board (`issue`). It moves only
when that opens or closes, so a row staff put back stays new. Not doing
deletes the row. A line about the Member role is a record and is closed from
the start.

| Route | Method | Asked by |
| --- | --- | --- |
| `/api/play/join` | POST | the launcher, before every launch (`launcher\app\Discord.cs`) |
| `/api/play/start`, `/api/play/end`, `/api/play/logs` | POST | the launcher, as a session starts, as it ends, and with the logs after (`launcher\app\Discord.cs`) |
| `/api/play/roster` | POST | the launcher, for the names on the character cards (`launcher\app\Roster.cs`) |
| `/api/play/characters` | POST | the launcher, at every Play and after a character is picked, deleted or played: the account's list of characters on the game server the launcher names (`channel`, main or dev, each with a list of its own, #6904), their slots and the spare New character uses, kept in `linked.json` (#5938, `launcher\app\Chars.cs`) |
| `/api/play/settings` | POST | the launcher, as it starts, before every launch, when the game closes and when its own settings change: the account's settings files, kept in `settings.json` (#5939, `launcher\app\YourSettings.cs`) |
| `/api/play/pass` | POST | the launcher, when a character is picked at the game's menu and every minute while the game runs: a join pass the game server checks, or a plain no (#937, `launcher\app\Discord.cs`, which `launcher\app\JoinPass.cs` calls) |
| `/api/play/locked` | POST | the launcher, at Play, for each of the animation, body and outfit files the release names under `locked` that is not in the game folder: `{ticket, sha256, channel, version}`, answered with the file from a channel's `locked` folder only when the join pass's own checks would let that launcher in (`launcherLetIn`), else the pass's refusal (#4571, `launcher\app\LockedFiles.cs`, through `Discord.LockedFile`) |
| `/auth/discord` | GET | the launcher's link button, through the browser; Discord sends the browser back to `/auth/discord/callback` (`launcher\app\Discord.cs`). With `hand=code` beside `port` and `nonce`, the loopback redirect carries a one-time code and the nonce, and no ticket, name or avatar (#7023); without it, the ticket, until every launcher on Main asks for a code |
| `/api/launcher/exchange` | POST | nothing in the repo asks it now. The launcher will, right after its loopback catches a code, once its half (#7024) is in: `{"code","nonce"}` in the body; `200 {ticket,name,avatar}` once, `400 {why:'code'}` for a code that is unknown, spent, older than 60 seconds or for another nonce. A code is spent on its first ask and lives in memory only (#7023) |
| `/api/allowed`, `/dev/api/allowed` | GET | each game server's door, every five minutes, with the bot's key; the dev server's `door.json` names the site with `/dev` on the end; each lists only the characters on its own server's list in `linked.json` and their spares (#6906) (`game\gamemode.js`); `staffRoleNames` names the configured staff roles and their default tiers; `people.roleCheckedAt` is the Discord evidence time in milliseconds, zero without verified current role names |
| `/api/prayer/game`, `/dev/api/prayer/game` | POST | the game server relays a shrine prayer with the bot key and queues it for the private Gamemasters channel (`game\gamemode\asking-staff.ts`) |
| `/api/roster` | POST | the game server, with the bot's key in `X-Thornswood-Key`, when its book of characters changes (`game\gamemode.js`) |
| `/api/economy`, `/dev/api/economy` | POST | each game server, with the bot's key in `X-Thornswood-Key`, every five minutes: what each hold gathered, crafted and traded, by the day, for the hub's Hold economy page (#3164, the hold economy block in `game\gamemode.js`) |
| `/api/ledger`, `/dev/api/ledger` | POST | each game server, with the bot's key in `X-Thornswood-Key`, every 15 seconds while there are rows: each trade and each move of gold between people, by account and character, for the hub's Gold and trades page (#6270, the ledger block in `game\gamemode.js`) |
| `/api/takeback`, `/dev/api/takeback` | POST | each game server, with the bot's key in a header, every 30 seconds: what it did with the take-back asks an admin made on the hub's Gold and trades page, and the asks still waiting for it (#6271, the take back block in `game\gamemode.js`) |
| `/api/live`, `/dev/api/live` | POST | each game server, with the bot's key in a header, every ten seconds, and every two while staff have the hub's Live page open: who is in the world, and what it did with the asks staff made on that page (kick, warn, silence, lift a silence, a private message, an announcement, a look at a pack and profile, and a give, a heal, a teleport, a freeze or an unfreeze, each checked again on the game server against its own list of ranks); the answer is the asks still waiting for it and when to come back (#9079, the staff live block in `game\gamemode.js`); `rolePolicy` carries the versioned Council policy with the server-specific role catalog and explicit permission overrides |
| `/api/office`, `/dev/api/office` | POST | each game server, with the bot's key in a header, when a Jarl on their court's page in the Esc menu, or staff on Courts, name or remove a hold's Court, Steward or Guard; the site checks the Jarl's or the staff role again and sets the Discord role with the bot's token, and the game reads it back through `/api/allowed` (#2551, `game\gamemode.js`) |
| `/api/logo`, `/dev/api/logo`, `/api/logo/bot` | POST | the first two by each game server, with the bot's key in a header, when somebody who may change a group's logo presses Send a picture on the Office page, and when a picture has landed or is let go; the last by the Discord bot, with the same key, for the pictures a person was asked for, the picture they sent and staff's Approve or Refuse. The game reads the answer back through `/api/allowed` (#9838, `game\gamemode\office.ts`, `bot\bot_logos.py`) |
| `/api/faction`, `/dev/api/faction` | POST | each game server, with the bot's key in a header, when who is in a faction's book has changed; the site gives or takes that faction's member and Officer roles with the bot's token. The dev server sets none (`game\gamemode\groups.ts`, `tellDiscord`) |
| `/api/play/owns` | POST | the voice service, on every `/token`: before it hands out a voice token for a character, whether the launcher's sign in holds that character (`voice\voice-server.js`) |
| `/api/support/launcher` | POST | nothing in the repo asks it now. The launcher and installer will send an explicit, reviewed diagnostic with a signed Discord session or Authorization Ticket header; accepts `consent`, `subject` and `details`, returns the private saved ticket id |
| `/api/ticket` | POST | the Discord bot, for a support ticket, with the bot's key in the `X-Thornswood-Key` header, checked before the body is read (#7921) (`bot\bot_core.py`) |
| `/api/inbox/follow` | POST | the Discord bot, with its key in the same header, to say which inbox rows' tickets or issues opened or closed: `{changes:[{id,open,thread?,issue?}]}`, 500 at most (`bot\bot_inbox.py`, #10140) |
| `/api/public` | GET | the front page and the launchers, for the news and the files; the Discord bot, for the open switch and the hints and lore lines it shows as its status, from `data\site\lines.md` (#3147, `bot\bot_ticket_panels.py`) |
| `/api/report/game`, `/dev/api/report/game` | POST | each game server, with the bot's key in a header, when somebody types /helpme or /report; the row goes into the inbox and the bot says it in the staff channel (`game\gamemode.js`, the asking staff block) |
| `/api/play/who` | POST | nothing in the repo asks it now. It says who a ticket belongs to and writes nothing, which makes it the one to try by hand |

The downloads under `/file/` are only what `files\files.json` publishes: a
name it lists and does not mark hidden, and `files.json` itself. Anything else
put in that folder answers 404 and is not on the Downloads page (#3798).

The installer is not in that folder since #4824. It is Velopack's setup
program, which `merge-release.yml` makes and signs, and `/file/` answers
302 to its GitHub Release copy (`newestSetup` in `lib/feed.js`):
`/file/Thornswood-Setup.exe` to the newest main setup Release (matching
`main-build-YYYYMMDD.N` or `main-build-1.3.n`, issue #5581), which the approval
step publishes once a build is approved (#5181), and
`/file/Thornswood-Dev-Setup.exe` to the newest dev build Release
(`build-YYYYMMDD.N` or `build-1.3.n`). Until there is one, the name answers 404
and the Downloads page says the installer is not published yet. The old installer's
exe and payload zip, which `Publish-Installer` left in the folder, are never
served or listed, whatever `files.json` still says. `/api/payload`, which the
old setup program asked for its zip, is gone with it.

The Downloads page and `/api/public` use the collection revision in the
signed manifest of the last successful Main deployment. The site reads
`records/collection-plugins.json` at the commit named in that manifest
to find the matching Nexus collection. If the record is unavailable or
the revisions disagree, the installer remains available and the page
omits the collection link. An older installer can serve a newer Main
build. Its version and the news cache never choose the collection.
News shows the installer version and starts the notes at the deployed
Main build. A server update can change those notes even when people
can keep the installer they have.

On Credits, each installer's build tag selects its own manifest. At
that commit the site checks the client build record against the full
SkyMP pin before linking to source. It leaves the row without a hash
while either record is unavailable. Server commits still come from
`data/deployed-build.json`.

The live server supplies the seat count. If it omits the limit, the
site uses Main's people and staff seats in `records/most-online.json`.
The site package carries the file in `data/site`, outside the public
folder. This fallback can precede a change to the live limit.

Every request that is not a GET has to come from this site (#1367). A
browser names the page that sent it in `Origin`, or in `Referer` when an old
one leaves `Origin` off, and either has to be this site's own address, the
one the request was sent to; `Origin: null` is not. One that names no page
and carries a sign in cookie is a browser with both taken off, and is refused
as well. None of the POST routes in the table above is sent by a browser:
they carry no cookie and neither header, and each proves itself with a
ticket or the bot's key, so none of it is touched. A
refusal is 403 with `why` set to `cross-site` before anything is read or
Discord is asked, and `site.log` says what was refused and where it said it
came from. The sign in cookies are still `SameSite=Lax`; this is what holds
when a browser too old for that sends them on another site's form anyway, or
a page on another name under thornswood.net does. A GET changes nothing
another page can choose. `site\tests\test-1367-cross-site.js` sends every kind of
write the hub makes from another site and from this one.

Only `/hub` and `/api/hello` may use the last good Discord role answer to draw
the page and its navigation when a refresh fails or is late (#4381). Private
data routes, including GET and HEAD, check current standing and its existing
one-minute cache instead of using the ten-minute page fallback. The request
deadlines and configured manual-admin and password permissions stay the same.

### Council permissions

Only the existing game-server key can deliver a role policy on `/api/live` or `/dev/api/live`. The site keeps independent Main and Dev policy snapshots in private data files. A missing, invalid, older or expired snapshot after installation denies protected requests. Current Discord role evidence is required for every policy-based grant; stale role or membership reads grant no access. The site checks each action against its current role policy and the game checks the account again when it acts. An account with multiple configured staff roles may act if at least one role permits the operation. The existing admin-only raw server logs and take-back remain restricted. Account-wide bans, notes and report records use Main policy; world-specific actions and trade reads follow the selected realm. The site still reads the existing staff tiers before a policy has first been installed.
## On your machine

It needs Node 22.19 or later, or 24.5 or later, and nothing else: it sets its
trusted roots with two calls older Nodes lack, and on one of those it stops at
once with a line naming the Node it needs and the one it found
(`lib\node-version.js`). Run it from this folder in the checkout, or from a
copy of it. It writes beside itself either way: `config.json` with a fresh
cookie secret, `site.log`, the `files\` and `uploads\` folders, and every
store under `data\`: reports and tickets, sign ins and linked accounts, the
gallery, its queue and the pictures sent to it, and anything typed into a
page in the browser. Git ignores all of it except the pages it tracks,
`data\help.md`, `data\tests.md` and `data\site\` (#4454), so a run from the
checkout leaves `git status` clean unless one of those pages is edited in the
browser, and nothing anybody sent it can be committed by mistake.
Copy `config.example.json` in as `config.json` first. It is
every setting the site reads, holding what it runs on when there is no
`config.json` at all: an empty member password, the roles, and every Discord
setting, the bot's key and the cookie secret empty. Empty Discord settings are
what keep a copy on your machine from asking Discord anything. The empty
password is not a password: the first start writes a random one and prints it
once. A
`config.json` already in this folder is that machine's own, and git ignores it;
leave it where it is rather than copying it. From this folder, or the copy:

```
$env:THORNSWOOD_DOCS_PORT = '3101'; $env:THORNSWOOD_DOCS_LOCAL = '1'; node server.js
```

then open http://127.0.0.1:3101. Left unset it listens on 127.0.0.1:3001, this
machine only (#2185). Only `THORNSWOOD_DOCS_EXPOSE=1` opens it on every
address, as plain HTTP, with a warning at every start, and
`THORNSWOOD_DOCS_LOCAL=1` keeps it on 127.0.0.1 even then (`lib\base.js`).

Without a `config.json` it runs on the defaults written in `lib\config.js`,
makes a random member password, prints it once, and keeps it in the
`config.json` it writes. A later start does not print it again. Discord sign
in and the role checks are off, since there is no client id or bot token. The game status and
the chat under each session read files that only exist on the VPS
(`C:\Thornswood-Server\data\online.json`, `C:\Thornswood-Voice\chat`, and
`C:\Thornswood-Voice-Dev\chat` for a dev session), so locally the game shows
as down.
The Downloads page, the feeds and the asset links ask GitHub, without a
token, which Releases hold the setup programs and the move program.
`THORNSWOOD_GITHUB_API` names another address for that, https or http on
127.0.0.1; every harness that starts a copy sets it to `http://127.0.0.1:1`,
where nothing answers, so what its copy serves never depends on the live
Releases (#5547).

### A copy with invented data

```
node scripts/dev/Preview-Site.js public
```

`public` is signed out (port 43932), `admin` (43933), `staff` (43934) and
`member` (43935) are signed in as somebody invented; a second argument is
another port. It copies only tracked application files and written documents
into a new folder in the ignored `temp`, and fills it with invented data
(`scripts/dev/preview-fixtures.js`), so every page and popup has something on
it. What is pressed changes that copy and nothing else: real sign in and every
call out to another service are off, and it never reads live site data.
Control-C stops it and takes the folder away.

### Settings for where it listens and what it reads

| Setting | Default | What it does |
| --- | --- | --- |
| `THORNSWOOD_DOCS_EXPOSE` | unset | `1` opens the site on every address as plain HTTP, with a warning at every start. Unset, or anything else, keeps it on 127.0.0.1, and `THORNSWOOD_DOCS_LOCAL=1` keeps it there even when this is `1` (`lib\base.js`). |
| `THORNSWOOD_TRUSTED_PROXIES` | empty | Comma separated addresses of proxies on another box whose `X-Forwarded-For` the site believes, for the report limit and the sign in log. Loopback, which is Caddy, is always believed, and only the last forwarded hop is taken (`lib\limits.js`). |
| `THORNSWOOD_CHAT_DIR` | `C:\Thornswood-Voice\chat` | The live voice service's chat folder, read for the chat under a main session (`lib\serverlogs.js`). Set it to match when the live voice service writes elsewhere. |
| `THORNSWOOD_DEV_CHAT_DIR` | `C:\Thornswood-Voice-Dev\chat` | The dev voice service's chat folder, read for the chat under a dev session (`lib\serverlogs.js`). |
| `THORNSWOOD_SERVER_LOG` | `C:\Thornswood-Server\server.log` | The live game server's log, which the Live page shows admins as it is written (`lib\serverlogs.js`, #9079). |
| `THORNSWOOD_DEV_SERVER_LOG` | `C:\Thornswood-Server-Dev\server.log` | The dev game server's log, for the same (`lib\serverlogs.js`). |
| `THORNSWOOD_VOICE_PORT_MAIN` | `7778` | The live voice service's port on this machine, asked who is speaking for the Live page (`lib\live.js`, #9079). |
| `THORNSWOOD_VOICE_PORT_DEV` | `7789` | The dev voice service's port, for the same (`lib\live.js`). |

Session chat reads every local calendar day in its window, including middle
days when a session spans several dates (#4947). One folder listing selects
valid day files inside the local date window, including daylight-saving
changes, without scanning an arbitrary date range. The same slice supplies
an initial kept-chat copy; existing profile, time, server, output and retention
limits still apply.

To see the door answer, from a second window:

```
curl.exe -i -X POST -H "Content-Type: application/json" -d "{}" http://127.0.0.1:3101/api/play/who
```

It answers 401 with `{"ok":false,"why":"link"}`, because no ticket was sent.
It is POST only: a GET answers 401 as well, but from the sign in gate with
`sign in first`, which says nothing about the door. `curl.exe` rather than
`curl`, because in Windows PowerShell `curl` is another name for
Invoke-WebRequest. With no bot token the copy counts every Discord account as
allowed in, so a ticket signed with the `secret` it wrote into its own
`config.json` gets a 200, which is how a change to the door can be tried
without Discord. `tests\test-site-local.js` does all of this against copies in
the temp folder, and never reads a `config.json` out of the checkout.

## Where it runs

On the VPS in `C:\Thornswood-Docs`, started by the scheduled task
`Thornswood Docs`, answering on 127.0.0.1:3001 only. Caddy holds ports 80 and
443 and the certificate in front of it (`scripts\deploy\Caddyfile` is the reference
copy of the live `C:\Thornswood-Caddy\Caddyfile`), and `Setup-Domain.ps1` is
what set `THORNSWOOD_DOCS_LOCAL=1` there. Its `config.json` on the VPS holds
the member password, the Discord client secret and bot token, the bot's key
and the cookie secret, and is never in the repo. `.\scripts\deploy\Deploy-Docs.ps1`
sends only the changed `server.js`, `lib\` and `public\` files and stops the
site only when one of them changed, and `-Site` also sends the public pages. A
plain deploy never overwrites a
document somebody has typed into on the site; `-Docs` and
`-SeedDocs` do, after a `.bak` of each. The
public Known Issues page (`/known`) is not a board: the bot writes it from
the issue board into `data\from-bot\lists.json`, which the site makes and
reads (#3140; bot/README.md, "The site's known issues"). The roadmap
(`/roadmap`) is the team's own list (#10150): what is worked on now and what
comes later, in the order it is planned. It is written in
`data\site\roadmap.md`, a numbered list under each heading with the name in
bold, the kind of work it is in italics and a few words about it, and an admin changes it at once on the
hub's Roadmap page, which keeps its list in `data\roadmap.json`. The page
shows whichever was changed last (`lib\roadmap.js`), so a change to the file
starts from the list on the page, `md` in `/api/page/roadmap`. `-Password` asks for the new member
password without showing it, never typed on the command line, where the
shell's history would keep it. `-Password` reads the `config.json`
on the VPS, changes the member password in it and keeps every other setting.
A `config.json` there that will not read as JSON, an empty one included, is
left exactly as it is and the password is not changed.
`scripts\tests\test-docs-password.ps1` runs that part of the script against copies.

`GET /api/deploys` says which commit, zip and hash each part on the box runs
and when each last went out, read from the records the deploy scripts leave
in `C:\Thornswood-Deploys\current` (`scripts\deploy\Artifact.ps1`;
`THORNSWOOD_DEPLOYS_DIR` points a copy somewhere else). It is staff's, by the
same `w.dev` the other staff doors ask (#1359): a caller with no cookie gets
`401 sign in first` and a hub member who is not staff `403 staff only`, and
no record is read before either refusal. It used to answer anybody, which
told a stranger which source is live to the hour and when each part was last
touched. Nothing in the repo fetches it and no page draws it, so the caller is
a person asking what is deployed; sign into the hub first.
`tests\test-deploy-records.js` asks a scratch copy as all three callers.

The pages, the downloads, the hub and every route in the table above are one
node process. A route that throws is answered 500 and the rest carry on, and a
throw in a timer is logged and carried on from, so a broken page does not take
the door with it. What one process cannot keep apart: anything that holds its
event loop holds the door for as long, and a `Deploy-Docs.ps1` that changes the
app restarts the door along with the pages (when nothing in the app changed,
the site is left running). `tests\test-site-local.js` measures the first two
against a copy: with a page made to throw, `/api/play/who` still answers its
401, and with a page made to hold the loop for a second and a half, the same
question waits until it lets go.

## The site log

`site.log` sits beside `server.js` and rolls at 4 MB, keeping `site.log.1` to
`.5`. If a roll fails (usually a rotated file held open by an editor, a tail
or a backup, or the folder losing delete rights), the site says so once, on
the console and in the log, with the file and the error, and tries again
every minute rather than on every line. The active file has an emergency
ceiling of 8 MB (twice the roll size): past it one line says so and the file
stops growing, with lines going to the console only, until a roll works,
which is said once too. `site\tests\test-2189-log-rotation.js` covers it. Disk
space for the folder as a whole is a storage alert (#2178), not this.

## The gallery

The public gallery is `data\gallery.json`, a list of `{ name, url: '/shot/'+name,
by }`. `/api/public` hands it out under `gallery` and `GET /shot/<name>` serves
the file from `uploads\` only when the name is on that list. A picture reaches
that list through a queue an admin approves, so nothing a stranger sends is
public until somebody says so. The queue is `data\gallery-pending.json`, an
array that starts `[]`, deployed by the same rule as every other data JSON
(`Deploy-Docs.ps1` sends a data JSON only when the VPS is missing it, so the
queue is never overwritten once it exists there). `/api/public` and `/shot`
never read the queue.

A shot that is still in that queue is not on `/shot` yet, so the only address
that serves it is `GET /up/<name>`, the uploads door. That door asked for the
hub member cookie alone, which left the queue page and the launcher showing
broken pictures to the very roles allowed to decide on them, so a name on
`gallery-pending.json` now goes through `galleryStaff` there as well (#755):
the hub cookie of an `access.dev` account, or a launcher ticket for one, and
`st.play` on its own is not enough. Everything else in `uploads\` is the member
cookie exactly as before, and anyone with neither a staff cookie nor a ticket
gets the same `401 sign in first` for a queued name as for any other, so the
refusal says nothing about what is in the queue. Once a shot is approved it
leaves the queue and is public at `/shot`, and `/up` closes behind it.

| Route | Method | Who | Body | Answers |
| --- | --- | --- | --- | --- |
| `/api/gallery/who` | GET | anybody | none | `200 {signed,canSubmit,staff,admin,name}` for the public gallery page |
| `/api/gallery/submit` | POST | a signed-in Discord account that may play (or the hub member cookie), or the launcher with the same signed ticket it sends `/api/play/join` | the file is the body, the way `/api/upload` takes it; `name`, `by` and `note` are in the query, and the launcher's ticket in an `Authorization: Ticket <ticket>` header (#7023) | `200 {ok,name}`; `401 {why:'link'}` with neither door; `403`/`503` for a launcher ticket the door would also refuse; `415` for anything but png, jpg, jpeg, webp, gif, mp4 or webm; `413` over 100 MB; `429 {why:'waiting'}` with `GALLERY_WAITING_EACH` (20) of that account's pictures already waiting, the hub's password counting as one account; `507` when taking it would leave the disk under `UPLOAD_FREE_FLOOR` (2 GB), which every upload door checks (#4404) |
| `/api/gallery/copy` | POST | whoever sent a waiting picture, once for each width, or staff at any time (#3218) | one smaller copy is the body, a WebP or a JPEG named by its Content-Type; `name` (the picture), `w` (800 or 1600) in the query, and the launcher's ticket in the header | `200 {ok,name,w}`, kept as `uploads/small/<name>.w<w>.webp` or `.jpg` and listed in the queue entry's `copies`; a staff copy of a picture already on the gallery goes into its `srcset` at once; `403` for anybody else, `409` for a width the sender already sent, `400` for another width or a picture no wider than it, `415` for another kind, `422` for a copy that is not exactly that width and the picture's shape |
| `/api/gallery/pending` | GET | staff (`access.dev`), by the hub cookie or a launcher ticket | none | `200 {pending:[...]}`, each with `copies` (the widths sent); `403` otherwise |
| `/api/gallery/approve` | POST | staff | `{name, by?, copies?}` | `200 {ok,approved,copies}`; upserts the name onto `gallery.json`, removes it from the queue, idempotent; only the copies named in `copies`, the ones the card showed, go into the item's `srcset`; `400` with no name; `404` for a name that is not waiting or on the gallery, or is not a file a submission could be (never `uploads.json` or `small`) (#4401) |
| `/api/gallery/approved` | DELETE | staff | `{name}`; a `deleteFile` is no longer read | `200 {ok,removed,removedApproved,removedPending,fileDeleted}`; takes the name off `gallery.json` and off the pending queue, which is how staff turn down a waiting picture (there is no Reject); clears reports on that name; deletes the file, unless the picture had an open report, when it is kept unshown for `GALLERY_HOLD_DAYS` (#2352); `400` with no name; `404` for a name not on the gallery, the queue or a report and not marked removed; never deletes `uploads.json` or the `small` folder (#4401) |
| `/api/gallery/report` | POST | signed-in play member, or launcher ticket | `{name, why?}` | `200 {ok,id}`; writes to `gallery-reports.json`; does not take the shot down; `404` if the name is not approved; a repeat from the same account on the same picture updates its first row and keeps its id; `429` with `Retry-After` past the report limit (five an hour, twenty a day, per account) |
| `/api/gallery/reports` | GET | staff | none | `200 {reports:[...]}` |
| `/api/gallery/report/dismiss` | POST | staff | `{id}` | `200 {ok,removed}` |
| `/api/gallery/video-code` | POST | staff, ticket in the header only | `{name}` | `200 {code}`, a `vc1.` code that opens that one waiting video at `/up/<name>?code=` for 15 minutes (#9903); `400` with `?ticket=` in the address; `404` for a name that is not a waiting video |

Every staff row above goes through one gate, `galleryStaff` in `lib\auth.js`,
and takes either of two things (#743). The hub's `twa` cookie is one, which is
what the Gallery page sends. A signed launcher ticket in a header,
`Authorization: Ticket <the ticket>` (or `Bearer`), is the other (#7023; every gallery door
reads it there, `/up/<name>` too, and reads `?ticket=` only when no such
header came, until every launcher on Main sends the header), read and re-checked against Discord the
way `/api/gallery/submit` and `/api/gallery/report` read theirs, with `st.dev`
asked of it rather than `st.play`: these doors approve, reject and delete
rather than send something in. A ticket for an account that is not staff is
`403 {why:'role'}`, one that has left the Discord `403 {why:'guild'}`, a banned
one `403 {why:'banned'}`, and a Discord that could not be asked `503`. Neither
cookie nor ticket is the `403 {error:'staff only'}` these doors always sent.

A waiting video is the one exception at `/up/<name>`. A video element cannot
send a header, so the launcher asks `/api/gallery/video-code` for a code and
puts only that in the address (#9903). `/up` refuses `?ticket=` on a video
with `400`, and a code for another file, a changed one or one past its 15
minutes with `403`.

Gallery accept, removal and report dismissal write the verified staff name,
account ID and picture name to `data\for-bot\moderation.log` (#4938). Each
record names the first step the request committed, so a cleanup retry does
not read like another public removal. A refused first save or an unchanged
retry leaves no new action. Report text stays in its existing store. The bot
escapes the names in its staff sentence. The log keeps its existing retention
and write-failure reporting.

A report's retention record is saved before its open entry is cleared.
Retrying a removal during an active hold keeps the picture and the original
deadline. The retention sweep can remove the file once the hold ends.

A submission lands in `uploads\` under the same stamped name `/api/upload` uses
(`receiveUpload` in `lib\uploads.js` is the one helper both go through) and adds
`{ name, by, note, at, from: 'web'|'launcher', discordId? }` to the queue. The
cap is 100 MB, the most Cloudflare passes to the site on the zone's Free plan,
and `/api/upload` takes no more for logs (`UPLOAD_CAP`, #4933): over it,
Cloudflare answers its own 413 page and the site never sees the file, so a
bigger log is sent zipped or in parts. Video as
well as images is taken (mp4 and webm alongside png, jpg, jpeg, webp and gif):
`/shot` answers byte ranges through `rangeReply`, so browsers can stream and
play video. Staff means the `access.dev` roles (listed in
`config.example.json`), not the narrower `w.admin`. The public `/gallery`
page has the member submit form; the hub Gallery page, `/uploads`, shows the
queue and the live list. That page is `LEVEL.uploads: 'staff'` (#742), so the
roles that may call the doors are the roles that may open the page it is called
from, and the launcher's Manage on the site button keeps working for them. The
hub's other three pages stay `'admin'`.
`site\tests\test-gallery.js` drives the routes end to end against a copy, and
`site\tests\test-hub-staff-gallery.js` drives both gates with a stub standing in for
Discord, so a Loremaster exists without anybody being in a real server.
A merge puts `server.js`, `lib\` and the public and hub pages in through the box
deploy agent (docs\DEPLOY-AGENT.md); `.\scripts\deploy\Deploy-Docs.ps1` sends
the empty queue and reports files.

The keyed Dev-only `POST /dev/api/staff/game/role-policy-copy` accepts `{byProfileId, revision}` from an eligible, freshly checked Council character. The request freezes the current Dev override set and Main revision for two minutes. The ordinary authenticated Main `/api/live` heartbeat carries `policyCopy` (`id`, `byId`, `sourceRevision`, `expectedRevision`, `overrides`, `expiresAt`), and Main independently checks Council membership, revision and expiry before applying. A `policyCopyDone` receipt (`id`, `ok`, `revision`, `why`) is accepted as successful only alongside a matching authoritative Main policy snapshot. Dev can check its receipt by sending `{byProfileId, id}` to the same keyed route. Bounded receipts are held on the server, and no public route or automatic promotion copies policy.

The realm-keyed staff trade log POST accepts an eligible byProfileId, character/account/profile/item search q, days 1/7/30/90, kind trade/sale/take/drop/put/takeback/staff/theft (every kind the log keeps, LEDGER_KINDS in lib/ledger.js) or all, flagged and limit from 1 to 100. It returns ok, keepDays, rows and more with fresh trade permission and bounded reads.

The realm-authenticated game announcements POST accepts the current staff profile, an immutable request id, and queue, status, cancel or list actions. Main requests target the announcements channel and Dev requests target staff updates. Only an eligible staff account with current world permission may act. Send now queues delivery, and future requests can be cancelled before their due time. The bot's confirmed receipt supplies the sent status.
