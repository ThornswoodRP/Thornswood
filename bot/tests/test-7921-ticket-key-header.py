"""
test-7921-ticket-key-header.py

Issue #7921. The site's /api/ticket read the door key out of the JSON body,
so it read and parsed the body from anybody before it could check it. It now
checks the X-Thornswood-Key header first, so the bot's push has to send the
key there.

  K1 push sends the key in X-Thornswood-Key, to the ticket address.
  K2 and still in the body, so a site from before takes it too.
  K3 a bot with no key sends nothing at all.

Never connects to anything.
"""
import os
import sys
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import _pyguard  # noqa: F401  (first after the path: Python 3.11 or newer, #2276)
import io
import json
import urllib.request

os.environ.setdefault('DISCORD_TOKEN', 'not-a-real-token')

import harness_bot  # noqa: E402

bot = harness_bot.whole()
PASS = []
FAIL = []


def yes(what, cond):
    (PASS if cond else FAIL).append(what)
    print(('PASS  ' if cond else 'FAIL  ') + what)


class Answer(io.BytesIO):
    """The site's 200 {"ok": true}, as urlopen hands it back."""
    status = 200

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.close()


seen = []


def site(req, timeout=None):
    seen.append(req)
    return Answer(b'{"ok": true}')


keep = (bot.KEY, urllib.request.urlopen, bot.log)
try:
    bot.KEY = 'the-door-key'
    bot.log = lambda *a: None
    urllib.request.urlopen = site
    got = bot.push('help', 'a ticket', 'some detail', 'tester', 1)
    req = seen[0] if seen else None
    yes('K1 push sends the key in X-Thornswood-Key, to the ticket address',
        got is True and req is not None and req.full_url == bot.SITE + '/api/ticket'
        and req.get_header('X-thornswood-key') == 'the-door-key')
    body = json.loads(req.data.decode()) if req is not None else {}
    yes('K2 and still in the body, so a site from before takes it too', body.get('key') == 'the-door-key')

    seen.clear()
    bot.KEY = ''
    yes('K3 a bot with no key sends nothing at all',
        bot.push('help', 'a ticket', 'some detail', 'tester', 1) is False and not seen)
finally:
    (bot.KEY, urllib.request.urlopen, bot.log) = keep

print('')
print('%d passed, %d failed' % (len(PASS), len(FAIL)))
sys.exit(1 if FAIL else 0)
