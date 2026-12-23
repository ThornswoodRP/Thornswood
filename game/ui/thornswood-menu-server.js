'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, Server: the server's health.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, officeButton = K.officeButton, officeRow = K.officeRow;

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

  K.page({name: 'server', views: {'via:health': serverHealthView}});
})();
