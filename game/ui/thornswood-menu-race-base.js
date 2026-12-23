'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, Rules: what each race starts with.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var net = K.net, el = K.el, fmt = K.fmt, drawFoot = K.drawFoot, own = K.own, draw = K.draw;

  var baseScope = '*', baseDraftRevision = null, basePendingRevision = null, basePendingAt = 0;

  function playerBaseView() {
    var page = S.view && S.view.playerBase;
    if (!page) return;
    if (S.view.said) S.elBody.appendChild(el('div','said'+(S.view.ok===false?' no':''),S.view.said));
    if (page.error) S.elBody.appendChild(el('div','said no',page.error));
    var mine = S.typed['player-base'] || (S.typed['player-base'] = {});
    if (basePendingRevision !== null && page.revision > basePendingRevision && S.view.ok !== false) {
      S.typed['player-base'] = mine = {};
      baseDraftRevision = basePendingRevision = null;
    } else if (S.view.ok === false || basePendingAt && Date.now() - basePendingAt > 15000) basePendingRevision = null;
    if (!Object.keys(mine).length) baseDraftRevision = null;
    var stale = baseDraftRevision !== null && baseDraftRevision !== page.revision;
    var selected = page.races.find(r => r.desc === baseScope);
    if (baseScope !== '*' && !selected) baseScope = '*';
    var layout = el('div','role-layout'), editor = el('div'), summary = el('div');
    var controls = el('div','row');
    var scope = el('select'); scope.setAttribute('aria-label','Player base scope');
    [['*','All races']].concat(page.races.map(r => [r.desc,r.name])).forEach(function (pair) {
      var option=el('option','',pair[1]);option.value=pair[0];scope.appendChild(option);
    });
    scope.value=baseScope;scope.onchange=function(){baseScope=scope.value;draw(true);};
    controls.appendChild(scope);
    var statusEl=el('span','dim');
    var refresh=el('button','tsbtn','Refresh'), undo=el('button','tsbtn','Undo'), reset=el('button','tsbtn','Reset'), save=el('button','tsbtn primary','Save');
    refresh.onclick=function(){basePendingRevision=null;net('/menustaff view');};
    undo.onclick=function(){S.typed['player-base']={};baseDraftRevision=basePendingRevision=null;draw(true);};
    var stored=baseScope==='*'?page.global:selected.overrides;
    function update(){
      var count=Object.keys(mine).length;
      statusEl.textContent=stale?'Settings changed. Undo to reload.':count?count+' unsaved':'Saved';
      save.disabled=!count||stale||!!page.error||basePendingRevision!==null;
      undo.disabled=!count||basePendingRevision!==null;
      reset.disabled=stale||!!page.error||basePendingRevision!==null;
    }
    function change(field, value) {
      if(baseDraftRevision===null)baseDraftRevision=page.revision;
      var id=JSON.stringify([baseScope,field]), prior=own(stored,field)?stored[field]:null;
      if(prior===value)delete mine[id];else mine[id]=value;
      if(!Object.keys(mine).length)baseDraftRevision=null;
      update();
    }
    reset.onclick=function(){page.fields.forEach(f=>change(f.key,null));draw(true);};
    save.onclick=function(){
      var edits=Object.keys(mine).map(function(id){return JSON.parse(id).concat([mine[id]]);});
      if(edits.some(function(edit){var f=page.fields.find(x=>x.key===edit[1]);return !f||edit[2]!==null&&(!Number.isFinite(edit[2])||edit[2]<f.min||edit[2]>f.max);})) {
        S.status='Check the base values before saving.';S.statusKind='no';drawFoot();return;
      }
      var line='/menustaff playerbase '+baseDraftRevision+' '+encodeURIComponent(JSON.stringify(edits));
      if(line.length>8000){S.status='Save fewer changes at a time.';S.statusKind='no';drawFoot();return;}
      if(net(line)){basePendingRevision=baseDraftRevision;basePendingAt=Date.now();draw(true);}
      else {S.status='Could not send the settings.';S.statusKind='no';drawFoot();}
    };
    [statusEl,refresh,undo,reset,save].forEach(b=>controls.appendChild(b));editor.appendChild(controls);
    var table=el('table'), header=el('tr');['Value','Today','Set it to'].forEach(t=>header.appendChild(el('th','',t)));table.appendChild(header);
    page.fields.forEach(function(field){
      var row=el('tr'), id=JSON.stringify([baseScope,field.key]);
      var raw=own(mine,id)?mine[id]:(own(stored,field.key)?stored[field.key]:null);
      row.appendChild(el('td','',field.label));
      row.appendChild(el('td','dim',baseScope==='*'?(own(page.global,field.key)?fmt(page.global[field.key]):'Race default'):(selected.value[field.key]===null?'Game default':fmt(selected.value[field.key]))));
      var cell=el('td'), input=el('input');input.type='number';input.step='any';input.min=String(field.min);input.max=String(field.max);
      input.setAttribute('aria-label',field.label);input.placeholder='Default';input.value=raw===null?'':String(raw);
      input.disabled=stale||!!page.error||basePendingRevision!==null;
      input.oninput=function(){change(field.key,input.validity&&input.validity.badInput?'invalid':input.value===''?null:Number(input.value));};
      cell.appendChild(input);row.appendChild(cell);table.appendChild(row);
    });
    [['carryWeight','Carry weight'],['speedMult','Move speed']].filter(r=>!page.fields.some(f=>f.key===r[0])).forEach(function(r){var row=el('tr');row.appendChild(el('td','',r[1]));row.appendChild(el('td','dim','Game default'));row.appendChild(el('td','dim','Engine work'));table.appendChild(row);});
    editor.appendChild(table);update();layout.appendChild(editor);
    if(selected&&baseScope!=='*'){
      var original=el('table'), h=el('tr');h.appendChild(el('th','','Race defaults'));h.appendChild(el('th','','Value'));original.appendChild(h);
      page.fields.forEach(function(f){var row=el('tr');row.appendChild(el('td','',f.label));row.appendChild(el('td','',(selected.original[f.key]===null?'Game default':fmt(selected.original[f.key]))));original.appendChild(row);});summary.appendChild(original);
    }
    layout.appendChild(summary);S.elBody.appendChild(layout);
  }

  K.page({name: 'race-base', views: {'via:playerBase': playerBaseView}});
})();
