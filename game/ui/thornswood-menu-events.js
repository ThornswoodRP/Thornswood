'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Events: what is coming, and staff's own page for them.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var net = K.net, el = K.el, cap = K.cap, drawFoot = K.drawFoot, draw = K.draw;

  var eventDraft = {title:'',place:'',details:'',when:''}, eventSelected='', eventPerson='', eventQuery='', eventItem='', eventCount='1';

  function eventSend(row){return net('/event-v1 '+JSON.stringify(row));}
  function eventsView(staff){
    var data=S.events||{},rows=Array.isArray(data.rows)?data.rows:[];
    var toolbar=el('div','row');
    var refresh=el('button','tsbtn','Refresh');refresh.onclick=function(){eventSend(['view']);};toolbar.appendChild(refresh);S.elBody.appendChild(toolbar);
    if(data.error)S.elBody.appendChild(el('p','desc',data.error));
    if(data.canHost&&!staff){
      var form=el('div','card');form.appendChild(el('div','name',data.staff?'Publish an event':'Submit an event for staff approval'));
      [['title','Event name','text',70],['place','Meeting place','text',100],['when','Date and time (local)','datetime-local',0],['details','Details','text',340]].forEach(function(field){
        var label=el('label','desc',field[1]),box=el(field[0]==='details'?'textarea':'input','');if(box.tagName==='INPUT')box.type=field[2];box.value=eventDraft[field[0]];box.setAttribute('aria-label',field[1]);if(field[3])box.maxLength=field[3];box.oninput=function(){eventDraft[field[0]]=box.value;};label.appendChild(box);form.appendChild(label);
      });
      var send=el('button','tsbtn',data.staff?'Publish':'Submit');send.onclick=function(){var when=new Date(eventDraft.when).getTime();if(!Number.isFinite(when)){S.status='Choose a date and time.';S.statusKind='no';drawFoot();return;}eventSend(['create',eventDraft.title.trim(),eventDraft.place.trim(),eventDraft.details.trim(),when]);};form.appendChild(send);S.elBody.appendChild(form);
    }
    rows.forEach(function(e){
      if(!staff&&e.state!=='open'&&!e.mine&&!e.joined)return;
      var card=el('div','card');card.appendChild(el('div','name',e.title));card.appendChild(el('div','desc',String(e.host)+' · '+new Date(e.when).toLocaleString()+' · '+e.place));
      card.appendChild(el('div','desc',e.details));card.appendChild(el('div','desc',cap(e.state)+' · '+e.count+' signed up'));
      if(e.myReward)card.appendChild(el('div','desc',e.myReward));
      function action(label,verb){var b=el('button','tsbtn',label);b.onclick=function(){eventSend([verb,e.id,e.revision]);};card.appendChild(b);}
      if(!staff&&e.state==='open'&&!e.joined&&e.when>Date.now())action('Sign up','signup');
      if(!staff&&e.state==='open'&&e.joined&&!e.myReward)action('Withdraw','withdraw');
      if((staff||e.mine)&&['pending','open'].indexOf(e.state)>=0)action('Cancel','cancel');
      if(staff&&e.state==='pending')action('Approve','approve');
      if(staff&&e.state==='open')action('Close signups','close');
      if(staff&&Array.isArray(e.members)){
        e.members.forEach(function(member){
          var line=el('div','row');line.appendChild(el('span','desc',member.name+' #'+member.pid+(member.reward?' · '+member.reward.name+' × '+member.reward.count+' ('+member.reward.state+')':'')));
          if(e.when<=Date.now()&&['open','closed'].includes(e.state)&&(!member.reward||member.reward.state==='pending')){
            var select=el('button','tsbtn',member.reward?'Finish reward':'Reward');select.onclick=function(){eventSelected=e.id;eventPerson=String(member.pid);eventItem='';eventSend(['items',e.id,e.revision,eventQuery]);draw(true);};line.appendChild(select);
            if(eventSelected===e.id&&eventPerson===String(member.pid)){
              if(!member.reward){
                var query=el('input','');query.value=eventQuery;query.placeholder='Item name or form ID';query.setAttribute('aria-label','Find event reward');query.oninput=function(){eventQuery=query.value;};line.appendChild(query);
                var find=el('button','tsbtn','Find');find.onclick=function(){eventSend(['items',e.id,e.revision,eventQuery]);};line.appendChild(find);
                var item=el('select','');item.setAttribute('aria-label','Event reward item');var blank=el('option','','Choose item');blank.value='';item.appendChild(blank);(data.items||[]).forEach(function(row){var option=el('option','',row.name+' ('+row.desc+')');option.value=row.desc;item.appendChild(option);});item.value=eventItem;item.onchange=function(){eventItem=item.value;};line.appendChild(item);
                var count=el('input','');count.type='number';count.min='1';count.max='1000';count.value=eventCount;count.setAttribute('aria-label','Event reward count');count.oninput=function(){eventCount=count.value;};line.appendChild(count);
              }
              var give=el('button','tsbtn',member.reward?'Finish reward':'Give reward');give.onclick=function(){if(!member.reward&&(!eventItem||!Number.isInteger(Number(eventCount))||Number(eventCount)<1||Number(eventCount)>1000))return;eventSend(['reward',e.id,e.revision,member.pid,eventItem,Number(eventCount)]);};line.appendChild(give);
            }
          }
          card.appendChild(line);
        });
      }
      S.elBody.appendChild(card);
    });
    if(!rows.length)S.elBody.appendChild(el('p','lead',S.events?'No events listed.':'Loading events.'));
  }

  function isOurs(t) { return t.key === 'events' || t.key === 'staff-events'; }
  K.page({
    name: 'events',
    views: {'from:events': function () { eventsView(false); }, 'from:staff-events': function () { eventsView(true); }},
    drawnFrom: function (t) { return isOurs(t) ? {data: S.events} : null; },
    chosen: function (t) { if (isOurs(t)) eventSend(['view']); return false; },
    opened: function () { eventSend(['view']); return false; },
    character: function (next, before) {
      if(!next||next.creating||!before||before.creating||(S.events&&S.events.profile&&next.identity&&S.events.profile!==next.identity.profile)){S.events=null;eventSelected='';eventPerson='';eventItem='';eventDraft={title:'',place:'',details:'',when:''};eventQuery='';eventCount='1';}
    },
    api: {
      setEvents:function(v){
        var c=S.character;
        if(!v||!c||c.creating||!c.identity||Number(v.profile)!==Number(c.identity.profile))return;
        S.events=v; if(!S.events.staff){eventPerson='';eventItem='';}
        K.refresh(false);
      }
    }
  });
})();
