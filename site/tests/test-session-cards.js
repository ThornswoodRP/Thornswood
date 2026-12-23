/*
  test-session-cards.js

  The Play sessions page: one table, a row a session, newest first (the
  redesign, #9206), and one session's logs behind its Logs button.

  The parts worth a test are the ones that can be quietly wrong and still look
  right:

    - a session with no character never reached either world, so it is never
      said to have been on Main or Dev;
    - a session with no end says so, and is only said to be playing while
      that is likely;
    - the filters show what they claim to, and the page says how many of all
      the sessions are on it.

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
  mk({ session:'older', name:'Lydia', start:NOW - 9 * HOUR, end:NOW - 8 * HOUR, minutes:150 }),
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
const row = (sid) => hub.all('tr').filter((r) => r.querySelector('[data-logs="' + sid + '"]'))[0];
const at = (sid, head) => row(sid).querySelectorAll('td').filter((c) => c.getAttribute('data-label') === head)[0].textContent.trim();
const order = hub.all('[data-logs]').map((b) => b.dataset.logs);

yes('one row a session', order.length === rows.length);
yes('newest first', order[0] === 'now' && order.indexOf('main') < order.indexOf('dev') && order.indexOf('dev') < order.indexOf('older'));
yes('a row says who and as whom', at('main','Person') === 'Aela' && at('main','Character') === 'Bjorn');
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
const pills = (sid) => row(sid).querySelectorAll('.pill').map((p) => p.textContent.trim()).join();
yes('a crashed session says crash', pills('red') === 'crash');
yes('an update or load order failure says would not play', pills('yellow') === 'would not play');
yes('a clean session says neither', pills('main') === '');

/* ---- the logs button ----------------------------------------------------- */
yes('logs are not fetched with the page', !hub.calls.some((c) => c.path.startsWith('/api/session-logs')));
hub.press('[data-logs="main"]'); await hub.settle();
yes('and are asked for one session at a time, by its id and whose it is',
    hub.calls.filter((c) => c.path.startsWith('/api/session-logs')).map((c) => c.path).join() === '/api/session-logs?session=main&who=1');
yes('they open in a popup with a download for all of them', !!hub.popup() && !!hub.id('logzip'));
hub.press('[data-close]');
yes('the page never calls the note endpoint', !hub.calls.some((c) => c.path.indexOf('/api/session-note') >= 0));

/* ---- the page says what it is hiding ------------------------------------- */
yes('the page says how many of all the sessions it shows', hub.text('scount') === '10 of 10');
hub.pick('#sshow', 'bad'); await hub.settle();
yes('a filter changes both the rows and the count', hub.all('[data-logs]').length === 1 && hub.text('scount') === '1 of 10');
hub.type('#sfind', 'zzzznope'); await hub.settle();
yes('and a page with nothing on it still says of how many', /No sessions/.test(hub.text('sessionlist')) && hub.text('scount') === '0 of 10');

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
