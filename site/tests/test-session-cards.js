/*
  test-session-cards.js

  The Play sessions page: a group a person, whoever was heard from last at
  the top, closed until it is opened, with that person's sessions in it as a
  table, newest first, and one session's logs behind its Logs button.

  The parts worth a test are the ones that can be quietly wrong and still look
  right:

    - a session with no character never reached either world, so it is never
      said to have been on Main or Dev;
    - a session with no end says so, and is only said to be playing while
      that is likely;
    - the filters show what they claim to, and the page says how many of all
      the sessions are on it;
    - a closed group says when that person last played and that a session of
      theirs crashed, so nobody has to open it to find out, and it stays open
      or closed as it was left when a new session comes in.

  This runs the hub as it ships (tests\fixtures\hub-page.js).

  Read only. It runs no server.
*/
const hubPage = require('../../tests/fixtures/hub-page');

let pass = 0, fail = 0;
const yes = (what, c) => {
  if (c) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
};

const HOUR = 3600000, NOW = Date.now();
const mk = (o) => Object.assign({
  who:'1', name:'Djinn', profile:7, version:'1.1.79', channel:'main',
  start:NOW - 2 * HOUR, end:NOW - HOUR, minutes:60, session:'s1'
}, o);

(async () => {
const rows = [
  mk({ session:'older', name:'Lydia', start:NOW - 9 * HOUR, end:NOW - 8 * HOUR, minutes:150, keep:true, keptBy:'Aela' }),
  mk({ session:'dev', name:'Farkas', channel:'dev', start:NOW - 3 * HOUR }),
  mk({ session:'main', name:'Aela', start:NOW - 2 * HOUR }),
  mk({ session:'stuckM', who:'2', profile:0 }), mk({ session:'stuckD', who:'2', profile:0, channel:'dev' }),
  mk({ session:'stuckU', who:'2', profile:0, channel:'', version:'' }),
  mk({ session:'red', trouble:'the game crashed', troubleAt:'bad', troubleFile:'crash.log' }),
  mk({ session:'yellow', trouble:'an update did not install', troubleAt:'warn' }),
  mk({ session:'noend', start:NOW - 50 * HOUR, end:0, minutes:0 }),
  mk({ session:'now', name:'Vilkas', who:'9', start:NOW - 0.5 * HOUR, end:0, minutes:0 })
];
const hub = await hubPage({ path:'/sessions', data:{ sessions:rows, records:{ names:{ 7:'Bjorn' } } },
  answer:(at) => at.startsWith('/api/session-logs') ? { status:200, body:{ session:'main', client:{}, server:[], chat:[] } } : undefined }).ready();
const open = (h, who) => h.press('[data-person="' + who + '"]');
yes('every group is closed when the page opens, with no session of theirs drawn',
    hub.all('.person').length === 3 && !hub.all('.person').some((d) => d.hasAttribute('open')) && hub.all('[data-logs]').length === 0);
['1', '2', '9'].forEach((who) => open(hub, who));
const row = (sid) => hub.all('tr').filter((r) => r.querySelector('[data-logs="' + sid + '"]'))[0];
const at = (sid, head) => row(sid).querySelectorAll('td').filter((c) => c.getAttribute('data-label') === head)[0].textContent.trim();
const order = hub.all('[data-logs]').map((b) => b.dataset.logs);

yes('one row a session', order.length === rows.length);
yes('newest first in a person\'s group', order[0] === 'now' && order.indexOf('main') < order.indexOf('dev') && order.indexOf('dev') < order.indexOf('older'));
yes('a row says as whom, and its Logs button whose', at('main','Character') === 'Bjorn' && /^Logs: Aela, /.test(row('main').querySelector('[data-logs]').getAttribute('aria-label')));
yes('and how long, in hours and minutes', at('older','For') === '2 h 30 min');
yes('under a minute says so', hub.win.forMins(0.5) === 'under a minute');
yes('a session just begun with no end is playing', at('now','Stopped') === 'playing' && at('now','For') === '30 min');
yes('one from days ago with no end says its end was not sent, and no length', at('noend','Stopped') === 'not sent' && at('noend','For') === '');
yes('there is no note column', hub.html('page').indexOf('>Note<') < 0);

/* ---- where a session got to --------------------------------------------- */
yes('a session with a character on main reads Main', at('main','Where') === 'Main');
yes('a session with a character on dev reads Dev', at('dev','Where') === 'Dev');
yes('one that never picked a character reads Main Launcher', at('stuckM','Where') === 'Main Launcher');
yes('or Dev Launcher', at('stuckD','Where') === 'Dev Launcher');
yes('or plain Launcher where the build was not reported', at('stuckU','Where') === 'Launcher');

/* ---- what went wrong ----------------------------------------------------- */
// The line under a row, when the row has one.
const under = (sid) => { const all = hub.all('tr'), next = all[all.indexOf(row(sid)) + 1]; return next && /\btold\b/.test(next.className) ? next : null; };
const pills = (sid) => (under(sid) ? under(sid).querySelectorAll('.pill') : []).map((p) => p.textContent.trim()).join();
const words = (sid) => (under(sid) ? under(sid).textContent.replace(/\s+/g, ' ').trim() : '');
yes('a crashed session says crash', pills('red') === 'crash');
yes('an update or load order failure says would not play', pills('yellow') === 'would not play');
yes('a clean session says neither', pills('main') === '');
yes('and what went wrong is said in words under the row', words('red') === 'crash the game crashed' && words('yellow') === 'would not play an update did not install');
yes('a held session says who holds it', words('older') === 'held by Aela');

/* ---- all of a session's logs, from its row ------------------------------- */
yes('each row has its own Download all, named for whose and when', hub.all('[data-zip]').length === rows.length &&
    /^Download all: Aela, /.test(row('main').querySelector('[data-zip]').getAttribute('aria-label')));

/* ---- the logs button ----------------------------------------------------- */
yes('logs are not fetched with the page', !hub.calls.some((c) => c.path.startsWith('/api/session-logs')));
hub.press('[data-logs="main"]'); await hub.settle();
yes('and are asked for one session at a time, by its id and whose it is',
    hub.calls.filter((c) => c.path.startsWith('/api/session-logs')).map((c) => c.path).join() === '/api/session-logs?session=main&who=1');
yes('they open in a popup with a download for all of them', !!hub.popup() && !!hub.id('logzip'));
hub.press('[data-close]');
yes('the page never calls the note endpoint', !hub.calls.some((c) => c.path.indexOf('/api/session-note') >= 0));

/* ---- the page says what it is hiding ------------------------------------- */
yes('the page says how many of all the sessions it shows', hub.text('scount') === '3 people, 10 of 10 sessions');
hub.pick('#sshow', 'bad'); await hub.settle();
yes('a filter changes both the rows and the count', hub.all('[data-logs]').length === 1 && hub.text('scount') === '1 person, 1 of 10 sessions');
hub.type('#sfind', 'zzzznope'); await hub.settle();
yes('and a page with nothing on it still says of how many', /No sessions/.test(hub.text('sessionlist')) && hub.text('scount') === '0 people, 0 of 10 sessions');

/* ---- a group a person ---------------------------------------------------- */
const four = [1, 2, 3, 4].map((n) => mk({ session:'d' + n, who:'4', name:'Dag', version:'1.0.' + n, minutes:1, start:NOW - (20 + n) * HOUR, end:NOW - (20 + n) * HOUR + 60000 }));
const sessions = four.concat([
  mk({ session:'long', who:'1', name:'Old Name', minutes:600, start:NOW - 40 * HOUR, end:NOW - 30 * HOUR }),
  // Began before Bryn's and ended after: Aela's logs are the newer.
  mk({ session:'a2', who:'1', name:'aela', minutes:300, start:NOW - 6 * HOUR, end:NOW - HOUR }),
  mk({ session:'b1', who:'2', name:'Bryn <b>', minutes:20, start:NOW - 5 * HOUR, end:NOW - 4 * HOUR, trouble:'the game crashed', troubleAt:'bad', troubleFile:'crash.log' }),
  mk({ session:'b2', who:'2', name:'Bryn <b>', minutes:20, start:NOW - 3 * HOUR, end:NOW - 2 * HOUR }),
  mk({ session:'c1', who:'3', name:'Zed', minutes:30, start:NOW - 8 * HOUR, end:NOW - 7 * HOUR, trouble:'the game crashed', troubleAt:'bad', troubleFile:'crash.log' }),
  mk({ session:'lost', who:'', name:'', minutes:1, start:NOW - 90 * HOUR, end:NOW - 89 * HOUR })]);
const load = (o) => hubPage(Object.assign({ path:'/sessions', data:{ sessions } }, o)).ready();
const g = await load();
const people = () => g.all('[data-person]').map((x) => x.dataset.person).join();
const line = (who) => g.one('[data-person="' + who + '"]').textContent.replace(/\s+/g, ' ');
const logs = () => g.all('[data-logs]').map((b) => b.dataset.logs).join();
const isOpen = (who) => g.one('[data-person="' + who + '"]').parentNode.hasAttribute('open');

yes('whoever has the most recent logs is at the top, by when a session ended (' + people() + ')', people() === '1,2,3,4,');
yes('a group goes by the newest name its account gave', /aela/.test(line('1')) && !/Old Name/.test(line('1')));
yes('a closed group says when they last played', line('1').indexOf('Last played ' + g.win.whenUtc(NOW - HOUR)) >= 0);
yes('and how many sessions and how long in all', /Sessions 2\D/.test(line('1')) && /Time played 15 h 0 min/.test(line('1')));
yes('a crash in the last session is marked on it', g.one('[data-person="3"]').querySelectorAll('.pill').map((p) => p.textContent).join() === 'crash');
yes('and one in an earlier session is counted on it', g.one('[data-person="2"]').querySelectorAll('.pill').length === 0 && /Sessions 2, 1 crash/.test(line('2')));
yes('a name is text and never a tag', /Bryn <b>/.test(line('2')));
yes('a session with no account is on the page all the same', /no Discord account/.test(line('')));

open(g, '2');
yes('pressing one opens that person and nobody else, their newest session first', logs() === 'b2,b1' && isOpen('2') && !isOpen('1'));
yes('and keeps the focus on what was pressed', g.focused().dataset.person === '2');
g.win.take({ sessions: sessions.concat([mk({ session:'z9', who:'3', name:'Zed', start:NOW - 0.2 * HOUR, end:0, minutes:0 })]), me:g.win.S.me, level:g.win.S.level });
g.win.fillSessions();
yes('a new session moves its person to the top, playing now, and leaves who is open as they were',
    people() === '3,1,2,4,' && /playing now/.test(line('3')) && /Time played 42 min/.test(line('3')) && logs() === 'b2,b1' && isOpen('2'));
open(g, '2');
yes('pressing it again closes it', logs() === '' && !isOpen('2'));
g.win.take({ sessions, me:g.win.S.me, level:g.win.S.level }); g.win.fillSessions();

const sorted = (by) => { g.pick('#ssort', by); return people(); };
yes('most played goes by the hours', sorted('most').indexOf('1,2,3,4') === 0);
yes('most sessions by how many', sorted('count').indexOf('4,1,2,3') === 0);
yes('most gone wrong by how many went wrong, then who played last', sorted('wrong').indexOf('2,3,1,4') === 0);
yes('name goes A to Z whatever the case', sorted('name').indexOf('1,2,4,') === 0);
yes('and last played puts it back', sorted('last') === '1,2,3,4,');

open(g, '4');
yes('somebody with more than three sessions has a search of their own', !!g.one('[data-mine="4"]'));
g.type('[data-mine="4"]', '1.0.3');
yes('it narrows theirs, says of how many, keeps the typing where it was and leaves everybody on the page',
    logs() === 'd3' && /1 of 4/.test(g.text('sessionlist')) && g.focused().dataset.mine === '4' && g.focused().value === '1.0.3' && people() === '1,2,3,4,');
g.type('[data-mine="4"]', ''); open(g, '4');
open(g, '2');
yes('and three or fewer have none', !g.one('[data-mine="2"]'));
open(g, '2');

g.type('#sfind', 'zed');
yes('a search that leaves one person opens them', people() === '3' && isOpen('3') && logs() === 'c1');
open(g, '3');
yes('who can still be closed', !isOpen('3'));
g.type('#sfind', 'old name');
yes('an old name finds its person, and their group says it holds one of their two', isOpen('1') && logs() === 'long' && /Sessions 1 of 2/.test(line('1')));
g.type('#sfind', '');
yes('and with the search gone everybody is back, closed', people() === '1,2,3,4,' && logs() === '');

const week = () => g.text('sweek');
yes('the last seven days are said: sessions, hours and people (' + week() + ')', week() === 'last seven days: 10 sessions, 16 h 15 min, 5 people');
yes('there is no Reset with nothing to reset', g.id('sreset').hidden === true);
g.type('#sfind', 'aela'); g.pick('#sshow', 'clean'); g.pick('#schan', 'main'); g.pick('#ssort', 'name');
yes('the week and Reset follow what is asked for', week() === 'last seven days: 1 session, 5 h 0 min, 1 person' && g.id('sreset').hidden === false);
g.press('#sreset');
yes('Reset puts the search, both filters and the order back', people() === '1,2,3,4,' && g.id('sfind').value === '' && g.id('sshow').value === 'all' &&
    g.id('schan').value === 'all' && g.id('ssort').value === 'last' && g.id('sreset').hidden === true && g.focused() === g.id('sfind'));
const old = await load({ data:{ sessions:[mk({ start:NOW - 9 * 24 * HOUR, end:NOW - 9 * 24 * HOUR + 60000 })] } });
yes('a week with nobody in it says so', old.text('sweek') === 'last seven days: no sessions');

const linked = await load({ search:'?find=b1' });
yes('a session linked from the board opens on its person with that session showing (#3155)',
    linked.all('[data-person]').length === 1 && linked.all('[data-logs]').map((b) => b.dataset.logs).join() === 'b1');

const many = await load({ data:{ sessions:Array.from({ length:450 }, (x, i) => mk({ session:'m' + i, start:NOW - (i + 2) * HOUR, end:NOW - (i + 1.5) * HOUR })) } });
open(many, '1');
yes('a long history is drawn 200 at a time', many.all('[data-logs]').length === 200 && /Show 200 more/.test(many.text('sessionlist')));
many.press('[data-more="1"]'); many.press('[data-more="1"]');
yes('until all of it is there', many.all('[data-logs]').length === 450 && !many.one('[data-more]'));

const issuesHtml = hub.win.issuesHtml;
const sessionMatches = hub.win.sessionMatches;

/* ---- the launcher's own blockers and warnings --------------------------- */
const withIssues = issuesHtml({
  issues: [
    { text:'SkyUI_SE.esp is not the server\'s copy', blocking:true, absent:false,
      plugin:'SkyUI_SE.esp', wantSize:1234567, wantCrc:0x1a2b3c4d, wantIndex:42 },
    { text:'_ResourcePack.esl is loaded on its own', blocking:false, absent:false, plugin:'' }
  ],
  checks: [{ name:'Voice', detail:'no microphone was chosen' }]
});
yes('a blocker is marked as one', withIssues.indexOf('>blocker</span>') >= 0);
yes('a warning is marked as one', withIssues.indexOf('>warning</span>') >= 0);
yes('a failing readiness check is listed too', withIssues.indexOf('no microphone was chosen') >= 0);
yes('the plugin name is shown, which the launcher window does not',
    withIssues.indexOf('SkyUI_SE.esp') >= 0);
yes('the size the server wanted is shown', withIssues.indexOf('1,234,567 bytes') >= 0);
yes('the crc is shown in hex', withIssues.indexOf('1a2b3c4d') >= 0);
yes('the manifest index is shown', withIssues.indexOf('manifest index 42') >= 0);
yes('a session with nothing wrong renders no issues block', issuesHtml({}) === '');

/* ---- searching and filtering -------------------------------------------- */
/*
  The risk here is a filter that hides something quietly. Every check below is
  about the page showing what it claims to show.
*/
/* #9556. Windows can report the exit before a single log arrives. The
   reason, the log evidence and permission to mark a snapshot are distinct. */
const exits = [
  mk({ session:'alone', who:'20', why:'crash', end:NOW - 5 * HOUR, start:0 }),
  mk({ session:'exception', who:'20', why:'crash', start:NOW - 7 * HOUR, end:NOW - 6 * HOUR,
    trouble:'the Skyrim process exited with a Windows exception', troubleAt:'bad',
    troubleFile:'launcher.log', troubleLine:'Skyrim ended with Windows exception 0xC0000005' }),
  mk({ session:'both', who:'21', why:'crash', trouble:'the game crashed', troubleAt:'bad', troubleFile:'crash.log' }),
  mk({ session:'warning', who:'22', why:'crash', trouble:'the update did not install', troubleAt:'warn' }),
  mk({ session:'other', who:'23', why:'quit', trouble:'a script threw', troubleAt:'bad', troubleFile:'client.log' }),
  mk({ session:'legacy', who:'26', why:'quit', exceptionExit:true, troubleFile:'launcher.log',
    troubleAt:'bad', trouble:'the Skyrim process exited with a Windows exception' }),
  mk({ session:'exit', who:'24', why:'quit' }),
  mk({ session:'patch', who:'25', why:'update' })
];
const xh = await load({ data:{ sessions:exits }, answer:(at) => at.startsWith('/api/session-logs')
  ? { status:200, body:{ session:'alone', client:{}, server:[], chat:[] } } : undefined });
const xCard = (id) => xh.one('[data-person="' + id + '"]');
yes('a reported crash with no start or logs appears on the closed card',
    xCard(20).querySelector('.pill')?.textContent.trim() === 'crash');
yes('the report and exception together count as one crash, with no second issue',
    /2 crashes/.test(xCard(20).textContent) && !/issue/.test(xCard(20).textContent));
yes('the crash file and crash end do not double the count',
    xCard(21).querySelector('.wrongs')?.textContent.trim() === '1 crash');
yes('a warning cannot demote a known crash or count it twice',
    xCard(22).querySelector('.wrongs')?.textContent.trim() === '1 crash' && !/would not play/.test(xCard(22).textContent));
xh.pick('#ssort','wrong');
yes('a missing report still counts in Most gone wrong', xh.all('[data-person]')[0].dataset.person === '20');
open(xh, '20');
yes('staff see why a crash is listed without a file and keep the launcher evidence',
    /launcher reported a crash/i.test(xh.text('sessionlist')) && /Windows exception/.test(xh.text('sessionlist')));
xh.press('[data-logs="alone"]'); await xh.settle();
yes('Logs explains the crash without offering a snapshot review',
    /launcher reported a crash/i.test(xh.text('logtop')) && !xh.id('loglooked'));
xh.press('[data-close]');
const xFilter = (mode) => exits.filter(s => sessionMatches(s,'',mode,'all')).map(s => s.session).join();
yes('crashes include the reported exits, without calling a script error a crash',
    xFilter('bad') === 'alone,exception,both,warning,legacy');
yes('the warning still has its text but the crash takes priority', xFilter('warn') === '');
yes('Nothing wrong excludes every reported crash', xFilter('clean') === 'exit,patch');
yes('With issues includes each event once', xFilter('any') === 'alone,exception,both,warning,other,legacy');
yes('Crashes not looked at still requires a real crash file', xFilter('unlooked') === 'both');
yes('search finds both a reported crash and the older exception without a crash file',
    sessionMatches(exits[0], 'crash', 'all', 'main') && sessionMatches(exits[5], 'crash', 'all', 'main'));

// A retry can deliver the evidence even when the end never arrived.
// It settles whether the game is running, not when it stopped.
const noEnd = [
  mk({ session:'file', who:'31', end:0, minutes:0, troubleAt:'bad', troubleFile:'crash.log' }),
  mk({ session:'windows', who:'32', end:0, minutes:7, troubleAt:'bad', troubleFile:'launcher.log', exceptionExit:true }),
  mk({ session:'reported', who:'33', end:0, minutes:0, why:'crash' }),
  mk({ session:'script', who:'34', end:0, minutes:0, troubleAt:'bad', troubleFile:'launcher.log', trouble:'a script threw' })
];
const missing = await load({ data:{ sessions:noEnd } });
const showing = mode => {
  missing.pick('#sshow', mode);
  return missing.all('[data-person]').map(p => p.dataset.person).sort().join();
};
yes('a known crash without an end never appears live, but an unrelated error does', showing('now') === '34');
yes('those crashes stay under Crashed and No end sent', showing('bad') === '31,32,33' && showing('open') === '31,32,33');
yes('a missing end does not add live minutes to a crashed game',
    missing.win.sessionMins(noEnd[0]) === 0 && missing.win.sessionMins(noEnd[1]) === 7);

const crashed = mk({ trouble:'the game crashed', troubleAt:'bad', troubleFile:'crash.log', troubleLine:'Uncaught TypeError: boom' });
const wonting = mk({ trouble:'an update did not install', troubleAt:'warn' });
const clean   = mk({});
const openOne = mk({ start:1000, end:0, minutes:0 });
const keptOne = mk({ keep:true });
const onDevW  = mk({ channel:'dev' });
const stuckOn = mk({ profile:0 });

yes('show=all keeps everything', ['all'].every(() =>
  [crashed, wonting, clean, openOne].every(s => sessionMatches(s, '', 'all', 'all'))));
yes('show=bad keeps only the crash',
    sessionMatches(crashed,'','bad','all') && !sessionMatches(wonting,'','bad','all') && !sessionMatches(clean,'','bad','all'));
yes('show=warn keeps only the would-not-play',
    sessionMatches(wonting,'','warn','all') && !sessionMatches(crashed,'','warn','all'));
yes('show=any keeps both kinds of trouble and not the clean one',
    sessionMatches(crashed,'','any','all') && sessionMatches(wonting,'','any','all') && !sessionMatches(clean,'','any','all'));
yes('show=clean keeps only the ones nothing went wrong in',
    sessionMatches(clean,'','clean','all') && !sessionMatches(crashed,'','clean','all') && !sessionMatches(wonting,'','clean','all'));
yes('show=open keeps only a session that never reported an end',
    sessionMatches(openOne,'','open','all') && !sessionMatches(clean,'','open','all'));
yes('show=kept keeps only what is held as evidence',
    sessionMatches(keptOne,'','kept','all') && !sessionMatches(clean,'','kept','all'));

yes('show=now keeps only somebody likely still playing',
    sessionMatches(rows[9],'','now','all') && !sessionMatches(openOne,'','now','all') && !sessionMatches(clean,'','now','all'));
yes('show=unlooked keeps a crash until it is marked looked at',
    sessionMatches(crashed,'','unlooked','all') && !sessionMatches(Object.assign({}, crashed, { looked:true }),'','unlooked','all'));

yes('where=main keeps a session that reached the main world',
    sessionMatches(clean,'','all','main') && !sessionMatches(onDevW,'','all','main'));
yes('where=dev keeps a session that reached dev',
    sessionMatches(onDevW,'','all','dev') && !sessionMatches(clean,'','all','dev'));
yes('where=stuck keeps only the ones that never reached a world',
    sessionMatches(stuckOn,'','all','stuck') && !sessionMatches(clean,'','all','stuck'));
yes('a session that never reached a world is NOT counted as main',
    !sessionMatches(stuckOn,'','all','main'));

yes('search finds a name', sessionMatches(clean,'djinn','all','all'));
yes('search is not case sensitive', sessionMatches(clean,'DJINN','all','all'));
yes('search finds a character id', sessionMatches(clean,'7','all','all'));
yes('search finds a build', sessionMatches(clean,'1.1.79','all','all'));
yes('search finds words from the fault itself, which is the point',
    sessionMatches(crashed,'TypeError','all','all'));
yes('search that matches nothing keeps nothing', !sessionMatches(clean,'zzzznope','all','all'));

yes('a search and a filter narrow together rather than either winning',
    sessionMatches(crashed,'djinn','bad','main') && !sessionMatches(wonting,'djinn','bad','main'));

})().catch((e) => yes('the harness ran to the end: ' + (e && e.stack || e), false)).then(() => {
console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
});
