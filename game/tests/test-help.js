'use strict';
/*
  test-help.js

  /help names every command the person can type, and never one they would be
  refused (#10369, and the To Do List entry before it: the first thing a new
  person learned about this server was a command that then answered "no").

  The whole gamemode over the stand-in server, with an admin, a member of
  staff, a named tester and an ordinary person on it.

    A  /help and /commands: the groups, each word once, short enough for the
       voice service, which cuts a line at 400 characters.
    B  /help <command>: each way that person may use it.
    C  the lists hold every command written down elsewhere: PLAYER_WORDS, and
       each typed row of docs/systems/commands.md.
    D  what a person is told is what they can run: each command on nobody's
       list refuses them, and each role's own does not.
    E  the chat box is sent the same list, once, and again when their rights
       move or their page loads again.

      node game/tests/test-help.js

  Read only.
*/
const fs = require('fs');
const path = require('path');
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks(), yes = (what, ok, got) => t.yes(what + (ok || got === undefined ? '' : ' ' + JSON.stringify(got)), ok);
const w = standIn.world({ name: '10369-help', settings: { thornswoodAdmins: [101], thornswoodDevs: [102], thornswoodPlaytesters: [103] } });
const [ADMIN, STAFF, TESTER, GUEST] = [101, 102, 103, 104].map((profileId, i) => w.person(0xff010369 + i, {
  profileId, name: ['Admin', 'Staff', 'Tester', 'Guest'][i], cell: '3c:Skyrim.esm', pos: [1000 + i * 100, 0, 0]
}));
const EVERYBODY = [ADMIN, STAFF, TESTER, GUEST];
yes('the whole gamemode loads', w.boot());
if (!w.loaded()) t.done(w);
EVERYBODY.forEach(w.arrive);
w.run(30000);
const ask = (actor, line) => { const n = w.heard(actor).length; w.say(actor, line); return w.heardSince(actor, n); };
const groups = (lines) => lines.slice(0, -1).map((l) => l.split(': ')[0]).join();
const words = (lines) => lines.slice(0, -1).flatMap((l) => l.split(': ')[1].split(' '));
const src = (...bits) => fs.readFileSync(path.join(__dirname, '..', '..', ...bits), 'utf8').replace(/\r\n/g, '\n');

/* A */
const help = EVERYBODY.map((a) => ask(a, '/help'));
yes('A1 each is told the groups that are theirs', help.map(groups).join('|') ===
  'Yours,Testing,Staff,Admin|Yours,Testing,Staff|Yours,Testing|Yours', help.map(groups));
yes('A2 and where the rest is', help.every((l) => l[l.length - 1] === '/help <command> says how to use one. The rest is in Esc, Help.'));
yes('A3 no word is there twice', help.every((l) => new Set(words(l)).size === words(l).length));
yes('A4 no line is long enough to be cut', help.flat().every((l) => l.length < 400), Math.max(...help.flat().map((l) => l.length)));
yes('A5 /commands is the same', ask(GUEST, '/commands').join('|') === help[3].join('|'));
yes('A6 a word nobody has names no other', ask(GUEST, '/fish').join('|') === 'No command called /fish. /help lists yours.');

/* B */
yes('B1 /help give is one way for a tester', ask(TESTER, '/help give').join('|') === '/give <item> [count]: Give yourself an item: /give iron ore 5.');
yes('B2 and two for staff, slash or none', ask(STAFF, '/help /give').length === 2);
yes('B3 another spelling is found', ask(GUEST, '/help whisper').join('|') === '/w <words>: Whisper.');
yes('B4 one that is not theirs, and one that is no command, read the same',
  ask(GUEST, '/help ban').join('|') === 'You have no /ban command. /help lists yours.' &&
  ask(GUEST, '/help land').join('|') === 'You have no /land command. /help lists yours.');

/* C */
const chat = /^const PLAYER_WORDS = (\[[\s\S]*?\]);$/m.exec(src('game', 'gamemode', 'chat-commands.ts'));
const PLAYER_WORDS = new Function('return ' + chat[1])();
yes('C1 an ordinary person is told PLAYER_WORDS, in its order', words(help[3]).join(' ') === PLAYER_WORDS.join(' '));
const page = src('docs', 'systems', 'commands.md');
const from = page.indexOf('\n## Staff and dev commands\n');
const table = page.slice(from, page.indexOf('\n## ', from + 4)).split('\n').filter((l) => /^\| `\//.test(l));
// Sent by a page of the Esc menu, answered to nobody, or not the game's.
const SENT = /never typed|page of the Esc menu|What the pages under|Opens the Events view|Sent by Character base|^\| `[^|]*\| (Nobody|[^|]*Discord)|\(Discord\)/;
const typed = table.filter((l) => !SENT.test(l)).flatMap((l) => l.split(' | ')[0].match(/`\/[a-z-]+/g).map((x) => x.slice(1)));
// Only on Dev, and this is Main.
const missing = [...new Set(typed)].filter((x) => x !== '/testroom' && !words(help[0]).includes(x));
yes('C2 an admin is told every typed command on the page (' + new Set(typed).size + ')', typed.length > 40 && !missing.length, missing);

/* D */
const box = w.box(), tools = box.__thornswoodCommandTools, policy = box.__thornswoodStaffPermissions;
yes('D1 no page\'s own line is told to anybody', !['/staffguild', '/staffquests', '/staffworld'].some((x) => words(help[0]).includes(x)));
const beyond = words(help[0]).filter((x) => !words(help[3]).includes(x));
const letIn = beyond.filter((x) => !/not yours|staff|admin/i.test(ask(GUEST, x + (x === '/book' ? ' reward iron ore' : ' add Somebody')).join(' ')));
yes('D2 each command a guest is not told about refuses them (' + beyond.length + ')', beyond.length > 40 && !letIn.length, letIn);
const refused = ['/heal', '/where', '/inspect'].filter((x) => /not yours/.test(ask(TESTER, x).join(' ')));
yes('D3 and the tester\'s own do not refuse the tester', !refused.length, refused);

/* E */
const sent = (a) => w.prop(a, 'thornswoodSocialCommands');
yes('E1 each game has the list /help names', EVERYBODY.every((a, i) =>
  [...new Set(sent(a).rows.map((r) => r.word))].sort().join() === words(help[i]).sort().join()));
yes('E2 with how each is used and what it does', sent(ADMIN).rows.every((r) => r.syntax.indexOf(r.word) === 0 && r.text && Object.keys(r).join() === 'word,syntax,text'));
const at = EVERYBODY.map((a) => sent(a).at);
w.run(30000);
yes('E3 and is not sent it again for nothing', EVERYBODY.every((a, i) => sent(a).at === at[i]));
w.mp().getServerSettings().thornswoodPlaytesters.push(104);
w.run(5000);
yes('E4 a tester made while on is sent theirs', sent(GUEST).at > at[3] && sent(GUEST).rows.some((r) => r.word === '/give') && sent(TESTER).at === at[2]);
const then = sent(TESTER).at;
w.say(TESTER, '/party refresh');
yes('E5 a page that loads again asks and gets it again', sent(TESTER).at > then);
yes('E6 and the mark is what moved', policy.mark(104) !== policy.mark(101) && tools.mark(104) === tools.mark(104));
t.done(w);
