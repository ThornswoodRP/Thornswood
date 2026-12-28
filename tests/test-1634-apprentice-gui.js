// test-1634-apprentice-gui.js
//
// #1634: masters and apprentices are taken on and ended from the look prompt
// and K, not by typing /apprentice. Patrick, 4 Oct: no chat commands for
// anything people do. Patrick's answers on #1388: either one can end it, the
// apprentice as well as the Master, and a taught school or Bladebinder keeps
// the spells already learned when it ends.
//
//   A  the near list puts a Master's "Take on as apprentice" on the look
//      prompt for exactly the people they could take on, with the halves
//   B  the K panel's view: who you took on, who took you on, the sister half
//      waiting, the outside trades used
//   C  the lines the buttons send: Take on by form id, the Master's End by
//      form id and half, the apprentice's own End (leave), and that no line
//      of the server's tells anybody to type /apprentice
//   D  the Esc menu's page itself, in a stand-in document: Take on, End
//      asking twice, the apprentice's End, and the answer
//   E  the look prompt in the front plugin: the row, and K opening the page
//   F  the words: out of the list named to everybody and /help, out of the
//      pages, and the pages say how studying is reached with no /study
//
// The traps from the issue: game/tests/test-1388-apprentice.js slices the same
// functions, and the server keeps answering the line the buttons send.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('./stand-in-engine');
const REPO = path.join(__dirname, '..');
const SRC = process.env.GM || path.join(REPO, 'game', 'gamemode.js');
const CR = String.fromCharCode(13);
const src = require('./gamemode-tables.js').joined(fs.readFileSync(SRC, 'utf8')).split(CR).join('');
const helpTopic = require('./fixtures/help-topics.js');
function read(...bits) { return fs.readFileSync(path.join(REPO, ...bits), 'utf8').split(CR).join(''); }
const front = read('game', 'plugins', 'thornswood-front.js');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
function between(text, a, b) {
  const i = text.indexOf(a);
  const j = i < 0 ? -1 : text.indexOf(b, i);
  return (i >= 0 && j >= 0) ? text.slice(i, j) : null;
}

const RULES = between(src, '// ==== thornswood progression ====', '// ==== end thornswood progression ====');
const CHARACTER = between(src, '// ==== thornswood character ====', '// ==== end thornswood character ====');
const SOCIAL = between(src, '// ==== thornswood social:', '// ==== end thornswood social ====');
const SOCIAL_CMDS = between(src, "    if (word === '/friend' || word === '/party' || word === '/mute' ||",
                            "    if (word === '/rest') {");
yes('the rules, the character store, the social block and the /yes branch are in the gamemode',
    !!(RULES && CHARACTER && SOCIAL && SOCIAL_CMDS));
if (!(RULES && CHARACTER && SOCIAL && SOCIAL_CMDS)) { done(); return; }

/* One server over a store, the way test-1388-apprentice.js builds it. */
function server(store, online, gone) {
  const said = [];
  const mp = standInEngine({
    makeProperty: function () { },
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') { return online.slice(); }
      if (gone.indexOf(id) !== -1) { throw new Error('no form ' + id); }
      const p = store[id] || {};
      return Object.prototype.hasOwnProperty.call(p, key) ? JSON.parse(p[key]) : undefined;
    },
    set: function (id, key, value) {
      if (gone.indexOf(id) !== -1) { throw new Error('no form ' + id); }
      (store[id] = store[id] || {})[key] = JSON.stringify(value);
    }
  });
  const ctx = {
    require, mp: mp, JSON: JSON, Object: Object, Array: Array, String: String, Number: Number, Math: Math, Date: Date,
    isFinite: isFinite, parseInt: parseInt,
    console: { log: function () { }, error: function () { } },
    guard: function (name, fn) { return fn; },
    setInterval: function () { return 1; }, clearInterval: function () { },
    notify: function (id, m) { said.push({ id: id, text: m, how: 'notify' }); },
    say: function (id, m) { said.push({ id: id, text: m, how: 'chat' }); },
    log: function () { },
    spellOn: function () { return true; },
    giveTool: function () { return null; },
    raceOf: function () { return ''; }
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(RULES, ctx, { filename: 'gamemode.js rules' });
  vm.runInContext(CHARACTER, ctx, { filename: 'gamemode.js character' });
  vm.runInContext(SOCIAL, ctx, { filename: 'gamemode.js social' });
  const C = ctx.__thornswoodCharacter;
  const soc = ctx.__thornswoodSocial;
  function told(actor) {
    return said.filter(function (x) { return x.id === actor && x.how === 'chat'; }).map(function (x) { return x.text; });
  }
  return {
    ctx: ctx, said: said, C: C, P: ctx.__thornswoodProgression, soc: soc, told: told,
    /** A line as a button sends it, through the character block the way handle() hands it on. */
    send: function (actor, text) {
      said.length = 0;
      const parts = text.trim().split(/\s+/);
      const pid = soc.profileOf(actor);
      const handled = C.command(parts[0], parts, actor, pid, function (p, m) { said.push({ id: actor, text: m, how: 'chat' }); });
      return handled ? told(actor) : null;
    },
    /** Accept or Refuse on the prompt, through the chat block's /yes and /no branch. */
    answer: function (actor, text) {
      said.length = 0;
      const parts = text.trim().split(/\s+/);
      new Function('globalThis', 'actorId', 'profileId', 'parts', 'word',
                   'toProfile', 'say', 'notify', 'journalCommand', SOCIAL_CMDS)(
        ctx, actor, soc.profileOf(actor), parts, parts[0],
        function (p, m) { said.push({ id: soc.actorForProfile(p), text: m, how: 'chat' }); },
        function (to, m) { said.push({ id: to, text: m, how: 'chat' }); }, function () { }, function () { });
      return said.slice();
    },
    /** One pass of the near list, and what the look prompt of that person would read. */
    near: function (actor) {
      soc.nearTick();
      const v = mp.get(actor, 'thornswoodNear');
      return (v && v.w) || {};
    }
  };
}

const store = {};
const online = [];
const gone = [];
let srv = server(store, online, gone);
const P = srv.P;
function person(id, name, pid, prof, half, change) {
  store[id] = store[id] || {};
  store[id].profileId = JSON.stringify(pid);
  store[id].appearance = JSON.stringify({ name: name });
  store[id].worldOrCellDesc = JSON.stringify('town:X.esm');
  store[id].pos = JSON.stringify([0, 0, 0]);
  if (online.indexOf(id) === -1) { online.push(id); }
  let s = srv.C.stateOf(id);
  let r = srv.P.pickClass(s, 'miner');
  if (r.ok) { s = r.state; }
  if (prof) {
    r = srv.P.pickProfession(s, prof, half);
    if (r.ok) { s = r.state; }
  }
  if (change) { change(s); }
  srv.C.writeState(id, s);
  return id;
}
function st(id) { return srv.C.stateOf(id); }
function hex(id) { return id.toString(16); }
function view(id) { return srv.C.forPanel(st(id), false, id); }
// Everything the server said in the test, to hold it to never naming the line.
const everySaid = [];
function heard(lines) { lines.forEach(function (l) { everySaid.push(String(l && l.text !== undefined ? l.text : l)); }); return lines; }

const EORLUND = 0xff000201, LINA = 0xff000202, HROKI = 0xff000203, SVEN = 0xff000204,
      NOBODY = 0xff000205, TOLFDIR = 0xff000206, ONMUND = 0xff000207, GERD = 0xff000208, BRYN = 0xff000209;
person(EORLUND, 'Eorlund', 201, 'smith', 'platewright', function (s) { s.ranks.platewright = 'master'; });
person(LINA, 'Lina', 202, 'smith', 'edgewright');
person(HROKI, 'Hroki', 203, 'cook', 'hearthcook', function (s) { s.ranks.hearthcook = 'master'; s.ranks.confectioner = 'master'; });
person(SVEN, 'Sven', 204, 'smith', 'edgewright');
person(NOBODY, 'Ysolda', 205, null, null);
srv.C.writeState(NOBODY, P.fresh());
person(TOLFDIR, 'Tolfdir', 206, 'mage', ['destruction', 'alteration'], function (s) { s.ranks.destruction = 'master'; });
person(ONMUND, 'Onmund', 207, 'mage', ['restoration', 'illusion']);
person(GERD, 'Gerd', 208, 'smith', 'platewright');
person(BRYN, 'Bryn', 209, 'smith', 'edgewright');

// ------------------------------------------------- A. the look prompt's row --
{
  let w = srv.near(EORLUND);
  yes('A1: a Master Platewright looking at an Edgewright gets the row, for her sister half (' + JSON.stringify(w[hex(LINA)] && w[hex(LINA)].a) + ')',
      !!w[hex(LINA)] && JSON.stringify(w[hex(LINA)].a) === JSON.stringify([{ h: 'platewright', k: 'sister' }]));
  yes('A1: and none for a Platewright, whose own half it is, or for somebody with no class and no profession',
      !!w[hex(GERD)] && !w[hex(GERD)].a && !!w[hex(NOBODY)] && !w[hex(NOBODY)].a);
  yes('A1: and none for a Cook: a Master Platewright could only teach a Cook plate, and the row says so',
      JSON.stringify(w[hex(HROKI)].a) === JSON.stringify([{ h: 'platewright', k: 'outside' }]));
  w = srv.near(LINA);
  yes('A2: somebody who is a Master of nothing sees the row on nobody',
      Object.keys(w).length > 3 && Object.keys(w).every(function (k) { return !w[k].a; }));
  w = srv.near(HROKI);
  yes('A3: a Master of two halves gets both on a Smith, as outside trades (' + JSON.stringify(w[hex(SVEN)].a) + ')',
      JSON.stringify(w[hex(SVEN)].a) === JSON.stringify([{ h: 'hearthcook', k: 'outside' }, { h: 'confectioner', k: 'outside' }]));
  w = srv.near(TOLFDIR);
  yes('A4: a Master mage gets no row on another mage, whose own profession it is',
      !w[hex(ONMUND)].a && JSON.stringify(w[hex(GERD)].a) === JSON.stringify([{ h: 'destruction', k: 'outside' }]));
}

// --------------------------------------------- B and C. take on, view, end --
{
  let v = view(LINA).apprentice;
  yes('B1: the K view of somebody nobody took on: nothing either way, the sister half waiting, none of the two used',
      !!v && v.took.length === 0 && v.by.length === 0 && v.sister && v.sister.half === 'platewright' &&
      v.sister.rank === 'novice' && v.used === 0 && v.of === 2 && v.mastered.length === 0);
  yes('B1: a Master\'s view names what they are a Master of', JSON.stringify(view(HROKI).apprentice.mastered) === '["hearthcook","confectioner"]');
  yes('B1: somebody with no profession has no page, and nobody has one while creating',
      !view(NOBODY).apprentice && !srv.C.forPanel(st(LINA), true, LINA).apprentice);

  // Take on, as K's button sends it: the form id from the crosshair, and the half.
  let lines = heard(srv.send(EORLUND, '/apprentice ' + hex(LINA) + ' platewright'));
  yes('C1: Take on sends the form id and the half, and the offer stands on her prompt (' + lines.join(' ') + ')',
      /Asked Stranger to be your apprentice in Platewright/.test(lines.join(' ')) &&
      !!srv.soc.standingOffer(202) && srv.soc.standingOffer(202).half === 'platewright');
  heard(srv.answer(LINA, '/yes'));
  yes('C1: she accepts on the prompt and both sides are recorded',
      st(LINA).masters.platewright.id === EORLUND && st(EORLUND).apprentices.length === 1);
  const w = srv.near(EORLUND);
  yes('C1: the row is gone from the look prompt once she is his apprentice', !w[hex(LINA)].a);
  lines = heard(srv.send(EORLUND, '/apprentice end'));
  yes('C1: End with nobody named points at Masters, and ends nothing (' + lines.join(' ') + ')',
      /Masters in the Esc menu lists the people you took on, each with End/.test(lines.join(' ')) && st(EORLUND).apprentices.length === 1);

  v = view(EORLUND).apprentice;
  yes('B2: K lists her on his side, by form id and half, as her sister half (' + JSON.stringify(v.took) + ')',
      v.took.length === 1 && v.took[0].id === hex(LINA) && v.took[0].name === 'Stranger' && v.took[0].half === 'platewright' &&
      v.took[0].kind === 'sister');
  v = view(LINA).apprentice;
  yes('B2: and him on hers, standing, and the sister half no longer waits (' + JSON.stringify(v.by) + ')',
      v.by.length === 1 && v.by[0].name === 'Stranger' && v.by[0].half === 'platewright' && v.by[0].kind === 'sister' &&
      v.by[0].stands === true && v.by[0].id === hex(EORLUND) && v.sister === null);

  // Work under him, then she ends it herself.
  for (let i = 0; i < 101; i++) { srv.C.credit(LINA, 'platewright'); }
  yes('C2: work under him raises her sister half past novice', P.rankOf(st(LINA), 'platewright') === 'advanced');
  lines = heard(srv.send(LINA, '/apprentice leave platewright'));
  yes('C2: the apprentice\'s own End ends it from her side (' + lines.join(' ') + ')',
      /You ended your apprenticeship in Platewright with Eorlund/.test(lines.join(' ')) &&
      /ranks you earned in it stay/.test(lines.join(' ')));
  yes('C2: both sides are cleared, and the rank she earned stays',
      !(st(LINA).masters || {}).platewright && st(EORLUND).apprentices.length === 0 &&
      P.rankOf(st(LINA), 'platewright') === 'advanced');
  yes('C2: Eorlund is told', srv.said.some(function (x) {
    return x.id === EORLUND && /A stranger has ended their apprenticeship with you in Platewright/.test(x.text);
  }));
  heard(srv.said);
  for (let i = 0; i < 300; i++) { srv.C.credit(LINA, 'platewright'); }
  yes('C2: and past it the count waits at the next threshold again', P.rankOf(st(LINA), 'platewright') === 'advanced');
  lines = heard(srv.send(LINA, '/apprentice leave platewright'));
  yes('C2: ending it again is refused, nothing to end (' + lines.join(' ') + ')', /Nobody has taken you on in that/.test(lines.join(' ')));
  // #9574 (Patrick, 20 Dec 2026): a Master takes a sister half to Advanced and no further,
  // so at Advanced there is nothing left to take her on in.
  yes('C2: the row does not come back on his look prompt, she is at Advanced, as far as a Master takes a sister half',
      !srv.near(EORLUND)[hex(LINA)].a);

  // An outside trade, ended by the apprentice: it stays counted.
  heard(srv.send(HROKI, '/apprentice ' + hex(SVEN) + ' hearthcook'));
  heard(srv.answer(SVEN, '/yes'));
  heard(srv.send(HROKI, '/apprentice ' + hex(SVEN) + ' confectioner'));
  heard(srv.answer(SVEN, '/yes'));
  v = view(SVEN).apprentice;
  yes('B3: K shows both outside trades on his side and the two used (' + JSON.stringify(v.by) + ', ' + v.used + ')',
      v.by.length === 2 && v.by.every(function (r) { return r.kind === 'outside' && r.name === 'Stranger' && r.stands; }) && v.used === 2);
  lines = heard(srv.send(SVEN, '/apprentice leave hearthcook'));
  yes('C3: the apprentice ends an outside trade: the novice list goes and it still counts (' + lines.join(' ') + ')',
      /You ended your novice Hearthcook with Hroki/.test(lines.join(' ')) && /still counts as one of your two/.test(lines.join(' ')) &&
      st(SVEN).taught.indexOf('hearthcook') === -1 && (st(SVEN).untaught || []).indexOf('hearthcook') !== -1 &&
      !P.rankOf(st(SVEN), 'hearthcook'));
  yes('C3: Hroki\'s list loses the row and he is told',
      st(HROKI).apprentices.length === 1 && st(HROKI).apprentices[0].half === 'confectioner' &&
      srv.said.some(function (x) { return x.id === HROKI && /Sven has ended the novice Hearthcook you taught them/.test(x.text); }));
  heard(srv.said);
  yes('C3: and it does not open a third: K still says both are used', view(SVEN).apprentice.used === 2);

  // The Master's End, as K sends it: the form id and the half.
  lines = heard(srv.send(HROKI, '/apprentice end ' + hex(SVEN) + ' confectioner'));
  yes('C4: the Master\'s End by form id and half ends it (' + lines.join(' ') + ')',
      /You ended Sven's novice Confectioner/.test(lines.join(' ')) && st(SVEN).taught.length === 0 &&
      !(st(HROKI).apprentices || []).length);
  heard(srv.said);

  // A taught school, ended by the apprentice: the spells already learned stay.
  heard(srv.send(TOLFDIR, '/apprentice ' + hex(GERD) + ' destruction'));
  heard(srv.answer(GERD, '/yes'));
  const g = st(GERD);
  g.spells = { known: ['Flames'] };
  srv.C.writeState(GERD, g);
  lines = heard(srv.send(GERD, '/apprentice leave destruction'));
  yes('C5: a taught school ended by the apprentice keeps the spells already learned, and says so (' + lines.join(' ') + ')',
      st(GERD).spells.known.indexOf('Flames') !== -1 && /spells you already learned from it stay/.test(lines.join(' ')) &&
      st(GERD).taught.indexOf('destruction') === -1);

  // A Master whose character is gone: End clears the apprentice's side only.
  heard(srv.send(EORLUND, '/apprentice ' + hex(BRYN) + ' platewright'));
  heard(srv.answer(BRYN, '/yes'));
  gone.push(EORLUND);
  v = view(BRYN).apprentice;
  yes('B4: a Master whose character is gone reads as no longer standing on K, and the sister half waits again',
      v.by.length === 1 && v.by[0].stands === false && v.sister && v.sister.half === 'platewright');
  lines = heard(srv.send(BRYN, '/apprentice leave platewright'));
  yes('C6: and the apprentice can still end it, which clears his own side (' + lines.join(' ') + ')',
      /You ended your apprenticeship in Platewright with Eorlund/.test(lines.join(' ')) && !(st(BRYN).masters || {}).platewright);
  gone.length = 0;

  // Lines typed without the half or the id say where the buttons are.
  lines = heard(srv.send(HROKI, '/apprentice ' + hex(LINA)));
  yes('C7: a Master of two halves asked without the half is pointed at the prompt (' + lines.join(' ') + ')',
      /could take Stranger on in Hearthcook or Confectioner/.test(lines.join(' ')) && /press the key the prompt names/.test(lines.join(' ')));
  lines = heard(srv.send(LINA, '/apprentice'));
  yes('C7: and the line on its own points at Masters (' + lines.join(' ') + ')', /Masters in the Esc menu lists all of it, each with End/.test(lines.join(' ')));

  yes('C8: nothing the server said in all of this tells anybody to type /apprentice (' + everySaid.length + ' lines)',
      everySaid.length > 20 && everySaid.every(function (t) { return !/\/apprentice/.test(t); }));
  const block = CHARACTER.slice(CHARACTER.indexOf('MASTERS AND APPRENTICES'), CHARACTER.indexOf('    The commands. Called from handle()'));
  const quoted = block.match(/'[^'\n]*'/g) || [];
  yes('C8: and no string the apprentice code can say holds /apprentice either',
      quoted.length > 50 && quoted.every(function (q) { return !/\/apprentice/.test(q); }));
}

// ------------------------------------------------ D. the Esc menu's page --
{
  const m = require('./fixtures/esc-pages')();
  const TAB = 'skill-apprentice';
  function front(id, name, halves) { m.menu.inFront({ id: id, name: name, halves: halves }, TAB); }
  function sent() { return m.lines.splice(0).map(function (l) { return typeof l === 'string' ? l : l.text; }); }

  m.feed(view(GERD));
  m.open(TAB); sent();
  yes('D1: somebody with a profession has Masters and apprentices', m.tabs().indexOf(TAB) !== -1);
  yes('D1: whose sister half waits for a Master, with nobody teaching it (' + m.text() + ')', /waiting for a Master/.test(m.text()));
  m.feed(view(NOBODY));
  yes('D1: and somebody with no class and no profession has not', m.tabs().indexOf(TAB) === -1);

  // Hroki presses the prompt's key looking at Lina: two halves he could teach her.
  m.feed(view(HROKI));
  front(hex(LINA), 'Lina', [{ h: 'hearthcook', k: 'outside' }, { h: 'confectioner', k: 'outside' }]);
  yes('D2: the page opens on who he teaches, with Lina in front of him and a Take on for each half (' + m.text() + ')',
      m.S.shown && m.S.tab === TAB && /In front of youWhoTradeKindLinaHearthcookOutside tradeTake onLinaConfectionerOutside tradeTake on/.test(m.text()));
  sent();
  m.press('Take on', 1);
  let went = sent();
  yes('D3: Take on sends the line with her form id and that half, and nothing else (' + went.join(' | ') + ')',
      went.length === 1 && went[0] === '/apprentice ' + hex(LINA) + ' confectioner');
  yes('D3: and that half reads asked, the other one still offered', /Confectionerasked|ConfectionerOutside tradeasked/.test(m.text()) && !!m.button('Take on') && !m.button('Take on', 1));
  front('zz not hex', 'Lina', [{ h: 'hearthcook', k: 'outside' }]);
  yes('D3: a bad id is nobody in front of him', !m.button('Take on'));

  // Through the server: Lina says yes, and both pages list it.
  heard(srv.send(HROKI, '/apprentice ' + hex(LINA) + ' confectioner'));
  heard(srv.answer(LINA, '/yes'));
  m.feed(view(HROKI));
  yes('D4: his page lists her, a stranger to him, under You teach, with End (' + m.text() + ')', /You teach.*StrangerConfectionerOutside trade.*End$/.test(m.text()));
  m.press('End');
  yes('D5: End asks twice: the first press sends nothing', sent().length === 0 && !!m.button('Press again to end'));
  m.press('Press again to end');
  went = sent();
  yes('D5: the second sends End with her form id and the half (' + went.join(' | ') + ')', went.length === 1 && went[0] === '/apprentice end ' + hex(LINA) + ' confectioner');
  heard(srv.send(HROKI, went[0]));
  m.feed(view(HROKI));
  yes('D5: the server\'s answer takes the row off', !m.button('End') && !/Lina/.test(m.text()));

  // Bryn's side: Tolfdir teaches them, and they end it from their own page.
  heard(srv.send(TOLFDIR, '/apprentice ' + hex(BRYN) + ' destruction'));
  heard(srv.answer(BRYN, '/yes'));
  m.feed(view(BRYN)); m.open(TAB); sent();
  yes('D6: the apprentice\'s page lists their Master, with End, and what is used and waiting (' + m.text() + ')',
      /Your Masters.*TolfdirDestructionOutside trade/.test(m.text()) && /Outside trades: 1 of 2/.test(m.text()) && /PlatewrightNovice.*waiting for a Master/.test(m.text()) && !!m.button('End'));
  m.press('End'); m.press('Press again to end');
  went = sent();
  yes('D6: their End sends leave and the half (' + went.join(' | ') + ')', went.length === 1 && went[0] === '/apprentice leave destruction');
  heard(srv.send(BRYN, went[0]));
  m.feed(view(BRYN));
  yes('D6: and the answer takes it off the page', !m.button('End') && !/Tolfdir/.test(m.text()) && !(st(TOLFDIR).apprentices || []).length);

  m.menu.inFront(null);
  m.feed(view(TOLFDIR)); m.open(TAB); m.press(/^Teaching/);
  yes('D7: a Master with nobody in front of them is offered nobody (' + m.text() + ')', /In front of youNobody/.test(m.text()) && !m.button('Take on'));
  yes('D8: and no page tells anybody to type a line', !/\/apprentice/.test(m.text()));

  // A class, which a Master of it teaches at novice (#9574), on the same page.
  const HANA = person(0xff00020a, 'Hana', 210, 'smith', 'platewright', function (s) { s.ranks.miner = 'master'; });
  const ORLA = person(0xff00020b, 'Orla', 211, null, null);
  const own = srv.P.pickClass(srv.P.fresh(), 'hunter').state;
  srv.C.writeState(ORLA, own);
  const offered = srv.near(HANA)[hex(ORLA)].a;
  m.feed(view(HANA)); front(hex(ORLA), 'Orla', offered); sent();
  yes('D9: a Master Miner with a Hunter in front of them is offered a second class to teach (' + m.text() + ')', /In front of youWhoTradeKindOrlaMinerSecond classTake on/.test(m.text()));
  m.press('Take on');
  went = sent();
  heard(srv.send(HANA, went[0]));
  heard(srv.answer(ORLA, '/yes'));
  m.feed(view(HANA));
  yes('D9: and lists it once taught', /You teach.*OrlaMinerSecond class.*End$/.test(m.text()));
  m.menu.inFront(null);
  m.feed(view(ORLA)); m.open('skill-class');
  yes('D10: the class page has it beside their own class (' + m.text() + ')', /Second classMiner \u00b7 Novice, taught by Hana/.test(m.text()));
}

// ---------------------------------------------- E. the look prompt, in front --
{
  yes('E1: the row has its own key on the look prompt, K on a fresh install', /const LOOK_ACTIONS = \{[^}]*Apprentice:37\b/.test(front.replace(/: /g, ':')));
  const dp = between(front, '  function drawPrompt(row) {', '\n  }\n');
  const htmlEscape = between(front, '  function escapeHtml(s) {', '\n  }\n');
  yes('E2: the prompt uses its actual shared HTML helper', !!htmlEscape);
  let drawn = [], hidden = {};
  const draw = dp && new Function('T', 'FRIEND_NAME', 'TRADE_NAME', 'MUTE_NAME', 'PARTY_NAME', 'SLEEP_NAME', 'APPRENTICE_NAME', 'CONTRACT_NAME', 'LOOK_CSS', 'lookActionShown', 'lookKey',
    require('./fixtures/look-actions.js')(front).labels + 'var lookingSig = "";\n' + htmlEscape + '\n  }\n' + dp + '\n  }\nreturn drawPrompt;')(
    { js: function (s) { drawn.push(s); return true; } }, 'Y', 'H', 'L', 'P', 'U', 'K', 'K', '', id=>!hidden[id], id=>({Apprentice:'K',Hair:'Shift+K',Contract:'Ctrl+K'})[id]||id);
  yes('E2: drawPrompt is in the front plugin and runs', typeof draw === 'function');
  if (draw) {
    draw({ n: 'Lina', f: 0, m: 0, y: 0, s: 0 });
    yes('E2: with no a on the row, no Take on as apprentice', drawn.length === 1 && !/Take on as apprentice/.test(drawn[0]));
    draw({ n: 'Lina', f: 0, m: 0, y: 0, s: 0, a: [{ h: 'platewright', k: 'sister' }] });
    yes('E2: with a, the row names K: Take on as apprentice, and the prompt redraws for it',
        drawn.length === 2 && /K<\/span><span[^>]*>Take on as apprentice/.test(drawn[1]));
    draw({ n:'Lina', a:[{h:'platewright'}],hd:1,ct:1 });
    yes('E2 independent apprentice, hair dye and contract actions are visible together', /Take on as apprentice/.test(drawn[2])&&/Shift\+K/.test(drawn[2])&&/Ctrl\+K/.test(drawn[2]));
    hidden.Hair=true;
    draw({ n:'Lina',a:[{h:'platewright'}],hd:1,ct:0 });
    yes('E2 hiding hair dye keeps other applicable rows', /Offer hair dye/.test(drawn[2])&&!/Offer hair dye/.test(drawn[3])&&/Write a contract/.test(drawn[3]));

  }
  const ap = between(front, '  function apprenticePress() {', '\n  }\n');
  const calls = [];
  const press = ap && function (state) {
    return new Function('lookingAt', 'claims', 'T', 'busyMenuOpenNow', 'nearList', 'say', 'openOn',
      ap + '\n  }\nreturn apprenticePress();')(
      state.lookingAt, { chat: !!state.chat },
      { hasFocus: function (w) { return w === 'skills' && !!state.open; } },
      function () { return state.busy ? 'InventoryMenu' : ''; },
      function () { return state.near; }, function () { }, function (who, tab) { calls.push(tab + ' ' + JSON.stringify(who)); });
  };
  yes('E3: apprenticePress is in the front plugin', typeof press === 'function');
  if (press) {
    const near = {}; near[hex(LINA)] = { n: 'Lina', a: [{ h: 'platewright', k: 'sister' }] };
    near[hex(GERD)] = { n: 'Gerd' };
    yes('E3: K on a person the row is up for opens K on them, and nothing goes to the server',
        press({ lookingAt: hex(LINA), near: near }) === true && calls.length === 1 &&
        calls[0] === 'skill-apprentice {"id":"ff000202","name":"Lina","halves":[{"h":"platewright","k":"sister"}]}' &&
        !/\/apprentice/.test(calls[0]));
    calls.length = 0;
    yes('E3: K on anybody else, on nobody, while typing, with the panel open or a menu up is plain K',
        press({ lookingAt: hex(GERD), near: near }) === false && press({ lookingAt: '', near: near }) === false &&
        press({ lookingAt: hex(LINA), near: near, chat: true }) === false &&
        press({ lookingAt: hex(LINA), near: near, open: true }) === false &&
        press({ lookingAt: hex(LINA), near: near, busy: true }) === false && calls.length === 0);
    yes('E3: and the key handler asks it before K opens or shuts the panel',
        // The hair dye's K (#2675) and the contract's (#4561) may come between: each is asked after this one.
        /lookMatches\('Apprentice',e\) && apprenticePress\(\)/.test(front));
  }
  // The row on Settings in the game (#3126), where the Controls page's was.
  const settingsPage = read('game', 'ui', 'thornswood-settings.js');
  yes('E4: Settings has the row\'s key, in the prompt\'s own words', /\['Apprentice', 'Take on as apprentice'\]/.test(settingsPage));
}

// ------------------------------------------------------------ F. the words --
{
  const words = /^const WORDS = (\[[\s\S]*?\]);$/m.exec(src);
  const pwords = /^const PLAYER_WORDS = (\[[\s\S]*?\]);$/m.exec(src);
  const W = words ? new Function('return ' + words[1])() : [];
  const PW = pwords ? new Function('return ' + pwords[1])() : [];
  yes('F1: the server still answers /apprentice, the line the buttons send', W.indexOf('/apprentice') !== -1);
  yes('F1: and it is not in the list named to everybody', PW.indexOf('/helpme') !== -1 && PW.indexOf('/apprentice') === -1);
  // The help is a panel since #1633: its Work topic, as a fresh install reads it.
  const help = helpTopic('work');
  yes('F1: the help panel\'s Work names the key that takes an apprentice on, with no /apprentice',
      !!help && !/\/apprentice/.test(help) && /K takes on the apprentice you look at\./.test(help));
  const gate = between(src, 'function craftAnswer(actorId, row) {', '\n}\n') || '';
  yes('F1: the craft gate says where a Master takes you on, with no /apprentice',
      /can take you on, from the prompt they see when they look at you/.test(gate) && !/\/apprentice/.test(gate));
  const doc = function (p) { return read('docs', 'systems', p); };
  const pages = { appr: doc('apprenticeship.md'), prof: doc('professions.md'), warrior: doc(path.join('professions', 'warrior.md')),
                  magic: doc('magic.md'), livery: doc(path.join('professions', 'tailor', 'liverywright.md')),
                  systems: read('docs', 'GAME-SYSTEMS.md'), site: read('site', 'data', 'site', 'classes.md') };
  yes('F2: no page about it tells anybody to type /apprentice or /study',
      Object.keys(pages).every(function (k) { return !/`\/apprentice|`\/study/.test(pages[k]); }));
  yes('F2: apprenticeship.md says how it is done: the prompt row, K, Take on, End from either side',
      /Take on as apprentice/.test(pages.appr) && /Either of you\s+ends it there, and End asks twice/.test(pages.appr) &&
      /Either of you can end it: the\s+master, or you/.test(pages.appr));
  yes('F2: and Patrick\'s answer on the spells: a taught school or Bladebinder keeps the spells learned',
      /taught school or a taught Bladebinder keeps the spells\s+already learned from it/.test(pages.appr));
  yes('F2: the pages say how studying is reached: E at a study desk in the College halls (#1387)',
      /walk up to\s+one and press E/.test(pages.magic) && /a study desk hands them 1 spell point/.test(pages.appr));
  yes('F2: the overview, professions, warrior and the site say either can end it, with no command',
      /either\s+of you can end it/.test(pages.systems) && /either of them ends it on\s+the Esc menu/.test(pages.prof) &&
      /takes\s+you on, and stays/.test(pages.warrior) && /either of you can end it/.test(pages.site));
  const cmds = doc('commands.md');
  const crow = cmds.split('\n').filter(function (l) { return /^\| `\/apprentice/.test(l); })[0] || '';
  yes('F3: commands.md lists the line as one nobody is told to type, with what replaced it',
      /Nowhere\./.test(crow) && /Never in the list or the help/.test(crow) && /Take on/.test(crow) && /#1634/.test(crow) && !/To come/.test(crow));
}

done();
