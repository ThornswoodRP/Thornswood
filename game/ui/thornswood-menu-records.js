'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  You, Records: what was written down about you. Staff read anybody's on
  thornswood-menu-staff-record.js.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, officeRow = K.officeRow;

  function personalRecordView(){
    var d=S.character.records||{},tile=el('div','record-tiles');tile.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px;';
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

  K.page({
    name: 'records', views: {'from:records': personalRecordView},
    drawnFrom: function (t) { return t.key === 'records' ? {data: S.character} : null; }
  });
})();
