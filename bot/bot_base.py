"""
Where the bot's files are, and the roots it trusts (#3111), before
anything else connects. The first module bot.py loads.

Part of the bot: bot.py loads it (#5357).
"""
import os
import urllib.request

# THE BOT'S RECORDS (#4428). Everything the bot writes and keeps goes in its
# data folder, DATA_DIR below: data under the bot's folder
# (C:\Thornswood-Bot\data on the VPS), or the folder the service names in
# THORNSWOOD_BOT_DATA (BotService.cs). These are all of them, and
# tests\test-4428-bot-records-folder.js holds this list to the files the
# code names there:
#   roots.pem               the roots it trusts, written at every start
#   heartbeat.json          its heartbeat for the watchdog, every minute
#   joins.json              which arrival each person was, and the
#                           joins.json-before-restore-<stamp> copies a
#                           restore sets aside, which it deletes at 30 days
#   welcome-posts.json      message links for welcome posts, keyed by message ID
#   legacy-welcome-deletions.json  account IDs from deletion requests, each
#                           with the cutoff for the ready-time search for a
#                           welcome card that has no saved link (#5014)
#   open-tickets.json       which thread is each person's open ticket
#   commands-synced.json    the slash commands it last registered
#   trouble-posts.json      which message is which row of the site's trouble
#   report-posts.json       message IDs for copies of site inbox rows
#   prayer-posts.json       message IDs for copies of shrine prayers
#   moderation-posts.json   message IDs for copies of moderation log lines
#   report-copies-looked.json, moderation-copies-looked.json
#                           which sources have had their copies from before
#                           #6803 looked for once (#4308)
#   deletion-requests.json  put there by Delete-Person.ps1; read and removed
#                           at the next start
#   news-said.json          which release notes it has posted
#   rules-carried.json      who reacted to a rules message it sent again
#   restarts-said.json      which restart notices it has posted
#   staff-announcement-intents.json  durable explicit game announcement receipts
#   staff-notices.json      which staff notice became which message
#   public-notices.json     which notice for everybody became which messages
#   problems-filed.json     the Report a problem issues it has filed
#   see-all-panel.json      which message was the See every faction and hold
#                           panel, until the bot takes it down (bot_see_all.py)
#   forum-posts.json        which #suggestions or #test-findings post is
#                           which issue, and what each was told (#8125)
#   post-files\             a copy of each file on those posts, a folder an
#                           issue (#8937), read by Read-PostFiles.ps1
#   channel-setup.json      the testing channels setup, once applied
#   known-issues.json       which #known-issues post is which issue
#   direct-tasks.json       the bot's note on each test task a person posted
#                           themselves, while the post is up (#8829)
#   office-roles.json       which Discord role is which hold's seat or office
#   test-marks.json         which test task marks it has written on the board
#   staff-messages.txt      the watchdog's messages it has said
#   staff-unsaid.txt        what it did with each ask to take one back
#   bot.log                 its log, written by the service, not the bot
# The service's account may write there and nowhere else in the bot's
# folder: the code is read only to it, so nothing that gets into the bot can
# rewrite bot.py or put a module beside it for the next start to import.
# With no data folder yet, a box whose full install is older than #1104,
# DATA_DIR is the bot's own folder, as it was then, so a code only deploy
# never starts the join numbers again; the full install moves them across
# while the bot is stopped (Bot-Service.ps1).
HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.environ.get('THORNSWOOD_BOT_DATA') or (
    os.path.join(HERE, 'data') if os.path.isdir(os.path.join(HERE, 'data')) else HERE)

# The roots the bot trusts are its own file, roots.pem in its data folder: the
# roots in certifi's bundle (requirements.txt, by hash) less those trust.py
# leaves out, eMudhra's (#3111). It is written again at every start, before
# discord.py or urllib makes a single connection.
#
# Not the box's certificate store. Its automatic root update is off by
# policy, so it lacks what discord.com chains to and the handshake died with
# "unable to get local issuer certificate" (#2736); and it holds emSign Root
# CA - G1 in LocalMachine\Root (read on the box 21 Oct). Python's default
# SSL context on Windows loads that store as well as SSL_CERT_FILE, so
# pointing SSL_CERT_FILE at the file is not enough on its own. Every
# connection the bot makes goes through CONTEXT instead, made from the file
# alone: urllib through the opener installed here, discord.py's HTTP and
# gateway through the connector TrustedClient gives it at login.
# SSL_CERT_FILE names the same file for anything else in the process.
#
# Always this file, whatever the environment named before. Install-Bot used to
# set SSL_CERT_FILE to certifi's bundle as the box's own Python found it, with
# none of py-libs on its path, so it named the certifi that Python had
# installed for itself, if any, and not the one requirements.txt pins.
# certifi is in requirements.txt beside discord.py, so a bot without it is
# missing its libraries and stops here, saying so, rather than connecting
# without its roots (#2736).
import trust
ROOTS = os.path.join(DATA_DIR, 'roots.pem')
_trusted, _left_out = trust.write_bundle(ROOTS)
os.environ['SSL_CERT_FILE'] = ROOTS
os.environ['REQUESTS_CA_BUNDLE'] = ROOTS
CONTEXT = trust.context(ROOTS)
urllib.request.install_opener(
    urllib.request.build_opener(urllib.request.HTTPSHandler(context=CONTEXT)))

import discord


# A discord.Client whose every request and gateway connection verifies
# against CONTEXT (#3111). trust.py makes the class, the one every script in
# bot/ that logs in to Discord makes its client from (#3604).
TrustedClient = trust.client_class(CONTEXT)
