'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, Rules, Combat, Whole server: the combat numbers everybody shares.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var net = K.net, el = K.el, drawFoot = K.drawFoot, own = K.own, draw = K.draw, ruleSubnav = K.ruleSubnav;

  var combatDraftRevision = null;
  function combatRulesView() {
    var page=S.view&&S.view.combatRules;
    if(!page)return;
    var subnav=ruleSubnav('combat-rules');if(subnav)S.elBody.appendChild(subnav);
    if(S.view.said)S.elBody.appendChild(el('div','said'+(S.view.ok===false?' no':''),S.view.said));
    if(page.error)S.elBody.appendChild(el('div','said no',page.error));
    var mine=S.typed['combat-rules']||(S.typed['combat-rules']={});
    var stale=combatDraftRevision!==null&&combatDraftRevision!==page.revision;
    var table=el('table'), head=el('tr');['Whole server','Percent','Default'].forEach(function(t){head.appendChild(el('th','',t));});table.appendChild(head);
    var save=el('button','tsbtn primary','Save'), undo=el('button','tsbtn','Undo'),reset=el('button','tsbtn','Reset');
    var dirty=el('span','dim','');
    function changed(){var count=Object.keys(mine).length;dirty.textContent=stale?'Settings changed. Undo to reload.':count?count+' unsaved':'Saved';save.disabled=!count||stale||!!page.error;}
    page.fields.forEach(function(f){
      var row=el('tr');row.appendChild(el('td','',f.label));var cell=el('td'),input=el('input');
      input.type='number';input.min='0';input.max='1000';input.step='0.1';input.value=own(mine,f.key)?mine[f.key]:String(f.value);
      input.setAttribute('aria-label',f.label+', percent');input.disabled=stale||!!page.error;
      input.oninput=function(){if(combatDraftRevision===null)combatDraftRevision=page.revision;if(input.value===String(f.value))delete mine[f.key];else mine[f.key]=input.value;if(!Object.keys(mine).length)combatDraftRevision=null;changed();};
      cell.appendChild(input);row.appendChild(cell);row.appendChild(el('td','dim',String(f.def)));table.appendChild(row);
    });
    S.elBody.appendChild(table);
    undo.onclick=function(){S.typed['combat-rules']={};combatDraftRevision=null;draw(true);};
    reset.disabled=stale||!!page.error;
    reset.onclick=function(){combatDraftRevision=page.revision;page.fields.forEach(function(f){if(f.value!==f.def)mine[f.key]=String(f.def);else delete mine[f.key];});draw(true);};
    save.onclick=function(){
      var edits={};for(var k of Object.keys(mine)){var n=Number(mine[k]);if(!String(mine[k]).trim()||!Number.isFinite(n)||n<0||n>1000){S.status='Enter a percentage between 0 and 1000.';drawFoot();return;}edits[k]=n;}
      if(net('/menustaff combatrules '+combatDraftRevision+' '+encodeURIComponent(JSON.stringify(edits)))){S.typed['combat-rules']={};combatDraftRevision=null;draw(true);}
    };
    var row=el('div','row');[dirty,undo,reset,save].forEach(function(b){row.appendChild(b);});S.elBody.appendChild(row);changed();
  }

  K.page({
    name: 'combat', views: {'via:combatRules': combatRulesView},
    discard: function (key) { if (key === 'combat-rules') combatDraftRevision = null; }
  });
})();
