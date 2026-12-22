'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  You, Contracts: the ones to sign, sent and signed, the picked one in full,
  and a new one with the person in front of you. Staff, People, Contracts:
  everybody's.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el;

  var part = 'all', typed = '', picked = 0, staffTyped = '', staffPicked = 0, terms = '';
  function list(v) { return Array.isArray(v) ? v : []; }
  function chars() { return Number((S.character.contracts || {}).chars) || 1000; }
  function said(c, words) { return !words || [c.from, c.to, c.terms].join(' ').toLowerCase().indexOf(words.toLowerCase()) >= 0; }
  function marks(c) { return [c.mark, c.otherMark].filter(function (m, i, a) { return m && a.indexOf(m) === i; }).map(function (m) { return K.dot(m === 'kept' ? 'ok' : 'bad', m); }); }
  function page(words) { return el('div', 'page terms', words); }
  function withWho(c) { return c.wrote ? c.to : c.from; }

  function sheet(c) {
    var no = 'no. ' + c.number, who = withWho(c), buttons;
    function sure(title, more, words, verb) { return function () { K.ask(title + ' ' + no + ' with ' + who + '?', more, words, function () { K.net('/contract ' + verb + ' ' + c.n); }); }; }
    if (c.state === 'wait') {
      buttons = [K.press('Sign', sure('Sign', 'A signed contract is kept for both of you.', 'Sign', 'sign'), 'primary'),
        K.press('Refuse', sure('Refuse', 'A refused contract is gone.', 'Refuse', 'refuse'), 'bad')];
    } else if (c.state === 'sent') {
      buttons = [K.press('Take it back', sure('Take back', 'Nobody has signed it yet.', 'Take it back', 'withdraw'), 'bad')];
    } else {
      buttons = ['kept', 'broken'].map(function (m) {
        var b = K.press('Mark ' + m, function () { K.net('/contract mark ' + c.n + ' ' + m); }, c.mark === m ? 'primary' : '');
        b.disabled = c.mark === m;
        return b;
      });
    }
    return K.sheet('No. ' + c.number + ' with ' + who, '', [K.pairs([
      ['Written by', (c.wrote ? 'You' : who) + ', ' + K.day(c.at)],
      ['Signed', c.signedAt ? 'both, ' + K.day(c.signedAt) : (c.wrote ? 'you' : who) + ' only'],
      c.mark ? ['You marked it', c.mark] : null, c.otherMark ? [who + ' marked it', c.otherMark] : null
    ]), page(c.terms), K.line(buttons)]);
  }
  function write(next) {
    var who = S.front;
    if (!who) return null;
    var area = el('textarea', 'terms-box'), count = el('span'), send = K.press('Sign and give to ' + who.name, function () {
      if (!K.net('/contract offer ' + who.id + ' :: ' + terms.trim().split('\n').join('\\n'))) return;
      terms = ''; part = 'all';
      K.draw(true);
    }, 'primary');
    function counted() { count.textContent = terms.length; send.disabled = !terms.trim(); }
    area.maxLength = chars(); area.placeholder = 'Terms'; area.value = terms;
    area.setAttribute('aria-label', 'Terms');
    area.oninput = function () { terms = area.value; counted(); };
    counted();
    return [K.heading('No. ' + next + ' with ' + who.name + ', in front of you'), area,
      K.line(el('span', 'faint'), null, send)].map(function (e, i) {
      if (i === 2) { var f = e.firstChild; f.appendChild(count); f.appendChild(document.createTextNode(' of ' + chars())); }
      return e;
    });
  }
  function view() {
    var book = S.character.contracts || {}, all = [];
    [['waiting', 'wait'], ['sent', 'sent'], ['signed', 'signed']].forEach(function (g) {
      list(book[g[0]]).forEach(function (c) { all.push(Object.assign({state: g[1]}, c)); });
    });
    function count(state) { return all.filter(function (c) { return c.state === state; }).length; }
    var rows = all.filter(function (c) { return (part === 'all' || c.state === part) && said(c, typed); })
      .sort(function (a, b) { return (b.state === 'wait') - (a.state === 'wait') || b.at - a.at; });
    var on = rows.filter(function (c) { return c.n === picked; })[0] || rows[0];
    K.show(K.line(K.chips([['all', 'All, ' + all.length], ['wait', 'To sign, ' + count('wait')], ['sent', 'Sent, ' + count('sent')], ['signed', 'Signed, ' + count('signed')]], part, function (k) { part = k; K.draw(true); }),
      null, K.search('Find a name or word', typed, function (v) { typed = v; K.draw(true); })),
    K.beside({wide: 1.3, parts: [
      rows.length ? K.table(['With', 'No.', 'Written by', 'When', 'State'], rows.map(function (c) {
        var state = c.state === 'wait' ? el('span', 'bad', 'to sign') : c.state === 'sent' ? el('span', 'faint', 'waiting for ' + c.to) : [el('span', 'ok', 'signed'), marks(c)];
        return {on: c === on, pick: function () { picked = c.n; K.draw(true); }, cells: [withWho(c), 'No. ' + c.number, c.wrote ? 'You' : c.from, K.day(c.at), state]};
      })) : K.none('No contracts'),
      write(Number(book.next) || 1)]}, on ? sheet(on) : []));
  }

  /* Staff read everybody's, signed or waiting. */
  function staffView() {
    var book = S.character.contracts || {}, all = list(book.signed).concat(list(book.waiting), list(book.sent), list(book.all));
    var rows = all.filter(function (c) { return said(c, staffTyped); }).sort(function (a, b) { return b.at - a.at; });
    var on = rows.filter(function (c) { return c.n === staffPicked; })[0] || rows[0];
    K.show(K.line(K.search('Find a name or word', staffTyped, function (v) { staffTyped = v; K.draw(true); }), null, K.stat(all.length + (all.length === 1 ? ' contract' : ' contracts'))),
      K.beside({wide: 1.3, parts: rows.length ? K.table(['Between', 'No.', 'When', 'State'], rows.map(function (c) {
        return {on: c === on, pick: function () { staffPicked = c.n; K.draw(true); }, cells: [c.from + ' and ' + c.to, c.n, K.day(c.at), c.signedAt ? [el('span', 'ok', 'signed'), marks(c)] : el('span', 'faint', 'waiting')]};
      })) : K.none('No contracts')}, on ? K.sheet(on.from + ' and ' + on.to, 'no. ' + on.n, page(on.terms)) : []));
  }

  K.css('#ts-menu .page.terms{flex:none;padding:12px 14px;white-space:pre-wrap;overflow-wrap:anywhere;border:1px solid var(--line2);border-radius:var(--round);background:var(--panel)}#ts-menu .terms-box{box-sizing:border-box;width:100%;height:84px;resize:vertical}');
  K.page({
    name: 'contracts', views: {'from:contracts': function (t) { if (t.key === 'staff-contracts') staffView(); else view(); }},
    inFront: function (who, tab) { if (tab === 'skill-contracts') { part = 'all'; typed = ''; } },
    dirty: function () { return S.tab === 'skill-contracts' && !!terms.trim(); },
    discard: function (tab) { if (tab === 'skill-contracts') terms = ''; },
    drawnFrom: function (t) { return t.source === 'contracts' ? {data: [S.character.contracts, S.front]} : null; }
  });
})();
