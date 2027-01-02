# Secrets, by name and place, never by value

Part of the [Developer Guide](../../Developer-Guide.md), the index of every page and section.

None of these is tracked by git. Four of them sit inside the repo folder on
the machine that holds them and are kept out by `.gitignore`: the two webhooks,
`records\signing\signing.json` and the retired `server-secret.txt`. The rest are on the VPS or in
your own profile. Each row says what the thing actually protects today, and
says **not enforced** where nothing checks it.

| Secret | Where it lives | What it actually protects | Who reissues it |
| --- | --- | --- | --- |
| Server password, for joining the game server | Nowhere the game server looks. `serverPassword` in the site's `C:\Thornswood-Docs\config.json` on the VPS, where `Rotate-ServerPassword.ps1` writes it | **Not enforced.** Nothing reads it. SkyMP has no join password and the site's join reply stopped carrying one. The old four digit value was in the public `version.json` before 1.0.197, so treat it as known. | Nobody needs to. `Rotate-ServerPassword.ps1` still runs and changes a value nothing reads. |
| Character register secret, retired | `server-secret.txt` at the repo root on Patrick's machine, and `C:\Thornswood-Voice\secret.txt` on the VPS if it is still there. Nothing removed that one when the register went, and `C:\Thornswood-Voice-Dev` may hold a copy, because `vps-dev-instance.ps1` copied the live voice folder whole until #1083; it copies only the program, its page and the log roller now | **Not enforced.** Nothing has read it since 23 September, when the voice service's character register (`/whoami`, `/claim`, `/owners`) was taken out and `Install-Voice.ps1` stopped sending it. It is not the join password: since 18 September it has been 32 random bytes. | Nobody. With no reader there is nothing to reissue. It is listed so nobody takes it for a live secret, or for the join password. |
| Site member password | `password` in `C:\Thornswood-Docs\config.json`. When that is missing the site makes a random one, writes it, and prints it once. It does not print it on a later start | **Not enforced** while Discord sign in is set up: `/api/login` refuses it and the member cookie is ignored. It is a way in only to a site with no Discord client id and secret. | Nobody needs to while Discord is set up. Otherwise anyone with VPS access edits that line and restarts the site. |
| Site `botKey`, which is also the door key | `botKey` in `C:\Thornswood-Docs\config.json`. The same value is `THORNSWOOD_KEY` in `C:\Thornswood-Bot\bot.env.json`, and `key` in `C:\Thornswood-Server\private\door.json` and `C:\Thornswood-Server-Dev\private\door.json` | The site's `/api/ticket` (the bot filing tickets), `/api/roster` (the game server sending its character book) and `/api/allowed` and `/dev/api/allowed` (the door's list). Each answers 401 without it. Whoever holds it can read every allowed person's name and profile ids, the admins' included. | Anyone with VPS access: `Install-Bot.ps1 -RotateKey`, then `Deploy-Docs.ps1` so the site loads it, then `Set-Door.ps1 -Connect` and `Set-Door.ps1 -Connect -Root C:\Thornswood-Server-Dev -Site https://thornswood.net/dev`. Skip the last two and both doors are refused on their next fetch. |
| Join pass key | `passKey` in `C:\Thornswood-Docs\config.json`. The same value is `passKey` in `C:\Thornswood-Server\private\door.json` and `C:\Thornswood-Server-Dev\private\door.json` | Signs and checks the launcher's join pass (`/api/play/pass`). The server checks the pass for every game in the world, ends a game with no valid pass after three minutes, and ends a second game from an account already in the world. | Anyone with VPS access: edit or delete `passKey` in `C:\Thornswood-Docs\config.json`, restart the site with `Deploy-Docs.ps1` (which makes a new key when missing), then run `Set-Door.ps1 -Connect` and `Set-Door.ps1 -Connect -Root C:\Thornswood-Server-Dev -Site https://thornswood.net/dev`. Passes already issued expire in ten minutes. |
| Site `secret` | `secret` in `C:\Thornswood-Docs\config.json`. The site makes it on its first start. | Signs the site's Discord sign in cookie and the ticket every launcher keeps in `Profile\discord.txt`. Whoever holds it can pass as any Discord account, to the site and to the launcher's check in. | Anyone with VPS access, and there is no script: delete that line and restart the site with `Deploy-Docs.ps1`, which makes a new one. Everybody is signed out of the site and every launcher has to link Discord again. |
| Discord client secret | `discord.clientSecret` in `C:\Thornswood-Docs\config.json` | Discord sign in on the site: with the client id it turns a sign in into who somebody is. | The Discord application's owner resets it in the developer portal (OAuth2). Then `Set-DiscordLogin.ps1` takes it at a prompt and restarts the site. |
| Discord bot token | `discord.botToken` in `C:\Thornswood-Docs\config.json` and `DISCORD_TOKEN` in `C:\Thornswood-Bot\bot.env.json`, the same token in both | Everything the bot may do in the Discord, and the site's reading of who holds which role, which is what decides who may play. | The application's owner resets it in the developer portal (Bot, Reset Token). Then `.\scripts\deploy\Rotate-BotToken.ps1`, one command: it asks at a prompt, writes both files or neither, restarts the bot and the site, and `-Check` afterwards says whether each file holds a token without showing it. `Install-Bot.ps1` and `Set-DiscordLogin.ps1` write it through the same writer, `scripts\vps\Write-BotToken.ps1`, so either one also updates both. Every backup made before the reset still holds the old token: the nightly ones in `C:\Thornswood-Backup` on the VPS and anything brought down to `local\backups` in the repository folder. |
| #updates webhook (it was #news) | `C:\Thornswood-Bot\webhooks\news.txt` on the VPS, read over ssh by every machine that ships (`Discord-Hook.ps1`); `bot\news-webhook.txt` on a machine only as the fallback when the VPS cannot be asked | Posting in #news as the bot, for anybody holding the URL. | Delete the webhook called Thornswood in #news (Edit Channel, Integrations, Webhooks), make a new one, and put its URL in that file. |
| #staff-news webhook | `C:\Thornswood-Bot\webhooks\dev.txt` on the VPS, read the same way; `bot\dev-webhook.txt` only as the fallback | Posting in #staff-news as the bot, for anybody holding the URL. | Delete it in that channel's Integrations, Webhooks, make a new one, and give its URL to `Set-DevNews.ps1`, which checks it points at the dev channel before it saves anything. |
| Watchdog alerts webhook | `C:\Thornswood-Watch\alerts-webhook.txt` on the VPS, readable by SYSTEM and Administrators only, and the `STAFF_WEBHOOK` secret in this repository's `watch` environment, which `watch-outside.yml` posts through (issues #2755, #3690) | Posting in #staff-updates, for anybody holding the URL. The watchdog uses it only when the bot is down or silent. | Delete it in #staff-updates' Integrations, Webhooks, make a new one there, and give its URL to `.\scripts\vps\Watch-Services.ps1 -SetWebhook`, which asks at a prompt, refuses a webhook in any other channel and posts a test message (the report it prints with no switch says where the one on the box posts), and put the same URL in this repository as the `STAFF_WEBHOOK` secret of the `watch` environment (Settings, Environments, watch), then run the Watch outside workflow by hand with "test" ticked, which refuses a webhook in any other channel and posts a test message (issues #448, #2755). |
| Outside watcher's App key | The secret `WATCH_APP_KEY` of the GitHub environment `watch` (main only), beside its client id in the variable `WATCH_APP_CLIENT_ID`; the private key of the thornswood-watch App of ThornswoodRP, whose only permission is Administration: read on Thornswood-Ops, and kept nowhere else. `.github\workflows\watch-outside.yml` mints a token from it each run for Thornswood-Ops alone (#5259) | Reading the box runners' list, so the outside watcher can say when they are offline. Nothing else | Patrick, in the App's settings on GitHub (General, Private keys): generate a new key, put it in `watch` with `gh secret set WATCH_APP_KEY --env watch`, then delete the old key there |
| Voice join token key | `token-key.txt` in `C:\Thornswood-Voice` on the VPS. `C:\Thornswood-Voice-Dev` has its own, which dev voice makes itself; `vps-dev-instance.ps1` never copies live's (#1083) | Signs the token that says which profile a voice connection belongs to. Enforced: a connection that cannot prove itself with one is refused, and the service mints one only when the site says the Discord ticket owns that profile (#1303, #1315). Holding the key is being able to join voice as anybody. | The service makes it itself. Delete the file and run `Install-Voice.ps1 -Restart`; tokens already issued stop working, and the launcher's voice page and the game's chat each ask for a new one when they connect again (one token, one connection, two minutes: #1322). |
| TURN relay key, not in use yet | `turn-key.txt` in `C:\Thornswood-Voice` on the VPS, put there by hand, and its own in `C:\Thornswood-Voice-Dev`, put there by hand too; `vps-dev-instance.ps1` never copies the live one (#1083). Neither is there yet: no relay has been stood up, so the service offers STUN only | Nothing yet. Once a relay is up, the voice service makes each browser a credential from it, and a credential lets whoever holds it send traffic through the relay until it expires. **Not enforced** as to who gets one: `/ice` answers anybody who asks. | Whoever runs the relay changes its shared secret there, puts the same value in `turn-key.txt`, and runs `Install-Voice.ps1 -Restart`. Credentials already handed out stop working at once. |
| Backup passphrase | `C:\Thornswood-Backup\key.txt` on the VPS and `Documents\thornswood-backup-key.txt` on Patrick's machine, one copy in each on purpose | The nightly backups, which hold the site's `config.json`, `bot.env.json` and the live game server's `private` folder: every VPS secret above except the voice service's files. | `Install-Backup.ps1` sends the Documents copy up when the box has no `key.txt` (a new box, issue #454), makes one when neither has it, and copies it down when the Documents copy is missing. Keep the old one until the backups made with it have aged out. |
| GitHub access | your own `gh auth login`, kept in Windows' credential store | Pushing branches and opening pull requests here, and a main Ship's download of the launcher CI built. Releases go to the VPS, not GitHub, since #897 and #907. | You: `gh auth logout`, then `gh auth login`, or revoke it on GitHub under Settings, Applications. Collaborator access to the source repo is Patrick's to give or take away. |
| VPS access | your own key, `.ssh\thornswood_ed25519` in your profile, made by `Setup-SshKey.ps1`, with its public half in `C:\ProgramData\ssh\administrators_authorized_keys` on the VPS, taken only through the bridge; and your own bridge token, `.ssh\thornswood-box-token`, whose SHA-256 is in a file named for you in `C:\Thornswood-Bridge\tokens` on the VPS. Made on One, it waits in `box-access\<you>\box-token.txt` in the scratch folder (the path Grant-BoxAccess.ps1 prints) until it is sent to you, and that file is then deleted (`docs\BOX-ACCESS.md` in the private ops repo) | Administrator on the VPS, and so every VPS row in this table: the site, the bot, both game servers, voice and the backups. Neither half alone gets a shell. None of the scripts needs the Administrator password. | No key is made for a new person or machine since 31 Oct 2026 (Patrick's answer A on q-retire-box-keys, #2862): box work goes through the deploy gate (`Box-Run.ps1`), which needs none, and the desk's key, box-run.yml's, is renewed from the cloud (`Renew-BoxKey`). A key already given is changed by Patrick, one name at a time, with `Grant-BoxAccess.ps1` from a machine that holds one: `-Name <you> -Remove` takes your key and token off and leaves everybody else's. For a new pair, move the old key aside (rename both `.ssh\thornswood_ed25519` and its `.pub`, say by adding `.old`) and delete `.ssh\thornswood-box-token`, then run `Setup-SshKey.ps1`, which makes a new key and prints its line. Patrick runs `Grant-BoxAccess.ps1 -Name <you> -FromClipboard` with it, which replaces your old key and token on the box, and sends you the new token to paste. Delete the `.old` pair once `Setup-SshKey.ps1 -Test` passes. |
| VirusTotal API key | the environment variable `VT_API_KEY` on the machine that runs the optional manual upload, and nowhere in this repository: `Publish-VirusTotal.ps1` reads it from there only, so it has no file to be committed in and no parameter to be typed on a command line | Reading and uploading under our VirusTotal account when somebody runs the manual tool. Publish, Package, and Ship do not call it (#802). | Whoever owns the VirusTotal account, in the account's own API key page, then sets the variable on that machine. A machine without it skips a manual run; publish does not need the key. |
| Nexus Mods API key | `%LOCALAPPDATA%\Thornswood-Release\Nexus\api-key.txt` on One, outside the launcher folder (#8334). Run the setter again if the old copy is missing. Written by `.\scripts\release\Set-NexusKey.ps1` at a prompt, and the secret `NEXUS_API_KEY` of the GitHub environment `desk` (main only), put there by `Set-NexusKey.ps1 -ToEnvironment desk` and read only by `nexus-run.yml`; a cloud session holds no copy and runs the scripts through `scripts\release\Nexus-Run.ps1` (#2841); nowhere in this repository. `scripts\release\Nexus.ps1` reads it from the file, or from the variable `THORNSWOOD_NEXUS_API_KEY` that nexus-run.yml sets from the secret, and sends it only in the `apikey` header to api.nexusmods.com, never to the upload addresses Nexus hands back (#2914) | Everything Patrick's Nexus account may do through the API: new file versions and description edits on Thornswood Content (192001) and the Thornswood Client Runtime (192762) (`Send-NexusFile.ps1`, `Set-NexusDescription.ps1`), and new and published revisions of the collection `7essxf` (`New-NexusRevision.ps1`). `Set-NexusKey.ps1 -Check` says where the key was found and whether its account owns both mods, without showing it. | Patrick, at https://www.nexusmods.com/settings/api-keys, then `Set-NexusKey.ps1` on One and `Set-NexusKey.ps1 -ToEnvironment desk` there. |
| Engine pin robot's App key | The secret `PIN_APP_KEY` of the GitHub environment `engine-pin` (main only), beside its client id in the variable `PIN_APP_CLIENT_ID`; the key is the private key of the Thornswood pin robot, a GitHub App of ThornswoodRP installed on Thornswood alone, and is kept nowhere else. Only `.github\workflows\engine-pin.yml` reads it, in the two jobs that push `engine-pin/next` and open its pull request, never in the job that runs the front's npm build (#5256), and `.github\workflows\merge-release.yml` in its name-content job, which runs nothing but `Set-NewestContent.ps1` (#8283), and `.github/workflows/collection-published.yml`, which pushes the records `New-PublishedRecords.ps1` moved to a publish's revision from its artifact, and no other file, and opens their pull request (#9937) | Writing contents and pull requests on Thornswood: the pin branch and its pull request. Its push and pull request start the pull request checks like anybody's, which the run's own token does not. Issues write too, for `.github\workflows\auto-merge.yml` alone: a merge from the queue closes the issues its pull request's `Closes #N` names as whoever queued it, and without it the robot's queued merges closed none. Variables write, for `.github\workflows\merge-release.yml`'s name-content job alone: it names the newest kept content builds in the repository variable `CONTENT_DEV_NEWEST`, which every check reads with its own start instead of listing the builds (#8283) | Patrick, in the App's settings on GitHub (General, Private keys): generate a new key, put it in `engine-pin` with `gh secret set PIN_APP_KEY --env engine-pin`, then delete the old key there |
| Board App key | The secret `BOARD_APP_KEY` of the GitHub environment `board` (main only), beside the variables `BOARD_APP_CLIENT_ID` and `BOARD_NUMBER`; the private key of the thornswood-board App of ThornswoodRP, installed on Thornswood alone (`records\github-apps.json`). `.github\workflows\board.yml` and `board-read.yml` each mint a token from it per run (#5185) | Moving and reading the cards on the org board "Thornswood To Do", and reading and editing the issues they stand for | Patrick, in the App's settings on GitHub (General, Private keys): generate a new key, put it in `board` with `gh secret set BOARD_APP_KEY --env board`, then delete the old key there |
| Engine pin wake token | The secret `THORNSWOOD_PIN_WAKE` of the engine fork, ThornswoodRP/skymp: a fine-grained token of Patrick's scoped to this repository, which the fork uses to start `.github\workflows\engine-pin.yml` here when its engine branch moves (`engine\README.md`). It runs out on 1 Nov 2027 (#6073) | Starting workflows in this repository, nothing else | Patrick, at github.com/settings/personal-access-tokens: regenerate it with the same single repository and permission, then `gh secret set THORNSWOOD_PIN_WAKE --repo ThornswoodRP/skymp`, and write the new end date in `records\access-expiry.json` |
| Code signing | `records\signing\signing.json` on a machine that signs, written from `records\signing\signing.template.json` by `Setup-ShipMachine.ps1`. It names the setup and holds no key: the credential is the `az login` on that machine, as the person who ships from it, with an account of their own that holds the Certificate Profile Signer role on the Artifact Signing profile ([Your own signing sign in](set-up-a-machine.md#your-own-signing-sign-in)), or a certificate in that machine's own store | Whether Windows treats the launcher and the installer as ours rather than as an unknown download. | Patrick, in Azure: the signing account and the tenant are his. He makes each person's account, gives it the role, and takes the role away when they stop shipping. Without the file `Sign-Artifact.ps1` signs nothing and a local build carries on unsigned. Ship refuses that soft skip before anything reaches the site or the feed. |
| The domain, thornswood.net | Registered at Cloudflare, in Patrick's own Cloudflare login, which he signs in to with GitHub (`docs\OWNERSHIP.md` in the private ops repo). Nothing about it is kept on a machine or in this repository | The address everybody reaches the site, the feed and the launcher downloads at. Whoever holds the login can point it anywhere or let it lapse. | Patrick, in that Cloudflare login: renewing, moving or changing the records. Nobody else holds it. |

**The rule for this table.** A control that does not exist is listed as
**not enforced**, never left out and never left in as though it worked. The
first row used to say the game server had a password, in
`server-settings.json`, while the script that manages it said there was
nothing there to write.

**When a token runs out.** `records\access-expiry.json` holds every token
the automation uses, the GitHub App keys, the run's own token, the Nexus key,
the staff webhook, the pin wake token and the two Cloudflare API tokens in
Thornswood-Ops, each with its end date as the issuer shows it, or why it has
none, and how it is replaced (#4175). The outside watcher reads it once a day
and tells #staff-updates when a date is two weeks off or less, or when a
token has no end date written. A pull request that starts using a token adds
it there; one that stops takes it out.

**Who gets into the game.** `Deploy-Gamemode.ps1` writes `offlineMode`
true to `server-settings.json`. On Main and Dev the engine asks the
gamemode for permission before handing over a character (#4122). The
launcher gets a signed join pass and a key for that pass from the site
over HTTPS at `/api/play/pass`. Each connection gets its own challenge.
The server checks the answer, the pass signature, the server and the
expiry. Before a new login it also matches the launcher's number on the
pass to the package in the installed `thornswood-build.json` (#11289).
The signed release takes that number from the launcher it carries. A
server-only release can reuse the same package. A manual gamemode deploy
keeps the installed number. Deploy a signed release first if there is no
number to carry. The site reads each server's stamp beside its log. That
lets it see a change or rollback before GitHub reports it. A missing or
unreadable stamp blocks new game logins until the stamp is restored.
While Main awaits its first release with a package number, the site can
identify a signed stamp with an empty launcher field. It checks the
installed commit against the local deployment record and the stamp's
bytes against that release. For a server-only release the launcher must
match the published package's executable byte for byte. The site never
uses a cached channel version to fill in a missing number.
The server checks staff restraints against the profile on the signed pass.
Only that profile can enter. A pass issued just to keep an existing game
running through an update cannot start another game.

A bad answer returns you to character selection. If a release changes
the required launcher while the list is open, close Skyrim, update the
launcher and press Play again. If the server cannot read its installed
version, try again in a minute. Picking a different character cannot
resolve either problem. If no answer arrives
within three minutes, the server refuses that connection too. You stay
out of the world while waiting. The command relay still checks the
session and the one-game limit for each Discord account. A rehearsal
with `thornswoodRequirePass` explicitly set to
`false` skips the challenge requirement. Leave it on for both servers.

The door separately checks `private\allowed.json`, refreshed from the
site every five minutes. Until `Set-Door.ps1 -Enforce` writes
`"enforce": true`, it records WOULD TURN AWAY in `private\door.log`.
That setting does not turn off the login check.

**Old launchers.** A launcher older than 1.0.197 read the join password out of
`version.json` rather than asking the site. `Publish-Update.ps1` takes it out
of the feed on every publish, so those copies keep whatever they last read. It
opens nothing either way.

**Copies.** The nightly backups, on the box, on the Oracle VM and on Google
Drive once `Send-Backups.ps1` has sent them (#2862), are encrypted with the
passphrase, which never leaves the box but in Patrick's own keeping. `Backup-Server.ps1`, the whole-server copy taken by hand,
encrypts its zip on the box with the same passphrase and brings down only
`thornswood-backup-<stamp>.zip.enc` (the site's config, the bot and voice
folders whole, voice chat included, and every game server's `private`
folder), so no plain copy reaches a machine that runs it. `Fetch-Backups.ps1`
deletes a copy taken by hand 30 days after the day in its name, as the
privacy page says.

**Checking a row.** Each of these reads, and none prints a value:

- `.\scripts\ops\Check-Roster.ps1`: whether `door.json` and `allowed.json` are in
  both servers' `private` folders, by name and size.
- `.\scripts\ops\Set-Door.ps1`: whether the live door is enforcing or only watching,
  and whether it is refreshing. Add `-Root C:\Thornswood-Server-Dev` for dev.
- `.\scripts\vps\Check-Site.ps1`: whether the site's client secret and bot token look
  right and the bot can read the Discord.
- `.\scripts\deploy\Install-Backup.ps1 -Status`: whether the passphrase is on the box,
  by length.
- `.\scripts\ops\Set-DevNews.ps1 -Check`: whether the dev webhook is set and which
  channel it points at.
- `.\scripts\vps\Setup-SshKey.ps1 -Test` and `gh auth status`: your own two.
- `https://thornswood.net/api/allowed` in a browser answers `no` with a 401
  while `botKey` is set, and `not set up` with a 404 when it is not.

Never paste any of them into a chat, a commit, a Discord message or a doc.
