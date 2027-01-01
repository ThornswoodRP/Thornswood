const observedOfferVersion = require('../../tests/fixtures/trade-version');
// test-social.js
//
// Friends, parties, mutes, journals and trading.
//
// Patrick, 22 September, in one message: "Friend/Party System & Journals - P
// for the Party menu... J for Journal... Add it so that when you look at
// someone, you are prompted to press buttons: one for friend, one for trade,
// and one for mute. Currently the looking at people doesnt have the trade menu
// and when it did you had to use youyr cursor and a bunch of other bs I just
// want to press a key while looking at them."
//
// THE TRADE MENU HE REMEMBERS WAS AN ADD-ON OF THE OLD MULTIPLAYER MOD, not in
// this build: the launcher carried six key bindings for it and wrote them
// into a file that does not exist. So all of this is new, and the
// first thing checked here is the loop everything else rides on - the server
// publishing who is near you, the client matching the crosshair against it.
//
// It drives the REAL social and trade blocks out of gamemode.js over a fake mp
// and a fake clock, the way test-needs.js does.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..', '..'); // this harness is in game\tests\, the repository is two folders up
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');
const SRC = process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js');
const CR = String.fromCharCode(13);
const src = fs.readFileSync(SRC, 'utf8').split(CR).join('');
const FRONT = fs.readFileSync(path.join(REPO_DIR, 'game', 'plugins', 'thornswood-front.js'), 'utf8');
const MENU = require('../../tests/fixtures/esc-menu.js').source();

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

function lift(a, b) {
  const i = src.indexOf(a);
  const j = i < 0 ? -1 : src.indexOf(b, i);
  return (i >= 0 && j >= 0) ? src.slice(i, j) : null;
}
const social = lift('// ==== thornswood social:', '// ==== end thornswood social ====');
const trade = lift('// ==== thornswood trade ====', '// ==== end thornswood trade ====');
yes('the social block is in the gamemode', social !== null);
yes('the trade block is in the gamemode', trade !== null);

/*
  One world, two blocks.

  They are run over the SAME fake mp, because they talk to each other: a trade
  asks the social block for names, and accepting a trade offer is a social
  verb that calls into the trade block. Running them apart would test two
  things that never meet.
*/
function world() {
  const store = {};      // actorId -> { prop -> value }
  const clock = { now: 1700000000000 };
  const said = [];
  const timers = [];
  const kinds = {};
  const properties = {};
  const g = {};

  const mp = standInEngine({
    getActorRuntimeIdentity: function(id){return String(id);},
    makeProperty: function (name, config) { properties[name] = config; },
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') {
        return Object.keys(store).filter(k => store[k].here).map(Number);
      }
      const row = store[id];
      if (!row) { return undefined; }
      if (key === 'inventory') { return { entries: (row.inventory || []).slice() }; }
      return row[key];
    },
    set: function (id, key, v) {
      if (!store[id]) { store[id] = {}; }
      if (key === 'inventory') { store[id].inventory = (v && v.entries) || []; return; }
      store[id][key] = v;
    },
    // The fork's two-pack write (#5814): both packs, as set writes each.
    setInventoriesTogether: function (a, packA, b, packB) {
      if (a === b) { throw new Error('setInventoriesTogether needs two forms'); }
      mp.set(a, 'inventory', packA);
      mp.set(b, 'inventory', packB);
      return true;
    },
    lookupEspmRecordById: function (baseId) {
      const n = kinds[baseId];
      return n ? { record: { type: 'MISC', editorId: n, fields: [{ type: 'FULL', data: n }] } } : null;
    }
  });

  function run(block) {
    return new Function(
      'require', 'globalThis', 'mp', 'Date', 'console', 'setInterval', 'clearInterval',
      'guard', 'say', 'notify', 'Math', 'Number', 'String', 'Object', 'Array',
      'JSON', 'isFinite', 'parseInt', 'WORLDSPACES',
      require('../../tests/fixtures/ordinary-quest-items') + require('../../tests/fixtures/form-desc-helpers') + block)(
      require, g, mp, { now: function () { return clock.now; } },
      { log: function () { } },
      function (f) { timers.push(f); return timers.length; },
      function () { },
      function (n, f) { return f; },
      function (id, line) { said.push({ to: id, line: line }); },
      function (id, line) { said.push({ to: id, line: line }); },
      Math, Number, String, Object, Array, JSON, isFinite, parseInt, new Set(['3c:Skyrim.esm']));
  }

  run(social);
  run(trade);

  const api = {
    g: g,
    soc: g.__thornswoodSocial,
    trade: g.__thornswoodTrade,
    mp: mp,
    said: said,
    store: store,
    properties: properties,
    clock: clock,
    tick: function () { timers.forEach(f => f()); },
    /** Put somebody in the world. */
    person: function (id, name, profileId, cell, pos) {
      store[id] = {
        here: true, profileId: profileId, appearance: { name: name },
        worldOrCellDesc: cell || 'cell:X.esm', pos: pos || [0, 0, 0], inventory: []
      };
      return id;
    },
    moveTo: function (id, pos, cell) {
      store[id].pos = pos;
      if (cell) { store[id].worldOrCellDesc = cell; }
    },
    gone: function (id) { store[id].here = false; },
    back: function (id) { store[id].here = true; },
    give: function (id, baseId, count, label) {
      kinds[baseId] = label || ('thing' + baseId);
      store[id].inventory = (store[id].inventory || []).concat([{ baseId: baseId, count: count }]);
    },
    count: function (id, baseId) {
      let n = 0;
      (store[id].inventory || []).forEach(e => { if (e.baseId === baseId) { n += e.count || 1; } });
      return n;
    },
    near: function (id) {
      const v = store[id] && store[id].thornswoodNear;
      return (v && v.w) || {};
    },
    lines: function (id) {
      return said.filter(s => s.to === id).map(s => s.line);
    }
  };
  return api;
}

if (social && trade) {
  const GOLD = 0x0000000F;

  {
    const w=world();
    const A=w.person(0xff000001,'Staff',101),B=w.person(0xff000002,'Other',102);
    w.g.__thornswoodCommandRoles={staff:p=>p===101,admin:p=>p===101};
    w.g.__thornswoodStaffRoleFacts=(viewer,target)=>viewer===101&&target===102?{roles:['Guard of Riften'],patron:'Milk Drinker',account:'12345',discordName:'Snow Wolf'}:null;
    w.g.__thornswoodStaff={silencedFor:p=>p===102?5:0};
    const staffRow=w.soc.view(A).staffOnline.find(r=>r.p===102), other=w.soc.view(B);
    yes('only staff roster lists account facts and server-derived tags',staffRow.account==='12345'&&staffRow.discordName==='Snow Wolf'&&staffRow.tags.includes('Guard')&&staffRow.tags.includes('Muted'));
    yes('ordinary roster receives neither staff roster nor Discord account facts',other.staffOnline===null&&!JSON.stringify(other.online).includes('12345'));
  }

  // #11048. Ordinary lists must agree even when a hidden friend changes
  // character, is also muted and leads the party. The staff list is separate.
  {
    const w = world();
    const a = w.person(0xff000021, 'Asta', 401), b = w.person(0xff000022, 'Kept', 402);
    const c = w.person(0xff000023, 'Another', 403, 'far:X.esm');
    w.soc.addFriend(a, b);
    w.soc.toggleMute(a, 402, 'Kept');
    w.soc.joinParty(402, 401);
    w.soc.joinParty(402, 403);
    w.store[b].appearance.name = 'Current';
    let hiding = false, seen = w.clock.now - 30000;
    w.g.__thornswoodStaffTools = { isInvisible: id => hiding && id === b };
    w.g.__thornswoodCommandRoles = { staff: pid => pid === 403 };
    w.mp.getActorsByProfileId = pid => pid === 402 ? [b] : [];
    w.g.__thornswoodCharacter = { lastOn: id => id === b ? seen : 0 };
    const member = v => v.party.find(m => m.p === 402);
    const visible = w.soc.view(a);
    yes('a visible friend uses the current name and counts as nearby',
        visible.friends[0].on && visible.friends[0].name === 'Current' && member(visible).on && visible.together === 1);
    w.soc.nearTick();
    hiding = true;
    const hiddenSince = seen;
    yes('a refresh before the next nearby update also hides them',
        !w.soc.view(c).near.some(r => r.p === 402) && !w.soc.view(a).near.some(r => r.p === 402));
    w.soc.nearTick();
    // A hidden member's own view cannot change the date another person sees.
    w.soc.view(b);
    seen += 30000;
    const away = w.soc.view(a);
    yes('the hidden friend keeps their old name and last seen on both lists',
        [away.friends[0], member(away)].every(r => !r.on && r.name === 'Kept' && r.seen === hiddenSince));
    yes('an old invite button and a mute switch behave as for a friend who left',
        !w.soc.friendNow(a, 402).actorId && w.soc.resolveKnown(a, '402').name === 'Kept' &&
        !w.soc.resolveKnown(a, 'Current').pid);
    yes('the muted list also treats the hidden friend as away',
        !away.hidden[0].on && away.hidden[0].name === 'Kept' && away.hidden[0].muted);
    yes('no online, nearby or party count reveals the hidden member',
        !away.online.some(r => r.p === 402) && !away.near.some(r => r.p === 402) && away.together === 0);
    yes('the party, its leader and the actual work bonus are unchanged',
        member(away).leader && w.soc.partyOf(402) === w.soc.partyOf(401) && w.soc.workBonus(a) > 1 && w.soc.isFriend(a, 402));
    const own = w.soc.view(b), staff = w.soc.view(c);
    yes('a hidden member sees themselves and only the staff list sees their real presence',
        own.online[0].me && member(own).on && member(own).name === 'Current' && staff.staffOnline.some(r => r.p === 402 && r.name === 'Current') &&
        !member(staff).on && member(staff).name === 'Stranger' && !member(staff).seen && !away.staffOnline);
    w.g.__thornswoodStaffPermissions = { allows: (pid, key) => pid === 401 && key === 'online' };
    yes('the roster follows explicit permissions independently of the public rows',
        !w.soc.view(c).staffOnline && w.soc.view(a).staffOnline.some(r => r.p === 402 && r.name === 'Current') &&
        !member(w.soc.view(a)).on);
    seen += 60000;
    yes('their own view and a play time checkpoint do not advance last seen while hidden',
        w.soc.view(a).friends[0].seen === away.friends[0].seen && away.friends[0].seen !== 0);
    hiding = false;
    const back = w.soc.view(a);
    yes('coming out of hiding restores current names and presence without a new invitation',
        [back.friends[0], member(back), back.hidden[0]].every(r => r.on && r.name === 'Current') &&
        back.together === 1 && w.soc.friendNow(a, 402).actorId === b);
    w.gone(b);
    const gone = w.soc.view(a);
    yes('a later real departure uses the newer last seen',
        gone.friends[0].seen === seen && member(gone).seen === seen);
  }

  // #11220. Only read a potential teacher's full record once another
  // visible player is actually in range. A miss counts as a read too.
  {
    const w = world(), reads = [], learners = [];
    const a = w.person(0xff000011, 'Asta', 301);
    let master = true, hidden = 0;
    w.g.__thornswoodStaffTools = { isInvisible: id => id === hidden };
    w.g.__thornswoodCharacter = {
      masterRecord(id) {
        reads.push(id);
        return master && id === a ? { id } : null;
      },
      takeOnMark(record, id) {
        learners.push([record.id, id]);
        return [{ h: 'smith', k: 'outside' }];
      }
    };
    const passForA = () => {
      reads.length = learners.length = 0;
      w.soc.nearTick();
      return reads.filter(id => id === a).length;
    };
    yes('alone needs no apprenticeship lookup', passForA() === 0);
    const b = w.person(0xff000012, 'Birna', 302, 'inn:X.esm');
    const c = w.person(0xff000013, 'Cai', 303, null, [2601, 0, 0]);
    yes('another cell and a distant person need no apprenticeship lookup', passForA() === 0);
    w.moveTo(b, [300, 0, 0], 'cell:X.esm');
    hidden = b;
    yes('invisible staff do not cause a teacher lookup for the bystander', passForA() === 0);
    hidden = 0;
    w.moveTo(c, [2600, 0, 0]);
    yes('one teacher read covers both learners, including the edge of reach',
      passForA() === 1 && learners.length === 2 && learners.every(pair => pair[0] === a) &&
      learners.some(pair => pair[1] === b) && learners.some(pair => pair[1] === c));
    yes('both prompts show the apprenticeship option',
      [b, c].every(id => w.near(a)[id.toString(16)].a[0].h === 'smith'));
    master = false;
    yes('the next pass rechecks mastery once even when the answer is no',
      passForA() === 1 && learners.length === 0 && !w.near(a)[b.toString(16)].a);
    w.gone(b); w.gone(c);
    yes('when both leave the list clears without an apprenticeship lookup',
      passForA() === 0 && Object.keys(w.near(a)).length === 0);
  }

  // --------------------------------------------- who is near, which is the loop
  {
    const w = world();
    const A = w.person(0xff000001, 'Bjorn', 101, 'town:X.esm', [0, 0, 0]);
    const B = w.person(0xff000002, 'Sera', 102, 'town:X.esm', [200, 0, 0]);
    const C = w.person(0xff000003, 'Far', 103, 'town:X.esm', [90000, 0, 0]);
    const D = w.person(0xff000004, 'Inside', 104, 'inn:X.esm', [0, 0, 0]);
    w.soc.nearTick();

    const mine = w.near(A);
    yes('somebody standing next to you is near', !!mine[B.toString(16)]);
    // #7476: a name shows as Stranger until you are friends.
    yes('and is called Stranger, since you are not friends', mine[B.toString(16)].n === 'Stranger');
    yes('somebody across the hold is not', !mine[C.toString(16)]);
    yes('somebody through a door is not, whatever the coordinates say',
        !mine[D.toString(16)]);
    yes('and you are not near yourself', !mine[A.toString(16)]);
    w.soc.befriend(A, B);
    w.soc.nearTick();
    yes('once you are friends the prompt says their name', w.near(A)[B.toString(16)].n === 'Sera');
    yes('and they see yours', w.near(B)[A.toString(16)].n === 'Bjorn');

    /*
      THE OTHER HALF OF THE LOOP, in the plugin. The server can publish a
      perfect list and it is worth nothing unless the client asks the game
      what is under the crosshair, which nothing in this repo did before
      today.
    */
    yes('the client asks the game what is under the crosshair',
        /getCurrentCrosshairRef/.test(FRONT));
    yes('and matches it against what the server published',
        /globalThis\.thornswoodNear/.test(FRONT));
    yes('the three verbs are sent as ordinary commands',
        /lookVerb\('friend'\)/.test(FRONT) && /lookVerb\('trade'\)/.test(FRONT) &&
        /lookVerb\('mute'\)/.test(FRONT));
    yes('the party and the journal are pages of the Esc menu', /thornswoodParty/.test(MENU) && /thornswoodJournal/.test(MENU));
    yes('and the three panels are actually loaded',
        /thornswood-party\.js/.test(FRONT) && /thornswood-journal\.js/.test(FRONT) &&
        /thornswood-trade\.js/.test(FRONT));
  }

  // A new profile with no appearance must not show on the trade/party lists.
  // 3 Oct 2026, profile 598737699: the engine had already published him, and
  // the trade name fell back to "somebody" because appearance.name was empty.
  // The fallback string stays. The list itself hides him until a face is stored.
  {
    const w = world();
    const A = w.person(0xff000001, 'Bjorn', 101, 'town:X.esm', [0, 0, 0]);
    const NEW = 0xff000099;
    w.store[NEW] = {
      here: true, profileId: 598737699, appearance: null,
      worldOrCellDesc: 'town:X.esm', pos: [50, 0, 0], inventory: []
    };
    // The chargen block's test of a stored face, which the social block asks
    // of the appearance it read once this pass (#1721).
    w.g.__thornswoodChargen = {
      hasStoredAppearance: function (a) { return !!(a && typeof a === 'object'); }
    };
    w.soc.nearTick();
    yes('a person with no stored appearance is not on the near list',
        !w.near(A)[NEW.toString(16)]);

    w.store[NEW].appearance = { name: '' };
    // A friend, so the row says the name they have (#7476).
    w.soc.addFriend(A, NEW);
    w.soc.nearTick();
    const row = w.near(A)[NEW.toString(16)];
    yes('once an appearance object is stored they are near, even with a blank name',
        !!row);
    yes('and the trade name fallback is still somebody when the stored name is empty',
        !!row && row.n === 'somebody');
  }

  // --------------------------------------------------------------- friends
  {
    const w = world();
    const A = w.person(0xff000001, 'Bjorn', 101, 'town:X.esm', [0, 0, 0]);
    const B = w.person(0xff000002, 'Sera', 102, 'town:X.esm', [100, 0, 0]);

    yes('nobody starts with friends', w.soc.view(A).friends.length === 0);
    w.soc.offer('friend', A, B);
    yes('an offer stands for the person it was made to', !!w.soc.standingOffer(102));
    yes('and not for anybody else', !w.soc.standingOffer(101));
    const asked = w.soc.view(B);
    yes('the offer is on the view the prompt reads, with a name',
        !!asked.offer && asked.offer.kind === 'friend' && asked.offer.name === 'Bjorn');
    yes('the person who was asked is told to use the prompt',
        src.indexOf('Accept or refuse on the prompt.') >= 0 &&
        src.indexOf('/yes or /no') < 0);

    // The accept path, the way the command does it.
    w.soc.addFriend(B, A);
    w.soc.addFriend(A, B);
    yes('saying yes makes it mutual, not a follower list',
        w.soc.isFriend(A, 102) && w.soc.isFriend(B, 101));

    w.soc.dropFriend(A, 102);
    yes('and removing is one sided, so you can drop somebody quietly',
        !w.soc.isFriend(A, 102) && w.soc.isFriend(B, 101));

    // An offer nobody answered goes away on its own.
    w.soc.offer('friend', A, B);
    w.clock.now += w.soc.SOCIAL.offerFor + 1000;
    yes('an offer nobody answers lapses', !w.soc.standingOffer(102));
  }

  // ----------------------------------------------------------------- mutes
  {
    const w = world();
    const A = w.person(0xff000001, 'Bjorn', 101, 'town:X.esm', [0, 0, 0]);
    const B = w.person(0xff000002, 'Sera', 102, 'town:X.esm', [100, 0, 0]);
    yes('muting says it turned on', w.soc.toggleMute(A, 102, 'Sera') === true);
    yes('and it is kept on the character', !!w.soc.stateOf(A).muted[102]);
    yes('and it is only yours', !w.soc.stateOf(B).muted[101]);
    yes('pressing again turns it off', w.soc.toggleMute(A, 102, 'Sera') === false);

    // Mute all strangers: everybody in the world who is not a friend.
    const C = w.person(0xff000003, 'Hod', 103, 'town:X.esm', [200, 0, 0]);
    w.soc.addFriend(A, B);
    w.soc.toggleMute(A, 103, 'Hod');
    const off = () => w.soc.view(A).muted;
    w.soc.setStrangersOff(A, true);
    w.soc.toggleMute(A, 103, 'Hod');
    yes('muting all strangers leaves a friend heard and mutes the rest', !off()[102] && !!off()[103] && w.soc.view(A).strangersOff === true);
    w.soc.toggleMute(A, 103, 'Hod');
    w.soc.setStrangersOff(A, false);
    yes('and taking it off leaves the ones you muted yourself', !!off()[103] && !off()[102]);
    w.soc.toggleMute(A, 103, 'Hod');
    yes('with none of those left, nobody is muted', !off()[103] && !!C);

    // The launcher's mixer is where the silence happens (tests/test-voice-mute.js
    // runs it). The game's page takes the list, hands it on, and hides the mark.
    const voice = fs.readFileSync(path.join(REPO_DIR, 'game', 'ui', 'thornswood-voice.js'), 'utf8');
    yes('the voice page takes a mute list', /setMuted: function/.test(voice));
    const marksSource = voice.match(/  function publishMarks\(\) \{[\s\S]*?\n  \}/);
    if (!marksSource) { throw new Error('voice marks function missing'); }
    const modes = new Function('return ' + /var MODES = (\{[\s\S]*?\});/.exec(voice)[1])();
    const sent = [];
    const muted = { 102: true }, hushed = {};
    const who = {
      101: { pos: [0, 0, 0], cell: 'Whiterun' },
      102: { pos: [100, 0, 0], cell: 'Whiterun', talk: 1, actor: 0xff000002, mode: 'local' }
    };
    const marks = new Function('lastWho', 'cfg', 'muted', 'hushed', 'MODES', 'UNITS_PER_METRE', 'window',
      'var markSig = "";\n' + marksSource[0] + '\nreturn publishMarks;')(
        who, { profileId: 101 }, muted, hushed, modes, 70,
        { skyrimPlatform: { sendMessage: (to, m) => { sent.push(m); } } });
    marks();
    yes('and a muted person speaking has no mark', sent.at(-1) === 'marks:[]');
    delete muted[102];
    marks();
    yes('unmuting brings their mark back', /4278190082/.test(sent.at(-1)));
    hushed[102] = true;
    marks();
    yes('staff silence also takes the mark away', sent.at(-1) === 'marks:[]');
  }

  // --------------------------------------------------------------- parties
  {
    const w = world();
    const A = w.person(0xff000001, 'Bjorn', 101, 'town:X.esm', [0, 0, 0]);
    const B = w.person(0xff000002, 'Sera', 102, 'town:X.esm', [100, 0, 0]);
    const C = w.person(0xff000003, 'Thora', 103, 'town:X.esm', [200, 0, 0]);

    yes('nobody starts in a party', !w.soc.partyOf(101));
    yes('inviting makes one', w.soc.joinParty(101, 102) === '');
    const p = w.soc.partyOf(101);
    yes('with both of them in it', p && p.members.length === 2);
    yes('and the person who asked leads it', p.leader === 101);
    yes('the other one is in the same party', w.soc.partyOf(102) === p);

    w.soc.joinParty(101, 103);
    yes('a third joins the same one', w.soc.partyOf(103).members.length === 3);

    /*
      THE BONUS IS ON BEING TOGETHER. Patrick and Blade both asked for an
      experience bonus for playing together, and a bonus for being LISTED
      together is a checkbox everybody ticks once.
    */
    yes('standing with your party pays', w.soc.workBonus(A) > 1);
    w.moveTo(B, [100, 0, 0], 'far:X.esm');
    w.moveTo(C, [200, 0, 0], 'far:X.esm');
    yes('and being in the same list from two holds away does not',
        w.soc.workBonus(A) === 1);
    w.moveTo(B, [100, 0, 0], 'town:X.esm');
    yes('one of them coming back is enough', w.soc.workBonus(A) > 1);

    w.soc.leaveParty(102);
    w.soc.leaveParty(103);
    yes('a party of one is not a party', !w.soc.partyOf(101));

    // Somebody who drops out keeps their place for a while, and then the tick takes them out.
    const w2 = world();
    w2.person(0xff000001, 'Bjorn', 101, 'town:X.esm', [0, 0, 0]);
    w2.person(0xff000002, 'Sera', 102, 'town:X.esm', [100, 0, 0]);
    w2.soc.joinParty(101, 102);
    w2.gone(0xff000002);
    w2.soc.tick();
    yes('somebody who drops out keeps their place in the party', !!w2.soc.partyOf(102));
    w2.soc.leadParty(101, 102);
    w2.soc.tick();
    yes('while who leads is away, somebody who is on has the lead', w2.soc.partyOf(101).leader === 101);
    w2.clock.now += w2.soc.SOCIAL.partyAwayFor - 1;
    w2.soc.tick();
    w2.back(0xff000002);
    w2.soc.tick();
    yes('and it is theirs again when they come back in time', w2.soc.partyOf(102).leader === 102);
    w2.gone(0xff000002);
    w2.soc.tick();
    w2.clock.now += w2.soc.SOCIAL.partyAwayFor;
    w2.soc.tick();
    yes('somebody who does not come back leaves the party', !w2.soc.partyOf(102));
    w2.back(0xff000002);
    w2.soc.joinParty(101, 102);
    w2.gone(0xff000002);
    w2.soc.tick();
    w2.person(0xff000004, 'Another', 102, 'town:X.esm', [100, 0, 0]);
    w2.soc.tick();
    yes('somebody who comes back as another character has left it', !w2.soc.partyOf(102));

    const w3 = world();
    w3.person(0xff000001, 'Bjorn', 101, 'town:X.esm', [0, 0, 0]);
    w3.person(0xff000002, 'Sera', 102, 'town:X.esm', [100, 0, 0]);
    w3.person(0xff000003, 'Thora', 103, 'town:X.esm', [200, 0, 0]);
    w3.soc.joinParty(101, 102);
    w3.soc.joinParty(101, 103);
    yes('a member cannot disband', w3.soc.disbandParty(102) === 'Only the leader can do that.');
    yes('the leader can hand the lead across', w3.soc.leadParty(101, 102) === '');
    yes('and that person leads', w3.soc.partyOf(101).leader === 102);
    yes('the new leader can kick', w3.soc.kickParty(102, 103) === '');
    yes('and the kicked person is out', !w3.soc.partyOf(103) && w3.soc.partyOf(101).members.length === 2);
    yes('the leader can end it', w3.soc.disbandParty(102) === '');
    yes('and nobody is left in it', !w3.soc.partyOf(101) && !w3.soc.partyOf(102));
  }

  // ------------------------------------------------ text and name switches
  {
    const w = world();
    const A = w.person(0xff000001, 'Bjorn', 101, 'town:X.esm', [0, 0, 0]);
    w.person(0xff000002, 'Sera', 102, 'town:X.esm', [100, 0, 0]);
    yes('text mute turns on', w.soc.toggleText(A, 102, 'Sera') === true);
    yes('and it is kept on the character', !!w.soc.stateOf(A).textOff[102]);
    yes('pressing again turns text back on', w.soc.toggleText(A, 102, 'Sera') === false);
    yes('hiding a name turns on', w.soc.toggleName(A, 102, 'Sera') === true);
    yes('and it is kept', !!w.soc.stateOf(A).namesOff[102]);
    yes('hiding every name turns on', w.soc.toggleNamesAll(A) === true);
    yes('and again puts them back', w.soc.toggleNamesAll(A) === false);
    // A typed name finds only somebody whose name you know: a stranger's name,
    // or its first letters, is answered as for a name nobody has, or a few
    // letters at a time would spell it out (#11045). Their form id still works.
    const unknown = w.soc.resolveKnown(A, 'Se'), noName = w.soc.resolveKnown(A, 'Zed');
    yes('a stranger by a prefix of their name is answered as for nobody',
        unknown.pid === 0 && unknown.why === noName.why && noName.why === 'Nobody here by that name.');
    yes('and by their whole name too', w.soc.resolveKnown(A, 'Sera').pid === 0);
    yes('a stranger is still found by the form id the look prompt sends', w.soc.resolveKnown(A, 'ff000002').pid === 102);
    w.soc.befriend(A, 0xff000002);
    const known = w.soc.resolveKnown(A, 'Sera');
    yes('a known name resolves to the profile', known.pid === 102 && known.why === '');
    // A share looks up friends only: a stranger online is answered as nobody,
    // or a few letters at a time would spell out their name (#10967).
    w.person(0xff000003, 'Cassia Vane', 103, 'town:X.esm', [200, 0, 0]);
    const stranger = w.soc.resolveShare(A, 'Cas'), nobody = w.soc.resolveShare(A, 'Zed');
    yes('a share to a stranger by a prefix of their name is answered as for nobody',
        stranger.pid === 0 && stranger.why === nobody.why && nobody.why === 'Nobody on your friends list by that name.');
  }

  // -------------------------------------------------------------- journals
  {
    const w = world();
    const A = w.person(0xff000001, 'Bjorn', 101, 'town:X.esm', [0, 0, 0]);
    const B = w.person(0xff000002, 'Sera', 102, 'town:X.esm', [100, 0, 0]);

    const made = w.soc.newJournal(A, 'The Road North');
    yes('a journal can be started', !!made.journal && made.journal.title === 'The Road North');
    const jid = made.journal.id;
    // A second New straight after is a second journal (#2135): nothing is
    // taken as the first press arriving again, because nothing repeats one.
    const second = w.soc.newJournal(A, 'Recipes');
    yes('and more than one, which is what was asked for',
        !!second.journal && w.soc.stateOf(A).journals.length === 2);

    yes('a page can be written', w.soc.writePage(A, jid, '', 'Day one', 'It rained.') === '');
    const book = w.soc.findJournal(w.soc.stateOf(A), jid);
    yes('and it is in the journal', book.pages.length === 1 && book.pages[0].text === 'It rained.');
    const pid = book.pages[0].id;
    w.g.__thornswoodMapLocation=(cell,pos)=>({world:cell,pos,name:'Measured room'});
    yes('owner pins the server-measured current location',/pinned/.test(w.soc.pinJournal(A,jid,pid,false))&&w.soc.findJournal(w.soc.stateOf(A),jid).pages[0].pin.cell==='town:X.esm');
    yes('owner map view is derived only at read and never saved on the page',w.soc.journalView(A).journals[0].pages[0].pin.map.name==='Measured room'&&!w.soc.findJournal(w.soc.stateOf(A),jid).pages[0].pin.map);
    yes('a non-owner cannot replace the pin',/not one of your pages|journal is unavailable/.test(w.soc.pinJournal(B,jid,pid,false)));
    w.soc.writePage(A, jid, pid, 'Day one', 'It rained all week.');
    yes('writing the same page again edits it rather than adding one',
        w.soc.findJournal(w.soc.stateOf(A), jid).pages.length === 1);

    // Sharing is with a friend and nobody else.
    yes('you cannot share with somebody who is not a friend',
        w.soc.share(A, jid, '', 102) === 'You can only share with a friend.');
    // Friends both ways, as Accept makes them: each then knows the other's name.
    w.soc.befriend(A, B);
    yes('and you can with one', w.soc.share(A, jid, '', 102) === '');
    const mineB = w.soc.sharedWithMe(B);
    yes('it turns up on their side', mineB.length === 1 && mineB[0].from === 'Bjorn');
    yes('with the page in it', mineB[0].pages.length === 1);
    yes('and it is not a copy: they read what it says now',
        mineB[0].pages[0].text === 'It rained all week.' && mineB[0].pages[0].pin.cell==='town:X.esm');

    yes('read access includes the verified map frame',mineB[0].pages[0].pin.map.name==='Measured room');
    w.soc.share(A,jid,'',102,'write');
    var blind=w.soc.sharedWithMe(B)[0];
    yes('write only never exposes a page, only how many there are',blind.access==='write'&&blind.pages.length===0&&blind.others===1&&!/rained|Day one/.test(JSON.stringify(blind)));
    yes('write only cannot touch an entry of somebody else',/entries of your own/.test(w.soc.writePageExact(B,'shared_101_'+jid,pid,'Day one','A new entry'))&&w.soc.findJournal(w.soc.stateOf(A),jid).pages[0].text==='It rained all week.');
    yes('and adds an entry of their own',w.soc.writePageExact(B,'shared_101_'+jid,'','Sera was here','A new entry')===''&&w.soc.findJournal(w.soc.stateOf(A),jid).pages.length===2);
    var own=w.soc.sharedWithMe(B)[0].pages;
    yes('which they alone of the pages can read and correct',own.length===1&&own[0].text==='A new entry'&&w.soc.writePageExact(B,'shared_101_'+jid,own[0].id,'Sera was here','A corrected entry')===''&&w.soc.findJournal(w.soc.stateOf(A),jid).pages[1].text==='A corrected entry');
    w.soc.share(A,jid,'',102,'edit');
    yes('read and write edits the authoritative page',w.soc.writePageExact(B,'shared_101_'+jid,pid,'Day two','Edited')===''&&w.soc.findJournal(w.soc.stateOf(A),jid).pages[0].text==='Edited');
    w.soc.share(A,jid,'',102,'read');
    yes('read-only shared edit is refused server side',/no permission/.test(w.soc.writePageExact(B,'shared_101_'+jid,pid,'Day three','No')));
    const C=w.person(0xff000003,'C',103,'town:X.esm',[200,0,0]);
    w.soc.addFriend(B,C);
    w.soc.share(A,jid,'',102,'share');
    yes('delegate can grant a friend a read share',w.soc.delegateJournalShare(B,101,jid,pid,103,'read')===''&&w.soc.sharedWithMe(C).length===1);
    yes('and that friend, a stranger to the owner, sees the owner as a stranger (#10967)',!w.soc.knowsName(C,A)&&w.soc.sharedWithMe(C)[0].from===w.soc.nameSeenBy(C,A)&&!/C|Bjorn/.test(w.soc.sharedWithMe(C)[0].from));
    w.soc.share(A,jid,'',102,'read');
    yes('read access cannot re-share',/cannot share/.test(w.soc.delegateJournalShare(B,101,jid,pid,103,'edit')));

    let officeMembers=[101,103];
    w.g.__thornswoodBooks={journalOffices:pid=>officeMembers.includes(pid)?[{id:'guild1',name:'Guild'}]:[]};
    let officeBook=w.soc.newJournal(A,'Office notes').journal;
    w.soc.writePage(A,officeBook.id,'','Office','Group secret');
    yes('share with a live office membership',w.soc.share(A,officeBook.id,'','office:guild1','read')==='');
    yes('office member receives the share',w.soc.sharedWithMe(C).some(b=>b.id===officeBook.id));
    yes('and an office member who is not the owner\'s friend sees the owner as a stranger (#10967)',w.soc.sharedWithMe(C).find(b=>b.id===officeBook.id).from!=='Bjorn');
    officeMembers=[101,102];
    yes('office role removal and addition changes access without editing the journal',!w.soc.sharedWithMe(C).some(b=>b.id===officeBook.id)&&w.soc.sharedWithMe(B).some(b=>b.id===officeBook.id));

    // One page rather than the whole book.
    const w2 = world();
    const X = w2.person(0xff000001, 'Bjorn', 101, 'town:X.esm', [0, 0, 0]);
    const Y = w2.person(0xff000002, 'Sera', 102, 'town:X.esm', [100, 0, 0]);
    const j2 = w2.soc.newJournal(X, 'Two pages').journal;
    w2.soc.writePage(X, j2.id, '', 'Open', 'anybody may read this');
    w2.soc.writePage(X, j2.id, '', 'Shut', 'nobody may');
    w2.soc.addFriend(X, Y);
    const open = w2.soc.findJournal(w2.soc.stateOf(X), j2.id).pages[0];
    w2.soc.share(X, j2.id, open.id, 102);
    const got = w2.soc.sharedWithMe(Y);
    yes('one page can be shared without the rest',
        got.length === 1 && got[0].pages.length === 1 && got[0].pages[0].title === 'Open');

    yes('and a journal can be thrown away', w2.soc.dropJournal(X, j2.id) === '' &&
        w2.soc.stateOf(X).journals.length === 0);

    // A friend who has logged off is still on the list, and a share is for them.
    const w3 = world();
    const P = w3.person(0xff000001, 'Bjorn', 101, 'town:X.esm', [0, 0, 0]);
    const Q = w3.person(0xff000002, 'Sera', 102, 'town:X.esm', [100, 0, 0]);
    w3.soc.addFriend(P, Q);
    w3.gone(Q);
    const who = w3.soc.resolveShare(P, 'Sera');
    yes('a share finds a friend who is not online, by the stored name',
        who.pid === 102 && who.why === '');
    yes('and by the profile id the panel sends',
        w3.soc.resolveShare(P, '102').pid === 102);
    const notes = w3.soc.newJournal(P, 'Notes');
    yes('the page can be marked shared with them',
        !!notes.journal && w3.soc.share(P, notes.journal.id, '', who.pid) === '');
    w3.gone(P);
    yes('it still only appears while the person who wrote it is here',
        w3.soc.sharedWithMe(Q).length === 0);

    /*
      REMOVING A FRIEND ENDS EVERY SHARE WITH THEM (#4519). A share is a flag
      on your journal or page, and removing a friend used to take them off
      the list and leave every flag, so they kept reading the journal, pages
      written after the removal too. The flags go in the same write.
    */
    const w4 = world();
    const M = w4.person(0xff000001, 'Bjorn', 101, 'town:X.esm', [0, 0, 0]);
    const N = w4.person(0xff000002, 'Sera', 102, 'town:X.esm', [100, 0, 0]);
    const O = w4.person(0xff000003, 'Thora', 103, 'town:X.esm', [200, 0, 0]);
    w4.soc.addFriend(M, N);
    w4.soc.addFriend(M, O);
    const whole = w4.soc.newJournal(M, 'Shared whole').journal;
    w4.soc.writePage(M, whole.id, '', 'Before', 'written while friends');
    const some = w4.soc.newJournal(M, 'One page shared').journal;
    w4.soc.writePage(M, some.id, '', 'Open', 'this page only');
    const somePage = w4.soc.findJournal(w4.soc.stateOf(M), some.id).pages[0];
    w4.soc.share(M, whole.id, '', 102);
    w4.soc.share(M, some.id, somePage.id, 102);
    w4.soc.share(M, whole.id, '', 103);
    yes('U0 before: a journal and a page are shared with the friend',
        w4.soc.sharedWithMe(N).length === 2);
    w4.soc.dropFriend(M, 102);
    w4.soc.writePage(M, whole.id, '', 'After', 'written once they were gone');
    yes('U1 once removed, the former friend reads none of it, a page written after included',
        w4.soc.sharedWithMe(N).length === 0);
    const kept = w4.soc.stateOf(M);
    const wholeNow = w4.soc.findJournal(kept, whole.id), someNow = w4.soc.findJournal(kept, some.id);
    yes('U2 and the flags are gone from the journal and the page',
        !wholeNow.shared[102] && !(someNow.pages[0].shared || {})[102]);
    yes('U3 a share with another friend stays',
        !!wholeNow.shared[103] && w4.soc.sharedWithMe(O).length === 1 &&
        w4.soc.sharedWithMe(O)[0].pages.length === 2);
    w4.soc.addFriend(M, N);
    yes('U4 a friend added again starts with nothing shared',
        w4.soc.sharedWithMe(N).length === 0);

    // Two journals made in the same millisecond that draw the same number
    // are still two journals. The world's clock stands still, so every
    // journal here is made in one millisecond; the draw is held to one value.
    const w5 = world();
    const R = w5.person(0xff000001, 'Bjorn', 101, 'town:X.esm', [0, 0, 0]);
    const draw = Math.random;
    let jA, jB, jC;
    try {
      Math.random = function () { return 0.5; };
      jA = w5.soc.newJournal(R, 'First').journal;
      jB = w5.soc.newJournal(R, 'Second').journal;
      jC = w5.soc.newJournal(R, 'Third').journal;
    } finally { Math.random = draw; }
    yes('J1 journals made in the same millisecond with the same draw have ids of their own',
        jA.id !== jB.id && jB.id !== jC.id && jA.id !== jC.id);
    w5.soc.writePage(R, jB.id, '', 'Only here', 'in the second');
    const mine = w5.soc.stateOf(R);
    yes('J2 and a page written to the second goes to the second, not the first',
        w5.soc.findJournal(mine, jA.id).pages.length === 0 &&
        w5.soc.findJournal(mine, jB.id).pages.length === 1);
    yes('J3 and dropping the third leaves the other two',
        w5.soc.dropJournal(R, jC.id) === '' && w5.soc.stateOf(R).journals.length === 2 &&
        !w5.soc.findJournal(w5.soc.stateOf(R), jC.id));
  }

  // ---------------------------------------------------------------- trading
  {
    const w = world();
    const A = w.person(0xff000001, 'Bjorn', 101, 'town:X.esm', [0, 0, 0]);
    const B = w.person(0xff000002, 'Sera', 102, 'town:X.esm', [100, 0, 0]);
    w.give(A, 0x900, 3, 'Iron Sword');
    w.give(A, GOLD, 100, 'Gold');
    w.give(B, 0x901, 5, 'Leek');

    yes('a trade can be started', w.trade.begin(A, B) === '');
    yes('and both of them are in it', !!w.trade.tradeOf(A) && w.trade.tradeOf(B) === w.trade.tradeOf(A));
    yes('you cannot start a second one', w.trade.begin(A, B) !== '');

    yes('you can only offer what you are carrying',
        w.trade.add(A, 'Leek', 1) === 'You are not carrying that.');
    yes('and what you are', w.trade.add(A, 'Iron Sword', 2) === '');

    // A localized FULL is a string index. The trade list must not print it.
    const named = world();
    const holder = named.person(0xff000001, 'Bjorn', 101, 'town:X.esm', [0, 0, 0]);
    named.give(holder, 0x12AB, 1, 'ignored');
    named.mp.lookupEspmRecordById = function (baseId) {
      if (Number(baseId) !== 0x12AB) { return null; }
      return { record: {
        type: 'WEAP',
        editorId: 'SteelSword',
        fields: [{ type: 'FULL', data: [4, 0, 18, 0] }]
      } };
    };
    const held = named.trade.carrying(holder);
    yes('a localized name is the editor id, spaced, and not a row of numbers',
        held.length === 1 && held[0].n === 'Steel Sword' && !/\d/.test(held[0].n));
    yes('and the record type is a category', held.length === 1 && held[0].k === 'Weapons');
    const t = w.trade.tradeOf(A);
    yes('it lands on your side and not theirs', t.offerA.length === 1 && t.offerB.length === 0);
    yes('and not more than you have', (w.trade.add(A, 'Iron Sword', 99), t.offerA[0].c === 3));

    yes('gold you do not have is refused', w.trade.gold(A, 500) !== '');
    yes('gold you do have is not', w.trade.gold(A, 40) === '');

    w.trade.add(B, 'Leek', 5);

    /*
      THE ONE RULE THAT MAKES A TRADE SAFE. What you agreed to is what you
      get: changing either pile takes both agreements back.
    */
    w.trade.confirm(A, observedOfferVersion(w.trade, A));
    yes('one side agreeing does not swap anything', w.count(B, 0x900) === 0);
    /*
      A REAL change, not a no-op. The first version of this added a fourth
      sword to a pile that already held all three, which answers "that is all
      of them already" and correctly changes nothing: it was testing that a
      refusal unconfirms, which would be the wrong behaviour to want.
    */
    w.trade.remove(A, 'Iron Sword');
    yes('and changing the pile takes the agreement back', t.okA === false);
    w.trade.add(A, 'Iron Sword', 3);

    w.trade.confirm(A, observedOfferVersion(w.trade, A));
    w.trade.confirm(B, observedOfferVersion(w.trade, B));
    yes('both agreeing swaps it', w.count(B, 0x900) === 3 && w.count(A, 0x901) === 5);
    yes('and the gold with it', w.count(B, GOLD) === 40 && w.count(A, GOLD) === 60);
    yes('and the trade is over', !w.trade.tradeOf(A) && !w.trade.tradeOf(B));

    // Something offered and then lost is refused whole rather than half done.
    const w2 = world();
    const X = w2.person(0xff000001, 'Bjorn', 101, 'town:X.esm', [0, 0, 0]);
    const Y = w2.person(0xff000002, 'Sera', 102, 'town:X.esm', [100, 0, 0]);
    w2.give(X, 0x900, 1, 'Iron Sword');
    w2.give(Y, 0x901, 1, 'Leek');
    w2.trade.begin(X, Y);
    w2.trade.add(X, 'Iron Sword', 1);
    w2.trade.add(Y, 'Leek', 1);
    w2.trade.confirm(X, observedOfferVersion(w2.trade, X));
    w2.store[X].inventory = [];            // they dropped it
    const refused = w2.trade.confirm(Y, observedOfferVersion(w2.trade, Y));
    yes('a thing that is gone by the time both agree refuses the whole trade',
        /does not have/.test(refused) && w2.count(Y, 0x901) === 1);
    yes('and nothing moved', w2.count(X, 0x901) === 0);

    // Walking away ends it, and so does walking off.
    const w3 = world();
    const P = w3.person(0xff000001, 'Bjorn', 101, 'town:X.esm', [0, 0, 0]);
    const Q = w3.person(0xff000002, 'Sera', 102, 'town:X.esm', [100, 0, 0]);
    w3.trade.begin(P, Q);
    w3.moveTo(Q, [90000, 0, 0]);
    w3.trade.tick();
    yes('a trade ends when the two of you walk apart', !w3.trade.tradeOf(P));
  }

  // -------------------------------------------- the party bonus is paid once
  {
    /*
      A BONUS PAID IN WHOLE PIECES. Work is counted in pieces: one seam, one
      log. There is no such thing as 1.15 of a log, and rolling a die would
      make the same swing worth different amounts with nothing on screen
      saying why. So it is banked and paid as one extra piece, which at
      fifteen percent is every seventh.
    */
    yes('the bonus is banked rather than rolled for',
        /PARTY_BANK\[actorId\] >= 1/.test(src) && !/Math\.random\(\) < over/.test(src));
    yes('and it is paid through the one place all work passes',
        /function creditWork\(actorId, key(, n)?\)/.test(src) &&
        src.slice(src.indexOf('function creditWork(actorId, key'),
                  src.indexOf('function creditWork(actorId, key') + 3000)
           .indexOf('workBonus') !== -1);
  }
}

// The view can arrive before the asynchronous browser overlays mount (#1275).
// Run the property's real updateOwner script and the real command branch.
if (social && trade) {
  const a = src.indexOf("    if (word === '/friend' || word === '/party' || word === '/mute' ||");
  const b = src.indexOf("    if (word === '/rest') {", a);
  const commands = src.slice(a, b);
  function command(w, actor, text) {
    const parts = text.split(/\s+/);
    return new Function('globalThis', 'actorId', 'profileId', 'parts', 'word',
      'toProfile', 'say', 'notify', 'journalCommand', commands)(
      w.g, actor, w.soc.profileOf(actor), parts, parts[0],
      function (pid, line) { w.said.push({ to: w.soc.actorForProfile(pid), line: line }); },
      function (to, line) { w.said.push({ to: to, line: line }); }, function () {}, function () {});
  }
  // #11170: drive the real commands with the social property setter refused.
  {
    const cases = [
      ['/mute 702', s => !!s.muted[702]],
      ['/mute text 702', s => !!s.textOff[702]],
      ['/hidename 702', s => !!s.namesOff[702]],
      ['/hidename all', s => s.namesAll],
      ['/mute strangers on', s => s.strangersOff],
      ['/captions share off', s => !s.captionShare],
      ['/captions see off', s => !s.captionSee],
      ['/friend remove 702', s => !s.friends[702]],
      ['/friend remove Second', s => !s.friends[702]],
      ['/friend ff000004', s => !s.friends[702]]
    ];
    for (const [line, changed] of cases) {
      const w = world(), A = w.person(0xff000003, 'First', 701), B = w.person(0xff000004, 'Second', 702);
      const key = 'thornswoodSocial';
      w.soc.befriend(A, B);
      const get = w.mp.get, set = w.mp.set;
      w.mp.get = function (actor, prop) {
        const value = get.call(this, actor, prop);
        return prop === key && value ? JSON.parse(JSON.stringify(value)) : value;
      };
      const before = JSON.stringify(w.mp.get(A, key));
      let attempts = 0;
      w.mp.set = function (actor, prop, value) {
        if (actor === A && prop === key) { attempts++; throw new Error('save refused'); }
        return set.call(this, actor, prop, value);
      };
      command(w, A, line);
      yes(line + ': one refused save is reported and the record stays the same', attempts === 1 &&
        w.lines(A).some(s => /could not be saved/.test(s)) && JSON.stringify(w.mp.get(A, key)) === before);
      w.mp.set = set;
      const said = w.lines(A).length;
      command(w, A, line);
      yes(line + ': the normal change is saved without a refusal', changed(w.mp.get(A, key)) &&
        !w.lines(A).slice(said).some(s => /could not be saved/.test(s)));
    }
  }
  function deliver(w, property, actor, page, state) {
    const ctx = { value: w.store[actor][property], state: state, sp: {
      browser: { executeJavaScript(code) { new Function('window', code)(page); } }
    } };
    new Function('ctx', w.properties[property].updateOwner)(ctx);
  }
  {
    const w = world();
    const A = w.person(0xff000003, 'First', 701);
    const page = {}, state = {};
    w.soc.push(A);
    deliver(w, 'thornswoodSocialView', A, page, state);
    yes('D1: a view arriving before the panels mount is retained in the browser',
      !!page.thornswoodSocialView && page.thornswoodSocialView.me === 701);
    const before = w.store[A].thornswoodSocialView.at;
    command(w, A, '/party refresh');
    yes('D1: opening a panel forces a fresh owner view, even in the same millisecond',
      w.store[A].thornswoodSocialView.at > before);
    let received = null;
    page.thornswoodParty = { setData(v) { received = v; } };
    deliver(w, 'thornswoodSocialView', A, page, state);
    yes('D1: the ready party panel receives the refreshed connected character state',
      !!received && received.me === 701 && Array.isArray(received.friends));
  }
  {
    const w = world();
    const A = w.person(0xff000003, 'First', 701), B = w.person(0xff000004, 'Second', 702);
    command(w, A, '/friend ff000004');
    yes('D2: the friend command reaches the target and acknowledges the sender',
      !!w.soc.standingOffer(702) && w.lines(A).some(s => /Asked a stranger/.test(s)));
    command(w, B, '/yes');
    yes('D2: accepting the request updates both friends lists',
      w.soc.isFriend(A, 702) && w.soc.isFriend(B, 701));
    command(w, A, '/trade ff000004');
    yes('D2: the trade command reaches the target and acknowledges the sender',
      w.soc.standingOffer(702).kind === 'trade' && w.lines(A).some(s => /Asked Second/.test(s)));
    command(w, B, '/yes');
    const page = {}, state = {};
    deliver(w, 'thornswoodTrade', A, page, state);
    yes('D2: an accepted trade arriving before its panel mounts is retained',
      !!page.thornswoodTradeView && page.thornswoodTradeView.open === true);
    command(w, A, '/trade missing');
    yes('D2: invalid trade actions give a refusal rather than vanishing, and teach no typed verb (#1628)',
      w.lines(A).some(s => /already in a trade/.test(s)) && !w.lines(A).some(s => /trade: add/.test(s)));
  }

  {
    const w = world();
    const A = w.person(0xff000003, 'First', 701), B = w.person(0xff000004, 'Second', 702);
    const C = w.person(0xff000005, 'Third', 703);
    command(w, A, '/friend ff000004');
    const friend = w.soc.view(B).offer;
    command(w, C, '/trade ff000004');
    const trade = w.soc.view(B).offer;
    yes('request view carries stable expiry and the server duration',
        friend.expiresAt > w.clock.now && friend.durationMs === w.soc.SOCIAL.offerFor);
    const waiting = w.soc.view(B).offers || [];
    yes('concurrent friend and trade offers have distinct recipient-owned IDs',
        friend.id && trade.id && friend.id !== trade.id && waiting.length === 2 && waiting[1].id === friend.id &&
        (w.soc.view(A).offers || []).length === 0);
    command(w, A, '/request-answer-v1 yes ' + friend.id);
    command(w, B, '/request-answer-v1 yes ' + friend.id + ' extra');
    yes('wrong recipient and malformed answer cannot consume either request',
        (w.soc.view(B).offers || []).length === 2 && !w.soc.isFriend(B, 701));
    command(w, B, '/request-answer-v1 yes ' + friend.id);
    command(w, B, '/request-answer-v1 yes ' + friend.id);
    yes('an exact old offer answers once, without consuming a newer trade',
        w.soc.isFriend(B, 701) && w.soc.view(B).offer && w.soc.view(B).offer.id === trade.id && !w.trade.tradeOf(B));
    command(w, B, '/no');
    yes('legacy refusal still answers the newest standing offer', !w.soc.view(B).offer && !w.trade.tradeOf(B));
  }
  {
    const w = world();
    const A = w.person(0xff000003, 'First', 701), B = w.person(0xff000004, 'Second', 702);
    const C = w.person(0xff000005, 'Third', 703);
    w.soc.offer('book', A, B, 'one');
    const firstBook = w.soc.view(B).offer;
    w.soc.offer('book', C, B, 'two');
    const secondBook = w.soc.view(B).offer;
    yes('a new book invite replaces only the prior book invite',
        (w.soc.view(B).offers || []).length === 1 && firstBook.id !== secondBook.id && secondBook.about === 'two');
    w.clock.now += w.soc.SOCIAL.offerFor - 1000;
    w.soc.offer('party', A, B);
    w.clock.now += 2000;
    command(w, B, '/request-answer-v1 yes ' + secondBook.id);
    yes('an expired request leaves a newer party invitation intact',
        w.soc.view(B).offer && w.soc.view(B).offer.kind === 'party' && (w.soc.view(B).offers || []).length === 1);
  }

  // A whole browser reload also loses the cache while owner state survives.
  {
    const w=world(), A=w.person(0xff000003,'First',701), B=w.person(0xff000004,'Second',702);
    w.trade.begin(A,B);
    const state={}, oldPage={};
    deliver(w,'thornswoodTrade',A,oldPage,state);
    const before=w.store[A].thornswoodTrade.at, otherBefore=w.store[B].thornswoodTrade.at;
    let received=null;
    const newPage={thornswoodTrade:{setData(v){received=v;}}};
    command(w,A,'/trade refresh');
    deliver(w,'thornswoodTrade',A,newPage,state);
    yes('D6: a fresh browser receives the current trade after ready even in the same millisecond', !!received&&received.open===true&&received.them==='Stranger'&&received.at>before);
    yes('D6: refreshing a trade changes only the requesting owner view', w.store[B].thornswoodTrade.at===otherBefore);
    command(w,A,'/trade cancel');
    command(w,A,'/trade refresh');
    deliver(w,'thornswoodTrade',A,newPage,state);
    yes('D6: refresh with no session closes a cached trade rather than creating an offer', !!received&&received.open===false&&!w.soc.standingOffer(702));
  }
  // The relay proof and connected profile decide whose actor runs.
  {
    const w=world(), A=w.person(0xff000003,'First',701), B=w.person(0xff000004,'Second',702);
    w.g.__thornswoodJoinPass={requiring(){return true;}};
    const da=src.indexOf('  if (!globalThis.__thornswoodLastActor)'), db=src.indexOf('  /** key -> where /tp sends staff',da);
    const words=/^const WORDS = (\[[\s\S]*?\]);$/m.exec(src);
    const api=new Function('globalThis','g','mp','WORDS','handle','toProfile','log','Date',lift('  function commandParts(', '  function savedTextPayload(')+src.slice(da,db)+'; return {dispatch,actorOf};')(
      w.g,w.g,w.mp,new Function('return '+words[1])(),
      cmd=>command(w,api.actorOf(Number(cmd.profileId)),cmd.text),
      (pid,line)=>w.said.push({to:w.soc.actorForProfile(pid),line}),()=>{}, {now(){return w.clock.now;}});
    api.dispatch({profileId:701,actorId:B,name:'Second',text:'/friend ff000004',proven:false});
    yes('D4: an unproven social request produces neither an offer nor a reply under a claimed profile', !w.soc.standingOffer(702)&&w.said.length===0);
    api.dispatch({profileId:701,actorId:B,name:'Second',text:'/friend ff000004',proven:true});
    yes('D4: a proven request uses the connected profile rather than a supplied actor or name', w.soc.standingOffer(702).from===701&&w.lines(A).some(x=>/Asked a stranger/.test(x)));
    api.dispatch({profileId:702,text:'/yes',proven:true});
    yes('D4: acceptance through dispatch updates the two authenticated characters', w.soc.isFriend(A,702)&&w.soc.isFriend(B,701));
    api.dispatch({profileId:701,text:'/party refresh',proven:true});
    yes('D4: party refresh returns the connected profile own state', w.store[A].thornswoodSocialView.me===701&&w.store[B].thornswoodSocialView.me===702);
    w.trade.begin(A, B);
    const atA = w.store[A].thornswoodTrade.at, atB = w.store[B].thornswoodTrade.at;
    api.dispatch({ profileId: 701, actorId: B, text: '/trade refresh', proven: false });
    yes('D4: an unproven trade refresh cannot publish private owner state',
      w.store[A].thornswoodTrade.at === atA && w.store[B].thornswoodTrade.at === atB);
    api.dispatch({ profileId: 701, actorId: B, text: '/trade refresh', proven: true });
    yes('D4: authenticated trade refresh publishes only the connected character view',
      w.store[A].thornswoodTrade.at > atA && w.store[A].thornswoodTrade.them === 'Second' && w.store[B].thornswoodTrade.at === atB);

  }
}

// The crosshair's dynamic ID belongs to the client, not the server (#1275).
{
  const w = world(), A = w.person(0xff000003, 'First', 701), B = w.person(0xff000004, 'Second', 702);
  w.soc.nearTick();
  const client = {}, state = {};
  const ctx = { value: w.store[A].thornswoodNear, state,
    getFormIdInServerFormat(id) { return id === 0xff001234 ? B : 0; } };
  new Function('ctx', 'globalThis', w.properties.thornswoodNear.updateOwner)(ctx, client);
  const start = FRONT.indexOf("  sp.on('update', guard('crosshair', () => {");
  const end = FRONT.indexOf('\n  }));', start);
  let update, target = '', prompt = null;
  const sp = { on(event, fn) { update = fn; }, Game: { getCurrentCrosshairRef() { return { getFormID() { return 0xff001234; } }; } } };
  const run = new Function('sp', 'guard', 'globalThis', 'nearList', 'drawPrompt', 'say',
    // Nothing open: no panel claim and no menu (#1739 hides the prompt under
    // them; test-1739-look-covered.js has those cases).
    'let nearAt=0, lookingAt="", lookingCamera=-1, lookingSig="", lookCover="", lookingRob=false; const NEAR_EVERY=1; ' +
    // Rob (#8599) asks the game whether you sneak within reach: not here.
    'function robReach() { return false; } ' +
    // The game's own prompt, written down per new look (#2473), is
    // game\tests\test-2473-look-prompt.js's.
    'function anyClaim() { return false; } function lookCoveredBy() { return ""; } ' +
    'function gamePromptSaid() { return ""; } ' + FRONT.slice(start,end+8) + '; return function(fn){ fn(); return lookingAt; };');
  const next = run(sp, (label, fn) => fn, client, () => client.thornswoodNear, row => { prompt=row; }, () => {});
  target = next(update);
  yes('D3: a differently mapped client actor arms the prompt with its server ID', target === 'ff000004' && !!prompt && prompt.n === 'Stranger');
  const va=FRONT.indexOf('  function lookVerb(cmd) {'), vb=FRONT.indexOf('\n  }',va);
  const scripts=[], lines=[], notices=[];
  const page={ thornswoodNet: { say(line, how) { lines.push({line,quiet:!!(how&&how.quiet)}); return true; } },
    skyrimPlatform: { sendMessage(target, text) { notices.push(text); } } };
  const T={ready:true,js(code){ scripts.push(code); new Function('window',code)(page); return true; }};
  const verb = new Function('T','lookingAt','tellServer','say','note',FRONT.slice(va,vb+4)+'; return lookVerb;')(
    T,'ff000004',line=>lines.push({line,quiet:true}),()=>{},text=>notices.push(text));
  verb('friend'); verb('trade');
  yes('D3: friend and trade key actions send the server target through chat', lines.length===2 && lines[0].line==='/friend ff000004' && lines[1].line==='/trade ff000004');
  yes('D3: deliberate actions use the chat connection feedback rather than silent telemetry', lines.every(x=>x.quiet!==true));
  // Run chat's real offline queue path, not a stand-in acknowledgement.
  const chat = fs.readFileSync(path.join(REPO_DIR, 'game', 'ui', 'thornswood-chat.js'), 'utf8');
  // send is what say and typed share since #2732; the methods are lifted with it.
  const fa = chat.indexOf('  function send(text, press, notice, since) {'), fb = chat.indexOf('  window.thornswoodNet = {', fa);
  const sa = chat.indexOf('    say: function (text, how)'), sb = chat.indexOf('    state: function', sa);
  const offline = new Function('note', 'window',
    'var ws=null, joined=false, queue=[], enqueued=0; const ROLL=/^\\/roll /, C_WARN="warn", showWaiting=function(){}; ' + chat.slice(fa,fb) +
    'return {net:{' + chat.slice(sa,sb) + '},queue, count:()=>enqueued};')(text=>notices.push(text), {});
  page.thornswoodNet = offline.net;
  verb('friend');
  yes('D3: an offline deliberate action is queued once, marked as a press, and visibly acknowledged',
    offline.queue.length===1 && offline.count()===1 && offline.queue[0].text==='/friend ff000004' && offline.queue[0].press===true &&
    notices.length===1 && /queued/.test(notices[0]));
  notices.length=0;
  delete page.thornswoodNet; verb('friend');
  yes('D3: an unavailable command transport reports that the action could not be sent', notices.length===1);
}

// Mount/open events keep focus claims and use the normal command route.
{
  // From the unavailable notice to the end of the ready block, by what they
  // say. It used to end at the first comment after the start, and #2142 put
  // the board:spots comment above the ready block, so the lifted handler
  // lost every *:ready line and D5 failed on main (#2159).
  const FR=FRONT.split(String.fromCharCode(13)).join('');
  const start=FR.indexOf("    if (what === 'social:unavailable')");
  const ready=FR.indexOf("    if (what === 'party:ready' || what === 'journal:ready' || what === 'trade:ready'", start);
  const end=FR.indexOf("\n    }\n", ready) + 7;
  yes('D5: the lifted handler holds the unavailable notice, the opened events and the ready block',
    start>=0 && ready>start && end>ready && /party:opened/.test(FR.slice(start,ready)) && /requestKeysToPage/.test(FR.slice(ready,end)));
  const lines=[],focus=[],notes=[],pageJs=[];
  // The party overlay is told which keys answer a request when it is ready (#3126).
  let told=0;
  const event=new Function('what','T','tellServer','log','note','requestKeysToPage',FR.slice(start,end));
  for(const what of ['party:ready','journal:ready','party:opened','journal:opened']) {
    event(what,{claimFocus(name,value){focus.push([name,value]);},js(code){pageJs.push(code);}},line=>lines.push(line),()=>{},text=>notes.push(text),()=>{told++;});
  }
  yes('D5: a ready party overlay is told the keys that answer a request, and no other panel is', told===1&&pageJs.length===0);
  yes('D5: mounting and opening social panels request an owner refresh', lines.length===4&&lines.every(x=>x==='/party refresh'));
  event('trade:ready',{},line=>lines.push(line),()=>{},()=>{});
  yes('D5: a ready trade panel requests its own current session',lines[4]==='/trade refresh');
  yes('D5: open events still claim the correct keyboard focus', JSON.stringify(focus)==='[["party",true],["journal",true]]');
  event('social:unavailable',{},()=>{},()=>{},text=>notes.push(text));
  yes('D5: missing transport gets a native visible retry instruction',notes.length===1&&/Try again/.test(notes[0]));
}
// #11171: the view tells a refused creation apart from a refused edit.
{
  const w = world(), id = w.person(0xff011171, 'Brenna', 701);
  const book = w.soc.newJournal(id, 'Notes').journal;
  const set = w.mp.set;
  w.mp.set = function (actor, prop, value) {
    if (actor === id && prop === 'thornswoodSocial') throw new Error('save refused');
    return set.call(this, actor, prop, value);
  };
  const failed = w.soc.writePageExact(id, book.id, '', 'New page', '');
  const first = w.soc.journalView(id).journalSave;
  yes('a refused new page gives its journal and a numbered creation result without adding a page',
    /could not be saved/.test(failed) && first.status === 'refused' && first.newPage === true &&
    first.journalId === book.id && first.seq > 0 && w.soc.findJournal(w.soc.stateOf(id), book.id).pages.length === 0);
  w.mp.set = set;
  const saved = w.soc.writePageExact(id, book.id, '', 'New page', '');
  const next = w.soc.journalView(id).journalSave;
  yes('a later successful new page has a newer result and its page is present',
    saved === '' && next.status === 'saved' && next.seq > first.seq &&
    w.soc.findJournal(w.soc.stateOf(id), book.id).pages.some(p => p.id === next.pageId));
}
// #11169: an engine read that throws is not a first visit.
{
  const w = world(), id = w.person(0xff011169, 'Brenna', 1000);
  const key = 'thornswoodSocial';
  yes('a missing social record is initialized', !w.store[id][key] &&
    !!w.soc.stateOf(id) && !!w.store[id][key]);
  const record = w.soc.stateOf(id);
  record.journals.push({ id: 'j1', title: 'Field notes', pages: [], shared: {} });
  record.friends[1001] = { name: 'Corvin' };
  record.muted[1002] = { name: 'Asta' };
  w.soc.write(id, record);
  const before = JSON.stringify(w.store[id][key]);
  const get = w.mp.get, set = w.mp.set;
  let reads = 0, writes = 0, refused = false;
  w.mp.get = function (actor, prop) {
    if (actor === id && prop === key && ++reads === 1) throw new Error('injected read failure');
    return get.call(this, actor, prop);
  };
  w.mp.set = function (actor, prop, value) {
    if (actor === id && prop === key) writes++;
    return set.call(this, actor, prop, value);
  };
  try { w.soc.stateOf(id); }
  catch (e) { refused = /social record could not be read/i.test(e.message); }
  yes('a failed social read stops without retrying or writing', refused && reads === 1 && writes === 0);
  yes('a failed social read leaves the whole saved record unchanged', JSON.stringify(w.store[id][key]) === before);
  const after = w.soc.stateOf(id);
  yes('the next read still finds the journal, friend and mute',
    after.journals.some(j => j.title === 'Field notes') &&
    after.friends[1001]?.name === 'Corvin' && after.muted[1002]?.name === 'Asta');
}
console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
