'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Records: what staff did and to whom (Staff, People, Record), and what was
  written down about you (You, Records).
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var net = K.net, el = K.el, cap = K.cap;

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
    if(current){if(current.error)detail.appendChild(el('div','dim',current.error));else{detail.appendChild(el('div','name',current.name+' #'+current.profile));ofPerson(current.data).forEach(function (part) { S.elBody.appendChild(part); });}}

  }
  var HOLDS = {falkreath: 'Falkreath', solitude: 'Haafingar', morthal: 'Hjaalmarch', windhelm: 'Eastmarch', whiterun: 'Whiterun',
    winterhold: 'Winterhold', dawnstar: 'The Pale', markarth: 'The Reach', riften: 'The Rift', ravenrock: 'Solstheim', elsewhere: 'Elsewhere'};
  /* Up to two days in hours, so a new character's first evening is not 0 days. */
  function stayed(ms) {
    var hours = ms / 3600000;
    return hours >= 48 ? K.number(hours / 24) + ' days' : hours >= 1 ? K.number(hours) + ' h' : Math.floor(ms / 60000) + ' min';
  }
  /* What a person did, and where they were: their own page, and the one staff read. */
  function ofPerson(d) {
    function count(n, more) { return (K.number(n) || '0') + (more ? ' \u00b7 ' + more : ''); }
    var fish = d.bigFish, sold = (Number(d.sold) || 0) + (Number(d.stallSold) || 0);
    var gold = (Number(d.saleGold) || 0) + (Number(d.stallGold) || 0);
    var metres = Number(d.walked) || 0, holds = d.holds || {};
    var names = Object.keys(holds).filter(function (k) { return holds[k] > 0; }).sort(function (a, b) { return holds[b] - holds[a]; });
    return [
      K.tiles([
        K.tile('Fish caught', count(d.fish, fish && 'biggest ' + fish.weight + ' lb ' + fish.name)),
        K.tile('Potions made', count(d.potions)),
        K.tile('Things sold', count(sold, gold && K.number(gold) + ' gold')),
        K.tile('Deaths', count(d.deaths, d.lastDeath && 'last in ' + (HOLDS[d.lastDeath] || d.lastDeath))),
        K.tile('Ore mined', count(d.ore)),
        K.tile('Animals hunted', count(d.carcasses)),
        K.tile('Crops grown', count(d.crops)),
        K.tile('Walked', metres < 10000 ? (metres / 1000).toFixed(1) + ' km' : K.number(metres / 1000) + ' km')
      ], 4),
      K.heading('Time in each hold'),
      names.length ? K.table(['Hold', 'Time', ''], names.map(function (k) {
        return [HOLDS[k] || k, stayed(holds[k]), K.meter(100 * holds[k] / holds[names[0]])];
      })) : K.none('None yet')
    ];
  }

  function asked(t) { if (t.key !== 'staff-record') return false; requestRecord(); return true; }
  K.page({
    name: 'records', views: {'via:record': staffRecordView, 'from:records': function () { K.show(ofPerson(S.character.records)); }}, chosen: asked, opened: asked,
    drawnFrom: function (t) { return t.key === 'records' ? {data: S.character.records} : null; },
    data: function (before) {
      if (!K.hasTab(S.view, 'staff-record') || !before) return;
      if (!S.view.record && before.record) S.view.record = before.record;
      if (!S.view.personalRecord && before.personalRecord) S.view.personalRecord = before.personalRecord;
    }
  });
})();
