'use strict';
/*
  test-4187-hub-says-why.js

      node site\tests\test-4187-hub-says-why.js

  Issue #4187. Where the site refused something and said why, the hub showed
  its own blanket line instead, because each caller wrote its own fallback
  and none read the site's answer:
    - sign in said "Not that one." to every refusal, the 429 that says how
      long to wait included, so a person guessed again exactly when guessing
      makes the wait longer;
    - staff actions read only the answer's message, never its error, so
      "that is your own account" and "staff only" never reached staff;
    - the session hold, crash mark, page edit, test mark and inbox saves said
      "did not save" whether the person was signed out, not an admin, or the
      site was down;
    - the report form said "did not send, try again" to the 429 that says
      when to try again, and to the Turnstile refusals;
    - a page load the site answered with a 5xx, or with something not JSON,
      showed the sign in gate as if the person were signed out.

  Runs the real hub (tests/fixtures/hub-page.js) against scripted answers:
    S  the shared readers: the site's message, then its error, then what the
       status means (signed out, admins only, could not reach the site);
    A  sign in: the 429's own sentence, "Not that one." only for a wrong
       password, and no answer said as no answer;
    B  staff actions show the site's error when it gives no message;
    C  every save names why it did not save, and no bare "did not save" is
       left;
    E  a load the site could not answer says so and offers no sign in, and
       a 401 still shows the gate to sign in.
  The report form is the public site's now: test-4407-plain-form-errors.js.

  Nothing leaves the machine.
*/
const fs = require('fs');
const path = require('path');
const hubPage = require('../../tests/fixtures/hub-page');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'hub.js'), 'utf8').split('\r\n').join('\n');
let pass = 0, fail = 0;
function yes(what, c, why) {
  if (c) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + String(why) : '')); }
}
const refused = (status, error) => ({ status, body: error === undefined ? undefined : { error } });
const BJORN = '333333333333333333';
const LINKED = [{ id: BJORN, name: 'Bjorn', profiles: [] }];

(async () => {
  // ---- S ---------------------------------------------------------------
  const h = (await hubPage().ready()).win;
  yes('S1 the site\'s message comes first', h.siteSaid({ message: 'Only an admin can undo a PK.', error: 'admins only' }) === 'Only an admin can undo a PK.');
  yes('S2 then its error', h.siteSaid({ error: 'that is your own account' }) === 'that is your own account');
  yes('S3 and nothing when it gave neither, or no body', h.siteSaid({}) === '' && h.siteSaid(undefined) === '' && h.siteSaid({ error: 7 }) === '');
  const w = (s, j) => h.whyWords(s, j);
  yes('S4 a 401 with no words says signed out (' + w(401, {}) + ')', /signed out/.test(w(401, {})));
  yes('S5 a 403 with no words says admins only (' + w(403, {}) + ')', /only admins/i.test(w(403, {})));
  yes('S6 no answer says the site could not be reached (' + w(0) + ')', /could not reach the site/.test(w(0)));
  yes('S7 a 502 with a body that is not JSON says the same (' + w(502) + ')', /could not reach the site/.test(w(502)));
  yes('S8 any other status is named (' + w(418, {}) + ')', /418/.test(w(418, {})));
  yes('S9 the site\'s words win over the status', w(401, { error: 'sign in first' }) === 'sign in first');

  // ---- A: sign in ------------------------------------------------------
  async function signInWith(reply) {
    const b = await hubPage({ answer: (p) => (p === '/api/hello' ? { status: 401, body: { discord: false } } : p === '/api/login' ? reply : undefined) }).ready();
    yes('A0 with Discord not set up, the gate asks for the server password', b.id('pwbox').hidden === false && b.id('gate').style.display === 'flex');
    b.type('#pw', 'guess');
    b.press('#go');
    await b.settle();
    return { err: b.id('err').textContent, started: b.sent('/api/all').length };
  }
  const wait = 'Too many sign-in attempts from this connection. Try again in 30 seconds.';
  let r = await signInWith(refused(429, wait));
  yes('A1 a 429 shows the site\'s own wait (' + r.err + ')', r.err === wait && r.started === 0);
  r = await signInWith(refused(401, 'wrong password'));
  yes('A2 a wrong password is still "Not that one." (' + r.err + ')', r.err === 'Not that one.');
  r = await signInWith('down');
  yes('A3 no answer says the server could not be reached (' + r.err + ')', /[Cc]ould not reach/.test(r.err));
  r = await signInWith({ status: 200, body: { ok: true } });
  yes('A4 a good password starts the hub', r.started === 1 && r.err === '');

  // ---- B and C: what a refused change says ------------------------------
  async function refusal(o) {
    const b = await hubPage({ path: o.path, data: o.data, answer: (p, q) => (p === o.route ? o.reply : o.answer && o.answer(p, q)) }).ready();
    await o.press(b);
    await b.settle();
    return b;
  }
  const note = (reply) => refusal({ path: '/linked', data: { linked: LINKED }, route: '/api/staff/note', reply,
    press: (b) => { b.press('[data-act="note"]'); b.type('#boxtext', 'a note'); b.press('#boxgo'); } });
  let b = await note({ status: 400, body: { message: 'Only an admin can undo a PK.', error: 'admins only' } });
  yes('B1 a staff action takes the site\'s message', b.id('boxsaid').textContent === 'Only an admin can undo a PK.');
  b = await note(refused(400, 'that is your own account'));
  yes('   else its error', b.id('boxsaid').textContent === 'That is your own account.');
  b = await note(refused(401));
  yes('B2 and what the status means only when the site said nothing', /signed out/.test(b.id('boxsaid').textContent));

  const ROW = { id: 'i1', kind: 'bug', title: 'a stuck door', state: 'new', at: 1 };
  const inbox = (reply) => refusal({ path: '/inbox', data: { inbox: [ROW] }, route: '/api/inbox', reply, press: (x) => x.press('[data-done="i1"]') });
  b = await inbox(refused(403, 'admins only'));
  yes('C1 an inbox button refused 403 says admins only (' + b.spoken() + ')', b.spoken() === 'Not saved: a stuck door. Admins only.');
  b = await inbox(refused(401));
  yes('C2 refused 401 with no JSON says signed out (' + b.spoken() + ')', /^Not saved: .*signed out/.test(b.spoken()));
  b = await inbox('down');
  yes('C3 no answer says the site could not be reached (' + b.spoken() + ')', /^Not saved: .*Could not reach the site\.$/.test(b.spoken()));
  yes('C4 no bare "did not save" or "try again" is left anywhere in hub.js', !/'did not save'|did not send, try again/.test(SRC));

  const CRASH = { session: 'a1', who: BJORN, name: 'Bjorn', profile: 1, channel: 'main', start: 1, end: 2, trouble: 'crashed', troubleAt: 'bad', troubleFile: 'crash.log' };
  for (const [route, button, what] of [['/api/session-keep', '#logkeep', 'the session hold'], ['/api/session-looked', '#loglooked', 'the crash mark']]) {
    for (const [reply, want] of [[refused(403, 'admins only'), 'Not saved: Admins only.'], ['down', 'Not saved: Could not reach the site.']]) {
      b = await refusal({ path: '/sessions', data: { sessions: [CRASH] }, route, reply,
        answer: (p) => (/^\/api\/session-logs/.test(p) ? { status: 200, body: { session: 'a1', sent: { who: BJORN, at: 2, bytes: 1 }, client: {}, server: [], chat: [] } } : undefined),
        press: async (x) => { x.press('[data-person="' + BJORN + '"]'); x.press('[data-logs="a1"]'); await x.settle(); x.press(button); } });
      yes('C6 ' + what + ' names why (' + b.id('logsaid').textContent + ')', b.id('logsaid').textContent === want);
    }
  }

  // ---- E: a load the site could not answer -----------------------------
  async function opening(hello, all) {
    return hubPage({ answer: (p) => (p === '/api/hello' ? hello : p === '/api/all' ? all : undefined) }).ready();
  }
  const HELLO = { status: 200, body: { discord: true, name: 'Aela', dev: true } };
  b = await opening(HELLO, { status: 502 });
  yes('E1 /api/all answering 502, not JSON, says the site could not be reached (' + b.id('err').textContent + ')',
    /[Cc]ould not reach the site/.test(b.id('err').textContent));
  yes('E2 and offers no sign in, since being signed out is not what happened',
    b.id('gatediscord').hidden === true && b.id('pwbox').hidden === true);
  b = await opening(HELLO, refused(401, 'sign in first'));
  yes('E3 a 401 still shows the gate to sign in, with nothing said',
    b.id('gate').style.display === 'flex' && !b.id('gatediscord').hidden && b.id('err').textContent === '');
  b = await opening({ status: 401, body: { discord: true } });
  yes('E4 /api/hello answering 401 shows the gate', b.id('gate').style.display === 'flex' && b.sent('/api/all').length === 0 && b.id('err').textContent === '');
  b = await opening({ status: 401, body: { discord: true, dev: true } });
  yes('E4b a hub staff identity starts the hub despite the member-only 401', b.sent('/api/all').length === 1);
  b = await opening({ status: 200, body: { discord: true, name: 'Bjorn', member: true } });
  yes('E4c somebody signed in with no staff role is told so (' + b.id('err').textContent + ')',
    b.id('err').textContent === 'Bjorn has no staff role.' && b.sent('/api/all').length === 0);
  b = await opening({ status: 502 });
  yes('E5 /api/hello answering 502, not JSON, is unreachable', b.id('gatediscord').hidden === true && /[Cc]ould not reach the site/.test(b.id('err').textContent));
  b = await opening('down');
  yes('E6 /api/hello not answering at all is unreachable', b.id('gatediscord').hidden === true && /[Cc]ould not reach the site/.test(b.id('err').textContent));
  b = await hubPage().ready();
  yes('E7 /api/hello answering 200 starts the hub', b.id('shell').style.display === 'grid' && b.id('gate').style.display === 'none');

  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.log('FAIL  the harness itself threw: ' + String(e && e.stack || e).replace(/\n/g, '\n      ')); process.exitCode = 1; });
