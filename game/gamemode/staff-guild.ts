// ==== thornswood staff guild page ====
/*
  THE MERCHANT'S GUILD PAGE (Esc, Staff, Economy) and what every staff page
  that is drawn from its own view shares.

  The page shows the 60 guild traders: each one's purse, its shelf, what it
  buys and sells at, and the quests it gives. Staff change a trader's prices,
  which hold until the next price list in its hold's box (thornswoodBooks,
  setTraderPrices), and what guild work pays for each good (/book reward).
  Admins put gold and goods in a trader or take them out (staffChange in
  game/merchant-trading.js): made new, and in the trade log.

    /staffguild view                       the page, no trader picked
    /staffguild pick <"reference">         one trader
    /staffguild find <"words">             the goods the picked trader deals in
    /staffguild save [reference, revision, [[row, count]], [[good, count]], [[good, buys at, sells at]]]
    /staffguild gold [reference, revision, gold]
    /staffguild pay [[good's record, gold, or null for its starting price], ...]
    /staffguild goto <"reference">
    /staffguild close
*/
(function () {
  'use strict';
  var g = globalThis;

  /*
    A STAFF PAGE'S VIEW. Whoever opened it gets it, and gets it again within a
    second when anything on it changed, until they close it, leave, or lose the
    permission. spec:
      property   the owner's property the view goes out on
      api        the menu's function that takes it
      describe   function (row): the view for { pid, actor, ask }
      allowed    function (pid)
  */
  function staffPage(spec) {
    var viewers = {}, stamp = Date.now();
    function send(actor, view) { view.at = ++stamp; mp.set(actor, spec.property, view); }
    function show(actor, said, ok, extra) {
      var row = viewers[actor];
      if (!row) { return; }
      var view = spec.describe(row);
      row.shown = JSON.stringify(view);
      if (said) { view.said = String(said); view.ok = ok !== false; }
      Object.assign(view, extra || {});
      view.allowed = true; view.profile = row.pid;
      send(actor, view);
    }
    /* An answer to one question the page asked. The page keeps the view it has. */
    function answer(actor, what) {
      if (viewers[actor]) { send(actor, Object.assign({ part: true, allowed: true, profile: viewers[actor].pid }, what)); }
    }
    function open(actor, pid, ask) {
      var life = typeof mp.getActorRuntimeIdentity === 'function' ? mp.getActorRuntimeIdentity(actor) : '';
      viewers[actor] = { pid: pid, actor: actor, life: life, ask: ask || {}, shown: viewers[actor] ? viewers[actor].shown : '' };
      return viewers[actor];
    }
    function watch() {
      var online = mp.get(0, 'onlinePlayers') || [];
      Object.keys(viewers).forEach(function (key) {
        var actor = Number(key), row = viewers[key];
        try {
          if (online.indexOf(actor) < 0 || Number(mp.get(actor, 'profileId')) !== row.pid ||
              row.life && mp.getActorRuntimeIdentity(actor) !== row.life) { delete viewers[key]; return; }
          if (!spec.allowed(row.pid)) { delete viewers[key]; send(actor, { allowed: false, profile: row.pid }); return; }
          if (JSON.stringify(spec.describe(row)) !== row.shown) { show(actor); }
        } catch (error) { delete viewers[key]; log(spec.property + ' could not be shown again and is closed: ' + error); }
      });
    }
    mp.makeProperty(spec.property, { isVisibleByOwner: true, isVisibleByNeighbors: false, updateNeighbor: '',
      updateOwner: '(function(){try{var d=ctx.value,st=ctx.state;if(!d||!st||st.' + spec.property + '===d.at)return;st.' + spec.property +
        '=d.at;ctx.sp.browser.executeJavaScript("if(window.thornswoodMenu)window.thornswoodMenu.' + spec.api +
        '("+JSON.stringify(d)+")");}catch(e){ctx.sp.printConsole("' + spec.property + ' delivery failed: "+e);}})();' });
    var timers = g.__thornswoodStaffPageTimers || (g.__thornswoodStaffPageTimers = {});
    if (timers[spec.property]) { clearInterval(timers[spec.property]); }
    timers[spec.property] = setInterval(guard(spec.property + ' viewers', watch), 1000);
    return { open: open, show: show, answer: answer, viewer: function (actor) { return viewers[actor] || null; },
      close: function (actor) { delete viewers[actor]; }, watch: watch };
  }
  g.__thornswoodStaffPage = staffPage;

  /* The JSON after '/word verb ', as the menu wrote it, or undefined. */
  function payload(cmd, word, verb) {
    var text = String(cmd && cmd.text || ''), lead = word + ' ' + verb + ' ';
    if (text.length > 25000 || text.indexOf(lead) !== 0) { return undefined; }
    try { return JSON.parse(text.slice(lead.length)); } catch (e) { return undefined; }
  }
  g.__thornswoodStaffPayload = payload;

  var TRADERS = table('MERCHANT_TRADERS').byRef;
  var ORDER = Object.keys(TRADERS).sort(function (a, b) {
    return String(TRADERS[a].hold).localeCompare(TRADERS[b].hold) || TRADERS[a].role.localeCompare(TRADERS[b].role);
  });
  var HOLD = { 'the Rift': 'The Rift', 'the Reach': 'The Reach', 'the Pale': 'The Pale' };

  function permit(pid, tier) {
    var policy = g.__thornswoodStaffPermissions;
    return !!policy && policy.allows(pid, 'rules', tier || 'staff');
  }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function trader(ref) { return typeof ref === 'string' && own(TRADERS, ref) ? TRADERS[ref] : null; }
  function holdOf(row) { return HOLD[row.hold] || row.hold; }
  function label(ref) { var row = TRADERS[ref]; return row ? row.role + ', ' + row.locationName : ''; }
  function idOfTrader(ref) { return Number(mp.getIdFromDesc(ref)) || 0; }
  g.__thornswoodGuildTraders = { order: ORDER, row: trader, label: label, hold: holdOf, id: idOfTrader };

  /* Where a trader's prices come from, in words. */
  function pricesFrom(row) {
    var books = g.__thornswoodBooks, n = books ? books.listsIn(row.bookHold) : 0;
    return n ? n + (n === 1 ? ' price list, ' : ' price lists, ') + holdOf(row) : 'No price list in ' + holdOf(row) + '; the other holds\' lists';
  }

  function wares(ref, row, ledger) {
    var books = g.__thornswoodBooks, seen = {}, out = [];
    function price(name) { return books ? books.priceAt(row.bookHold, name, ref) : { buy: null, sell: null, from: '' }; }
    ledger.stock.forEach(function (held, i) {
      var p = price(held.name);
      seen[held.name.toLowerCase()] = true;
      out.push({ i: i, name: held.name, has: held.count, buy: p.buy, sell: p.sell, from: p.from });
    });
    (books ? books.staffPrices(ref) : []).forEach(function (p) {
      if (!seen[p.name.toLowerCase()]) { out.push({ i: -1, name: p.name, has: 0, buy: p.buy, sell: p.sell, from: 'staff' }); }
    });
    return out;
  }

  function describe(viewer) {
    var merchants = g.__thornswoodNpcMerchants, quests = g.__thornswoodStaffQuests, books = g.__thornswoodBooks;
    var kept = {}, view = { edit: permit(viewer.pid, 'admin'), canGo: !!g.__thornswoodStaffPermissions.allows(viewer.pid, 'movement', 'staff') };
    (merchants ? merchants.staffRoster() : []).forEach(function (r) { kept[r.reference] = r; });
    view.traders = ORDER.map(function (ref) {
      var row = TRADERS[ref], state = kept[ref];
      return { ref: ref, name: row.name, trade: row.role, town: row.locationName, hold: holdOf(row),
        purse: state ? state.purse : null, wares: state ? state.wares : null };
    });
    view.quests = quests ? quests.count() : 0;
    view.pay = books ? books.rewards() : [];
    var row = trader(viewer.ask.ref), ledger = row && merchants && merchants.staffLedgerView(viewer.ask.ref);
    if (ledger) {
      view.trader = { ref: viewer.ask.ref, name: row.name, trade: row.role, town: row.locationName, hold: holdOf(row),
        purse: ledger.purse, revision: ledger.revision || 0, pending: ledger.pending, from: pricesFrom(row),
        wares: wares(viewer.ask.ref, row, ledger), quests: quests ? quests.of(viewer.ask.ref) : [] };
    }
    return view;
  }

  var page = staffPage({ property: 'thornswoodStaffGuild', api: 'setStaffGuild', describe: describe, allowed: function (pid) { return permit(pid); } });

  /* The goods one trader deals in whose names have the words in them. */
  function find(ref, words) {
    var look = g.__thornswoodLookups, trading = g.__thornswoodMerchantTrade, q = String(words || '').trim().slice(0, 60);
    if (!q || !look || !trading) { return { q: q, rows: [] }; }
    return { q: q, rows: look.searchThings(q).filter(function (hit) {
      var id = Number(mp.getIdFromDesc(hit.desc)) || 0;
      return id && (trading.allows(ref, 'sell', id) || trading.allows(ref, 'buy', id));
    }).slice(0, 12).map(function (hit) { return { id: hit.desc, name: hit.name }; }) };
  }

  function whole(n) { return n === null || Number.isSafeInteger(n) && n >= 0 && n <= 2147483647; }
  function moves(moved) {
    return moved.map(function (m) { return (m.count > 0 ? '+' : '') + m.count + ' ' + m.name; }).join(', ');
  }

  function save(ask, pid, actor, me, mayStock, caller) {
    var ref = ask[0], row = trader(ref), counts = ask[2], add = ask[3], prices = ask[4];
    if (!row || !Number.isSafeInteger(ask[1]) || ![counts, add, prices].every(Array.isArray) ||
        !counts.every(function (c) { return Array.isArray(c) && Number.isInteger(c[0]) && Number.isInteger(c[1]); }) ||
        !add.every(function (a) { return Array.isArray(a) && typeof a[0] === 'string' && Number.isInteger(a[1]) && a[1] >= 0; }) ||
        !prices.every(function (p) { return Array.isArray(p) && typeof p[0] === 'string' && whole(p[1]) && whole(p[2]); })) {
      return { ok: false, why: 'That could not be read. Nothing changed.' };
    }
    var books = g.__thornswoodBooks, trading = g.__thornswoodMerchantTrade, said = [];
    if (!books || !trading) { return { ok: false, why: 'The traders are not running.' }; }
    for (var i = 0; i < prices.length; i++) {
      var hit = g.__thornswoodResolveItem(prices[i][0]);
      if (!hit.baseId || !trading.allows(ref, 'buy', hit.baseId) && !trading.allows(ref, 'sell', hit.baseId)) {
        return { ok: false, why: 'This trader does not deal in ' + prices[i][0] + '. Nothing changed.' };
      }
    }
    var goods = add.filter(function (a) { return a[1] > 0; });
    if (counts.length || goods.length) {
      if (!mayStock) { return { ok: false, why: 'Only an admin changes what a trader has. Nothing changed.' }; }
      var done = trading.staffChange(idOfTrader(ref), ref, ask[1],
        { counts: counts, add: goods.map(function (a) { return { name: a[0], count: a[1] }; }) }, caller);
      if (!done.ok) { return done; }
      if (done.moved.length) {
        said.push(moves(done.moved));
        g.__thornswoodLedger.trader(actor, label(ref), 0, done.moved);
      }
    }
    if (prices.length) {
      var why = books.setTraderPrices(ref, row.bookHold, prices.map(function (p) { return { name: p[0], buy: p[1], sell: p[2] }; }));
      if (why) {
        if (said.length) { g.__thornswoodStaff.record('trader', pid, me, 0, '', label(ref) + ': ' + said.join('; '), 0, { from: 'game', trader: ref }); }
        return { ok: false, why: why + (said.length ? ' The wares were saved.' : '') };
      }
      said.push(prices.map(function (p) {
        return p[0] + (p[1] === null && p[2] === null ? ' back on the price lists' : ' buys at ' + p[1] + ', sells at ' + p[2]);
      }).join(', '));
    }
    if (said.length) { g.__thornswoodStaff.record('trader', pid, me, 0, '', label(ref) + ': ' + said.join('; '), 0, { from: 'game', trader: ref }); }
    return { ok: true };
  }

  function command(cmd, word, parts, pid, actor) {
    if (word !== '/staffguild') { return false; }
    var staff = g.__thornswoodStaff, verb = String(parts[1] || 'view');
    if (verb === 'close') { page.close(actor); return true; }
    var refused = staff.authorizeTool(cmd, pid, actor, 'staff');
    if (refused) { staff.tell(pid, refused); return true; }
    var held = page.viewer(actor), ask = payload(cmd, word, verb), me = staff.nameOf(actor);
    var viewer = page.open(actor, pid, held && held.pid === pid ? held.ask : {}), admin = permit(pid, 'admin');
    var caller = function () { return page.viewer(actor) === viewer && !staff.authorizeTool(cmd, pid, actor, 'admin'); };
    if (verb === 'pick') { viewer.ask = { ref: trader(ask) ? ask : '' }; page.show(actor); return true; }
    if (verb === 'find') { page.answer(actor, { found: find(viewer.ask.ref, ask) }); return true; }
    if (verb === 'save' && Array.isArray(ask) && ask.length === 5) {
      var saved = save(ask, pid, actor, me, admin, caller);
      page.show(actor, saved.ok ? 'Saved.' : saved.why, saved.ok, { saved: saved.ok ? ask[0] : '' });
      return true;
    }
    if (verb === 'gold' && Array.isArray(ask) && ask.length === 3) {
      var row = trader(ask[0]), trading = g.__thornswoodMerchantTrade, done;
      if (!admin) { done = { ok: false, why: 'Only an admin changes what a trader has.' }; }
      else if (!row || !trading || !Number.isSafeInteger(ask[2]) || !ask[2]) { done = { ok: false, why: 'Enter a whole number of gold.' }; }
      else { done = trading.staffChange(idOfTrader(ask[0]), ask[0], ask[1], { gold: ask[2] }, caller); }
      if (done.ok) {
        g.__thornswoodLedger.trader(actor, label(ask[0]), ask[2], []);
        staff.record('trader', pid, me, 0, '', label(ask[0]) + ': ' + (ask[2] > 0 ? ask[2] + ' gold added' : -ask[2] + ' gold taken'), 0, { from: 'game', trader: ask[0] });
      }
      page.show(actor, done.ok ? (ask[2] > 0 ? ask[2] + ' gold added to' : -ask[2] + ' gold taken from') + ' the ' + label(ask[0]) + '.' : done.why, done.ok);
      return true;
    }
    if (verb === 'pay' && Array.isArray(ask) && ask.length && ask.length <= 400) {
      var books = g.__thornswoodBooks, why = books ? '' : 'The books are not running.', set = [];
      ask.forEach(function (row) {
        if (why) { return; }
        why = Array.isArray(row) && row.length === 2 ? books.setReward(row[0], row[1]) : 'That could not be read.';
        if (!why) { set.push(books.rewardPrice(row[0])); }
      });
      if (set.length) {
        staff.record('settings', pid, me, 0, '', 'Guild work pays ' + set.map(function (p) { return p.gold + ' gold for ' + p.name; }).join(', '), 0, { from: 'game' });
      }
      page.show(actor, why || 'Saved.', !why, { saved: why ? '' : 'pay' });
      return true;
    }
    if (verb === 'goto') {
      var to = trader(ask), id = to ? idOfTrader(ask) : 0;
      if (id) { staff.goToSpot(cmd, pid, actor, { desc: mp.get(id, 'worldOrCellDesc'), pos: mp.get(id, 'pos'), rot: [0, 0, 0] }, 'the ' + label(ask)); }
      return true;
    }
    page.show(actor);
    return true;
  }
  g.__thornswoodCommandTools.register('staff-guild', { command: command,
    help: [{ word: '/staffguild', page: true, role: 'staff', syntax: '/staffguild view', text: 'The Merchant\'s Guild page in Esc: traders, their purses, wares and prices.' }] });
  g.__thornswoodStaffGuild = { command: command, describe: describe, page: page };
})();
// ==== end thornswood staff guild page ====
