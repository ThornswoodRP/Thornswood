'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, People, Reports.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var net = K.net, el = K.el, officeRow = K.officeRow, confirmChoice = K.confirmChoice,
      reasonAction = K.reasonAction, draw = K.draw;

  var selectedReport='', reportSearch='', reportState='open';
  function requestReports(){net('/menustaff reports view');}
  function reportsView(){
    var data=S.view&&S.view.reports,rows=data&&Array.isArray(data.rows)?data.rows:[];
    var bar=el('div','row'), list=el('div','card'), detail=el('div','card');
    [['open','Open'],['taken','Taken'],['closed','Closed']].forEach(function(item){var n=rows.filter(function(r){return reportMatches(r,item[0]);}).length,b=el('button','tsbtn'+(reportState===item[0]?' primary':''),item[1]+' ('+n+')');b.onclick=function(){reportState=item[0];selectedReport='';draw(true);};bar.appendChild(b);});
    var search=el('input','');search.placeholder='Find';search.setAttribute('aria-label','Find report');search.value=reportSearch;search.oninput=function(){reportSearch=search.value;drawList();};bar.appendChild(search);
    var refresh=el('button','tsbtn','Refresh');refresh.onclick=requestReports;bar.appendChild(refresh);S.elBody.appendChild(bar);
    var cols=el('div','');cols.style.cssText='display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:10px';cols.appendChild(list);cols.appendChild(detail);S.elBody.appendChild(cols);
    function reportMatches(row,state){var v=row.state||'new';return state==='open'?v==='new':state==='taken'?v==='taken':v!=='new'&&v!=='taken';}
    function details(r){
      detail.textContent='';if(!r){detail.appendChild(el('div','dim','Choose a report.'));return;}
      detail.appendChild(el('div','name',(r.kind==='help'?'Call for help':'Report')+' from '+r.name));
      detail.appendChild(el('div','desc',r.title));if(r.target)officeRow(detail,'About',r.target+' #'+r.targetProfile,[]);
      officeRow(detail,'Where',String(r.cell||'')+' '+(r.pos||[]).join(', '),[]);if(r.targetPlace)officeRow(detail,'Other character',String(r.targetPlace.cell||'')+' '+(r.targetPlace.pos||[]).join(', '),[]);
      if(r.claimedBy)officeRow(detail,'Taken by',r.claimedBy,[]);
      var load=el('button','tsbtn','Read case details');load.onclick=function(){net('/menustaff reports detail '+r.id+' '+r.revision);};detail.appendChild(load);
      (r.replies||[]).forEach(function(reply){officeRow(detail,reply.by,reply.text,[]);});
      if(r.nearbyChat&&r.nearbyChat.length){var evidence=el('details','');evidence.appendChild(el('summary','','Nearby text evidence'));r.nearbyChat.forEach(function(line){evidence.appendChild(el('p','dim',new Date(line.at).toLocaleTimeString()+' · '+line.name+' #'+line.profile+' · '+line.text));});detail.appendChild(evidence);}
      if(r.state==='closed'||r.state==='not doing this')return;
      var commands=el('div','row'),act=function(word,text){net('/menustaff reports '+word+' '+r.id+' '+r.revision+(text?' '+text:''));};
      if(!r.claimedBy){var claim=el('button','tsbtn','Take it');claim.onclick=function(){act('claim');};commands.appendChild(claim);}
      if(r.owned||!r.claimedBy){var reply=el('button','tsbtn','Reply');reply.onclick=function(){reasonAction('Reply to '+r.name,function(text){act('reply',text);},'The reply is saved in the staff case and sent to the reporting character when online.');};commands.appendChild(reply);var close=el('button','tsbtn','Close');close.onclick=function(){confirmChoice('Close this report','Mark this case closed?',function(){act('close');});};commands.appendChild(close);}
      if(Number.isSafeInteger(r.profile)&&r.profile>0){var go=el('button','tsbtn','Go to them');go.onclick=function(){net('/goto #'+r.profile);};commands.appendChild(go);}
      detail.appendChild(commands);
    }
    function drawList(){list.textContent='';var result=rows.filter(function(r){return reportMatches(r,reportState)&&[r.name,r.title,r.target,r.profile,r.targetProfile].join(' ').toLowerCase().indexOf(reportSearch.toLowerCase())>=0;});
      if(!result.length)list.appendChild(el('p','dim',data?(data.error||'No reports in this view.'):'Loading reports…'));
      if(!result.some(function(r){return r.id===selectedReport;}))selectedReport=result.length?result[0].id:'';
      result.forEach(function(r){var b=el('button','tsbtn'+(r.id===selectedReport?' primary':''),new Date(r.at).toLocaleTimeString()+' · '+r.name+' · '+r.title);b.style.cssText='display:block;width:100%;white-space:normal;text-align:left;margin-bottom:6px';b.onclick=function(){selectedReport=r.id;drawList();net('/menustaff reports detail '+r.id+' '+r.revision);};list.appendChild(b);});details(result.find(function(r){return r.id===selectedReport;}));
    }
    drawList();
  }

  function asked(t) { if (t.key !== 'staff-reports') return false; requestReports(); return true; }
  K.page({
    name: 'reports', views: {'via:reports': reportsView}, chosen: asked, opened: asked,
    data: function () { if (!K.hasTab(S.view, 'staff-reports')) selectedReport = ''; }
  });
})();
