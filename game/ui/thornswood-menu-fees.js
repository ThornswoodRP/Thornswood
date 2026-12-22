'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, Economy, Fares and fees.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var net = K.net, el = K.el, cap = K.cap, drawFoot = K.drawFoot, draw = K.draw;

  var feeHold = '', feePending=null;

  function feeRulesView(){
    var data=S.view&&S.view.feeRules;if(!data)return;
    if(S.view.said)S.elBody.appendChild(el('div','said'+(S.view.ok===false?' no':''),S.view.said));
    if(feePending&&S.view.at>feePending.at&&S.view.said){if(S.view.ok!==false&&S.view.said==='Saved.'&&S.typed['fee-rules'])delete S.typed['fee-rules'][feePending.id];feePending=null;}
    var feesDraft=S.typed['fee-rules']||(S.typed['fee-rules']={});
    var actions=el('div','row'),undo=el('button','tsbtn','Undo'),refresh=el('button','tsbtn','Refresh');
    undo.onclick=function(){S.typed['fee-rules']={};feePending=null;draw(true);};refresh.onclick=function(){net('/menustaff view');};
    actions.appendChild(el('span','dim',Object.keys(feesDraft).length?Object.keys(feesDraft).length+' unsaved':'Saved'));actions.appendChild(undo);actions.appendChild(refresh);S.elBody.appendChild(actions);
    var fares=el('table'),heads=el('tr');['Fare','Gold','Deleted %','Leaving court %','Receiving court %',''].forEach(t=>heads.appendChild(el('th','',t)));fares.appendChild(heads);
    var names={within:'Carriage, same hold',between:'Carriage, another hold',ferry:'Ferry',crossing:'Solstheim crossing'};
    function number(row,value,label,min,max,onChange){var td=el('td'),input=el('input');input.type='number';input.step='1';input.min=String(min);input.max=String(max);input.value=String(value);input.setAttribute('aria-label',label);input.oninput=onChange;td.appendChild(input);row.appendChild(td);return input;}
    function sendFee(change,id){if(feePending)return;if(net('/menustaff fees '+encodeURIComponent(JSON.stringify(change)))){feePending={id:id,at:S.view.at};}else{S.status='Could not send the change.';S.statusKind='no';drawFoot();}}
    (data.fares||[]).forEach(function(r){
      var tr=el('tr');tr.appendChild(el('td','',names[r.key]||r.key));
      var expected=[r.amount].concat(r.shares),id=JSON.stringify(['fare',r.key]),draft=S.typed['fee-rules']||(S.typed['fee-rules']={});
      if(S.view.ok!==false&&draft[id]&&JSON.stringify(draft[id].expected)!==JSON.stringify(expected))delete draft[id];
      var saved=draft[id]?draft[id].values:expected, inputs=[];
      function changed(){draft[id]={expected:expected,values:inputs.map(b=>b.value)};}
      inputs.push(number(tr,saved[0],r.key+' gold',1,1000000,changed));
      ['deleted','leaving','receiving'].forEach((k,i)=>inputs.push(number(tr,saved[i+1],r.key+' '+k,0,100,changed)));
      var td=el('td'),save=el('button','tsbtn','Save');save.onclick=function(){var values=inputs.map(b=>b.value.trim()===''?NaN:Number(b.value));if(values.some(v=>!Number.isSafeInteger(v))||values[0]<1||values[0]>1000000||values.slice(1).some(v=>v<0||v>100)||values.slice(1).reduce((a,b)=>a+b,0)!==100){S.status='Check the fare and shares total 100%.';S.statusKind='no';drawFoot();return;}sendFee(['fare',r.key,expected,values[0],values.slice(1)],id);};td.appendChild(save);tr.appendChild(td);fares.appendChild(tr);
    });
    S.elBody.appendChild(el('h3','','Rides'));S.elBody.appendChild(fares);
    if(data.taxes)taxLimits(data.taxes,feesDraft,number,sendFee);
    var boards=data.boards||[];if(!boards.length)return;
    if(!boards.some(h=>h.hold===feeHold))feeHold=boards[0].hold;
    var selector=el('select');selector.setAttribute('aria-label','Board hold');boards.forEach(h=>{var option=el('option','',h.name);option.value=h.hold;selector.appendChild(option);});selector.value=feeHold;selector.onchange=function(){feeHold=selector.value;draw(true);};
    S.elBody.appendChild(el('h3','','Notice board'));S.elBody.appendChild(selector);
    var table=el('table'),head=el('tr');['Fee','Gold','Deleted %','Court %',''].forEach(t=>head.appendChild(el('th','',t)));table.appendChild(head);
    var hold=boards.find(h=>h.hold===feeHold);hold.rows.forEach(function(row){
      var tr=el('tr');tr.appendChild(el('td','',cap(row.kind)));var draft=S.typed['fee-rules']||(S.typed['fee-rules']={}),id=JSON.stringify(['board',hold.hold,row.kind]),expected=[row.amount,row.deleted];
      if(S.view.ok!==false&&draft[id]&&JSON.stringify(draft[id].expected)!==JSON.stringify(expected))delete draft[id];
      var values=draft[id]?draft[id].values:expected;
      var gold,deleted,court=el('td','',String(100-Number(values[1])));
      function update(){draft[id]={expected:expected,values:[gold.value,deleted.value]};court.textContent=String(100-Number(deleted.value));}
      gold=number(tr,values[0],row.kind+' fee',0,1000000,update);deleted=number(tr,values[1],row.kind+' deleted share',0,100,update);tr.appendChild(court);
      var cell=el('td'),save=el('button','tsbtn','Save');save.onclick=function(){var n=gold.value.trim()===''?NaN:Number(gold.value),d=deleted.value.trim()===''?NaN:Number(deleted.value);if(!Number.isSafeInteger(n)||n<0||n>1000000||!Number.isInteger(d)||d<0||d>100){S.status='Check the fee and percentages.';S.statusKind='no';drawFoot();return;}sendFee(['board',hold.hold,row.kind,row.amount,row.deleted,n,d],id);};cell.appendChild(save);tr.appendChild(cell);table.appendChild(tr);
    });S.elBody.appendChild(table);
  }

  /* What a Jarl may set each tax to: the least and the most. The three are saved together. */
  function taxLimits(limits,drafts,number,sendFee){
    var id='["taxes"]',rows=[['stalls','Stall sales, %',100],['guild','Sales to guild traders, %',100],['building','A building or a farm plot a week, gold',1000000]];
    if(S.view.ok!==false&&drafts[id]&&JSON.stringify(drafts[id].expected)!==JSON.stringify(limits))delete drafts[id];
    var saved=drafts[id]?drafts[id].values:limits,inputs={},table=el('table'),heads=el('tr');
    ['Tax','Least','Most'].forEach(t=>heads.appendChild(el('th','',t)));table.appendChild(heads);
    function changed(){var values={};rows.forEach(r=>{values[r[0]]=inputs[r[0]].map(b=>b.value);});drafts[id]={expected:limits,values:values};}
    rows.forEach(function(r){var tr=el('tr');tr.appendChild(el('td','',r[1]));inputs[r[0]]=[0,1].map(i=>number(tr,saved[r[0]][i],r[1]+(i?' most':' least'),0,r[2],changed));table.appendChild(tr);});
    var save=el('button','tsbtn','Save');
    save.onclick=function(){
      var want={},ok=rows.every(function(r){var v=inputs[r[0]].map(b=>b.value.trim()===''?NaN:Number(b.value));want[r[0]]=v;return v.every(Number.isSafeInteger)&&v[0]>=0&&v[0]<=v[1]&&v[1]<=r[2];});
      if(!ok){S.status='The least is no more than the most.';S.statusKind='no';drawFoot();return;}
      sendFee(['taxes',limits,want],id);
    };
    var row=el('div','row');row.appendChild(save);
    S.elBody.appendChild(el('h3','','What a Jarl may tax'));S.elBody.appendChild(table);S.elBody.appendChild(row);
  }

  K.page({
    name: 'fees', views: {'via:fees': feeRulesView},
    data: function () { if (!S.view || !S.view.feeRules) { delete S.typed['fee-rules']; feePending = null; } }
  });
})();
