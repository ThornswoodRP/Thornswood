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

  var questFilter='All', questQuery='';
  var questRefreshTimer=0;
  var questCompass=null;
  function setQuestBearing(label){
    if(!label){if(questCompass)questCompass.style.display='none';return;}
    if(!questCompass){
      questCompass=el('div','','');questCompass.id='ts-quest-compass';
      questCompass.style.cssText='position:fixed;left:50%;top:12%;transform:translateX(-50%);pointer-events:none;z-index:4;color:#e9d19b;text-shadow:1px 1px 3px #000;font-size:16px;font-family:serif;white-space:pre;text-align:center';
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
    action('Clear marker',function(){mark(row,'map',false);mark(row,'compass',false);closeDestinationMap();});
    var closeButton=action('Close',closeDestinationMap);
    layer.appendChild(panel);document.body.appendChild(layer);drawMap();
    if(closeButton.focus)closeButton.focus();
    tell('map opened');
  }
  /* A place marked on the world map ('map') or under the compass: { title, cell, pos, map, quest }. */
  var marks=[];
  function marked(row, how) {
    return marks.some(function (m) { return m[how] && m.cell === row.cell && m.title === row.title && String(m.pos) === String(row.pos); });
  }
  function mark(row, how, on) {
    tell('quest-marker ' + JSON.stringify({title: row.title, cell: row.cell, pos: row.pos, map: row.map, quest: row.quest || '', compass: how === 'compass', on: on !== false}));
  }
  /* The menu closes and the world map opens there, with the mark on it. */
  function showOnMap(row) {
    whenLeave(function () {
      close('');
      tell('quest-marker ' + JSON.stringify({title: row.title, cell: row.cell, pos: row.pos, map: row.map, openMap: true}));
    });
  }
  function markButton(words, row, how) {
    var on = marked(row, how), b = K.press(words, function () { mark(row, how, !on); }, on ? 'primary' : '');
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.disabled = !row.cell || !Array.isArray(row.pos);
    return b;
  }

  /* The work taken on, off a board and from the guilds, as one list. */
  function work(){
    var data=(S.character&&S.character.activeQuests)||{};
    return (data.board||[]).map(function(r){
      return {source:'Board',kind:r.wanted?'Bounty':r.haul?'Haul':r.parcel?'Parcel':r.letter?'Letter':'Job',title:r.title||r.text,from:r.name,gold:r.reward,active:r.active!==false,
        waitUntil:r.waitUntil,cell:r.cell,pos:r.position,map:r.map,quest:'Board '+r.hold+' '+r.at,back:'/myquests board-leave '+r.hold+' '+r.n+' '+r.at,canLeave:true};
    }).concat((data.guild||[]).map(function(r){
      return {source:'Guild',kind:'Guild work',title:r.title,from:r.from,gold:r.gold,progress:r.progress,active:r.active,waitUntil:r.waitUntil,cell:r.cell,pos:r.position,map:r.map,
        quest:'Guild '+r.id,back:'/myquests leave '+r.id+(r.token?' '+r.token:''),canLeave:r.canLeave};
    }));
  }
  function progress(words){
    var parts=/^(\d+) \/ (\d+)$/.exec(words||'');
    return parts?[K.meter(100*parts[1]/parts[2]),parts[1]+' of '+parts[2]]:K.none('\u2014');
  }
  function kindOf(r){return K.dot(r.source==='Guild'?'violet':'gold',r.source);}
  function questsView(){
    var all=work(), words=questQuery.trim().toLowerCase(), finished=(S.character.activeQuests||{}).finished||[];
    function fits(r){return (questFilter==='All'||r.source===questFilter)&&(!words||(r.title+' '+(r.from||'')+' '+(r.kind||'')).toLowerCase().indexOf(words)>=0);}
    var open=all.filter(function(r){return r.active;}), rows=open.filter(fits), back=all.filter(function(r){return !r.active&&r.waitUntil;}).filter(fits), past=finished.filter(fits);
    function count(source){return open.filter(function(r){return r.source===source;}).length;}
    K.show(K.line(K.chips([['All','All, '+open.length],['Board','Board, '+count('Board')],['Guild','Guild, '+count('Guild')]],questFilter,function(k){questFilter=k;draw(true);}),null,
      K.search('Find a quest',questQuery,function(q){questQuery=q;draw(true);})),
    rows.length?K.table(['','Kind','What','Progress','From','Pays',{end:true}],rows.map(function(r){
      var buttons=[markButton('Map',r,'map'),markButton('Compass',r,'compass')];
      if(r.canLeave)buttons.push(K.press('Hand it back',function(){
        K.ask('Hand back: '+r.title+'?','You can take it again after the wait.','Hand it back',function(){mark(r,'map',false);mark(r,'compass',false);net(r.back);});
      },'bad'));
      return [kindOf(r),r.kind,r.title,progress(r.progress),el('span','dim',r.from||''),r.gold?K.number(r.gold):'',buttons];
    })):K.none('Nothing taken on'),
    back.length?[K.heading('Handed back'),K.table(['','What','From','Take again in'],back.map(function(r){
      return [kindOf(r),r.title,r.from||'',K.left(r.waitUntil,'now')];
    }))]:null,
    past.length?[K.heading('Finished'),K.table(['','Kind','What','From','Paid','When','Kept for'],past.map(function(r){
      return [kindOf(r),r.kind,r.title,r.from||'',r.paid?K.number(r.paid):'',K.day(r.at),K.left(r.keptTo,'')];
    }))]:null);
    if(!questRefreshTimer)questRefreshTimer=setInterval(function(){net('/myquests');},10000);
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
    if(questRefreshTimer)clearInterval(questRefreshTimer);questRefreshTimer=0;
  }
  K.share({mark: mark, showOnMap: showOnMap, marked: marked, markButton: markButton});
  K.page({
    name: 'quests', views: {'from:quests': questsView},
    tools: {quests: function (wrap, o) { questSettings(wrap,o.quests); }},
    drawnFrom: function (t) { return t.source === 'quests' ? {data: [S.character && S.character.activeQuests, marks]} : null; },
    left: stopClocks,
    chosen: function (t) { if (t.source === 'quests') net('/myquests'); return false; },
    // A mark goes with the work it was for.
    character: function (now) {
      if (!now || !now.activeQuests) return;
      var held = work().filter(function (r) { return r.active; }).map(function (r) { return r.quest; });
      marks.forEach(function (m) {
        if (!m.quest || held.indexOf(m.quest) >= 0) return;
        ['map', 'compass'].forEach(function (how) { if (m[how]) mark(m, how, false); });
      });
    },
    closed: function (wasShown) { stopClocks(); questQuery = ''; if (!wasShown) closeDestinationMap(); },
    isOpen: function () { return !!destinationPanel; },
    // The destination map stands alone over the world, so its Escape is heard with the menu shut too.
    keydownAlways: function (ev) {
      if (!destinationPanel || ev.key !== 'Escape') return false;
      ev.preventDefault(); closeDestinationMap(); return true;
    },
    api: {setQuestMarks: function (list) { marks = list || []; K.refresh(false); }, setQuestBearing: setQuestBearing, showDestinationMap: showDestinationMap, closeDestinationMap: closeDestinationMap}
  });
})();
