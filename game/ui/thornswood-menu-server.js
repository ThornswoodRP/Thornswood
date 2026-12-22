'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, Server: the server's health, and the restart with its countdown.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var net = K.net, el = K.el, drawFoot = K.drawFoot, officeButton = K.officeButton, officeRow = K.officeRow,
      confirmChoice = K.confirmChoice;

  var restartMinutes='10', restartReason='';
  function restartView() {
    var page=S.view&&S.view.restart;if(!page)return;
    var card=el('div','card');card.appendChild(el('div','name','Dev restart'));
    if(S.view.said)card.appendChild(el('div','said'+(S.view.ok===false?' no':''),S.view.said));
    if(page.receipt){officeRow(card,'Status',String(page.receipt.state||''),[]);card.appendChild(el('div','desc',String(page.receipt.message||'')));}
    if(!page.ready)card.appendChild(el('div','said no','Box unavailable'));
    var minutes=el('input'),reason=el('input');minutes.type='number';minutes.min='1';minutes.max='30';minutes.value=restartMinutes;minutes.setAttribute('aria-label','Restart minutes');minutes.oninput=function(){restartMinutes=minutes.value;};
    reason.value=restartReason;reason.maxLength=100;reason.setAttribute('aria-label','Restart reason');reason.oninput=function(){restartReason=reason.value;};
    var active=page.receipt&&['queued','countdown','restarting'].indexOf(page.receipt.state)>=0;
    var count=el('button','tsbtn primary','Count down');count.disabled=!page.ready||!!active;
    count.onclick=function(){var n=Number(restartMinutes),why=restartReason.trim();if(!Number.isInteger(n)||n<1||n>30||!why){S.status='Enter minutes and a reason.';drawFoot();return;}confirmChoice('Restart Dev in '+n+' minutes?', 'The box will verify and announce the restart.',function(){net('/menustaff restartdev '+n*60+' '+encodeURIComponent(why));restartReason='';});};
    var refresh=el('button','tsbtn','Refresh');refresh.onclick=function(){net('/menustaff view');};
    officeRow(card,'Minutes','',[minutes]);officeRow(card,'Reason','',[reason]);officeRow(card,'','',[refresh,count]);S.elBody.appendChild(card);
  }
  function serverHealthView() {
    var d=S.view&&S.view.health;if(!d)return;
    var card=el('div','card');card.appendChild(el('div','name',(d.server||'Current server').toUpperCase()));
    var fmtValue=function(n,unit){return Number.isFinite(n)?n+unit:'Unavailable';};
    var up=Number.isFinite(d.uptime)?Math.floor(d.uptime/3600)+'h '+Math.floor(d.uptime%3600/60)+'m':'Unavailable';
    var s=d.sample||{},loop=s.loop||{};
    [['Uptime',up],['People online',String(d.online)],['Memory (process)',fmtValue(d.rssMB,' MB')],['CPU (one core)',fmtValue(s.cpu,'%')],['Event loop busy',s.busy||'Unavailable'],['Gamemode CPU',fmtValue(s.gameMode,'%')],['Loop delay p50',fmtValue(loop.p50,' ms')],['Loop delay p99',fmtValue(loop.p99,' ms')],['Loop delay worst',fmtValue(loop.worst,' ms')],['Sample time',s.at?new Date(s.at).toLocaleTimeString():'No sample yet']].forEach(function(r){officeRow(card,r[0],r[1],[]);});
    card.appendChild(officeButton('Refresh','/menustaff view'));
    S.elBody.appendChild(card);
    var people=el('div','card');people.appendChild(el('div','name','Transport'));(d.connections||[]).forEach(function(r){officeRow(people,r.name+' #'+r.profile,r.ping+' ms · '+r.loss+'% packet loss',[]);});
    if(!d.connections||!d.connections.length)people.appendChild(el('div','dim','No connection measurements.'));
    S.elBody.appendChild(people);
  }

  K.page({name: 'server', views: {'via:health': serverHealthView, 'via:restart': restartView}});
})();
