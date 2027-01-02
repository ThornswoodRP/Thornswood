'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  People, Party: who is in it, where they are and their health, and whether
  they show on the map and under the compass. Its leader founds a faction here
  (#10471): the request, who of the party agreed to it, and what staff said.
  The server's half is game/gamemode/founding.ts.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el, net = K.net;

  function setting(name, on) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'settings:set ' + name + ' ' + (on ? 1 : 0)); }
    catch (e) { /* no plugin outside the game: there is no setting to change */ }
  }
  function shown(name) { return !(window.THORNSWOOD && window.THORNSWOOD[name] === false); }

  // ---------------------------------------------------- founding a faction --
  var FORM = { key: 'party' };
  var STANDS = { leader: ['gold', 'leader'], yes: ['ok', 'agreed'], asked: ['', 'asked'], no: ['bad', 'said no'], late: ['bad', 'no answer'],
    far: ['', 'too far away'], away: ['', 'away'], taken: ['', 'not free'] };
  function founding() { return (K.groups.view() || {}).founding || null; }
  function form() { return K.groups.form(FORM, 'found'); }
  function say() { return net('/group-v1 ' + JSON.stringify(Array.prototype.slice.call(arguments))); }
  function shut() { K.groups.shut(FORM, 'found'); K.draw(true); }
  /* The button beside Leave and Disband, and why it is off. */
  function foundButton(F) {
    if (!F || !F.leads || F.ask) return [];
    var b = K.button('Found a Faction', function () { form().open = true; K.draw(true); });
    b.disabled = !!F.why || F.count < F.need;
    return [b, b.disabled ? el('span', 'dim', F.why || 'Needs ' + F.need + ' in the party') : null].filter(Boolean);
  }
  /* The words as the server keeps them (founding.ts, wordsOf). */
  function tidy(name, text) {
    text = String(text);
    return name === 'about' ? text.replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim() : text.replace(/\s+/g, ' ').trim();
  }
  function askPart(F) {
    var a = F.ask, kind = F.kinds.filter(function (k) { return k[0] === a.kind; })[0][1], refused = a.state === 'refused';
    var bar = [K.twice('Take Back', 'Press again to take it back', function () { say('takeback', a.id); })];
    if (refused) bar.unshift(K.press('Change It', function () { form().open = true; K.draw(true); }));
    bar.forEach(function (b) { b.classList.remove('small'); });
    return [K.heading('Faction Request'), K.pairs([['Name', a.name], ['Kind', kind], ['Staff', refused ? K.dot('bad', 'refused') : K.dot('', 'waiting for an answer')]]
      .concat(refused ? [['Why', a.why]] : [])), K.line(bar)];
  }
  function drawForm(F) {
    var G = K.groups, f = form(), was = F.words || F.ask || { kind: '', name: '', about: '' };
    function now(name) { return String(G.value(f, name, was[name])); }
    function agreedTo() { return !!F.words && ['kind', 'name', 'about'].every(function (n) { return tidy(n, now(n)) === F.words[n]; }); }
    var kind = now('kind'), same = agreedTo();
    if (same) f.v = {};
    // What staff refused goes back to them without the five, while it is the same kind of faction.
    var again = !!F.ask && F.ask.stands && kind === F.ask.kind && !same;
    // Whoever agreed, agreed to these words: typed over, the button asks again, and typed back, it does not.
    var typed = function () { if (agreedTo() !== same) K.draw(true); };
    var about = G.input(f, 'about', was.about, 'What it is for', { lines: true, max: F.most, changed: typed });
    var name = G.input(f, 'name', was.name, 'Name', { width: 340, max: 60, changed: typed });
    var agreed = again || (same && F.ready), go = K.button(agreed ? 'Send to Staff' : 'Ask Them to Agree', function () {
      if (again) say('askagain', kind, now('name'), now('about'));
      else if (agreed) say('sendask');
      else say('gather', kind, now('name'), now('about'));
    }, 'primary');
    go.disabled = !agreed && (!F.leads || F.count < F.need);
    K.show(K.beside({wide: 1.4, parts: [K.heading('Found a Faction'),
      K.pairs([['Kind', K.chips(F.kinds, kind, function (k) { if (k === was.kind) delete f.v.kind; else f.v.kind = k; K.draw(true); })], ['Name', name], ['What It Is For', about]]),
      F.ask && F.ask.state === 'refused' ? el('p', 'bad', 'Refused: ' + F.ask.why) : null,
      K.line(go, K.button('Back', shut), go.disabled ? el('span', 'dim', 'Needs ' + F.need + ' in the party') : '')].filter(Boolean)},
      again || !F.people ? [] : [K.heading('Who Founds It'), K.table(['Name', {end: true}], F.people.map(function (p) {
        var s = STANDS[p.state];
        return [p.name || 'You', s ? K.dot(s[0], s[1]) : ''];
      }))]));
  }

  function view() {
    var F = founding(), sent = F && F.ask && F.ask.state === 'staff';
    if (sent && form().open) K.groups.shut(FORM, 'found');
    if (F && form().open && !sent && !F.why && (F.leads || F.ask)) { drawForm(F); return; }
    var v = window.thornswoodParty.view(), at = window.thornswoodParty.members();
    var party = (v && v.party) || [], intent = v && v.partyIntent, moves = window.thornswoodManeuvers;
    var lead = party.some(function (m) { return m.me && m.leader; }), cover = moves && moves.canCover && moves.canCover();
    var rows = party.slice().sort(function (a, b) { return Number(b.me) - Number(a.me); }).map(function (m) {
      var here = at[m.p] || {}, name = [m.me ? 'You' : m.name], can = [];
      if (m.leader) name.push(K.dot('gold', 'leader'));
      if (!m.me && m.on && cover) can.push(K.press('Cover', function () { K.whenLeave(function () { K.close(''); moves.cover(m.p); }); }));
      if (!m.me && lead) {
        can.push(K.press('Make leader', function () { net('/party lead ' + m.p); }));
        if (intent) can.push(K.twice('Remove', 'Press again to remove', function () { net('/party-action-v1 kick ' + intent.id + ' ' + intent.version + ' ' + m.p); }));
      }
      return [name, m.on ? here.w || '' : K.none(window.thornswoodParty.awayText(m.seen)), m.on && typeof here.h === 'number' ? [K.meter(here.h, 'health'), here.h] : '', can];
    });
    var last = [K.twice('Leave', 'Press again to leave', function () { net('/party leave'); })];
    if (lead && intent) last.push(K.twice('Disband', 'Press again to disband', function () { net('/party-action-v1 disband ' + intent.id + ' ' + intent.version); }));
    last.forEach(function (b) { b.classList.remove('small'); });
    last = last.concat(foundButton(F));
    K.show(K.beside(
      {wide: 1.4, parts: party.length ? [
        K.heading(['Party \u00b7 ' + party.length + ' of ' + v.partyMost + ' \u00b7 ', el('span', v.together ? 'ok' : 'faint', '+' + v.bonus + '% Experience')]),
        K.table(['Name', 'Where', 'Health', {end: true}], rows), K.line(last)].concat(F && F.ask ? askPart(F) : [])
        : [K.heading('Party'), K.none('Not in a party')].concat(F && F.ask ? askPart(F) : [])},
      [K.heading('Map and compass'), K.pairs([
        ['Map Markers', K.toggle('Map Markers', shown('partyMarkers'), function (on) { setting('PartyMarkers', on); })],
        ['Compass Markers', K.toggle('Compass Markers', shown('partyStrip'), function (on) { setting('PartyStrip', on); })]])]));
  }
  K.page({
    name: 'party', views: {'from:party-page': view},
    drawnFrom: function (t) {
      if (t.source !== 'party-page') return null;
      var v = window.thornswoodParty.view(), moves = window.thornswoodManeuvers;
      return {data: v && [v.party, v.partyIntent, v.together, v.bonus, window.thornswoodParty.members(), !!(moves && moves.canCover && moves.canCover()), shown('partyMarkers'), shown('partyStrip'), founding()]};
    },
    chosen: function (t) { if (t.source === 'party-page') net('/party refresh'); return false; }
  });
})();
