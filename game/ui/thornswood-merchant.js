'use strict';
/*
  The guild trader panel.

  The server owns the purse, the shelf and the price. This page only draws
  what /merchant already checked and sends the same command back. It cannot
  move gold or goods. People cannot join the guild from here.
*/
(function () {
  if (window.thornswoodMerchant) { return; }
  var ID = 'ts-merchant';
  var data = null;
  var shown = false;
  var root = null;
  var gemChoices = {};
  var dismissed = null;
  var mode = "work", page = "buy", workPage = "offers", workChosen = false, search = "", clock = null, viewAt = 0;

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'merchant:' + what); }
    catch (e) { }
  }
  function net(line) {
    try {
      if (window.thornswoodNet && window.thornswoodNet.say) {
        return window.thornswoodNet.say(line) === true;
      }
    } catch (e) { }
    return false;
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  var CSS = [
    '#' + ID + '{position:fixed;inset:0;z-index:2147483000;display:none;background:rgba(0,0,0,.60);font:14px/1.5 "Segoe UI",Tahoma,sans-serif;color:#d9cfb4}',
    '#' + ID + '.on{display:grid;place-items:center}',
    '#' + ID + ' *{box-sizing:border-box;min-width:0}',
    '#' + ID + ' .panel{width:min(860px,calc(100vw - 48px));max-height:calc(100vh - 48px);display:grid;grid-template-rows:auto 1fr auto;background:#17140f;border:1px solid rgba(198,170,109,.55);border-radius:10px;box-shadow:0 30px 90px rgba(0,0,0,.65);overflow:hidden}',
    '#' + ID + ' .head{display:flex;align-items:center;gap:12px;padding:14px 18px;border-bottom:1px solid rgba(198,170,109,.22)}',
    '#' + ID + ' h2{margin:0;font:20px Georgia,"Palatino Linotype",serif;color:#f6e9c8;letter-spacing:.03em}',
    '#' + ID + ' .body{overflow:auto;padding:16px 18px;min-height:180px}',
    '#' + ID + ' .note{color:#c5b99c;margin:0 0 12px;font-size:13px}',
    '#' + ID + ' .rumour{color:#d9cfb4;margin:0 0 12px;font-size:13px;font-style:italic}',
    '#' + ID + ' .line{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:9px 13px;border:1px solid rgba(198,170,109,.16);background:rgba(0,0,0,.22);border-radius:7px;margin:0 0 8px}',
    '#' + ID + ' .nm{flex:1;min-width:115px}',
    '#' + ID + ' h3{font:15px Georgia,serif;color:#e9d19b;margin:14px 0 8px}',
    '#' + ID + ' .quest-copy{flex:1;min-width:220px}',
    '#' + ID + ' .quest-copy p{margin:3px 0;font-size:13px;line-height:1.5;color:#c5b99c}',
    '#' + ID + ' input,#' + ID + ' select{font:inherit;color:#f6e9c8;background:#17140f;border:1px solid #756341;padding:5px 8px;border-radius:5px;max-width:100%}',
    '#' + ID + ' input[type=number]{width:5em}',
    '#' + ID + ' button{font:inherit;cursor:pointer;border:1px solid rgba(198,170,109,.55);background:rgba(198,170,109,.08);border-radius:5px;color:#f6e9c8;padding:5px 13px;min-height:30px}',
    '#' + ID + ' button:disabled{opacity:.45;cursor:default}',
    '#' + ID + ' button:focus-visible,#' + ID + ' input:focus-visible,#' + ID + ' select:focus-visible{outline:2px solid #e9d19b;outline-offset:1px}',
    '#' + ID + ' button[aria-pressed=true]{background:#e9d19b;color:#1b1408;font-weight:600}',
    '#' + ID + ' .mode{display:flex;gap:6px;margin-bottom:12px}',
    '#' + ID + ' .tabs{display:flex;gap:5px;margin-bottom:12px}',
    '#' + ID + ' .tabs button{border-radius:999px}',
    '#' + ID + ' .foot{padding:12px 18px;border-top:1px solid rgba(198,170,109,.22);display:flex;gap:14px;align-items:center;flex-wrap:wrap}',
    '#' + ID + ' .foot b{color:#f6e9c8;font-size:16px}',
    '#' + ID + ' .empty{border:1px solid #aa7d58;color:#f0bd99;background:rgba(233,162,122,.08);padding:8px 12px;border-radius:6px;margin-bottom:8px}',
    '#' + ID + ' .price{color:#e9d19b;font-variant-numeric:tabular-nums}',
    '#' + ID + ' [hidden]{display:none!important}'
  ].join('\n');

  function build() {
    if (root) { return root; }
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.id = ID;
    root.innerHTML = '<div class="panel" role="dialog" aria-modal="true" aria-labelledby="' + ID + '-title"><div class="head"><h2 id="' + ID + '-title">Trader</h2><span style="flex:1"></span><input id="' + ID + '-search" placeholder="Find" aria-label="Find by name" style="width:170px"></div>' +
      '<div class="body" id="' + ID + '-body"></div>' +
      '<div class="foot"><span>Trader&#39;s purse</span><b id="' + ID + '-purse"></b><span>Your gold</span><b id="' + ID + '-gold"></b><span style="flex:1"></span>' +
      '<button id="' + ID + '-close">Step back</button></div></div>';
    document.body.appendChild(root);
    var input = root.querySelector('#' + ID + '-search');
    input.oninput = function () { search = String(input.value || '').toLowerCase(); filterRows(); };
    root.querySelector('#' + ID + '-close').onclick = function () { net('/merchant close'); close(); };
    document.addEventListener('keydown', function (ev) {
      if (!shown) { return; }
      if (ev.key === 'Escape') { ev.preventDefault(); net('/merchant close'); close(); }
    });
    return root;
  }
  function draw() {
    build();
    if (!data || data.open === false) { close(); return; }
    root.className = 'on';
    var was = shown;
    shown = true;
    root.querySelector('#' + ID + '-title').textContent =
      (data.trader || 'Trader') + (data.place ? ' at ' + data.place : '');
    root.querySelector('#' + ID + '-purse').textContent = (data.purse == null ? 'Unknown' : data.purse)+
      (data.reservedPurse?' ('+data.reservedPurse+' promised for work)':'');
    root.querySelector('#' + ID + '-gold').textContent = Number.isInteger(data.gold) ? String(data.gold) : 'Unknown';
    var body = '<div class="mode"><button data-mode="work" aria-pressed="'+(mode==='work')+'">Guild work</button><button data-mode="trade" aria-pressed="'+(mode==='trade')+'">Trade</button></div>';
    body += '<div data-section="work"'+(mode==='work'?'':' hidden')+'>';
    if (data.note) body += '<p class="note" role="status">' + esc(data.note) + '</p>';
    // What talk in the shop is of today: a place to find (#8113).
    if (data.rumour) body += '<p class="rumour">' + esc(data.rumour) + '</p>';
    // Offer only work the server says can be taken. Accepted work keeps its
    // return/leave controls even when its original requirements no longer hold.
    body += '<div class="tabs"><button data-work-page="offers" aria-pressed="'+(workPage==='offers')+'">Offered</button><button data-work-page="taken" aria-pressed="'+(workPage==='taken')+'">Taken</button></div>';
    var quests = (data.quests || []).filter(function (quest) {
      return workPage==='taken' ? quest.state==='open' : quest.canTake===true || quest.state==='cooldown';
    });
    body += '<h3>Work from the guild</h3>';
    if (!quests.length) {
      body += '<p class="note" role="status">'+(workPage==='taken'?'You have no accepted work here.':'I have nothing for you at the moment.')+'</p>';
    }
    for (var q = 0; q < quests.length; q++) {
      var quest = quests[q];
      var location = typeof quest.locations === 'string' ? quest.locations : Object.keys(quest.locations || {}).map(function(gem){
        return gem + ': ' + quest.locations[gem];
      }).join('; ');
      if (quest.gem && quest.locations && typeof quest.locations === 'object') location = quest.locations[quest.gem] || location;
      var status = quest.state === 'open' ? (quest.waiting?'Waiting for the saved trade.':quest.retired===true?'Accepted before this work was retired.':quest.kind==='commission'?'Accepted; payment reserved.':quest.kind==='lesson'?(quest.delve?(quest.count?'Defeated '+quest.kills+' of '+quest.count:'Expedition underway.'):'Lesson underway.'):quest.kind==='bakery'?'Ingredients issued.':quest.kind==='retrieval'?(quest.drawn>=1?'Item collected.':'Find the named item.'):quest.kind==='kill' ? 'Defeated '+quest.kills+' of '+quest.count :
        'Drawn ' + quest.drawn + ' of ' + quest.holds + (quest.gem ? ', ' + quest.gem : '')) :
        quest.state === 'cooldown' ? ('Returns in ' + quest.waitMinutes + ' minutes') : quest.state === 'locked' ? ('Requires ' + quest.who) :
        quest.state==='complete' ? 'Completed.' : quest.state==='unavailable' ? 'This work is unavailable.' : 'Available';
      var terms=quest.retired===true?'It is not turned in or paid.':quest.kind==='commission'?
        // The work line (quest.check) names the goods in plain English and
        // with their counts, so the terms say only what is paid and where it
        // goes (#8911). They used to repeat the goods as "2 Glass Shield; 2
        // Iron Arrow", a count before each singular record name.
        (quest.gold===null?'No submitted payment is available.':'Payment '+quest.gold+' gold.')+
        ' Return to this specialist. This work rests for '+quest.hours+' hours after the trade settles.':quest.kind==='retrieval' ?
        'Retrieve one item. Reward '+quest.gold+' gold. Return to the named specialist. Rests for '+quest.hours+' hours.':quest.kind==='kill' ? 'Defeat '+quest.count+' at this place. Reward '+quest.gold+' gold. '+
        (quest.exactMerchant?'Return to this specialist.':'Return to a guild trader in this hold.')+' Returns after '+quest.hours+' hours.' :
        quest.kind==='bakery'?'Reward '+quest.gold+' gold. The tavern provides ingredients once every '+quest.hours+' hours.':
        quest.kind==='lesson'?'Reward '+quest.gold+' gold'+(quest.gives?' and '+quest.gives:'')+'. '+
          (quest.once==='character'?'Once per character.':'Available once per account.'):
        'Draw up to '+quest.holds+', return '+quest.ask+' to finish, and keep the rest. Returns after '+quest.hours+' hours.';
      body += '<div class="line" data-row-key="quest:' + esc(quest.id) + '"><div class="quest-copy"><strong>' + esc(quest.name) + '</strong>' +
        '<p>' + esc(location) + '</p><p>'+esc(terms)+'</p>'+(quest.check?'<p>'+esc(quest.check)+'</p>':'')+(quest.state==='cooldown'&&Number.isSafeInteger(quest.waitUntil)?'<p data-due="'+quest.waitUntil+'" data-clock-label="'+(quest.left?'Again in ':'Back in ')+'">'+esc(status)+'</p>':'<p>'+esc(status)+'</p>')+
        (quest.recovery ? '<p>Leave this older work before taking it again. Its progress could not be verified.</p>' : '')+'</div>';
      if (quest.state === 'open') {
        var token=Number.isSafeInteger(quest.token) && quest.token>0 ? ' data-token="'+esc(quest.token)+'"' : '';
        body += '<button data-quest="' + esc(quest.id) + '" data-action="return"'+token + (quest.canReturn ? '' : ' disabled') + '>Turn in work</button>' +
          '<button data-quest="' + esc(quest.id) + '" data-action="abandon"'+token + (quest.canAbandon ? '' : ' disabled') + '>'+(quest.kind==='kill'||quest.kind==='commission'||quest.kind==='bakery'||quest.kind==='lesson'?'Leave work':'Give back and leave')+'</button>';
      } else if (quest.state!=='complete' && quest.state!=='cooldown') {
        var gems = quest.gems || [], chosen = gemChoices[quest.id] || '';
        if (gems.length) {
          body += '<select data-gem="' + esc(quest.id) + '" aria-label="Gem for ' + esc(quest.name) + '"' + (quest.canTake ? '' : ' disabled') + '><option value="">Choose a gem</option>';
          for (var g = 0; g < gems.length; g++) body += '<option value="' + esc(gems[g]) + '"' + (chosen === gems[g] ? ' selected' : '') + '>' + esc(gems[g]) + '</option>';
          body += '</select>';
        }
        var quote=quest.kind==='commission'&&typeof quest.quoteToken==='string'&&/^[0-9a-f]{64}$/.test(quest.quoteToken)?' data-token="'+esc(quest.quoteToken)+'"':
          quest.kind==='commission'&&Number.isSafeInteger(quest.quotedUnit)&&quest.quotedUnit>=0?' data-token="'+esc(quest.quotedUnit)+'"':'';
        body += '<button data-quest="' + esc(quest.id) + '" data-action="take"'+quote+' data-ready="' + (quest.canTake ? 'yes' : 'no') + '"' +
          (quest.canTake && (!gems.length || chosen) ? '' : ' disabled') + '>Take work</button>';
      }
      body += '</div>';
    }
    body += '</div><div data-section="trade"'+(mode==='trade'?'':' hidden')+'><div class="tabs"><button data-page="buy" aria-pressed="'+(page==='buy')+'">Buy</button><button data-page="sell" aria-pressed="'+(page==='sell')+'">Sell</button><button data-page="supply" aria-pressed="'+(page==='supply')+'">Supply</button></div><div data-section="sell"'+(page==='sell'?'':' hidden')+'>';
    if (Number.isInteger(data.purse) && data.purse - (data.reservedPurse || 0) <= 0) body += '<div class="empty">The trader&#39;s purse is empty.</div>';
    body += '<h3>Sell from your pack</h3>';
    var rows = data.offers || [];
    var saleCount = 0;
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (!Number.isInteger(row.maxSell) || row.maxSell < 1) continue;
      saleCount++;
      body += tradeLine(row, 'sell', row.maxSell);
    }
    if (!saleCount) body += '<p class="note" role="status">' + esc(data.sellReason || 'This trader cannot buy anything from your pack right now.') + '</p>';
    // Pieces of these goods that are not the plain piece stay in the pack (#4721).
    if (data.keptNote) body += '<p class="note">' + esc(data.keptNote) + '</p>';
    body += '</div><div data-section="buy"'+(page==='buy'?'':' hidden')+'><h3>Buy from their shelf</h3>';
    var shelfCount = 0;
    for (var j = 0; j < rows.length; j++) {
      var shelf = rows[j];
      if (!Number.isInteger(shelf.sell) || shelf.sell < 0 || !(shelf.stock > 0)) continue;
      shelfCount++;
      body += tradeLine(shelf, 'buy', Math.min(shelf.stock, 100000));
    }
    if (!shelfCount) body += '<p class="note">This trader has no goods for sale.</p>';
    body += '</div><div data-section="supply"'+(page==='supply'?'':' hidden')+'><h3>Supply</h3>';
    var supply = data.supply || [];
    for (var s = 0; s < supply.length; s++) {
      if (!supply[s].ready && !supply[s].waitUntil) continue;
      body += '<div class="line" data-row-key="supply:' + esc(supply[s].name) + '"><span class="nm">Supply ' + esc(supply[s].count) + ' ' + esc(supply[s].name) +
        ' for ' + esc(supply[s].pay) + ' gold</span><span>Pack '+esc(supply[s].carried)+'</span>' +
        (supply[s].waitUntil?'<span data-due="'+Number(supply[s].waitUntil)+'"></span>':'') +
        '<button data-verb="supply" data-name="' + esc(supply[s].name) + '" data-price="' + supply[s].unit + '"' + (data.canTrade && supply[s].ready ? '' : ' disabled') + '>Turn in</button></div>';
    }
    body += '</div></div>';
    var host = root.querySelector('#' + ID + '-body');
    // In place, so a count being typed and its focus outlast the update (#4475).
    if (window.thornswoodDialog) window.thornswoodDialog.patch(host, body, data.sessionId || 'legacy'); else host.innerHTML = body;
    var buttons = host.querySelectorAll('button');
    for (var b = 0; b < buttons.length; b++) {
      buttons[b].onclick = function (ev) {
        var el = ev.currentTarget;
        var nextMode = el.getAttribute('data-mode'), nextPage = el.getAttribute('data-page'), nextWork = el.getAttribute('data-work-page');
        if (nextWork) { workPage=nextWork; workChosen=true; draw(); return; }
        if (nextMode) { mode = nextMode; draw(); return; }
        if (nextPage) { page = nextPage; draw(); return; }
        var questId = el.getAttribute('data-quest');
        if (questId) {
          // Availability comes from the server view. Chat transport has no
          // per-command acknowledgement, so it cannot own a pending button.
          var token=el.getAttribute('data-token');
          net('/merchant quest ' + el.getAttribute('data-action') + ' ' + questId +
            (token ? ' @'+token : gemChoices[questId] ? ' ' + gemChoices[questId] : ''));
          return;
        }
        var verb = el.getAttribute('data-verb');
        var name = el.getAttribute('data-name');
        if (verb === 'supply') net('/merchant supply @' + el.getAttribute('data-price') + ' ' + name);
        else {
          var input = document.getElementById(el.getAttribute('data-count'));
          var count = input ? Number(input.value) : 0;
          if (!Number.isInteger(count) || count < 1 || count > Number(input.max)) {
            if (input) { input.setCustomValidity('Choose a whole count from 1 to ' + input.max + '.'); input.reportValidity(); }
            return;
          }
          input.setCustomValidity('');
          net('/merchant ' + verb + ' ' + count + ' @' + el.getAttribute('data-price') + ' ' + name);
        }
      };
    }
    var selects = host.querySelectorAll('select[data-gem]');
    for (var c = 0; c < selects.length; c++) {
      selects[c].onchange = function(ev) {
        var el = ev.currentTarget, id = el.getAttribute('data-gem');
        gemChoices[id] = el.value;
        var take = host.querySelector('button[data-quest="' + id + '"][data-action="take"]');
        if (take) take.disabled = take.getAttribute('data-ready') !== 'yes' || !el.value;
      };
    }
    var countFields = host.querySelectorAll('input[type=number]');
    for (var c=0;c<countFields.length;c++) {
      countFields[c].oninput = updateTotal;
      updateTotal({currentTarget:countFields[c]});
    }
    filterRows(); tick();
    if (!clock && typeof setInterval === 'function') clock = setInterval(tick, 1000);
    if (!was && window.thornswoodDialog) window.thornswoodDialog.open(root.querySelector('.panel'), root.querySelector('h2'));
    tell('opened');
  }
  // A line is known by what it sells, not where it is in the list, so a
  // count typed into it stays with that item when the list changes (#4475).
  function named(name) {
    return String(name).replace(/[^A-Za-z0-9]/g, function (c) { return '_' + c.charCodeAt(0).toString(16); });
  }
  function tradeLine(row, verb, maximum) {
    var countId = ID + '-' + verb + '-' + named(row.name);
    var selling = verb === 'sell';
    return '<div class="line" data-row-key="' + verb + ':' + esc(row.name) + '"><span class="nm">' + esc(row.name) + '</span>' +
      '<span>' + esc(selling ? row.buy : row.sell) + ' gold each</span>' +
      '<span>' + (selling ? 'Pack ' + esc(row.carried) : 'Shelf ' + esc(row.stock)) + '</span>' +
      '<label for="' + countId + '">Count</label><input id="' + countId + '" type="number" min="1" max="' + maximum + '" step="1" value="1" aria-label="' +
      (selling ? 'Sell count for ' : 'Buy count for ') + esc(row.name) + '"><span class="price" data-total="'+esc(countId)+'" data-unit="'+esc(selling ? row.buy : row.sell)+'">'+esc(selling ? row.buy : row.sell)+' gold</span>' +
      '<button data-verb="' + verb + '" data-name="' + esc(row.name) + '" data-price="' + (selling ? row.buy : row.sell) + '" data-count="' + countId + '"' +
      (data.canTrade ? '' : ' disabled') + '>' + (selling ? 'Sell' : 'Buy') + '</button></div>';
  }
  function updateTotal(event) {
    var field=event.currentTarget;
    var total=root.querySelector('[data-total="'+field.id+'"]');
    if (!total) return;
    var count=Number(field.value), unit=Number(total.getAttribute('data-unit'));
    total.textContent=Number.isInteger(count)&&count>=1&&count<=Number(field.max)?String(count*unit)+' gold':'-';
  }
  function filterRows() {
    if (!root) return;
    var rows = root.querySelectorAll('[data-row-key]');
    for (var i=0;i<rows.length;i++) rows[i].hidden = !!search && String(rows[i].textContent || '').toLowerCase().indexOf(search)<0;
  }
  function tick() {
    if (!root || !shown) return;
    var rows = root.querySelectorAll('[data-due]');
    var at = Number(data.at) + Math.max(0,Date.now()-viewAt);
    for (var i=0;i<rows.length;i++) {
      var remaining = Math.max(0,Math.ceil((Number(rows[i].getAttribute('data-due'))-at)/1000));
      var h=Math.floor(remaining/3600), min=Math.floor(remaining%3600/60), sec=remaining%60;
      rows[i].textContent = remaining?(rows[i].getAttribute('data-clock-label')||'Again in ')+h+'h '+min+'m '+sec+'s':'Check again';
    }
  }
  function open() { dismissed=null; draw(); }
  function close() {
    if (data && data.open !== false) dismissed=data.sessionId || 'legacy';
    if (root) root.className = '';
    if (shown) tell('closed');
    shown = false;
    if (clock && typeof clearInterval === "function") clearInterval(clock);
    clock = null;
  }
  function setData(next) {
    var oldSession = data && data.sessionId;
    data = next || null;
    viewAt = Date.now();
    if (data && data.sessionId !== oldSession) { mode = "work"; page = "buy"; workPage = "offers"; workChosen=false; search = ""; if(root) root.querySelector("#"+ID+"-search").value = ""; }
    if(data && !workChosen) {
      var work=data.quests||[];
      workPage=work.some(q=>q.state==='open')&&!work.some(q=>q.canTake||q.state==='cooldown')?'taken':'offers';
    }
    if (!data || data.open === false) close();
    else if (dismissed !== (data.sessionId || 'legacy')) draw();
  }
  window.thornswoodMerchant = { open: open, close: close, setData: setData, isOpen: function () { return shown; } };
  tell('ready');
})();
