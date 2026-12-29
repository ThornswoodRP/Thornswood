/*
  test-staff-commands.js

  Issue #412, "A moderator has no powers in the game at all". Done when a
  harness over handle() shows a person who is not staff getting "That one is
  not yours to run." while a staff profile reaches the action, and in the
  world each command answers through the person's chat.

  PART A runs the REAL command block of game/gamemode.js (WORDS through the
  end of the chat commands, so the real poll(), dispatch() and handle()) and
  the REAL staff block, over a pretend world. Commands go in the way they do on
  the server: the voice service's GET /commands answer, collected by poll() on
  the command timer. Every answer is read back from the POST /say it makes,
  which is how a line reaches somebody's chat.

  PART B spawns the REAL voice service in a temp folder and checks the two
  things it does for this: a queued command says whether its connection was
  proven by a join token, and somebody on the /silenced list reaches nobody.

  PART C checks the bot: moderation_text through python (bot/tests/test-moderation.py
  is the full check of the watcher).

  Read only apart from its own temp folder and one loopback port.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { spawn } = require('child_process');
const standInEngine = require('./stand-in-engine');

const ROOT = path.join(__dirname, '..');
const GM = process.env.GM || path.join(ROOT, 'game', 'gamemode.js');
const VOICE = process.env.VOICE || path.join(ROOT, 'voice', 'voice-server.js');
const CR = String.fromCharCode(13);
const src = fs.readFileSync(GM, 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const REFUSED = 'That one is not yours to run.';

// ------------------------------------------------------------------ A --
function slice(from, to) {
  const a = src.indexOf(from);
  const b = a < 0 ? -1 : src.indexOf(to, a);
  return (a < 0 || b < 0) ? null : src.slice(a, b + to.length);
}
const COMMANDS = slice('const WORDS = [', '// ==== end thornswood chat commands ====');
const STAFF = slice('// ==== thornswood staff ====', '// ==== end thornswood staff ====');
const CHARACTER_NUMBER = require('./fixtures/character-number-source')(src);
yes('the chat command block is in gamemode.js', !!COMMANDS);
yes('the staff block is in gamemode.js', !!STAFF);
// From serverRunId, which placeActors asks for the run a temporary spawn
// belongs to (#2623), through removeSpawned, to the end of placeActors.
const PLACE_ACTORS = slice('\nfunction serverRunId(', '\n  return { made: made, why: why };\n}');
yes('and placeActors, which /spawn and /spawnat share', !!PLACE_ACTORS);
yes('handle() hands staff words to the staff block with isStaff and /give\'s, /spawn\'s and /tp\'s lookups',
    !!COMMANDS && /staffCmd\.command\(cmd, word, parts, profileId, actorId, isStaff,\s*\{ findThing: findThing,\s*searchThings:\s*searchThings,\s*findBeast: findBeast,\s*byFormId: byFormId, findPlace: findPlace,\s*beastName: beastName \}\)/.test(COMMANDS));
yes('and before the /give, /spawn and /tp branches, so a line aimed at a person reaches it first',
    !!COMMANDS && COMMANDS.indexOf('staffCmd.command(') < COMMANDS.indexOf("if (word === '/give' || word === '/spawn') {") &&
    COMMANDS.indexOf('staffCmd.command(') < COMMANDS.indexOf("if (word === '/tp' || word === '/goto') {"));
yes('isStaff is the dev tier, which carries the staff roles',
    !!COMMANDS && /function isStaff\(profileId\) \{\s*return isDev\(profileId\);/.test(COMMANDS));

// What resolves in the pretend load order. Missing.esp is a plugin that is not.
const KNOWN = { '71cf3:Skyrim.esm': 0x71cf3, 'f:Skyrim.esm': 0xf, '23aba:Skyrim.esm': 0x23aba };

const STAFFER = 1001, BJORN = 2002, NOBODY = 3003, SERA = 4004;
const A_STAFF = 0xff000001, A_BJORN = 0xff000002, A_NOBODY = 0xff000003, A_SERA = 0xff000004;

function world() {
  const w = {
    online: [A_STAFF, A_BJORN, A_NOBODY, A_SERA],
    pid: { [A_STAFF]: STAFFER, [A_BJORN]: BJORN, [A_NOBODY]: NOBODY, [A_SERA]: SERA },
    name: { [A_STAFF]: 'Aela', [A_BJORN]: 'Bjorn Iron-Hand', [A_NOBODY]: 'Nobody Special', [A_SERA]: 'Sera' },
    where: {
      [A_STAFF]: { desc: 'Whiterun:1', pos: [100, 200, 300], rot: [0, 0, 90] },
      [A_BJORN]: { desc: 'Riften:2', pos: [5000, 6000, 700], rot: [0, 0, 10] },
      [A_NOBODY]: { desc: 'Solitude:3', pos: [1, 2, 3], rot: [0, 0, 0] },
      [A_SERA]: { desc: 'Markarth:4', pos: [9, 9, 9], rot: [0, 0, 0] }
    },
    staff: {}, kicked: [], set: [], said: [], silencedPosts: [], logged: [], records: [],
    queue: [], timers: [], timeouts: [], placed: [], given: [], files: {}
  };
  w.staff[STAFFER] = true;
  return w;
}

function load(w) {
  const mp = standInEngine({
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') { return w.online.slice(); }
      if (key === 'profileId') { return w.pid[id]; }
      if (key === 'appearance') { return { name: w.name[id] }; }
      if (key === 'worldOrCellDesc') { return (w.where[id] || {}).desc; }
      if (key === 'pos') { return (w.where[id] || {}).pos; }
      if (key === 'angle') { return (w.where[id] || {}).rot; }
      return undefined;
    },
    set: function (id, key, v) {
      w.set.push({ id: id, key: key, v: v });
      if (key === 'locationalData') {
        w.where[id] = { desc: v.cellOrWorldDesc, pos: v.pos.slice(), rot: v.rot.slice() };
      }
    },
    // Pinned WholeFileWrite.h: successful return places these complete bytes.
    writeFileWhole: function (file, text) { w.files[file] = text; },
    getServerSettings: function () { return { privDir: 'private' }; },
    getUserByActor: function (a) { return w.online.indexOf(a) >= 0 ? 70 + w.online.indexOf(a) : -1; },
    kick: function (u) { w.kicked.push(u); },
    // A reference made from a base record, the way the server makes one.
    place: function (baseId) { const id = 0xff100000 + w.placed.length; w.placed.push({ id: id, base: baseId }); return id; },
    makeProperty: function () { },
    callPapyrusFunction: function (kind, cls, fn, self) { (w.papyrus = w.papyrus || []).push(fn); },
    getDescFromId: function (id) { return id.toString(16) + ':Skyrim.esm'; },
    destroyActor: function (id) { (w.destroyed = w.destroyed || []).push(id); }
  });
  const http = {
    request: function (opts, cb) {
      const req = {
        on: function () { return req; },
        setTimeout: function () { return req; },
        destroy: function () { },
        end: function (body) {
          if (opts.method === 'GET' && String(opts.path).indexOf('/commands') === 0) {
            const out = JSON.stringify({ commands: w.queue.splice(0, w.queue.length) });
            const h = {};
            const res = { on: function (ev, fn) { h[ev] = fn; return res; }, resume: function () { } };
            cb(res);
            if (h.data) { h.data(out); }
            if (h.end) { h.end(); }
            return;
          }
          let doc = null;
          try { doc = JSON.parse(body); } catch (e) { doc = body; }
          if (opts.path === '/say') { w.said.push({ to: doc.profileId, text: doc.text }); }
          if (opts.path === '/silenced') { w.silencedPosts.push(doc); }
          if (cb) { cb({ resume: function () { }, on: function () { } }); }
        }
      };
      return req;
    }
  };
  const fakeFs = {
    readFileSync: function (file, encoding) {
      if (Object.prototype.hasOwnProperty.call(w.files, file)) {
        return encoding ? w.files[file] : Buffer.from(w.files[file], 'utf8');
      }
      const e = new Error('not here'); e.code = 'ENOENT'; throw e;
    },
    existsSync: function (file) { return Object.prototype.hasOwnProperty.call(w.files, file); },
    appendFileSync: function (p, text) { w.records.push({ path: p, text: text }); },
    mkdirSync: function (p) { (w.dirs = w.dirs || []).push(p); },
    writeFileSync: function () { }, unlinkSync: function () { }
  };
  const box = {
    mp: mp,
    require: function (n) { return n === 'http' ? http : n === 'fs' ? fakeFs : n === 'path' ? path : require(n); },
    console: { log: function () { }, error: function () { } },
    Buffer: Buffer,
    log: function () { w.logged.push(Array.prototype.join.call(arguments, ' ')); },
    voicePort: function () { return 7778; },
    guard: function (name, fn) { return fn; },
    setInterval: function (fn, ms) { w.timers.push({ fn: fn, ms: ms }); return w.timers.length; },
    clearInterval: function () { },
    setTimeout: function (fn, ms) { w.timeouts.push({ fn: fn, ms: ms }); return w.timeouts.length; },
    clearTimeout: function () { },
    /*
      The top-level pieces /give, /spawn and /tp read, small. The lookups that
      read them (findThing, findBeast, byFormId, findPlace) are the real ones
      out of the command block; test-give-names.js and test-admin-names.js
      check the real tables.
    */
    idOf: function (desc) { return KNOWN[desc] || 0; },
    addItem: function (actorId, desc, count) {
      if (!KNOWN[desc]) { return false; }
      w.given.push({ actorId: actorId, desc: desc, count: count }); return true;
    },
    ORES_BY_BASE: {}, HARVESTS_BY_BASE: {}, CROPS_BY_BASE: {}, FISH_BY_BASE: {},
    HUNTS_BY_BASE: {}, GAME_BY_BASE: {}, RECIPES_BY_ID: {}, ITEM_NAMES: {}, ITEMS: {},
    ADMIN_ITEMS: { 'iron ore': ['Iron Ore', '71cf3:Skyrim.esm'], 'gold': ['Gold', 'f:Skyrim.esm'] },
    ADMIN_ACTORS: { 'troll': ['Troll', '23aba:Skyrim.esm'], 'giant': ['Giant', 'deadbe:Missing.esp'] },
    HALL: { desc: 'Hall:0', pos: [0, 0, 0], rot: [0, 0, 0] },
    PASSAGES: { a: { key: 'whiterun', town: 'Whiterun', start: { desc: 'Tamriel:w', pos: [10, 20, 30], rot: [0, 0, 45] },
                     arrival: { desc: 'inn:w', pos: [1, 2, 3], rot: [0, 0, 0] } } },
    BUILDING_BY_DOOR: {}, BUILDING_NAME: {}, DATA: { cellToHold: {}, capitals: {} }
  };
  vm.createContext(box);
  box.__thornswoodIsDev = function (p) { return !!w.staff[p]; };
  box.__thornswoodIsAdmin = function () { return false; };
  box.__thornswoodIsAllowed = function () { return true; };
  box.__thornswoodStaffGifts = { hold: function () { return ''; } };
  box.__thornswoodPassSeen = { passes: {}, online: {}, said: {} };
  box.__thornswoodSocial = {
    findPerson: function (want) {
      const low = String(want).toLowerCase();
      const hit = w.online.filter(function (a) { return String(w.name[a]).toLowerCase().indexOf(low) === 0; });
      if (hit.length === 1) { return { actorId: hit[0], why: '' }; }
      return { actorId: 0, why: hit.length ? 'More than one person here answers to that.' : 'Nobody here by that name.' };
    }
  };
  // The real placeActors, which /spawn and /spawnat share (#959).
  vm.runInContext(PLACE_ACTORS + '\n' +
                  COMMANDS.split('const WORDS').join('var WORDS').split('const PLAYER_WORDS').join('var PLAYER_WORDS') +
                  '\n' + (CHARACTER_NUMBER || '') + '\n' + STAFF, box, { filename: 'gamemode.js (commands and staff)' });
  w.box = box;
  w.tick = w.timers.filter(function (t) { return t.ms === 1500; })[0];
  w.freeze = w.timers.filter(function (t) { return t.ms === 1000; })[0];
  return w;
}

let nextId = 1;
function run(w, pid, text, proven) {
  const before = w.said.length;
  w.queue.push({ id: 't:' + (nextId++), profileId: pid, name: '', text: text, at: Date.now(),
                 proven: proven !== false });
  w.tick.fn();
  return w.said.slice(before);
}
function to(lines, pid) { return lines.filter(function (l) { return l.to === pid; }).map(function (l) { return l.text; }); }
function pass10(w, pid) { w.box.__thornswoodPassSeen.passes[pid] = { at: Date.now(), x: Date.now() + 600000, v: '1.1.102' }; }

if (COMMANDS && STAFF) {
  const w = load(world());
  yes('the blocks load and arm the command and freeze timers', !!w.tick && !!w.freeze);
  yes('the staff block is on globalThis', !!w.box.__thornswoodStaff);
  pass10(w, STAFFER);
  pass10(w, NOBODY);

  const ids = load(world());
  pass10(ids, STAFFER);
  pass10(ids, NOBODY);
  ids.name[A_BJORN] = ids.name[A_SERA] = 'Same Name';
  ids.name[A_NOBODY] = '#9999';
  const warn = run(ids, STAFFER, '/warn #2002 Keep the way clear');
  yes('an explicit number identifies one character with a shared name and leaves the reason',
      to(warn, BJORN).some((line) => line.includes('Keep the way clear')) && to(warn, SERA).length === 0);
  run(ids, STAFFER, '/give #2002 iron ore 2');
  yes('a number targets an item grant at that character', ids.given.length === 1 && ids.given[0].actorId === A_BJORN);
  run(ids, STAFFER, '/tp #2002 #4004');
  yes('two numbers select the teleport subject and destination', ids.where[A_BJORN].desc === ids.where[A_SERA].desc);
  ids.name[A_BJORN] = 'Bjorn Iron-Hand';
  ids.name[A_SERA] = 'Bjorn Iron-Hand #3003';
  const byName = ids.box.__thornswoodSocial.findPerson;
  ids.box.__thornswoodSocial.findPerson = (name) => {
    const actorId = ids.online.find((actor) => ids.name[actor] === name);
    return actorId ? { actorId } : byName(name);
  };
  run(ids, STAFFER, '/tp Bjorn Iron-Hand #3003');
  yes('a numbered destination is separated from the subject name',
      ids.where[A_BJORN].desc === ids.where[A_NOBODY].desc && ids.where[A_SERA].desc !== ids.where[A_NOBODY].desc);
  run(ids, STAFFER, '/goto #4004');
  yes('goto accepts the character number as its destination', ids.where[A_STAFF].desc === ids.where[A_SERA].desc);
  ids.box.__thornswoodAccountOf = (pid) => pid === 6789 ? 'account-6789' : '';
  run(ids, STAFFER, '/silence #6789 10m repeated disruption');
  yes('a confirmed offline number works for a staff command that accepts offline characters',
      !!ids.box.__thornswoodStaff.state.silenced[6789] && ids.records.some((row) => JSON.parse(row.text).who === 6789));
  const before = [ids.given.length, ids.placed.length, ids.set.length, ids.records.length];
  run(ids, STAFFER, '/give #9999 iron ore');
  run(ids, STAFFER, '/spawn troll on #9999');
  run(ids, STAFFER, '/tp #2002 #9999');
  run(ids, STAFFER, '/goto #0');
  run(ids, STAFFER, '/warn #9007199254740992 Keep the way clear');
  run(ids, STAFFER, '/silence #9999 10m repeated disruption');
  run(ids, NOBODY, '/give #2002 iron ore');
  run(ids, STAFFER, '/give #2002 iron ore', false);
  yes('invalid and missing numbers never fall back to names, self actions or places and permissions still apply',
      String(before) === String([ids.given.length, ids.placed.length, ids.set.length, ids.records.length]));

  console.log('\nsomebody who is not staff:');
  const words = ['/kick Bjorn', '/freeze Bjorn', '/unfreeze Bjorn', '/bring Bjorn',
                 '/silence Bjorn', '/unsilence Bjorn', '/warn Bjorn rude'];
  for (const line of words) {
    const got = to(run(w, NOBODY, line), NOBODY);
    yes(line + ' answers exactly "' + REFUSED + '" in their chat',
        got.length === 1 && got[0] === REFUSED);
  }
  yes('and nothing happened to Bjorn: not moved, not kicked, told nothing',
      w.set.length === 0 && w.kicked.length === 0 && to(w.said, BJORN).length === 0);
  yes('nothing was recorded for the staff channel', w.records.length === 0);
  yes('each refusal is in the log', w.logged.filter(function (l) { return /staff: \/\w+ refused profile 3003, who is not staff/.test(l); }).length === words.length);
  const gotoNon = to(run(w, NOBODY, '/goto Bjorn'), NOBODY);
  yes('/goto from somebody not staff is left to the place teleport, not refused as staff',
      gotoNon.every(function (t) { return t !== REFUSED; }));
  // The place teleport is a tester tool, so its refusal is one row for the
  // staff channel (#4267).
  const gotoRows = w.records.map(function (r) { return JSON.parse(r.text); });
  yes('and the place teleport writes its own refusal for the staff channel, naming /goto',
      gotoRows.length === 1 && gotoRows[0].did === 'refusedtool' && gotoRows[0].tool === '/goto');

  console.log('\nstaff, proven, with a join pass:');
  const warnFrom = w.records.length;
  let got = run(w, STAFFER, '/warn Bjorn spamming the market');
  yes('/warn tells the moderator in their chat', to(got, STAFFER)[0] === 'Warned Bjorn Iron-Hand.');
  yes('and tells Bjorn what for, in his', /^A warning from staff: spamming the market\./.test(to(got, BJORN)[0] || ''));
  const warned = w.records.slice(warnFrom);
  const rec = warned.map(function (r) { return JSON.parse(r.text); });
  // In for-bot beside private, which the bot reads by a rule on the folder (#2321).
  yes('one line in moderation.log, in for-bot beside privDir, the folder made first', warned.length === 1 &&
      warned[0].path === path.join('for-bot', 'moderation.log') && (w.dirs || []).indexOf('for-bot') >= 0);
  yes('which says who did what to whom and why', rec[0] && rec[0].did === 'warn' && rec[0].by === STAFFER &&
      rec[0].who === BJORN && rec[0].whoName === 'Bjorn Iron-Hand' && rec[0].why === 'spamming the market' &&
      rec[0].server === 'main');
  yes('and one line in thornswood.log', w.logged.some(function (l) {
    return l === 'staff: Aela (profile 1001) warn Bjorn Iron-Hand (profile 2002): spamming the market'; }));
  got = run(w, STAFFER, '/warn Bjorn');
  yes('/warn with no reason asks for one', /Warn them about what/.test(to(got, STAFFER)[0] || '') && w.records.length === warnFrom + 1);

  got = run(w, STAFFER, '/freeze Bjorn');
  yes('/freeze answers the moderator', /^Froze Bjorn Iron-Hand\./.test(to(got, STAFFER)[0] || ''));
  yes('and tells Bjorn', /Staff have frozen you in place/.test(to(got, BJORN)[0] || ''));
  w.where[A_BJORN] = { desc: 'Riften:2', pos: [5400, 6000, 700], rot: [0, 0, 10] };
  const setsBefore = w.set.length;
  w.freeze.fn();
  yes('a frozen person who walks off is put back where they were frozen',
      w.set.length === setsBefore + 1 && w.set[w.set.length - 1].id === A_BJORN &&
      JSON.stringify(w.where[A_BJORN].pos) === '[5000,6000,700]');
  w.where[A_BJORN].pos = [5010, 6000, 700];
  w.freeze.fn();
  yes('a step inside the slack is left alone', w.set.length === setsBefore + 1);
  got = run(w, STAFFER, '/unfreeze Bjorn');
  yes('/unfreeze lets him go and says so to both', /can move again/.test(to(got, STAFFER)[0] || '') &&
      /You can move again/.test(to(got, BJORN)[0] || ''));
  w.where[A_BJORN].pos = [9000, 6000, 700];
  const s2 = w.set.length;
  w.freeze.fn();
  yes('and after that he is not put back', w.set.length === s2);

  got = run(w, STAFFER, '/bring bjorn');
  yes('/bring moves Bjorn to the moderator', w.where[A_BJORN].desc === 'Whiterun:1' &&
      JSON.stringify(w.where[A_BJORN].pos) === '[100,200,300]');
  yes('and answers both', to(got, STAFFER)[0] === 'Brought Bjorn Iron-Hand to you.' &&
      to(got, BJORN)[0] === 'Staff brought you to them.');

  got = run(w, STAFFER, '/goto Sera');
  yes('/goto <person> moves the moderator to them', w.where[A_STAFF].desc === 'Markarth:4' &&
      to(got, STAFFER)[0] === 'Sent to Sera.');
  yes('/goto <place> is not taken by the staff block',
      w.box.__thornswoodStaff.command({ proven: true }, '/goto', ['/goto', 'whiterun'], STAFFER, A_STAFF,
                                      function () { return true; }) === false);

  got = run(w, STAFFER, '/silence Bjorn 10 shouting slurs');
  const last = w.silencedPosts[w.silencedPosts.length - 1] || {};
  yes('/silence tells the voice service who, and until when', !!last.profiles &&
      Object.keys(last.profiles).join() === String(BJORN) &&
      Math.abs(last.profiles[BJORN] - (Date.now() + 600000)) < 5000);
  yes('and answers both', /^Silenced Bjorn Iron-Hand for 10 minutes/.test(to(got, STAFFER)[0] || '') &&
      /Silenced by staff: 10 min\. Reason: shouting slurs\./.test(to(got, BJORN)[0] || ''));
  // /ooc from somebody silenced is the voice service's to hold back: it says
  // /ooc and never sends it here (#4238, voice/tests/test-local-chat.js).
  got = run(w, BJORN, '/roll 20');
  yes('/roll from somebody silenced reaches nobody and says why',
      got.length === 1 && got[0].to === BJORN && /^Silenced: (10:00|9:5\d) left\. Not sent\.$/.test(got[0].text));
  got = run(w, BJORN, '/r 6');
  yes('nor does /r', got.length === 1 && /^Silenced: /.test(got[0].text));
  got = run(w, STAFFER, '/unsilence Bjorn');
  yes('/unsilence clears it at the voice service too',
      JSON.stringify((w.silencedPosts[w.silencedPosts.length - 1] || {}).profiles) === '{}' &&
      /can speak again/.test(to(got, STAFFER)[0] || ''));

  got = run(w, STAFFER, '/kick Bjorn');
  yes('/kick tells Bjorn first and the moderator', /Staff have ended your session/.test(to(got, BJORN)[0] || '') &&
      /^Removing Bjorn Iron-Hand/.test(to(got, STAFFER)[0] || ''));
  yes('and nobody is kicked until the line has had time to show', w.kicked.length === 0);
  const t = w.timeouts[w.timeouts.length - 1];
  t.fn();
  yes('then his connection is ended', w.kicked.length === 1 && w.kicked[0] === 70 + w.online.indexOf(A_BJORN));
  got = run(w, STAFFER, '/kick Aela');
  yes('staff cannot kick themselves by accident', to(got, STAFFER)[0] === 'That is you.');

  console.log('\n/give, /spawn and /tp aimed at a person (Patrick, 28 September):');
  got = run(w, STAFFER, '/give Bjorn iron ore 5');
  yes('/give <person> <item> <count> puts it in their pack, through /give\'s own lookup',
      w.given.length === 1 && w.given[0].actorId === A_BJORN && w.given[0].desc === '71cf3:Skyrim.esm' &&
      w.given[0].count === 5);
  yes('and answers both', to(got, STAFFER)[0] === 'Gave Bjorn Iron-Hand 5 Iron Ore.' &&
      to(got, BJORN)[0] === 'Staff gave you 5 Iron Ore.');
  got = run(w, STAFFER, '/give Bjorn unobtainium');
  yes('an item nobody has says so, from the same lookup', w.given.length === 1 &&
      /Nothing called that/.test(to(got, STAFFER)[0] || ''));
  got = run(w, STAFFER, '/give gold 3');
  yes('/give with no person is still the staffer\'s own /give',
      w.given.length === 2 && w.given[1].actorId === A_STAFF && w.given[1].count === 3 &&
      to(got, STAFFER)[0] === 'Given 3 Gold.');
  got = run(w, NOBODY, '/give Bjorn iron ore');
  yes('a playtester who is not staff cannot give to somebody else',
      w.given.length === 2 && !to(got, BJORN).length);

  const spotB = JSON.parse(JSON.stringify(w.where[A_BJORN]));
  got = run(w, STAFFER, '/spawn troll 2 on Bjorn');
  yes('/spawn <creature> <count> on <person> places them from the base record',
      w.placed.length === 2 && w.placed.every(function (p) { return p.base === 0x23aba; }));
  const moved = w.placed.map(function (p) { return w.where[p.id]; });
  yes('beside the person, in their cell', moved.every(function (m) {
    if (!m || m.desc !== spotB.desc) { return false; }
    const dx = m.pos[0] - spotB.pos[0], dy = m.pos[1] - spotB.pos[1];
    return Math.abs(Math.sqrt(dx * dx + dy * dy) - 150) < 1;
  }));
  yes('and answers both, saying the spawn is temporary (#2623)', to(got, STAFFER)[0] ===
      'Spawned 2 Troll beside Bjorn Iron-Hand. Temporary: when it dies its body lies the usual time, then it is gone, and a restart takes it too. Add keep to make one stay.' &&
      to(got, BJORN)[0] === 'Staff put 2 Troll beside you.');
  got = run(w, STAFFER, '/spawnat Sera troll');
  yes('/spawnat <person> <creature> does the same', w.placed.length === 3 &&
      w.where[w.placed[2].id].desc === w.where[A_SERA].desc && to(got, SERA)[0] === 'Staff put 1 Troll beside you.');
  // keep, at either end, makes a spawn stay (#2623).
  got = run(w, STAFFER, '/spawnat Sera troll keep');
  yes('/spawnat <person> <creature> keep places one and says it is kept', w.placed.length === 4 &&
      to(got, STAFFER)[0] === 'Spawned 1 Troll beside Sera. Kept: it stays, and comes back after it dies.');
  got = run(w, STAFFER, '/spawn troll 2 keep on Bjorn');
  yes('/spawn <creature> <count> keep on <person> reads the count and keep', w.placed.length === 6 &&
      /^Spawned 2 Troll beside Bjorn Iron-Hand\. Kept:/.test(to(got, STAFFER)[0] || ''));
  got = run(w, STAFFER, '/spawn troll on Bjorn keep');
  yes('/spawn <creature> on <person> keep, keep at the very end', w.placed.length === 7 &&
      /\. Kept:/.test(to(got, STAFFER)[0] || ''));
  w.placed.length = 3;  // the giant check below counts from the first three
  got = run(w, STAFFER, '/spawnat Sera giant');
  yes('a creature whose plugin is not loaded says so and places nothing',
      w.placed.length === 3 && /plugin is not in this load order/.test(to(got, STAFFER)[0] || ''));
  got = run(w, NOBODY, '/spawnat Sera troll');
  yes('/spawnat from somebody not staff: "' + REFUSED + '"', to(got, NOBODY)[0] === REFUSED && w.placed.length === 3);

  got = run(w, STAFFER, '/tp Bjorn whiterun');
  yes('/tp <person> <place> sends them to one of /tp\'s places',
      w.where[A_BJORN].desc === 'Tamriel:w' && JSON.stringify(w.where[A_BJORN].pos) === '[10,20,30]');
  yes('and answers both', to(got, STAFFER)[0] === 'Sent Bjorn Iron-Hand to Whiterun.' &&
      to(got, BJORN)[0] === 'Staff sent you to Whiterun.');
  got = run(w, STAFFER, '/tp Bjorn Sera');
  yes('/tp <person> <person> sends them to that person', w.where[A_BJORN].desc === w.where[A_SERA].desc &&
      to(got, STAFFER)[0] === 'Sent Bjorn Iron-Hand to Sera.');
  got = run(w, STAFFER, '/tp Bjorn nowhere at all');
  yes('a place nobody knows says so, from /tp\'s own list', /No place called that/.test(to(got, STAFFER)[0] || ''));
  got = run(w, NOBODY, '/tp Bjorn whiterun');
  yes('a playtester who is not staff cannot move somebody else', w.where[A_BJORN].desc === w.where[A_SERA].desc &&
      !to(got, BJORN).length);

  const dids = w.records.map(function (r) { return JSON.parse(r.text).did; }).join(',');
  yes('every action wrote one line for the staff channel: ' + dids,
      // Three more spawns are the keep checks (#2623). Each tester tool
      // refused to somebody not staff writes refusedtool (#4267): the place
      // /goto, /give to somebody else and /tp of somebody else.
      dids === 'refusedtool,warn,freeze,unfreeze,bring,goto,silence,unsilence,kick,give,refusedtool,' +
        'spawn,spawn,spawn,spawn,spawn,tp,tp,refusedtool');

  /*
    /despawn (#2623): the spawned creature nearest the staff member goes for
    good, kept or not, and nothing the world put there is ever touched.
  */
  {
    const d = load(world());
    pass10(d, STAFFER);
    const KEPT = 0xff200001, FAR = 0xff200002, OTHER_CELL = 0xff200003;
    d.where[KEPT] = { desc: 'Whiterun:1', pos: [400, 200, 300], rot: [0, 0, 0] };        // 3 m away
    d.where[FAR] = { desc: 'Whiterun:1', pos: [100, 4000, 300], rot: [0, 0, 0] };        // 54 m away
    d.where[OTHER_CELL] = { desc: 'Riften:2', pos: [100, 200, 300], rot: [0, 0, 0] };   // same spot, other cell
    const released = [];
    d.box.__thornswoodNpcPopulation = {
      spawned: function () { return [{ id: FAR, keep: false }, { id: KEPT, keep: true }, { id: OTHER_CELL, keep: true }]
        .filter(function (s) { return (d.destroyed || []).indexOf(s.id) < 0; }); },
      release: function (id) { released.push(id); }
    };
    let g2 = run(d, STAFFER, '/despawn');
    yes('/despawn removes the spawned creature nearest you, kept or not: ' + JSON.stringify(to(g2, STAFFER)),
        JSON.stringify(d.destroyed || []) === JSON.stringify([KEPT]) &&
        /^Removed the kept creature nearest you, for good\./.test(to(g2, STAFFER)[0] || ''));
    yes('through removeSpawned: its record marked deleted and its habitat slot let go',
        (d.papyrus || []).indexOf('Delete') >= 0 && released.indexOf(KEPT) >= 0);
    yes('and it is written for the staff channel',
        d.records.some(function (r) { const j = JSON.parse(r.text); return j.did === 'despawn' && /kept creature ff200001/.test(j.why); }));
    g2 = run(d, STAFFER, '/despawn');
    yes('nothing within about 20 m, and one in another cell, are left alone',
        JSON.stringify(d.destroyed) === JSON.stringify([KEPT]) && /No spawned creature within about 20 metres/.test(to(g2, STAFFER)[0] || ''));
    g2 = run(d, NOBODY, '/despawn');
    yes('/despawn from somebody not staff: "' + REFUSED + '"', to(g2, NOBODY)[0] === REFUSED);
  }

  console.log('\nstaff whose identity is not proven:');
  const recs = w.records.length;
  got = run(w, STAFFER, '/kick Bjorn', false);
  yes('an unproven connection is refused, with a sentence saying so',
      /proved who you are/.test(to(got, STAFFER)[0] || '') && w.records.length === recs);
  const unpGive = run(w, STAFFER, '/give iron ore 2', false);
  yes('/give from an unproven connection is refused', /proved who you are/.test(to(unpGive, STAFFER)[0] || ''));
  const unpSpawn = run(w, STAFFER, '/spawn troll', false);
  yes('/spawn from an unproven connection is refused', /proved who you are/.test(to(unpSpawn, STAFFER)[0] || ''));
  const unpTp = run(w, STAFFER, '/tp whiterun', false);
  yes('/tp from an unproven connection is refused', /proved who you are/.test(to(unpTp, STAFFER)[0] || ''));
  delete w.box.__thornswoodPassSeen.passes[STAFFER];
  got = run(w, STAFFER, '/freeze Bjorn');
  yes('no join pass on hand is refused', /launcher's pass/.test(to(got, STAFFER)[0] || '') && w.records.length === recs);
  w.box.__thornswoodPassSeen.passes[STAFFER] = { at: Date.now() - 700000, x: Date.now() - 1 };
  got = run(w, STAFFER, '/freeze Bjorn');
  yes('an expired pass is refused', /launcher's pass/.test(to(got, STAFFER)[0] || '') && w.records.length === recs);
  yes('and the log says which', w.logged.some(function (l) { return /refused profile 1001, no join pass on hand/.test(l); }) &&
      w.logged.some(function (l) { return /refused profile 1001, the voice service did not prove/.test(l); }));

  console.log('\nthe words:');
  const all = w.said.map(function (s) { return s.text; }).join('\n') + STAFF;
  yes('nothing said uses the word the house rules forbid', !/player/i.test(w.said.map(function (s) { return s.text; }).join('\n')));
  yes('no em dash in anything said or in the block', all.indexOf(String.fromCharCode(0x2014)) < 0);
  yes('the staff words are not offered to everybody in /help',
      ['/kick', '/freeze', '/silence', '/warn', '/bring'].every(function (x) { return w.box.PLAYER_WORDS.indexOf(x) < 0; }));
}

// #4636: exercise the real command transport and staff action together.
// A separate world keeps these cases out of the moderation-order assertions.
console.log('\nsilence duration forms:');
for (const [length, minutes] of [['30m', 30], ['2h', 120], ['1d', 1440],
                                 ['1w', 1440], ['2H', 120], ['45', 45]]) {
  const s = load(world());
  pass10(s, STAFFER);
  const before = Date.now();
  const said = run(s, STAFFER, '/silence Bjorn ' + length + ' repeated noise');
  const muted = s.box.__thornswoodStaffState.silenced[BJORN];
  yes('/silence ' + length + ' uses ' + minutes + ' minutes and retains its reason',
      !!muted && Math.abs(muted.until - (before + minutes * 60000)) < 5000 &&
      to(said, BJORN).some(line => /min\. Reason: repeated noise\.$/.test(line)) &&
      JSON.parse(s.records[0].text).minutes === minutes);
}
for (const length of ['0', '-2h', '2hours', '1.5h', 'forever', '9'.repeat(320)]) {
  const s = load(world());
  pass10(s, STAFFER);
  const postsBefore = s.silencedPosts.length;
  const said = run(s, STAFFER, '/silence Bjorn ' + length + ' repeated noise');
  yes('/silence rejects invalid length ' + length.slice(0, 16) + ' without any action',
      !s.box.__thornswoodStaffState.silenced[BJORN] && s.records.length === 0 &&
      s.silencedPosts.length === postsBefore && to(said, BJORN).length === 0 &&
      to(said, STAFFER).some(line => /length|duration/i.test(line)));
}
{
  const s = load(world());
  pass10(s, STAFFER);
  const said = run(s, STAFFER, '/silence Bjorn repeated noise');
  const muted = s.box.__thornswoodStaffState.silenced[BJORN];
  yes('a silence with only a reason retains the default 30 minutes',
      !!muted && Math.abs(muted.until - (Date.now() + 30 * 60000)) < 5000 &&
      to(said, BJORN).some(line => /min\. Reason: repeated noise\.$/.test(line)));
}

// ------------------------------------------------------------------ B --
// It was a fixed 7931, the same as test-deploy-records.js, so a build beside
// this one on the VPS could answer it (#1703). startVoice() below.
let PORT = 0;
let base = '';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-staff-'));
const KEY = crypto.randomBytes(32).toString('hex');
fs.writeFileSync(path.join(dir, 'token-key.txt'), KEY);
fs.copyFileSync(VOICE, path.join(dir, 'voice-server.js'));
fs.copyFileSync(path.join(path.dirname(VOICE), 'headlines.js'), path.join(dir, 'headlines.js'));
/* Waits for srv's own "listening on ...:port" line and gives the port it
   names. Each copy starts on port 0, so the system gives it a port as it
   binds and no other process can take that port first (#7364). Given another
   port, it waits for that one. If the service stops first, the error says
   why, with what it printed. It keeps no clock of its own (#7859): the
   harness's clock stops a service that never speaks. */
function listening(srv, port) {
  return new Promise((ok, bad) => {
    let out = '';
    const said = (d) => {
      out += d;
      const m = /\[voice\] listening on \S+:(\d+)/.exec(out);
      if (m && (port === 0 || Number(m[1]) === port)) { end(null, Number(m[1])); }
    };
    const more = (d) => { out += d; };
    const gone = (code) => end(new Error((/EADDRINUSE/.test(out) ? 'something else already holds port ' + port + ', so ' : '') +
                                         'the voice service stopped (exit ' + code + ') before it was listening. It printed:\n' + out));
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
let srv = null;
let srvLog = '';
async function startVoice() {
  srv = spawn(process.execPath, ['voice-server.js'], {
    cwd: dir,
    env: Object.assign({}, process.env, {
      THORNSWOOD_VOICE_PORT: '0', THORNSWOOD_SITE: '',
      THORNSWOOD_CHAT_DIR: path.join(dir, 'chat'), THORNSWOOD_CHAT_RANGE: 'off'
    })
  });
  srv.stdout.on('data', (d) => { srvLog += d; });
  srv.stderr.on('data', (d) => { srvLog += d; });
  PORT = await listening(srv, 0);
  base = 'http://127.0.0.1:' + PORT;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, ms) {
  const end = Date.now() + (ms || 3000);
  while (Date.now() < end) { if (await cond()) { return true; } await wait(25); }
  return false;
}
// A join token as the service makes them since #1322: one per connection.
function token(pid) {
  const body = 'v2.' + pid + '.' + Date.now() + '.' + crypto.randomBytes(16).toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const mac = crypto.createHmac('sha256', KEY).update(body).digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return body + '.' + mac;
}
const sockets = [];
function join(pid, name, tok) {
  return new Promise((done) => {
    // The token goes with the handshake (#1337); with none, there is no socket.
    const ws = tok ? new WebSocket('ws://127.0.0.1:' + PORT + '/', ['thornswood', tok])
                   : new WebSocket('ws://127.0.0.1:' + PORT + '/');
    let welcomed = false;
    const heard = [];
    const hush = [];
    const who = new Map(); // their rows by profile id, as text
    sockets.push(ws);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', profileId: pid, name: name }));
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'welcome') {
        welcomed = true;
        done({ heard: heard, hush: hush, who: who, say: (text) => ws.send(JSON.stringify({ t: 'chat', text: text })) });
      }
      if (m.t === 'chat') { heard.push(m); }
      if (m.t === 'hush') { hush.push(m); }
      if (m.t === 'pos') {
        who.clear();
        for (const [id, row] of Object.entries(m.who || {})) who.set(id, row);
      }
      if (m.t === 'moved') {
        for (const [id, row] of Object.entries(m.who || {})) who.set(id, row);
        for (const id of (m.gone || [])) who.delete(String(id));
      }
    };
    // Refused at the handshake (#1303, #1337): no socket, so nothing to say on.
    ws.onerror = () => { if (!welcomed) { done({ refused: true }); } };
    ws.onclose = () => { if (!welcomed) { done({ refused: true }); } };
  });
}
/* The row one person was told about another, empty when there is none. */
function rowOf(told, pid) { return told.who.get(String(pid)) || {}; }
async function commands() {
  const r = await fetch(base + '/commands');
  try { return (await r.json()).commands || []; } catch (e) { return []; }
}
async function health() {
  try { const r = await fetch(base + '/health'); if (r.ok) { return await r.json(); } } catch (e) { }
  return null;
}

// The Python the bot runs on, with discord.py (tests\bot-python.js, #2437),
// or { why } naming what each Python here said when none loads the bot.
function python(args) {
  const { spawnSync } = require('child_process');
  const py = require('./bot-python').find();
  if (!py.cmd) { return { missing: py.why }; }
  return spawnSync(py.cmd, py.args.concat(args), { encoding: 'utf8', cwd: path.join(ROOT, 'bot'),
    env: Object.assign({}, process.env, { DISCORD_TOKEN: 'not-a-real-token', PYTHONIOENCODING: 'utf-8',
                                          THORNSWOOD_BOT_DATA: require('./bot-python').dataFolder() }) });
}

(async () => {
  try { await startVoice(); } catch (e) { yes('the voice service came up', false); console.log(e.message); return; }
  let h = await health();
  if (!h) { yes('the voice service answers /health', false); console.log(srvLog); return; }
  console.log('\nthe voice service:');
  const aela = await join(STAFFER, 'Aela', token(STAFFER));
  const liar = await join(STAFFER, 'Not Aela', '');
  const bjorn = await join(BJORN, 'Bjorn', token(BJORN));
  const sera = await join(SERA, 'Sera', token(SERA));

  aela.say('/kick Bjorn');
  await until(async () => (h = await health()) && h.queuedCommands === 1);
  const got = await commands();
  yes('a command from a connection with a good token is queued as proven',
      got.length === 1 && got[0].proven === true && got[0].profileId === STAFFER);
  // It used to be let in and its commands queued as not proven, for the
  // gamemode to refuse; since #1303 and #1337 it never gets a connection to
  // send one on.
  yes('the same profile number with no token gets no connection, so nothing it says reaches the queue',
      liar.refused === true && !liar.say);

  const r = await fetch(base + '/silenced', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ profiles: { [BJORN]: Date.now() + 120000 } }) });
  yes('POST /silenced from loopback is taken', r.ok && (await r.json()).silenced === 1);
  yes('silence tells every connection to close that microphone',
      await until(() => bjorn.hush.some((m) => m.profileId === BJORN && m.on === true) &&
                        sera.hush.some((m) => m.profileId === BJORN && m.on === true), 3000));
  await fetch(base + '/positions', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ who: [
      { profileId: BJORN, pos: [0, 0, 0], angleZ: 0, cell: 'Whiterun', name: 'Bjorn', actor: 1 },
      { profileId: SERA, pos: [100, 0, 0], angleZ: 0, cell: 'Whiterun', name: 'Sera', actor: 2 }
    ] }) });
  yes('a silenced row carries hush and the speaking mark is closed',
      await until(() => rowOf(sera, BJORN).hush === 1 && rowOf(sera, BJORN).talk === 0, 3000));
  yes('and somebody who is not silenced has no hush on their row', !sera.who.has(String(SERA)) || rowOf(sera, SERA).hush !== 1);
  const seraBefore = sera.heard.length;
  bjorn.say('hello everybody');
  yes('a line from somebody silenced is answered to them alone',
      await until(() => bjorn.heard.some((m) => /^Silenced: (2:00|1:5\d) left\. Not sent\.$/.test(m.text)), 3000));
  sera.say('I am here');
  await until(() => sera.heard.length > seraBefore, 3000);
  yes('and reaches nobody else', !sera.heard.some((m) => m.text === 'hello everybody'));
  bjorn.say('/me waves');
  await wait(300);
  yes('nor does /me', !sera.heard.some((m) => /waves/.test(m.text)));
  bjorn.say('/help');
  yes('their slash commands still go to the game server',
      await until(async () => (await commands()).some((c) => c.text === '/help' && c.profileId === BJORN), 3000));
  await fetch(base + '/silenced', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ profiles: {} }) });
  const before = sera.heard.length;
  bjorn.say('back again');
  yes('an empty list lets them speak again',
      await until(() => sera.heard.slice(before).some((m) => m.text === 'back again'), 3000));
  yes('and tells every connection the microphone is open again',
      bjorn.hush.some((m) => m.profileId === BJORN && m.on === false) &&
      sera.hush.some((m) => m.profileId === BJORN && m.on === false));
  yes('and the next row drops hush',
      await until(() => sera.who.has(String(BJORN)) && rowOf(sera, BJORN).hush !== 1, 3000));

  // ---------------------------------------------------------------- C --
  console.log('\nthe bot:');
  const py = python(['-c',
    'import harness_bot, json\n' +
    'bot = harness_bot.whole()\n' +
    'print(bot.moderation_text("live", {"did":"kick","by":1001,"byName":"Aela","who":2002,"whoName":"@everyone","why":"**spam**"}))\n' +
    'print(bot.moderation_text("dev", {"did":"silence","by":1,"byName":"A","who":2,"whoName":"B","minutes":10}))\n' +
    'print(bot.moderation_text("dev", {"did":"nonsense"}))\n' +
    'print("watch_moderation()" in __import__("inspect").getsource(bot.on_ready))']);
  // A Python with no discord.py stops at bot.py's first import, which says
  // nothing about the bot. Said once, with the line that fixes it, rather than
  // as four checks of the bot failing (#1008).
  if (py.missing) {
    yes('a Python here runs the bot with its libraries (none does: from the repository folder, ' +
        require('./bot-python').INSTALL + ', docs/guide/set-up-a-machine.md "Setting up a machine"; ' +
        py.missing + ')', false);
  }
  else {
    const out = String(py.stdout || '').split(/\r?\n/);
    yes('the bot says a kick in the staff channel with both names and profiles',
        /^\*\*Staff on the live server:\*\* Aela \(profile 1001\) removed @.everyone \(profile 2002\) from the world: \\\*\\\*spam\\\*\\\*$/.test(out[0] || ''));
    yes('a silence says for how long', out[1] === '**Staff on the dev server:** A (profile 1) silenced B (profile 2) for 10 minutes.');
    yes('a line that is not an action says nothing', out[2] === 'None');
    yes('on_ready starts the watcher', out[3] === 'True');
    if (py.status !== 0) { console.log(py.stderr); }
  }
})().catch((e) => { fail++; console.log('FAIL  the harness threw: ' + String(e && e.stack ? e.stack : e).replace(/\n/g, '\n      ')); })
  .then(() => {
    for (const s of sockets) { try { s.close(); } catch (e) { } }
    try { srv.kill(); } catch (e) { }
    setTimeout(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { } }, 300).unref();
    console.log('');
    console.log(pass + ' passed, ' + fail + ' failed');
    process.exitCode = fail ? 1 : 0;
  });
