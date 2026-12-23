'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  WHAT STAFF, WORLD SHARES: how its pages ask the server for what they show, the
  economy, patrols and world NPC rules, and the banner people see on their
  screen. staff-world.ts is the other end. Three pages have a file each:
  thornswood-menu-world-time.js, -spawns.js and -announce.js.

    K.worldPage(kind, draw, came)   one of those pages. draw(data, me) puts it
                         on the screen with K.show, again whenever the server
                         says something of it changed. came(data, me) looks at
                         an answer before it is drawn

    me.typed()           what is typed on it and not saved yet: leaving asks
    me.type(key, value)  keep one, or drop it with undefined
    me.field(key, words, value, wide)  a field: what is typed, or what is now
    me.draw()            draw it again
    me.send(what, fields)  a line to the server, fields as JSON
    me.no(words)         say what is wrong, in the foot
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var net = K.net, el = K.el, cap = K.cap, drawFoot = K.drawFoot, confirmChoice = K.confirmChoice,
      draw = K.draw, tabOf = K.tabOf;

  var staffWorldData=null, worldFilter='',worldGroup='',pages={};
  var announcementShown='',announcementLayer=null,announcementHide=0;

  function told(words,kind){S.status=words||'';S.statusKind=kind||'';drawFoot();}
  function worldPage(kind,draws,came){
    var key='staff-'+kind,me={
      typed:function(){return S.typed[key]||(S.typed[key]={});},
      type:function(name,value){if(value===undefined)delete me.typed()[name];else me.typed()[name]=value;},
      field:function(name,words,value,wide){
        var b=el('input'),now=String(value===null||value===undefined?'':value),typed=me.typed()[name];
        b.value=typed===undefined?now:typed;b.setAttribute('aria-label',words);if(wide)b.style.width=wide+'px';
        b.oninput=function(){me.type(name,b.value===now?undefined:b.value);};
        return b;
      },
      draw:function(){draw(true);},
      send:function(what,fields){told('');
        var line='/staffworld '+kind+' '+what+(fields===undefined?'':' '+encodeURIComponent(JSON.stringify(fields)));
        // The chat takes a line this long and no longer.
        if(line.length>8000){me.no('That is too much for one Save. Save some of it first.');return false;}
        if(net(line))return true;
        me.no('The server is not connected.');return false;
      },
      no:function(words){told(words,'no');}
    };
    pages[kind]={draw:draws,came:came,me:me};
  }
  function drawWorldPage(kind){
    var d=staffWorldData&&staffWorldData.tab===kind?staffWorldData:null;
    if(!d)K.show(K.none('Reading\u2026'));else pages[kind].draw(d,pages[kind].me);
  }
  function staffWorldView(kind){
    if(pages[kind]){drawWorldPage(kind);return;}
    var d=staffWorldData&&staffWorldData.tab===kind?staffWorldData:null,wrap=el('div','cards');
    var tools=el('div','row'),refresh=el('button','tsbtn','Refresh');refresh.onclick=function(){net('/staffworld '+kind+' view');};tools.appendChild(refresh);wrap.appendChild(tools);
    if(!d){wrap.appendChild(el('p','desc','Loading the server view.'));S.elBody.appendChild(wrap);return;}
    if(d.said)wrap.appendChild(el('p','desc',d.said));
    if(!d.allowed){wrap.appendChild(el('p','desc','World access is unavailable.'));S.elBody.appendChild(wrap);return;}
    var card=el('div','card');card.appendChild(el('div','name',d.server==='dev'?'Dev server':'Main server'));wrap.appendChild(card);
    function field(label,value,parent){var row=el('div','row');row.appendChild(el('span','desc',label));row.appendChild(el('span','',value));(parent||card).appendChild(row);}
    function search(label,render){var input=el('input');input.setAttribute('aria-label',label);input.setAttribute('placeholder',label);input.value=worldFilter;input.oninput=function(){worldFilter=input.value;render();};tools.appendChild(input);}
    if(kind==='economy'){
      var rows=el('div','card');wrap.appendChild(rows);var chips=el('div','row');card.appendChild(chips);
      function renderEconomy(){rows.textContent='';var q=worldFilter.toLowerCase();if(worldGroup==='merchants'){
        rows.appendChild(el('div','name','Merchant ledgers'));(d.merchants||[]).filter(row=>!q||String(row.name+' '+row.reference+' '+row.hold).toLowerCase().includes(q)).forEach(function(row){
          var entry=el('div','card');rows.appendChild(entry);entry.appendChild(el('div','name',row.name+' · '+(row.hold||row.cell)));field(row.reference,row.purse===null?'Ledger not initialized':row.purse+' gold',entry);
          var details=d.merchant&&d.merchant.reference===row.reference?d.merchant:null;
          var inspect=el('button','tsbtn',details?'Refresh ledger':'Inspect stock');inspect.onclick=function(){net('/staffworld economy merchant '+JSON.stringify([row.reference,details?details.offset:0]));};entry.appendChild(inspect);
          if(details){field('Revision',details.revision===null?'Unavailable':String(details.revision),entry);field('Settlement',details.pending?'Pending':'No pending transfer',entry);field('Stock entries',String(details.total),entry);
            if(details.canContribute){
              var contribution=el('div','card');contribution.appendChild(el('div','name','Contribute from your pack'));
              var amount=el('input');amount.type='number';amount.min='1';amount.max='100000';amount.step=1;amount.value='1';amount.setAttribute('aria-label','Contribution count');contribution.appendChild(amount);
              var itemName=el('input');itemName.maxLength=120;itemName.placeholder='Exact item name';itemName.setAttribute('aria-label','Contribution item');contribution.appendChild(itemName);
              function donate(kind){var n=Number(amount.value),item=kind==='fund'?'':itemName.value.trim();if(!Number.isInteger(n)||n<1||n>100000||kind==='restock'&&!item)return;confirmChoice('Contribute '+n+' '+(kind==='fund'?'gold':item),'Transfer from your own carried inventory to this trader. Stand within trade range.',function(){net('/staffworld economy contribute '+JSON.stringify([row.reference,details.revision,kind,n,item]));});}
              var fund=el('button','tsbtn','Contribute gold');fund.onclick=function(){donate('fund');};contribution.appendChild(fund);
              var restock=el('button','tsbtn','Contribute stock');restock.onclick=function(){donate('restock');};contribution.appendChild(restock);entry.appendChild(contribution);
            }
            (details.stock||[]).forEach(function(item){field(item.name+(item.desc?' · '+item.desc:'')+(item.ageUnknown?' · Age unavailable':''),String(item.count),entry);});
            if(details.offset>0){var prev=el('button','tsbtn','Previous');prev.onclick=function(){net('/staffworld economy merchant '+JSON.stringify([row.reference,Math.max(0,details.offset-100)]));};entry.appendChild(prev);}
            if(details.offset+100<details.total){var next=el('button','tsbtn','More');next.onclick=function(){net('/staffworld economy merchant '+JSON.stringify([row.reference,details.offset+100]));};entry.appendChild(next);}
          }
        });
      }else{rows.appendChild(el('div','name','Recorded activity, last seven days'));(d.economy||[]).filter(row=>!q||row.hold.toLowerCase().includes(q)||row.activity.some(a=>a.items.some(item=>item.name.toLowerCase().includes(q)))).forEach(function(row){rows.appendChild(el('h3','',cap(row.hold)));row.activity.forEach(function(a){rows.appendChild(el('div','desc',cap(a.kind)));a.items.filter(item=>!q||row.hold.toLowerCase().includes(q)||item.name.toLowerCase().includes(q)).forEach(item=>field(item.name,String(item.count),rows));});});}}
      ['activity','merchants'].forEach(function(key){var b=el('button','tsbtn',cap(key));b.onclick=function(){worldGroup=key;renderEconomy();};chips.appendChild(b);});search('Find a hold, merchant or item',renderEconomy);renderEconomy();

    }else if(kind==='patrols'){
      var data=d.patrols,patrolCard=el('div','card');wrap.appendChild(patrolCard);
      if(!data||data.error){patrolCard.appendChild(el('p','desc',data&&data.error||'Patrol settings unavailable.'));}else{
        field('Current war stage',data.stage||'Default',patrolCard);field('Roads permitted now',data.activeCap===null?'Unavailable':String(data.activeCap),patrolCard);field('Settings',data.revision===data.activeRevision?'In force':'Saved for next gamemode reload',patrolCard);
        var canEdit=data.editable&&d.admin;
        function send(change,title){confirmChoice(title||'Save patrol settings','Apply these settings on the next gamemode reload?',function(){net('/staffworld patrols save '+data.revision+' '+JSON.stringify(change));});}
        function number(parent,label,value,min,max){var row=el('label','row');row.appendChild(el('span','desc',label));var input=el('input');input.type='number';input.min=min;input.max=max;input.step='1';input.value=value;input.disabled=!canEdit;input.setAttribute('aria-label',label);row.appendChild(input);parent.appendChild(row);return input;}
        function toggle(parent,label,val){var row=el('label','row');var input=el('input');input.type='checkbox';input.checked=val;input.disabled=!canEdit;input.setAttribute('aria-label',label);row.appendChild(input);row.appendChild(el('span','desc',label));parent.appendChild(row);return input;}
        var on=toggle(patrolCard,'Patrols out',data.on),most=number(patrolCard,'Roads at once, at most',data.most,0,10),back=number(patrolCard,'Back after dying',data.returnMinutes,1,1440),leash=number(patrolCard,'Strays from its point',data.leash,256,8192),tier=number(patrolCard,'Fights at tier',data.tier===null?'':data.tier,0,5),stageCaps={};
        patrolCard.appendChild(el('div','name','By war stage'));
        (data.stages||[]).forEach(function(s){stageCaps[s.id]=number(patrolCard,s.name+' road cap',Object.prototype.hasOwnProperty.call(data.stageMost,s.id)?data.stageMost[s.id]:'',0,10);});
        if(canEdit){var save=el('button','tsbtn primary','Save patrol limits');save.onclick=function(){var caps={};Object.keys(stageCaps).forEach(k=>{if(stageCaps[k].value!=='')caps[k]=Number(stageCaps[k].value);});send(['global',{on:on.checked,most:Number(most.value),returnMinutes:Number(back.value),leash:Number(leash.value),tier:tier.value===''?null:Number(tier.value),stageMost:caps}]);};patrolCard.appendChild(save);}
        (data.roads||[]).forEach(function(r){var entry=el('div','card');wrap.appendChild(entry);entry.appendChild(el('div','name',r.name+' · '+r.id));field('Points',String(r.points),entry);field('Members alive',r.members===null?'Unavailable':String(r.members),entry);field('Out now',r.active?'Permitted':'No',entry);var enabled=toggle(entry,'Enable '+r.name,r.on),back=number(entry,r.name+' return time',r.returnMinutes,1,1440),reach=number(entry,r.name+' leash',r.leash,256,8192);if(canEdit){var save=el('button','tsbtn','Save road');save.onclick=function(){send(['road',r.id,{on:enabled.checked,returnMinutes:Number(back.value),leash:Number(reach.value)}],r.name);};entry.appendChild(save);if(r.points<4){var add=el('button','tsbtn','Add point where I stand');add.onclick=function(){send(['point',r.id],r.name+' point');};entry.appendChild(add);}}});
        if(canEdit){var create=el('div','card');wrap.appendChild(create);create.appendChild(el('div','name','Add a road'));
          if(!data.draft){var roadId=el('input');roadId.placeholder='Road id';roadId.setAttribute('aria-label','New road ID');create.appendChild(roadId);var roadName=el('input');roadName.placeholder='Road name';roadName.setAttribute('aria-label','New road name');create.appendChild(roadName);var begin=el('button','tsbtn','Start road where I stand');begin.onclick=function(){net('/staffworld patrols save '+data.revision+' '+JSON.stringify(['draft',roadId.value.trim(),roadName.value.trim()]));};create.appendChild(begin);}
          else{field(data.draft.name,String(data.draft.points)+' draft points',create);if(data.draft.points<4){var add=el('button','tsbtn','Add point where I stand');add.onclick=function(){net('/staffworld patrols save '+data.revision+' '+JSON.stringify(['draftpoint']));};create.appendChild(add);}if(data.draft.points>=2){var save=el('button','tsbtn','Save draft road');save.onclick=function(){send(['draftsave'],'Save new road');};create.appendChild(save);}var cancel=el('button','tsbtn','Cancel draft');cancel.onclick=function(){net('/staffworld patrols save '+data.revision+' '+JSON.stringify(['draftcancel']));};create.appendChild(cancel);}
        }
      }
    }else if(kind==='npcs'){
      var npc=d.npcs,rows=el('div','card');wrap.appendChild(rows);
      var drafts=S.typed['staff-npcs']||(S.typed['staff-npcs']={});
      var chips=el('div','row');card.appendChild(chips);
      function renderNpcs(){
        rows.textContent='';var q=worldFilter.toLowerCase();
        if(!npc){rows.appendChild(el('p','desc','World NPC rules unavailable.'));return;}
        if(worldGroup==='protected'){
          rows.appendChild(el('div','name','Protected service NPCs'));
          (npc.protected||[]).filter(function(r){return !q||String(r.role+' '+r.reference+' '+r.base+' '+r.cell).toLowerCase().includes(q);}).forEach(function(r){field(r.role+' · '+r.reference+' · '+r.cell,'Invincible',rows);});return;
        }
        if(!npc.editable)rows.appendChild(el('p','desc','Rules are read-only.'));
        (npc.kinds||[]).filter(function(r){return (!worldGroup||worldGroup==='all'||r.role===worldGroup)&&(!q||String(r.species+' '+r.role).toLowerCase().includes(q));}).forEach(function(r){
          var item=el('div','card');rows.appendChild(item);item.appendChild(el('div','name',cap(r.species)+' · '+cap(r.role)));field('Authored placements',String(r.placed),item);field('Additional admitted',String(r.extra),item);
          var inputs={},canEdit=d.admin&&npc.editable,values=r.value||{},draft=drafts[r.kind]||{};
          function edit(key,input){var change=drafts[r.kind]||(drafts[r.kind]={});if(input.value===(values[key]===null?'':String(values[key])))delete change[key];else change[key]=input.value;if(!Object.keys(change).length)delete drafts[r.kind];}
          function numberInput(key,label,min,max,step,defaultLabel){
            var line=el('label','row');line.appendChild(el('span','desc',label));var input=el('input');input.type='number';input.min=min;input.max=max;input.step=step;input.value=Object.prototype.hasOwnProperty.call(draft,key)?draft[key]:values[key]===null?'':values[key];input.oninput=function(){edit(key,input);};input.placeholder=defaultLabel;input.disabled=!canEdit;input.setAttribute('aria-label',label+' for '+r.species);line.appendChild(input);item.appendChild(line);inputs[key]=input;
          }
          numberInput('tier','Tier',0,5,1,'Authored: '+r.tiers.join(', '));
          numberInput('healthMultiplier','Health multiplier',0.1,100,0.1,'1');
          numberInput('damageMultiplier','Damage multiplier',0.1,100,0.1,'1');
          var line=el('label','row');line.appendChild(el('span','desc','Aggression'));var select=el('select');select.disabled=!canEdit;select.setAttribute('aria-label','Aggression for '+r.species);[['','Authored'],['0','Unaggressive'],['1','Aggressive'],['2','Very aggressive'],['3','Frenzied']].forEach(function(v){var option=el('option','',v[1]);option.value=v[0];select.appendChild(option);});select.value=Object.prototype.hasOwnProperty.call(draft,'aggression')?draft.aggression:values.aggression===null?'':String(values.aggression);select.onchange=function(){edit('aggression',select);};line.appendChild(select);item.appendChild(line);inputs.aggression=select;
          numberInput('returnMinutes','Respawn (minutes)',1,1440,1,'Authored: '+r.returns.join(', '));
          numberInput('extraCap','Additional creature cap',0,1000,1,'Authored habitat caps');
          if(canEdit){var actions=el('div','row');var save=el('button','tsbtn primary','Save'),undo=el('button','tsbtn','Undo'),reset=el('button','tsbtn','Reset');save.onclick=function(){var next={};Object.keys(inputs).forEach(function(key){next[key]=inputs[key].value===''?null:Number(inputs[key].value);});if(Object.values(next).some(v=>v!==null&&!Number.isFinite(v)))return;confirmChoice('Save '+r.species+' rules','Apply these rules to the natural outdoor cast?',function(){net('/staffworld npcs save '+npc.revision+' '+r.kind+' '+JSON.stringify(next));});};undo.onclick=function(){delete drafts[r.kind];renderNpcs();};reset.onclick=function(){confirmChoice('Reset '+r.species+' rules','Restore authored values and habitat caps?',function(){net('/staffworld npcs reset '+npc.revision+' '+r.kind);});};actions.appendChild(save);actions.appendChild(undo);actions.appendChild(reset);item.appendChild(actions);}
        });
      }
      [['all','All'],['enemy','Enemies'],['animal','Animals'],['protected','Protected']].forEach(function(group){var b=el('button','tsbtn',group[1]);b.onclick=function(){worldGroup=group[0];renderNpcs();};chips.appendChild(b);});search('Find NPC type or service',renderNpcs);renderNpcs();
    }
    S.elBody.appendChild(wrap);
  }
  function showAnnouncement(v){
    if(!v||typeof v.id!=='string'||v.id===announcementShown||typeof v.text!=='string'||v.text.length>300)return;
    announcementShown=v.id;if(announcementLayer)announcementLayer.remove();if(announcementHide)clearTimeout(announcementHide);
    var layer=el('div','');layer.setAttribute('role','status');layer.setAttribute('aria-label','Announcement from staff');
    layer.style.cssText='position:fixed;top:12%;left:50%;transform:translateX(-50%);max-width:70%;padding:18px 30px;text-align:center;font:18px Georgia,serif;color:#f8edcf;background:#211a12;border:1px solid #b8955a;z-index:2147482500;pointer-events:none';
    layer.appendChild(el('div','','Announcement from staff'));layer.appendChild(el('div','',v.text));document.body.appendChild(layer);announcementLayer=layer;
    announcementHide=setTimeout(function(){if(announcementLayer===layer){layer.remove();announcementLayer=null;}},10000);
  }

  function forgetDrafts() { Object.keys(pages).forEach(function(kind){S.typed['staff-'+kind]={};}); }
  function mayRules(c) { return c.staffWorldRules===undefined?c.staffWorld:c.staffWorldRules; }
  function isOurs(t) { return !!t && t.source === 'staff-world'; }
  K.page({
    name: 'world', views: {'from:staff-world': function (t) { staffWorldView(t.sub); }},
    drawnFrom: function (t) { return isOurs(t) && pages[t.sub] ? {data: staffWorldData && staffWorldData.tab === t.sub ? staffWorldData.at : 0} : null; },
    left: function (t) { if (isOurs(t)) net('/staffworld '+t.sub+' close'); },
    closed: function (wasShown, t) { if (wasShown && isOurs(t)) net('/staffworld '+t.sub+' close'); },
    chosen: function (t) {
      if (!isOurs(t)) return false;
      worldFilter='';worldGroup='';staffWorldData=null;draw(true);net('/staffworld '+t.sub+' view');
      return true;
    },
    opened: function (t) { if (!isOurs(t)) return false; net('/staffworld '+t.sub+' view'); return true; },
    character: function (next, before) {
      if(!next||!before||!next.identity||!before.identity||next.identity.profile!==before.identity.profile||!next.staffWorld&&!next.staffWorldRules){staffWorldData=null;forgetDrafts();S.typed['staff-npcs']={};}
      if(next&&staffWorldData&&(staffWorldData.tab==='npcs'?!mayRules(next):!next.staffWorld)){staffWorldData=null;}
      if(next&&!mayRules(next))S.typed['staff-npcs']={};
      if(next&&!next.staffWorld)forgetDrafts();
    },
    api: {
      showAnnouncement: showAnnouncement,
      setStaffWorld:function(v){
        var c=S.character;
        if(!v||!c||c.creating||!c.identity||Number(v.profile)!==Number(c.identity.profile))return;
        if(!v.allowed){if(v.tab==='npcs'){c.staffWorldRules=false;S.typed['staff-npcs']={};}else{c.staffWorld=false;forgetDrafts();}staffWorldData=null;K.refresh(true);return;}
        if(v.tab==='npcs'&&(!v.admin||v.said==='World NPC rule saved.'))S.typed['staff-npcs']={};
        var page=pages[v.tab];
        if(page){
          v.cameAt=Date.now();
          if(v.said)told(v.said,v.ok===false?'no':'ok');
          if(page.came)page.came(v,page.me);
        }
        staffWorldData=v;if(S.shown&&isOurs(tabOf(S.tab)))draw(!page);
      }
    }
  });
  K.share({worldPage: worldPage, told: told});
})();
