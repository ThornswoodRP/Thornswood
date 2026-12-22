'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  People, Quests: the work taken on, its map and its compass mark; and staff's
  quest wait and rewards.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var tell = K.tell, net = K.net, el = K.el, drawFoot = K.drawFoot, officeButton = K.officeButton,
      officeRow = K.officeRow, draw = K.draw, whenLeave = K.whenLeave, close = K.close;

  var questFilter='All';
  var questClockTimer=0;
  var questRefreshTimer=0;
  var questCompass=null;
  function setQuestBearing(label){
    if(!label){if(questCompass)questCompass.style.display='none';return;}
    if(!questCompass){
      questCompass=el('div','','');questCompass.id='ts-quest-compass';
      questCompass.style.cssText='position:fixed;left:50%;top:12%;transform:translateX(-50%);pointer-events:none;z-index:4;color:#e9d19b;text-shadow:1px 1px 3px #000;font-size:16px;font-family:serif';
      document.body.appendChild(questCompass);
    }
    questCompass.style.display='block';questCompass.textContent=String(label);
  }
  var destinationPanel=null;
  function closeDestinationMap(){
    if(!destinationPanel)return;
    destinationPanel.remove();destinationPanel=null;tell('map closed');
  }
  function showDestinationMap(row){
    closeDestinationMap();
    if(!row||!Array.isArray(row.pos))return;
    var target=row.map||{world:row.cell,name:row.cell,pos:row.pos,landmarks:[],interior:true};
    var layer=el('div','destination-map');destinationPanel=layer;
    layer.style.cssText='position:fixed;inset:0;z-index:18000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.60);font:16px Georgia,serif;color:#f2e4c5;';
    var panel=el('section');panel.style.cssText='width:min(720px,88vw);padding:24px;background:#211a13;border:1px solid #b49b66;box-shadow:0 12px 48px #000;';
    panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','Destination map');
    var heading=el('h2','',row.title||'Destination');heading.style.cssText='font-size:24px;margin:0 0 6px;';panel.appendChild(heading);
    var location=el('div','',String(target.name||target.world));location.style.cssText='color:#c6aa6d;margin-bottom:8px;';panel.appendChild(location);
    panel.appendChild(el('div','',target.entrance?'Exterior entrance · '+target.entrance:target.interior?'Interior location':'Location map · recorded landmarks'));
    var grid=el('div');grid.style.cssText='position:relative;height:min(380px,46vh);margin:16px 0;overflow:hidden;border:1px solid #8d7955;background:repeating-linear-gradient(0deg,transparent 0 39px,#87765344 40px),repeating-linear-gradient(90deg,#16140e 0 39px,#87765344 40px);';
    panel.appendChild(grid);
    var marks=(target.landmarks||[]).filter(function(m){return m&&Array.isArray(m.pos)&&m.pos.length===2&&m.pos.every(Number.isFinite);});
    var radius=marks.reduce(function(max,m){return Math.max(max,Math.abs(m.pos[0]-target.pos[0]),Math.abs(m.pos[1]-target.pos[1]));},2800)*1.18;
    var scale=1;
    function addPoint(name,x,y,chosen){
      if(x<5||x>95||y<5||y>95)return;
      var d=el('div','',chosen?'◆ '+name:'• '+name);d.style.cssText='position:absolute;left:'+x+'%;top:'+y+'%;transform:translate(-50%,-50%);white-space:nowrap;font-size:14px;color:'+(chosen?'#f4cf83':'#c1b9a3')+';text-shadow:0 1px 4px #000;';grid.appendChild(d);
    }
    function drawMap(){
      grid.textContent='';
      var north=el('div','','↑ N');north.style.cssText='position:absolute;top:8px;right:10px;color:#c6aa6d;';grid.appendChild(north);
      var width=grid.clientWidth||640,height=grid.clientHeight||380,ratio=height/width;
      function project(pos){return [50+(pos[0]-target.pos[0])*42*ratio*scale/radius,50-(pos[1]-target.pos[1])*42*scale/radius];}
      marks.forEach(function(m){var pt=project(m.pos);addPoint(m.name,pt[0],pt[1],false);});
      var pt=project(target.pos);addPoint(target.entrance||row.title||'Destination',pt[0],pt[1],true);
    }
    function action(label,run){var button=el('button','',label);button.style.cssText='margin:4px 8px 0 0;padding:8px 14px;background:#33291b;color:#f3e4c1;border:1px solid #b49b66;font:16px Georgia,serif;cursor:pointer;';button.onclick=run;panel.appendChild(button);return button;}
    action('−',function(){scale=Math.max(.5,scale/1.5);drawMap();});
    action('+',function(){scale=Math.min(8,scale*1.5);drawMap();});
    action('Center',function(){scale=1;drawMap();});
    action('Clear marker',function(){tell('quest-marker clear');closeDestinationMap();});
    var closeButton=action('Close',closeDestinationMap);
    layer.appendChild(panel);document.body.appendChild(layer);drawMap();
    if(closeButton.focus)closeButton.focus();
    tell('map opened');
  }
  function questsView(){
    var data=S.character.activeQuests||{}, wrap=el('div','cards'), chips=el('div','row');
    ['All','Board','Guild'].forEach(function(kind){var b=el('button','tsbtn '+(kind===questFilter?'primary':''),kind);b.onclick=function(){questFilter=kind;draw(true);};chips.appendChild(b);});
    var clear=el('button','tsbtn','Clear marker');clear.onclick=function(){tell('quest-marker clear');};chips.appendChild(clear);
    wrap.appendChild(chips);
    var board=(data.board||[]).map(function(r){return {source:'Board',title:r.title||(r.letter?'Letter':r.haul?'Haul':'Job'),id:r.n,location:r.where,check:r.text,gold:r.reward,active:r.active!==false,waitUntil:r.waitUntil,hold:r.hold,position:r.position,cell:r.cell,map:r.map};});
    var rows=board.concat(data.guild||[]).filter(function(r){return questFilter==='All'||r.source===questFilter;});
    var clocks=[];
    rows.forEach(function(r){
      var card=el('div','card');card.appendChild(el('div','name',r.title));
      card.appendChild(el('div','desc',r.source+(r.kind?' · '+r.kind:'')+(r.location?' · '+r.location:'')+(r.gold?' · '+r.gold+' gold':'')+(r.progress?' · '+r.progress:'')));
      if(r.check)card.appendChild(el('p','desc',r.check));
      if(r.waitUntil){var clock=el('div','desc','');clocks.push({element:clock,until:r.waitUntil});card.appendChild(clock);}
      if(r.source==='Guild'&&r.active&&r.canLeave){
        var leave=officeButton('Hand it back',function(){return '/myquests leave '+r.id+(r.token?' '+r.token:'');},'Press again to hand back '+r.title);
        card.appendChild(leave);
      }
      if(r.source==='Board'&&r.active){
        card.appendChild(officeButton('Hand it back',function(){return '/myquests board-leave '+r.hold+' '+r.id;},'Press again to hand back '+r.title));
        card.appendChild(el('div','desc','Return to its notice board first.'));
      }
      ['Map','Compass'].forEach(function(label){
        var button=el('button','tsbtn',label);
        button.disabled=!Array.isArray(r.position)||!r.cell;
        if(button.disabled)button.title='This work has no verified marker location.';
        else button.onclick=function(){whenLeave(function(){close('');tell('quest-marker '+JSON.stringify({title:r.title,cell:r.cell,pos:r.position,map:r.map,compass:label==='Compass',openMap:label==='Map'}));});};
        card.appendChild(button);
      });
      wrap.appendChild(card);
    });
    if(!rows.length)wrap.appendChild(el('div','desc','No quests in this view.'));
    function tick(){clocks.forEach(function(c){var left=Math.max(0,Math.ceil((c.until-Date.now())/1000));c.element.textContent=left?'Take again in '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'Available again';});}
    tick();if(questClockTimer&&typeof clearInterval==='function')clearInterval(questClockTimer);if(clocks.length&&typeof setInterval==='function')questClockTimer=setInterval(tick,1000);
    if(!questRefreshTimer&&typeof setInterval==='function')questRefreshTimer=setInterval(function(){if(!S.officeArmed)net('/myquests');},10000);
    S.elBody.appendChild(wrap);
  }
  function questSettings(wrap,model) {
    if (!model) return;
    var card=el('div','card'); card.appendChild(el('div','name','Quest withdrawal'));
    var mins=document.createElement('input'),hours=document.createElement('input');
    var duration=Number(model.leaveSeconds)||0;
    [hours,mins].forEach(function(box){box.type='number';box.min='0';box.step='1';});
    hours.value=String(Math.floor(duration/3600));mins.value=String(Math.floor(duration/60)%60);mins.max='59';
    hours.setAttribute('aria-label','Quest wait hours');mins.setAttribute('aria-label','Quest wait minutes');
    var save=officeButton('Save',function(){
      var h=Number(hours.value),m=Number(mins.value);
      if(!Number.isSafeInteger(h)||h<0||!Number.isSafeInteger(m)||m<0||m>59||hours.value===''||mins.value===''){
        S.status='Use whole hours and minutes from 0 to 59.';S.statusKind='no';drawFoot();return '';
      }
      return '/questsettings leave '+(h*3600+m*60);
    });
    officeRow(card,'Wait after leaving work','',[hours,mins,save]);wrap.appendChild(card);
    var rewards=el('div','card'); rewards.appendChild(el('div','name','Guild quest rewards'));
    (Array.isArray(model.rows)?model.rows:[]).forEach(function(q){
      var id=String(q.id||'');if(!/^[a-z0-9_.-]+$/i.test(id))return;
      var gold=document.createElement('input'); gold.type='number';gold.min=String(q.min||0);
      if(Number.isFinite(q.max))gold.max=String(q.max);
      gold.step='1';gold.value=String(q.gold);
      gold.setAttribute('aria-label',String(q.name)+' gold');
      var mode=document.createElement('select');mode.setAttribute('aria-label',String(q.name)+' reward scope');
      [['new','New takers only'],['live','Everyone, live']].forEach(function(entry){
        var option=el('option','',entry[1]);option.value=entry[0];mode.appendChild(option);
      });
      mode.value=q.mode==='live'?'live':'new';
      var commit=officeButton('Save',function(){
        var n=Number(gold.value);
        if(gold.value===''||!Number.isSafeInteger(n)||n<Number(q.min||0)||(Number.isFinite(q.max)&&n>q.max)){
          S.status='Enter a whole reward within the allowed range.';S.statusKind='no';drawFoot();return '';
        }
        return '/questsettings pay '+id+' '+n+' '+mode.value;
      });
      officeRow(rewards,String(q.name||id),'',[gold,mode,commit]);
    });
    wrap.appendChild(rewards);
  }

  function stopClocks() {
    if(questClockTimer&&typeof clearInterval==='function')clearInterval(questClockTimer);questClockTimer=0;
    if(questRefreshTimer&&typeof clearInterval==='function')clearInterval(questRefreshTimer);questRefreshTimer=0;
  }
  K.page({
    name: 'quests', views: {'from:quests': questsView},
    tools: {quests: function (wrap, o) { questSettings(wrap,o.quests); }},
    drawnFrom: function (t) { return t.source === 'quests' ? {data: S.character} : null; },
    left: stopClocks,
    chosen: function (t) { if (t.source === 'quests') net('/myquests'); return false; },
    closed: function (wasShown) { stopClocks(); if (!wasShown) closeDestinationMap(); },
    isOpen: function () { return !!destinationPanel; },
    // The destination map stands alone over the world, so its Escape is heard with the menu shut too.
    keydownAlways: function (ev) {
      if (!destinationPanel || ev.key !== 'Escape') return false;
      ev.preventDefault(); closeDestinationMap(); return true;
    },
    api: {setQuestBearing: setQuestBearing, showDestinationMap: showDestinationMap, closeDestinationMap: closeDestinationMap}
  });
})();
