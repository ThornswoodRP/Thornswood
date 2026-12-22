'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, World: time and weather, economy, spawns, patrols, announcements and the
  world NPC rules; and the announcement people see on their screen.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var net = K.net, el = K.el, cap = K.cap, drawFoot = K.drawFoot, confirmChoice = K.confirmChoice,
      draw = K.draw, tabOf = K.tabOf;

  var staffWorldData=null, worldFilter='',worldGroup='',announcementText='',announcementWhen='',announcementBanner=true,discordText='',discordWhen='',discordIntent=null,relayIntent=null;
  var announcementShown='',announcementLayer=null,announcementHide=0;

  function staffWorldView(kind){
    var d=staffWorldData&&staffWorldData.tab===kind?staffWorldData:null,wrap=el('div','cards');
    var tools=el('div','row'),refresh=el('button','tsbtn','Refresh');refresh.onclick=function(){net('/staffworld '+kind+' view');};tools.appendChild(refresh);wrap.appendChild(tools);
    if(!d){wrap.appendChild(el('p','desc','Loading the server view.'));S.elBody.appendChild(wrap);return;}
    if(d.said)wrap.appendChild(el('p','desc',d.said));
    if(!d.allowed){wrap.appendChild(el('p','desc','World access is unavailable.'));S.elBody.appendChild(wrap);return;}
    var card=el('div','card');card.appendChild(el('div','name',d.server==='dev'?'Dev server':'Main server'));wrap.appendChild(card);
    function field(label,value,parent){var row=el('div','row');row.appendChild(el('span','desc',label));row.appendChild(el('span','',value));(parent||card).appendChild(row);}
    function search(label,render){var input=el('input');input.setAttribute('aria-label',label);input.setAttribute('placeholder',label);input.value=worldFilter;input.oninput=function(){worldFilter=input.value;render();};tools.appendChild(input);}
    if(kind==='announcements'){
      var message=el('textarea');message.setAttribute('aria-label','Announcement text');message.maxLength=300;message.value=announcementText;message.oninput=function(){announcementText=message.value;};card.appendChild(message);
      var send=el('button','tsbtn primary','Send now');send.onclick=function(){var value=announcementText.trim();if(!value)return;confirmChoice('Send to '+d.server,'Send this announcement to everyone currently online on this server?',function(){net('/staffworld announcements send '+value.replace(/[\r\n]/g,' '));});};card.appendChild(send);
      card.appendChild(el('div','desc','Current game realm only.'));
      if(d.scheduled&&d.scheduled.editable){
        var schedule=el('input');schedule.type='datetime-local';schedule.setAttribute('aria-label','Send at local date and time');schedule.value=announcementWhen;schedule.oninput=function(){announcementWhen=schedule.value;};card.appendChild(schedule);
        var banner=el('label','row');var check=el('input');check.type='checkbox';check.checked=announcementBanner;check.onchange=function(){announcementBanner=check.checked;};banner.appendChild(check);banner.appendChild(el('span','desc','In-game banner'));card.appendChild(banner);
        var later=el('button','tsbtn','Schedule');later.onclick=function(){var message=announcementText.trim(),when=new Date(announcementWhen).getTime();if(!message||!Number.isSafeInteger(when)||when<Date.now())return;confirmChoice('Schedule announcement','Send to the current realm at '+new Date(when).toLocaleString()+'?',function(){net('/staffworld announcements schedule '+d.scheduled.revision+' '+when+' '+(announcementBanner?'banner':'notice')+' '+message.replace(/[\r\n]/g,' '));});};card.appendChild(later);
        var showNow=el('button','tsbtn','Send in-game now');showNow.onclick=function(){var message=announcementText.trim();if(!message)return;confirmChoice('Send to '+d.server,'Show this announcement in the current realm now?',function(){net('/staffworld announcements schedule '+d.scheduled.revision+' now '+(announcementBanner?'banner':'notice')+' '+message.replace(/[\r\n]/g,' '));});};card.appendChild(showNow);
        var queue=el('div','card');queue.appendChild(el('div','name','Scheduled announcements'));wrap.appendChild(queue);
        (d.scheduled.rows||[]).forEach(function(r){var line=el('div','card');line.appendChild(el('div','name',r.text));line.appendChild(el('div','desc',new Date(r.when).toLocaleString()+' · '+r.name+' · '+cap(r.status)));if(r.status==='sent'||r.status==='partial')line.appendChild(el('div','desc',r.dispatched+' of '+r.targeted+' published'));if(r.canCancel){var cancel=el('button','tsbtn','Cancel');cancel.onclick=function(){confirmChoice('Cancel announcement','Remove the queued announcement?',function(){net('/staffworld announcements cancel '+d.scheduled.revision+' '+r.id);});};line.appendChild(cancel);}queue.appendChild(line);});
      }

      if(d.discord){
        var destination=d.discord.target||d.server;
        var discordCard=el('div','card');discordCard.appendChild(el('div','name',destination==='dev'?'Discord · staff updates':'Discord · announcements'));wrap.appendChild(discordCard);
        if(!d.discord.available)discordCard.appendChild(el('div','desc',d.discord.error||'Discord scheduling is unavailable.'));
        else{
          if((d.discord.targets||[]).length>1){
            var chooseRealm=el('select');chooseRealm.setAttribute('aria-label','Discord destination');
            d.discord.targets.forEach(function(target){var option=el('option','',target==='main'?'Main announcements':'Dev staff updates');option.value=target;option.selected=target===destination;chooseRealm.appendChild(option);});
            chooseRealm.disabled=!!discordIntent;chooseRealm.onchange=function(){net('/staffworld announcements discord-view '+chooseRealm.value);};discordCard.appendChild(chooseRealm);
          }
          var discordMessage=el('textarea');discordMessage.setAttribute('aria-label','Discord announcement text');discordMessage.maxLength=300;discordMessage.value=discordText;discordMessage.oninput=function(){discordText=discordMessage.value;};discordCard.appendChild(discordMessage);
          var discordDate=el('input');discordDate.type='datetime-local';discordDate.setAttribute('aria-label','Discord announcement local date and time');discordDate.value=discordWhen;discordDate.oninput=function(){discordWhen=discordDate.value;};discordCard.appendChild(discordDate);
          function sendDiscord(when){
            var message=discordText.trim().replace(/[\r\n]/g,' ');if(!message||!Number.isSafeInteger(when))return;
            if((!discordIntent||discordIntent.when!==when||discordIntent.text!==message||discordIntent.target!==destination)&&when!==0&&when<Date.now()+10000)return;
            if(discordIntent&&(discordIntent.when!==when||discordIntent.text!==message||discordIntent.target!==destination)){S.status='Refresh or retry the pending Discord announcement before changing it.';S.statusKind='no';drawFoot();return;}
            if(!discordIntent){var bytes=new Uint32Array(4);if(window.crypto&&window.crypto.getRandomValues)window.crypto.getRandomValues(bytes);else return;discordIntent={id:'d'+Array.from(bytes,n=>n.toString(16).padStart(8,'0')).join(''),when:when,text:message,target:destination};}
            var intent=discordIntent;
            confirmChoice(when?'Schedule Discord announcement':'Send Discord announcement','Send to '+(intent.target==='dev'?'Dev staff updates':'Main announcements')+(when?' at '+new Date(when).toLocaleString():' now')+'?',function(){net('/staffworld announcements discord-send '+intent.target+' '+intent.id+' '+intent.when+' '+intent.text);});
          }
          var sendDiscordNow=el('button','tsbtn','Send Discord now');sendDiscordNow.onclick=function(){sendDiscord(0);};discordCard.appendChild(sendDiscordNow);
          var discordLater=el('button','tsbtn','Schedule Discord');discordLater.onclick=function(){sendDiscord(new Date(discordWhen).getTime());};discordCard.appendChild(discordLater);
          if(discordIntent){discordCard.appendChild(el('div','desc','Request '+discordIntent.id+' can be refreshed or retried.'));var retry=el('button','tsbtn','Retry pending request');retry.onclick=function(){if(discordIntent.target!==destination){net('/staffworld announcements discord-view '+discordIntent.target);return;}discordText=discordIntent.text;discordMessage.value=discordText;sendDiscord(discordIntent.when);};discordCard.appendChild(retry);}
          (d.discord.rows||[]).forEach(function(r){var line=el('div','card');line.appendChild(el('div','name',r.text));line.appendChild(el('div','desc',new Date(r.when).toLocaleString()+' · '+r.name+' · '+cap(r.state)));if(r.why)line.appendChild(el('div','desc',r.why));if(r.canCancel){var button=el('button','tsbtn','Cancel Discord');button.onclick=function(){confirmChoice('Cancel Discord announcement','Remove this scheduled Discord announcement for '+(destination==='dev'?'Dev staff updates':'Main announcements')+'?',function(){net('/staffworld announcements discord-cancel '+destination+' '+r.id);});};line.appendChild(button);}discordCard.appendChild(line);});
        }
      }
      if(d.relay){
        var relayCard=el('div','card');relayCard.appendChild(el('div','name','Game announcement destinations'));wrap.appendChild(relayCard);
        if(!d.relay.available)relayCard.appendChild(el('p','desc','The game announcement relay is unavailable.'));
        else{
          var target=d.relay.target,choose=el('select');choose.setAttribute('aria-label','Game announcement destination');
          (d.relay.targets||[]).forEach(function(value){var option=el('option','',value==='main'?'Main game':'Dev game');option.value=value;option.selected=target===value;choose.appendChild(option);});
          choose.disabled=!!relayIntent;choose.onchange=function(){net('/staffworld announcements relay-view '+choose.value);};relayCard.appendChild(choose);
          var text=el('textarea');text.setAttribute('aria-label','Relay announcement text');text.maxLength=300;text.value=relayIntent?relayIntent.text:'';relayCard.appendChild(text);
          var date=el('input');date.type='datetime-local';date.setAttribute('aria-label','Relay announcement local date and time');relayCard.appendChild(date);
          var bannerChoice=el('label','row'),bannerCheck=el('input');bannerCheck.type='checkbox';bannerCheck.checked=relayIntent?relayIntent.banner:true;bannerChoice.appendChild(bannerCheck);bannerChoice.appendChild(el('span','desc','In-game banner'));relayCard.appendChild(bannerChoice);
          function sendRelay(when){
            var message=text.value.trim().replace(/[\r\n]/g,' '),intent=relayIntent;
            if(intent){if(intent.target!==target){net('/staffworld announcements relay-view '+intent.target);return;}}
            else{if(!message||!Number.isSafeInteger(when)||when&&when<Date.now()+10000)return;var bytes=new Uint32Array(4);if(!window.crypto||!window.crypto.getRandomValues)return;window.crypto.getRandomValues(bytes);intent={id:Array.from(bytes,n=>n.toString(16).padStart(8,'0')).join(''),text:message,target:target,when:when,banner:bannerCheck.checked};}
            confirmChoice('Game announcement','Send to '+(intent.target==='main'?'Main game':'Dev game')+(intent.when?' at '+new Date(intent.when).toLocaleString():' now')+'?',function(){relayIntent=intent;net('/staffworld announcements relay-send '+intent.target+' '+intent.id+' '+intent.when+' '+(intent.banner?'banner':'notice')+' '+intent.text);});
          }
          var nowButton=el('button','tsbtn','Send to selected game');nowButton.onclick=function(){sendRelay(0);};relayCard.appendChild(nowButton);
          var laterButton=el('button','tsbtn','Schedule for selected game');laterButton.onclick=function(){sendRelay(new Date(date.value).getTime());};relayCard.appendChild(laterButton);
          if(relayIntent)relayCard.appendChild(el('p','desc','Retried requests keep the same event and destination.'));
          (d.relay.rows||[]).forEach(function(row){var item=el('div','card');item.appendChild(el('div','name',row.text));item.appendChild(el('div','desc',new Date(row.when).toLocaleString()+' / '+cap(row.state)+' / '+row.dispatched+' of '+row.targeted+' published'));if(row.canCancel){var cancel=el('button','tsbtn','Cancel game announcement');cancel.onclick=function(){confirmChoice('Cancel game announcement','Cancel the selected event?',function(){net('/staffworld announcements relay-cancel '+target+' '+row.id);});};item.appendChild(cancel);}relayCard.appendChild(item);});
        }
      }
      var history=el('div','card');history.appendChild(el('div','name','Sent'));(d.history||[]).forEach(function(row){history.appendChild(el('div','desc',new Date(row.at).toLocaleString()+' · '+row.by));history.appendChild(el('p','',row.text));});if(!(d.history||[]).length)history.appendChild(el('p','desc','No recent announcements.'));wrap.appendChild(history);
    }else if(kind==='time'){
      var t=d.time||{};field('Server clock',new Date(t.real).toLocaleString());field('Season',cap(t.season));field('Season changes',t.next?new Date(t.next).toLocaleString():'Unavailable');field('Outdoor temperature shift',Number.isFinite(t.shift)?t.shift+'°':'Unavailable');
      if(t.clock){
        var c=t.clock,gameDate=new Date(c.gameMs),clockCard=el('div','card');wrap.appendChild(clockCard);clockCard.appendChild(el('div','name','Game clock'));
        field('Current date and time',gameDate.toLocaleString(undefined,{timeZone:'UTC'}),clockCard);field('Game minutes per real minute',String(c.rate),clockCard);
        if(d.admin&&c.editable){
          var rate=el('input');rate.type='number';rate.min='1';rate.max='60';rate.step='1';rate.value=c.rate;rate.setAttribute('aria-label','Game minutes per real minute');clockCard.appendChild(rate);
          var saveRate=el('button','tsbtn','Save rate');saveRate.onclick=function(){var n=Number(rate.value);if(!Number.isInteger(n)||n<1||n>60)return;confirmChoice('Set game clock rate','Advance the realm calendar at '+n+' times real time?',function(){net('/staffworld time clock '+c.revision+' rate '+n);});};clockCard.appendChild(saveRate);
          var hour=el('input');hour.type='time';hour.value=gameDate.toISOString().slice(11,16);hour.setAttribute('aria-label','Set game hour');clockCard.appendChild(hour);
          var saveHour=el('button','tsbtn','Set time');saveHour.onclick=function(){if(!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(hour.value))return;confirmChoice('Set game time','Change the realm clock to '+hour.value+'?',function(){net('/staffworld time clock '+c.revision+' hour '+hour.value);});};clockCard.appendChild(saveHour);
          var reset=el('button','tsbtn','Reset to real calendar');reset.onclick=function(){confirmChoice('Reset game clock','Restore the default UTC hour and one-to-one calendar?',function(){net('/staffworld time clock '+c.revision+' reset');});};clockCard.appendChild(reset);
        }
      }
      if(d.admin&&t.epoch){var select=el('select');select.setAttribute('aria-label','Set season');['spring','summer','autumn','winter'].forEach(function(season){var option=el('option','',cap(season));option.value=season;option.selected=t.season===season;select.appendChild(option);});card.appendChild(select);var save=el('button','tsbtn','Set season');save.onclick=function(){confirmChoice('Change the season','The seasonal calendar will start the selected season now.',function(){net('/staffworld time season '+t.epoch+' '+select.value);});};card.appendChild(save);}
      if(t.weatherRules){
        var overrides=el('div','card');overrides.appendChild(el('div','name','Hold weather'));wrap.appendChild(overrides);
        (t.weatherRules.rows||[]).forEach(function(r){
          var line=el('div','card');overrides.appendChild(line);line.appendChild(el('div','name',r.name));field('Current sky',r.kind?cap(r.kind)+' · '+(r.forced?'Override':'Seasonal'):'Next seasonal roll',line);if(r.until)field('Until',new Date(r.until).toLocaleString(),line);
          if(!d.admin)return;
          var choose=el('select');choose.setAttribute('aria-label','Weather for '+r.name);[['clear','Clear'],['cloudy','Cloudy'],['rain','Rain'],['snow','Snow']].forEach(function(pair){var option=el('option','',pair[1]);option.value=pair[0];choose.appendChild(option);});choose.value=r.kind||'clear';line.appendChild(choose);
          var duration=el('input');duration.type='number';duration.min='1';duration.max='1440';duration.step='1';duration.value='30';duration.setAttribute('aria-label','Weather minutes for '+r.name);line.appendChild(duration);
          var save=el('button','tsbtn','Set weather');save.onclick=function(){var minutes=Number(duration.value);if(!Number.isInteger(minutes)||minutes<1||minutes>1440)return;confirmChoice('Set weather in '+r.name,'Apply this sky for '+minutes+' minutes?',function(){net('/staffworld time weather '+t.weatherRules.revision+' '+r.climate+' '+choose.value+' '+minutes);});};line.appendChild(save);
          if(r.forced){var reset=el('button','tsbtn','Resume seasonal weather');reset.onclick=function(){confirmChoice('Resume weather in '+r.name,'End the current weather override?',function(){net('/staffworld time weather '+t.weatherRules.revision+' '+r.climate+' normal 0');});};line.appendChild(reset);}
        });
      }
      var weather=el('div','card');weather.appendChild(el('div','name','Current shared weather'));(t.weather||[]).forEach(function(row){field(row.climate,cap(row.kind)+' · until '+new Date(row.until).toLocaleTimeString(),weather);});if(!(t.weather||[]).length)weather.appendChild(el('div','desc','No current shared weather rolls.'));wrap.appendChild(weather);
    }else if(kind==='economy'){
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
    }else if(kind==='spawns'){
      var v=d.spawns,rows=el('div','card');wrap.appendChild(rows);if(v){field('Controlled NPCs',String(v.runtime.controlled));field('Loaded',String(v.runtime.loaded));field('Commanded spawns',String(v.commanded));}
      var chips=el('div','row');card.appendChild(chips);
      var habitatQuery=el('input');habitatQuery.value=v&&v.query||'';habitatQuery.maxLength=120;habitatQuery.setAttribute('aria-label','Find a habitat');habitatQuery.placeholder='Hold, habitat or species';tools.appendChild(habitatQuery);
      function querySpawns(group,offset){net('/staffworld spawns query '+JSON.stringify([group,habitatQuery.value,offset]));}
      var find=el('button','tsbtn','Find');find.onclick=function(){querySpawns(v&&v.group||'all',0);};tools.appendChild(find);habitatQuery.onkeydown=function(e){if(e.key==='Enter'){e.preventDefault();find.click();}};
      var pages=el('div','row');rows.parentNode.appendChild(pages);
      if(v&&typeof v.total==='number'){
        var prev=el('button','tsbtn','Previous'),more=el('button','tsbtn','More');prev.disabled=v.offset<=0;more.disabled=v.offset+v.rows.length>=v.total;
        prev.onclick=function(){querySpawns(v.group,Math.max(0,v.offset-v.size));};more.onclick=function(){querySpawns(v.group,v.offset+v.size);};
        pages.appendChild(prev);pages.appendChild(el('span','desc',v.total?String(v.offset+1)+'–'+String(v.offset+v.rows.length)+' of '+v.total:'0 habitats'));pages.appendChild(more);
      }
      function renderSpawns(){
        rows.textContent='';
        if(!v){rows.appendChild(el('p','desc','Population service unavailable.'));return;}
        (v.rows||[]).forEach(function(r){
          var item=el('div','card'),setting=r.setting;rows.appendChild(item);
          field(r.key+' · '+(r.hold?cap(r.hold)+' · ':'')+r.habitat+' · '+r.kind+((r.species||[]).length?' · '+r.species.join(', '):''),(setting?(setting.value.cap===null?'Authored cap '+setting.caps.join(', '):'Cap '+setting.value.cap):r.cap===null?'No shared cap':'Cap '+r.cap)+' · '+(r.loadedAlive===null?'Loaded alive unavailable':r.loadedAlive+' loaded alive')+' · '+r.placed+' placed · '+(setting&&setting.value.returnMinutes!==null?setting.value.returnMinutes:r.returnMinutes)+' min'+(r.protected?' · '+r.protected+' protected':''),item);
          if(r.dungeon){
            var dungeon=r.dungeon;
            item.textContent='';field(dungeon.name+' / '+cap(dungeon.status),'Tier '+dungeon.tier+' / '+dungeon.alive+' of '+dungeon.cap+' alive / '+dungeon.defeated+' of '+dungeon.required+' hunt targets defeated',item);
            if(dungeon.cooldownEndsAt)item.appendChild(el('div','desc','Returns '+new Date(dungeon.cooldownEndsAt).toLocaleString()));
            if(d.canGo&&dungeon.canGo){var go=el('button','tsbtn','Go to it');go.onclick=function(){confirmChoice('Go to '+dungeon.name,'Move to the recorded dungeon point?',function(){net('/staffworld spawns goto '+JSON.stringify(r.key));});};item.appendChild(go);}
            if(!d.admin)return;
            function request(action,values){net('/staffworld spawns dungeon '+JSON.stringify([dungeon.id,dungeon.revision,dungeon.runId,dungeon.runRevision,action,values||null]));}
            if(dungeon.canEdit){
              function num(label,value,min,max){var line=el('label','row'),input=el('input');input.type='number';input.min=min;input.max=max;input.step=1;input.value=String(value);input.setAttribute('aria-label',label+' for '+dungeon.name);line.appendChild(el('span','desc',label));line.appendChild(input);item.appendChild(line);return input;}
              var limit=num('Cap',dungeon.cap,1,24),min=num('Return minimum seconds',dungeon.backMin,0,86400),max=num('Return maximum seconds',dungeon.backMax,0,86400);
              var save=el('button','tsbtn','Save dungeon limits');save.onclick=function(){var values=[Number(limit.value),Number(min.value),Number(max.value)];if(!values.every(Number.isInteger)||values[0]<1||values[0]>24||values[1]<0||values[2]>86400||values[2]<values[1])return;confirmChoice('Save dungeon limits','Apply these limits to the next run?',function(){request('save',values);});};item.appendChild(save);
            }
            if(dungeon.fill){var fill=el('button','tsbtn','Fill it now');fill.disabled=dungeon.filling;fill.onclick=function(){confirmChoice('Fill '+dungeon.name,'Queue the existing encounter within its cap. Everybody must be outside.',function(){request('fill');});};item.appendChild(fill);}
            if(dungeon.clear){var clear=el('button','tsbtn','Clear it');clear.onclick=function(){confirmChoice('Clear '+dungeon.name,'Suspend its live enemies while empty, preserving hunt targets and reward state?',function(){request('clear');});};item.appendChild(clear);}
            return;
          }
          if(!setting)return;
          field('Admitted',String(setting.admitted)+' including authored placements',item);
          if(d.canGo&&setting.canGo){var go=el('button','tsbtn','Go there');go.onclick=function(){confirmChoice('Go to '+r.key,'Move to the recorded outdoor location? Hostile creatures may be present.',function(){net('/staffworld spawns goto '+JSON.stringify(r.key));});};item.appendChild(go);}
          if(!d.admin||!v.editable)return;
          function input(label,settingValue,min,max,hint){var line=el('label','row'),box=el('input');line.appendChild(el('span','desc',label));box.type='number';box.min=min;box.max=max;box.step=1;box.value=settingValue===null?'':String(settingValue);box.placeholder=hint;box.setAttribute('aria-label',label+' for '+r.key);line.appendChild(box);item.appendChild(line);return box;}
          var capBox=input('Total cap',setting.value.cap,setting.placed,1000,'Authored: '+setting.caps.join(', ')),backBox=input('Return minutes',setting.value.returnMinutes,1,1440,'NPC rules or authored: '+setting.returns.join(', '));
          var actions=el('div','row'),save=el('button','tsbtn primary','Save'),reset=el('button','tsbtn','Reset');
          save.onclick=function(){var next={cap:capBox.value===''?null:Number(capBox.value),returnMinutes:backBox.value===''?null:Number(backBox.value)};
            if(next.cap!==null&&(!Number.isInteger(next.cap)||next.cap<setting.placed||next.cap>1000)||next.returnMinutes!==null&&(!Number.isInteger(next.returnMinutes)||next.returnMinutes<1||next.returnMinutes>1440))return;
            confirmChoice('Save habitat settings','New admissions and returns will use these settings. Existing authored actors stay in place.',function(){net('/staffworld spawns save '+v.revision+' '+JSON.stringify([r.key,next]));});};
          reset.onclick=function(){confirmChoice('Reset habitat settings','Restore the authored cap and NPC return rules?',function(){net('/staffworld spawns reset '+v.revision+' '+JSON.stringify([r.key]));});};actions.appendChild(save);actions.appendChild(reset);item.appendChild(actions);
        });
      }
      ['all','dungeons','wildlife','towns'].forEach(function(key){var b=el('button','tsbtn',cap(key));b.setAttribute('aria-pressed',v&&v.group===key?'true':'false');b.onclick=function(){querySpawns(key,0);};chips.appendChild(b);});renderSpawns();
    }
    S.elBody.appendChild(wrap);
  }
  function showAnnouncement(v){
    if(!v||typeof v.id!=='string'||v.id===announcementShown||typeof v.text!=='string'||v.text.length>300)return;
    announcementShown=v.id;if(announcementLayer)announcementLayer.remove();if(announcementHide)clearTimeout(announcementHide);
    var layer=el('div','');layer.setAttribute('role','status');layer.setAttribute('aria-label','Announcement from staff');
    layer.style.cssText=v.banner?'position:fixed;top:12%;left:50%;transform:translateX(-50%);max-width:70%;padding:18px 30px;text-align:center;font:18px Georgia,serif;color:#f8edcf;background:#211a12;border:1px solid #b8955a;z-index:2147482500;pointer-events:none':'position:fixed;left:24px;bottom:155px;max-width:45%;padding:10px 14px;font:16px Georgia,serif;color:#f8edcf;background:#211a12;border:1px solid #b8955a;z-index:2147482500;pointer-events:none';
    layer.appendChild(el('div','','Announcement from staff'));layer.appendChild(el('div','',v.text));document.body.appendChild(layer);announcementLayer=layer;
    announcementHide=setTimeout(function(){if(announcementLayer===layer){layer.remove();announcementLayer=null;}},10000);
  }

  function forgetDrafts() { announcementText='';announcementWhen='';discordText='';discordWhen='';discordIntent=null;relayIntent=null; }
  function mayRules(c) { return c.staffWorldRules===undefined?c.staffWorld:c.staffWorldRules; }
  function isOurs(t) { return !!t && t.source === 'staff-world'; }
  K.page({
    name: 'world', views: {'from:staff-world': function (t) { staffWorldView(t.sub); }},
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
        if(v.said&&v.tab==='announcements'&&(v.said.indexOf('Sent to ')===0||v.said==='That announcement was already sent.'||v.said==='Announcement scheduled.')){announcementText='';announcementWhen='';}
        if(v.tab==='announcements'&&discordIntent&&String(v.said||'').indexOf('Discord request refused. ')===0)discordIntent=null;
        if(v.tab==='announcements'&&discordIntent&&(v.said==='Discord announcement accepted.'||v.discord&&Array.isArray(v.discord.rows)&&(v.discord.target||v.server)===discordIntent.target&&v.discord.rows.some(r=>r.id===discordIntent.id))){
          discordText='';discordWhen='';discordIntent=null;
        }
        if(v.tab==='announcements'&&relayIntent&&v.relay&&v.relay.target===relayIntent.target&&Array.isArray(v.relay.rows)&&v.relay.rows.some(r=>r.id===relayIntent.id))relayIntent=null;
        if(v.tab==='announcements'&&relayIntent&&String(v.said||'').indexOf('Game announcement refused. ')===0)relayIntent=null;
        if(v.tab==='npcs'&&(!v.admin||v.said==='World NPC rule saved.'))S.typed['staff-npcs']={};
        staffWorldData=v;if(S.shown&&isOurs(tabOf(S.tab)))draw(true);
      }
    }
  });
})();
