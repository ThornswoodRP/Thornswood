'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Office, what an office lets this character do (#1638, #2551). Each is a tab of
  the court it is an office of, beside the court's own (-court.js), and never a
  page of its own beside it (Patrick, 28 Dec); one tab for each hold.

    Places, Notice Board for a hold's Steward and its Jarl (-doors.js, -boards.js)
    Jails               for its Guards and its Jarl (-jail.js)
    Drop box            here, for anybody of its court: what is in it, taken at the board only
    Your office         here, while an office this account has is held by another of its
                        characters, or by two accounts

  Everything on these is the server's (property.ts, officeView),
  and each button sends the server's own line, which checks it all again and
  answers in the chat.

    K.officeHead(hold, title, sub, ...right)   the hold's letter, the page's name, and what stands on the right
    K.officeTabs(office)                       the tabs this person's offices give them: [{ key, view, label, sub, hold, court }]
    K.officeOf(tab, what)                      that list of the K view's officePage, for the tab's hold alone
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, at = {find: '', records: false, open: ''};

  function list(x) { return Array.isArray(x) ? x : []; }
  function officeHead(hold, title, sub) {
    var court = K.groups.rows(false).filter(function (r) { return r.key === 'court:' + hold; })[0];
    var head = el('div', 'office-head'), words = el('div');
    head.appendChild(K.groups.logo(court || {key: '', name: title}, 44));
    words.appendChild(el('div', 'sheet-name head', window.thornswoodTheme.title(title)));
    words.appendChild(el('div', 'dim', sub));
    head.appendChild(words);
    return K.line.apply(null, [head, null].concat(Array.prototype.slice.call(arguments, 3)));
  }
  function officeTabs(o) {
    var out = [], towns = {}, stewards = o.steward ? list(o.stewardOf).concat(list(o.jarls)) : [];
    // The jail and the board are called after themselves, so the hold's town is read off the offices.
    [o.toHold, o.clash, o.courtOf, o.stewardOf, o.guardOf, o.jarls, o.courtBoxes].forEach(function (offices) {
      list(offices).forEach(function (x) { if (!towns[x.hold]) towns[x.hold] = x.where || K.cap(x.hold); });
    });
    /* The first hold has the page's own key, so a key set for it in Settings opens it. */
    function add(view, label, sub, offices) {
      var holds = [];
      offices.forEach(function (x) { if (holds.indexOf(x.hold) < 0) holds.push(x.hold); });
      holds.forEach(function (hold, i) {
        out.push({key: i ? view + '-' + hold : view, view: view, label: label, sub: sub, hold: hold, court: (towns[hold] || K.cap(hold)) + ' Court'});
      });
    }
    add('office', 'Your Office', 'yours', list(o.toHold).concat(list(o.clash)));
    add('office-door', 'Places', 'door', stewards);
    add('office-board', 'Notice Board', 'notice-board', o.steward ? list(o.boards) : []);
    add('office-jail', 'Jails', 'jails', list(o.jails));
    add('office-box', 'Drop Box', 'drop-box', list(o.courtBoxes));
    return out;
  }
  function officeOf(t, what) { return list((K.officePage() || {})[what]).filter(function (x) { return x.hold === t.hold; }); }

  /* An office is one character's (Patrick, 16 Oct): take it here. A role two accounts hold acts for neither (15 Oct). */
  function yours(t) {
    K.show(
      officeOf(t, 'toHold').map(function (t) {
        return K.sheet(String(t.role || t.office), t.by ? 'Held by ' + t.by + ', another of your characters' : 'Held by none of your characters yet', [
          K.line(K.press('Hold it here', function () {
            K.ask('Hold ' + t.role + ' with this character?', t.by ? t.by + ' gives it up.' : '', 'Hold it here', function () {
              K.officeSay('/office hold ' + t.office + ' ' + t.hold);
            });
          }, 'primary'))]);
      }),
      officeOf(t, 'clash').map(function (c) {
        return K.sheet(c.seat + ' of ' + (c.where || c.hold) + ', held twice', '', [el('div', 'desc', 'Another Discord account has the ' + c.seat + ' of ' + (c.where || c.hold) +
          ' role too, so neither of you acts as ' + c.seat + ' until staff take it from all but one. Staff have been told.')]);
      }));
  }

  // ------------------------------------------------------------ the drop box --
  function gold(n) { return K.number(n) + ' gold'; }
  function search() { return K.search('Find an item or name', at.find, function (words) { at.find = words; K.draw(true); }); }
  function records(box) {
    var rows = list(box.records).filter(function (r) { return K.fits(at.find, [r.who, r.what, r.note, r.forName]); });
    return rows.length ? K.table(['When', 'Who', 'Did', 'What'], rows.map(function (r) {
      return [K.day(r.at), r.who, r.act === 'out' ? el('span', 'bad', 'Took') : {in: 'Put in', rent: 'Marked rent paid', tax: 'Paid as tax'}[r.act] || '',
        [K.number(r.count) + ' ' + r.what, r.forName ? ', for ' + r.forName : '', r.note ? ', ' + r.note : '']];
    })) : K.none(at.find ? 'Nothing by that' : 'Nothing yet');
  }
  function fares(box) {
    if (!list(box.fares).length) return null;
    var rows = [];
    box.fares.forEach(function (f) {
      var open = at.open === f.key;
      rows.push({cells: [(open ? '\u25be ' : '\u25b8 ') + f.driver, f.rows.length + (f.rows.length === 1 ? ' fare' : ' fares'), gold(f.total)],
        pick: function () { at.open = open ? '' : f.key; K.draw(true); }});
      if (open) f.rows.forEach(function (r) { rows.push({on: true, cells: [el('span', 'dim under', r.route), el('span', 'dim', K.day(r.at)), K.number(r.count)]}); });
    });
    return [K.heading('Fares'), K.table(['Driver', 'Fares', 'Total'], rows)];
  }
  function inside(box) {
    var rows = list(box.rows).filter(function (r) { return K.fits(at.find, [r.who, r.what, r.forName, r.rentFor]); });
    var rent = rows.filter(function (r) { return r.rent || r.kind === 'stall-rent'; }), rest = rows.filter(function (r) { return rent.indexOf(r) < 0; });
    var coin = rest.filter(function (r) { return r.gold && !r.forName; }), things = rest.filter(function (r) { return coin.indexOf(r) < 0; });
    return K.beside([
      box.rent === null ? null : [K.heading('Rent'), rent.length ? K.table(['Who', 'For', 'Gold', 'When'], rent.map(function (r) { return [r.who, r.rentFor, K.number(r.count), K.day(r.at)]; })) : K.none('No rent in')],
      fares(box),
      coin.length ? [K.heading('Other gold'), K.pairs(coin.map(function (r) { return [el('span', '', r.who), gold(r.count)]; }))] : null
    ], [K.heading('Parcels, letters and drop-offs'), things.length ? K.table(['What', 'How many', 'From', 'For', 'When'], things.map(function (r) {
      return [r.what, K.number(r.count), r.who, r.forName || el('span', 'faint', 'The hold'), K.day(r.at)];
    })) : K.none('Empty')]);
  }
  function dropBox(t) {
    K.show.apply(null, officeOf(t, 'courtBoxes').map(function (box) {
      var kept = Array.isArray(box.records), on = kept && at.records;
      return [
        officeHead(box.hold, box.where + ' drop box', 'At the ' + box.where + ' board', box.gold === null || box.gold === undefined ? '' : K.stat('Gold: ' + K.number(box.gold)), K.stat('Take it at the board')),
        K.line(K.chips([['in', 'In the box']].concat(kept ? [['records', 'Records, ' + box.records.length]] : []), on ? 'records' : 'in', function (k) { at.records = k === 'records'; K.draw(true); }), null, search()),
        on ? records(box) : inside(box)];
    }));
  }

  K.css('#' + K.ID + ' .office-head{display:flex;align-items:center;gap:14px}#' + K.ID + ' td .under{padding-left:20px}');
  K.share({officeHead: officeHead, officeTabs: officeTabs, officeOf: officeOf});
  K.page({
    name: 'office', views: {office: yours, 'office-box': dropBox},
    left: function () { at = {find: '', records: false, open: ''}; },
    // How long ago a door was opened runs on this machine's clock: it is no reason to draw the page again.
    drawnFrom: function (t) {
      return t.source !== 'office' ? null : {data: JSON.parse(JSON.stringify(S.office, function (key, v) { return key === 'openedAge' ? undefined : v; }))};
    }
  });
})();
