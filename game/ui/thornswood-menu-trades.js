'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, People, Trade log: every trade, with its search.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var net = K.net, el = K.el, cap = K.cap, drawFoot = K.drawFoot, draw = K.draw;

  var tradeFilters = {q:'',flagged:false,days:1,kind:''}, tradeDetails = -1, tradeRequested = 0;

  function requestTradeLog() {
    var now=Date.now();
    if(now-tradeRequested<1000){S.status='Wait a second before searching again.';S.statusKind='no';drawFoot();return;}
    if(net('/menustaff tradelog '+encodeURIComponent(JSON.stringify(tradeFilters)))){tradeRequested=now;tradeDetails=-1; if(S.view)S.view.tradeLog=null;}
    else {S.status='Could not request the trade log.';S.statusKind='no';drawFoot();}
  }
  function tradeLogView() {
    var data=S.view&&S.view.tradeLog, form=el('div','row');
    if(data&&(!S.character||!S.character.identity||Number(data.profile)!==Number(S.character.identity.profile)))data=null;
    var q=el('input');q.type='search';q.placeholder='Name, item or number';q.maxLength=64;q.value=tradeFilters.q;
    q.setAttribute('aria-label','Search trade log');q.oninput=function(){tradeFilters.q=q.value;};
    var period=el('select'),kind=el('select'),flag=el('input');period.setAttribute('aria-label','Trade log period');kind.setAttribute('aria-label','Trade log category');flag.type='checkbox';flag.checked=tradeFilters.flagged;
    [[1,'Last 24 hours'],[7,'Last 7 days'],[30,'Last 30 days'],[90,'Last 90 days']].forEach(function(p){var o=el('option','',p[1]);o.value=p[0];period.appendChild(o);});
    [['','Everything'],['trade','Player trades'],['sale','Company sales'],['take','Taken or picked up'],['drop','Dropped'],['put','Stored'],['takeback','Taken back'],['staff','Guild traders, by staff']].forEach(function(p){var o=el('option','',p[1]);o.value=p[0];kind.appendChild(o);});
    period.value=String(tradeFilters.days);kind.value=tradeFilters.kind;
    period.onchange=function(){tradeFilters.days=Number(period.value);};kind.onchange=function(){tradeFilters.kind=kind.value;};flag.onchange=function(){tradeFilters.flagged=flag.checked;};
    var flagged=el('label','','Flagged only ');flagged.appendChild(flag);
    var search=el('button','tsbtn primary','Search');search.onclick=function(){requestTradeLog();draw(true);};
    q.onkeydown=function(e){if(e.key==='Enter'){e.preventDefault();search.click();}};
    [kind,period,q,flagged,search].forEach(b=>form.appendChild(b));S.elBody.appendChild(form);
    if(!data||JSON.stringify(data.query)!==JSON.stringify(tradeFilters)){S.elBody.appendChild(el('p','dim',tradeRequested&&Date.now()-tradeRequested<8000?'Loading…':'Search for transactions.'));return;}
    if(data.error){S.elBody.appendChild(el('p','said no',data.error));return;}
    var rows=data.rows||[],table=el('table'),head=el('tr');
    ['When','From','To','What','Gold','Where'].forEach(x=>head.appendChild(el('th','',x)));table.appendChild(head);
    function who(p,fallback){return p?(p.name||'Character')+' #'+p.pid:(fallback||'—');}
    function items(list){return (list||[]).map(t=>String(t.c)+' '+String(t.n||t.desc)).join(', ');}
    rows.forEach(function(row,index){
      var tr=el('tr'),when=el('td','dim',new Date(row.at).toLocaleString());
      var detail=el('button','tsbtn',row.flagged?'Flagged · Details':'Details');detail.onclick=function(){tradeDetails=tradeDetails===index?-1:index;draw(true);};when.appendChild(detail);tr.appendChild(when);
      tr.appendChild(el('td','',who(row.from,row.source)));tr.appendChild(el('td','',who(row.to,row.source)));
      var what=items(row.things), reverse=items(row.backThings);tr.appendChild(el('td','',what||cap(row.kind)));
      tr.appendChild(el('td','',String(row.gold||0)));tr.appendChild(el('td','dim',String(row.where||'')));table.appendChild(tr);
      if(tradeDetails===index){
        var d=el('tr'),cell=el('td');cell.colSpan=6;
        cell.appendChild(el('div','name',cap(row.kind)+(row.flagged?' · Flagged':'')));
        if(row.source)cell.appendChild(el('div','dim',row.source));
        if(reverse||row.backGold)cell.appendChild(el('div','','Return: '+[reverse,row.backGold?row.backGold+' gold':''].filter(Boolean).join(' · ')));
        if(row.from&&row.from.account)cell.appendChild(el('div','dim','From account '+row.from.account));
        if(row.to&&row.to.account)cell.appendChild(el('div','dim','To account '+row.to.account));
        d.appendChild(cell);table.appendChild(d);
      }
    });
    S.elBody.appendChild(table);
    if(!rows.length)S.elBody.appendChild(el('p','dim','No matching transactions.'));
    if(data.more)S.elBody.appendChild(el('p','dim','More results available. Narrow your search.'));
  }

  function forget() { tradeDetails = -1; tradeRequested = 0; tradeFilters = {q:'',flagged:false,days:1,kind:''}; }
  function asked(t) { if (t.key !== 'staff-trade-log') return false; requestTradeLog(); draw(true); return true; }
  K.page({
    name: 'trades', views: {'via:tradeLog': tradeLogView}, chosen: asked, opened: asked,
    character: function (next, before) {
      if (!next || next.creating || !next.identity || Number(next.identity.profile) !== Number(before && before.identity && before.identity.profile)) {
        if (S.view) S.view.tradeLog = null;
        forget();
      }
    },
    data: function (before) {
      if (K.hasTab(S.view, 'staff-trade-log')) { if (!S.view.tradeLog && before && before.tradeLog) S.view.tradeLog = before.tradeLog; }
      else forget();
    }
  });
})();
