'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Records: what staff did and to whom (Staff, People, Record), and what was
  written down about you (You, Records).
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var net = K.net, el = K.el, cap = K.cap, officeRow = K.officeRow;

  var recordFilters = {days:7,action:'',staff:'',person:''};

  function requestRecord() { net('/menustaff record '+recordFilters.days); }
  function staffRecordView() {
    var d=S.view&&S.view.record, rows=d&&Array.isArray(d.rows)?d.rows:[];
    var bar=el('div','row'), table=el('table','table'), body=el('tbody','');
    function filterSelect(label,key,items,changed) {
      var box=el('select','');box.setAttribute('aria-label',label);
      items.forEach(function(item){var o=el('option','',item[1]);o.value=item[0];box.appendChild(o);});
      if(!items.some(function(item){return String(item[0])===String(recordFilters[key]);}))recordFilters[key]='';
      box.value=String(recordFilters[key]);box.onchange=function(){recordFilters[key]=box.value;changed();};bar.appendChild(box);
    }
    function values(key){return Array.from(new Set(rows.map(function(r){return r[key];}).filter(Boolean))).sort();}
    function drawRows(){
      body.textContent='';var search=recordFilters.person.toLowerCase();
      rows.forEach(function(r){
        if(recordFilters.action&&r.did!==recordFilters.action || recordFilters.staff&&r.by!==recordFilters.staff)return;
        if(search&&[r.by,r.who,r.byProfile?'#'+r.byProfile:'',r.whoProfile?'#'+r.whoProfile:''].join(' ').toLowerCase().indexOf(search)<0)return;
        var row=el('tr',''), date=new Date(r.at);[date.toLocaleString(),r.by+(r.byProfile?' #'+r.byProfile:''),cap(r.did)+(r.minutes?' '+r.minutes+' min':''),r.who+(r.whoProfile?' #'+r.whoProfile:''),r.why].forEach(function(value){row.appendChild(el('td','',value));});body.appendChild(row);
      });
      if(!body.children.length){var empty=el('tr',''),cell=el('td','dim',d?(d.error||'No matching actions.'):'Loading the staff record…');cell.colSpan=5;empty.appendChild(cell);body.appendChild(empty);}
    }
    filterSelect('Every action','action',[['','Every action']].concat(values('did').map(function(v){return [v,cap(v)];})),drawRows);
    filterSelect('Every staff member','staff',[['','Every staff member']].concat(values('by').map(function(v){return [v,v];})),drawRows);
    filterSelect('Record period','days',[[7,'Last 7 days'],[30,'Last 30 days'],[365,'Last year']],requestRecord);
    var search=el('input','');search.type='search';search.setAttribute('aria-label','Find a person');search.placeholder='Find a person';search.value=recordFilters.person;search.oninput=function(){recordFilters.person=search.value;drawRows();};bar.appendChild(search);
    var refresh=el('button','tsbtn','Refresh');refresh.onclick=requestRecord;bar.appendChild(refresh);S.elBody.appendChild(bar);
    var heading=el('tr','');['When','Staff','Did','To','Why'].forEach(function(v){heading.appendChild(el('th','',v));});table.appendChild(heading);table.appendChild(body);S.elBody.appendChild(table);drawRows();
    if(d&&d.limited)S.elBody.appendChild(el('p','dim','The most recent 250 actions from the last 256 KB of the retained log. Older actions may be omitted.'));
    if(d&&d.skipped)S.elBody.appendChild(el('p','dim',d.skipped+' unreadable record lines were skipped.'));
    var detail=el('div','card'),profile=el('input','');profile.type='number';profile.min='1';profile.step='1';profile.placeholder='Character number';profile.setAttribute('aria-label','Online character record number');
    detail.appendChild(el('div','name','Character record'));detail.appendChild(profile);
    var read=el('button','tsbtn','Read');read.onclick=function(){var n=Number(profile.value);if(Number.isSafeInteger(n)&&n>0)net('/menustaff characterrecord #'+n);};detail.appendChild(read);S.elBody.appendChild(detail);
    var current=S.view&&S.view.personalRecord;
    if(current){if(current.error)detail.appendChild(el('div','dim',current.error));else{detail.appendChild(el('div','name',current.name+' #'+current.profile));personalRecordView(current.data);}}

  }
  function personalRecordView(model){
    var d=model||S.character.records||{},tile=el('div','record-tiles');tile.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px;';
    var holdNames={falkreath:'Falkreath',solitude:'Haafingar',morthal:'Hjaalmarch',windhelm:'Eastmarch',whiterun:'Whiterun',winterhold:'Winterhold',dawnstar:'The Pale',markarth:'The Reach',riften:'The Rift',ravenrock:'Solstheim',elsewhere:'Elsewhere'};
    [['Caught from the water',d.fish],['Ore mined',d.ore],['Crops harvested',d.crops],['Carcasses dressed',d.carcasses],['Potions and poisons made',d.potions],['Things sold directly',d.sold],['Things sold from stalls',d.stallSold],['Deaths',d.deaths]].forEach(function(row){
      if(!Number.isFinite(row[1]))return;var card=el('div','card');card.appendChild(el('div','dim',row[0]));card.appendChild(el('div','name',String(row[1])));
      if(row[0]==='Deaths'&&d.lastDeath)card.appendChild(el('div','desc','Last in '+(holdNames[d.lastDeath]||d.lastDeath)));
      if(row[0]==='Things sold directly'&&Number.isSafeInteger(d.saleGold))card.appendChild(el('div','desc',String(d.saleGold)+' gold received'));
      if(row[0]==='Things sold from stalls'&&Number.isSafeInteger(d.stallGold))card.appendChild(el('div','desc',String(d.stallGold)+' gold earned'));tile.appendChild(card);
    });
    S.elBody.appendChild(tile);S.elBody.appendChild(el('p','dim','Recorded since tracking began.'));
    var holds=el('div','card'),values=d.holds||{};holds.appendChild(el('div','name','Time in each hold'));
    var most=Math.max(1,...Object.values(values));
    Object.keys(values).sort(function(a,b){return values[b]-values[a];}).forEach(function(k){var ms=values[k];if(!Number.isFinite(ms)||ms<=0)return;var hours=ms/3600000;
      officeRow(holds,holdNames[k]||k,hours>=24?(hours/24).toFixed(1)+' days':hours>=1?hours.toFixed(1)+' hours':Math.floor(ms/60000)+' minutes',[]);var track=el('div','track');track.style.cssText='height:4px;background:var(--menu-edge,#906839);margin:0 0 8px';var fill=el('div','');fill.style.cssText='width:'+Math.round(100*ms/most)+'%;background:var(--menu-acc,#d9b25f);height:100%';track.appendChild(fill);holds.appendChild(track);
    });
    if(!Object.keys(values).length)holds.appendChild(el('div','dim','No hold time recorded yet.'));
    S.elBody.appendChild(holds);
  }

  function asked(t) { if (t.key !== 'staff-record') return false; requestRecord(); return true; }
  K.page({
    name: 'records', views: {'via:record': staffRecordView, 'from:records': function () { personalRecordView(); }}, chosen: asked, opened: asked,
    drawnFrom: function (t) { return t.key === 'records' ? {data: S.character} : null; },
    data: function (before) {
      if (!K.hasTab(S.view, 'staff-record') || !before) return;
      if (!S.view.record && before.record) S.view.record = before.record;
      if (!S.view.personalRecord && before.personalRecord) S.view.personalRecord = before.personalRecord;
    }
  });
})();
