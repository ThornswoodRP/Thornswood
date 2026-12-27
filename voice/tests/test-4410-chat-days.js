'use strict';
/*
  test-4410-chat-days.js

      node voice\tests\test-4410-chat-days.js

  #4410 and #5845: how many days the voice service keeps chat.

  #4410. voice\voice-server.js read THORNSWOOD_CHAT_DAYS with
  Number(process.env.THORNSWOOD_CHAT_DAYS || 365), so a word, a blank, 0 or a
  negative put the prune's cutoff at or past now and every day of chat went
  at start, today's too, and a value below 365 dropped days the privacy page
  promises to keep.

  #5845. The fix for that still took any whole number of 365 or more, so a
  box set to 500 kept chat 135 days longer than the privacy page says, and
  nothing said so. The keeping time is now one number in voice-server.js,
  with no setting, and the page's number is the one it must equal.

  This holds:

    A  the privacy page's line for session records and chat gives a number
       of days and says chat on the voice service ages the same way, and
       voice-server.js's CHAT_DAYS is that number;
    B  voice-server.js reads no THORNSWOOD_CHAT_DAYS;
    C  the real voice-server.js, run in a scratch folder once per value of
       THORNSWOOD_CHAT_DAYS (unset, 500, 30, 0, a word), with chat days at 0,
       1, 100 and 360 days old (inside the page's window) and one at 400
       days (outside it): every day inside the window stays, the 400-day
       day goes, /health says the page's days (chatRetention.days), and the
       log says nothing about the value.

  Never connects to anything off this machine.
*/
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

let pass = 0, fail = 0;
function yes(what, cond, more) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (more ? '  (' + more + ')' : '')); }
}

const VOICE = path.join(__dirname, '..', '..', 'voice');
const ROOT = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const src = fs.readFileSync(path.join(VOICE, 'voice-server.js'), 'utf8').split(CR).join('');
const privacy = fs.readFileSync(path.join(ROOT, 'site', 'data', 'site', 'privacy.md'), 'utf8').split(CR).join('');

/* The privacy page's bullet for session records and chat, its wrapped lines
   joined, up to the next bullet or blank line. */
function chatBullet(md) {
  const lines = md.split('\n');
  const i = lines.findIndex((l) => /^- \*\*Session records and chat\*\*/.test(l));
  if (i < 0) return '';
  const out = [lines[i]];
  for (let j = i + 1; j < lines.length && lines[j].trim() !== '' && !/^- /.test(lines[j]); j++) out.push(lines[j].trim());
  return out.join(' ');
}

/* A day's file name, the way voice-server.js names it (local time), n days
   before today. */
function dayName(n) {
  const t = new Date();
  const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() - n);
  const p = (x) => (x < 10 ? '0' : '') + x;
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '.jsonl';
}
const INSIDE = [0, 1, 100, 360];
const OUTSIDE = 400;

/* Waits for srv's own "listening on ...:port" line and gives the port it
   names. Each copy starts on port 0, so the system gives it a port as it
   binds and no other process can take that port first (#7364). Given another
   port, it waits for that one. If the service stops first, the error says
   why, with what it printed. It keeps no clock of its own (#7859): the
   harness's clock stops a service that never speaks. */
function listening(srv, port) {
  return new Promise((ok, bad) => {
    let out = '';
    const said = (d) => { out += d; const m = /\[voice\] listening on \S+:(\d+)/.exec(out); if (m && (port === 0 || Number(m[1]) === port)) { end(null, Number(m[1])); } };
    const more = (d) => { out += d; };
    const gone = (code) => end(new Error((/EADDRINUSE/.test(out) ? 'something else already holds port ' + port + ', so ' : '') + 'the voice service stopped (exit ' + code + ') before it was listening. It printed:\n' + out));
    function end(err, got) {
      srv.stdout.removeListener('data', said);
      srv.stderr.removeListener('data', more);
      srv.removeListener('exit', gone);
      if (err) { bad(err); } else { ok(got); }
    }
    srv.stdout.on('data', said);
    srv.stderr.on('data', more);
    srv.on('exit', gone);
  });
}

/* One start of the service with THORNSWOOD_CHAT_DAYS set to value (or unset
   for undefined), to show it has no effect: which day files are left,
   /health, and the log. */
async function run(value) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-chatdays-'));
  fs.copyFileSync(path.join(VOICE, 'voice-server.js'), path.join(dir, 'voice-server.js'));
  fs.copyFileSync(path.join(VOICE, 'headlines.js'), path.join(dir, 'headlines.js'));
  const chat = path.join(dir, 'chat');
  fs.mkdirSync(chat);
  for (const n of INSIDE.concat([OUTSIDE])) {
    fs.writeFileSync(path.join(chat, dayName(n)), JSON.stringify({ text: 'a line from ' + n + ' days ago' }) + '\n');
  }
  const env = Object.assign({}, process.env, {
    THORNSWOOD_VOICE_PORT: '0',
    THORNSWOOD_SITE: 'http://127.0.0.1:9',
    THORNSWOOD_CHAT_DIR: chat
  });
  delete env.THORNSWOOD_CHAT_DAYS;
  if (value !== undefined) env.THORNSWOOD_CHAT_DAYS = value;
  const srv = spawn(process.execPath, ['voice-server.js'], { cwd: dir, env: env });
  let log = '';
  srv.stdout.on('data', (d) => { log += d; });
  srv.stderr.on('data', (d) => { log += d; });
  let up = false;
  let port = 0;
  try { port = await listening(srv, 0); up = true; } catch (e) { log += '\n' + e.message; }
  let health = null;
  if (up) {
    try { health = await (await fetch('http://127.0.0.1:' + port + '/health')).json(); } catch (e) { }
  }
  srv.kill();
  await new Promise((ok) => { if (srv.exitCode !== null) ok(); else srv.once('close', ok); });
  const left = {};
  for (const n of INSIDE.concat([OUTSIDE])) left[n] = fs.existsSync(path.join(chat, dayName(n)));
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
  return { up: up, health: health, left: left, log: log };
}

function days(r) { return r.health && r.health.chatRetention ? r.health.chatRetention.days : undefined; }
function kept(r) { return INSIDE.filter((n) => r.left[n]); }

(async () => {
  console.log('A  the privacy page and the code:');
  const bullet = chatBullet(privacy);
  const m = /are kept for (\d+) days, then dropped/.exec(bullet);
  const PAGE_DAYS = m ? Number(m[1]) : NaN;
  yes('the privacy page gives session records and chat a number of days', Number.isSafeInteger(PAGE_DAYS) && PAGE_DAYS > 0, bullet || 'no "Session records and chat" line');
  yes('and says chat on the voice service ages the same way', /Chat on the voice service ages\s+the same way/.test(bullet), bullet);
  const d = /^const CHAT_DAYS = (\d+);$/m.exec(src);
  const CODE_DAYS = d ? Number(d[1]) : NaN;
  yes('voice-server.js keeps chat a plain number of days (const CHAT_DAYS = <digits>;)', Number.isSafeInteger(CODE_DAYS));
  yes('and that number is the privacy page\'s (' + PAGE_DAYS + ')', CODE_DAYS === PAGE_DAYS, 'code ' + CODE_DAYS + ', page ' + PAGE_DAYS);

  console.log('\nB  no setting moves it:');
  yes('voice-server.js reads no THORNSWOOD_CHAT_DAYS', !/THORNSWOOD_CHAT_DAYS['"]?\s*\]|env\.THORNSWOOD_CHAT_DAYS/.test(src));

  /* C. Unset, a value above the page's, one below it, zero and a word: the
     window is the page's every time, and the log says nothing. */
  const VALUES = [
    ['unset', undefined],
    ['above the page\'s days', '500'],
    ['below the page\'s days', '30'],
    ['zero', '0'],
    ['not a number', 'abc']
  ];
  for (const [what, v] of VALUES) {
    console.log('\nC  THORNSWOOD_CHAT_DAYS ' + (v === undefined ? 'unset' : '=' + JSON.stringify(v) + ' (' + what + ')') + ':');
    const r = await run(v);
    /* The service prunes before it listens, so the day files alone cannot
       say it started: a copy that lost its port pruned and then stopped,
       and only /health failed, with nothing to say why (#7284). */
    yes('the voice service started', r.up, r.log.trim());
    yes('no day inside the window is deleted (0, 1, 100 and 360 days old)',
      kept(r).length === INSIDE.length, 'kept ' + JSON.stringify(kept(r)));
    yes('the day 400 days old goes', r.up && !r.left[OUTSIDE]);
    yes('/health says the page\'s days (' + PAGE_DAYS + ')', days(r) === PAGE_DAYS, 'chatRetention ' + JSON.stringify(r.health && r.health.chatRetention));
    yes('the log says nothing about the value', !/THORNSWOOD_CHAT_DAYS/.test(r.log));
  }

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
