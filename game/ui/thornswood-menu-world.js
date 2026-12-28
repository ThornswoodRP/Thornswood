'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  WHAT STAFF, WORLD SHARES: how its pages ask the server for what they show, and
  the banner people see on their screen. staff-world.ts is the other end. Each
  page has a file: thornswood-menu-world-time.js, -spawns.js, -announce.js,
  -patrols.js, -npcs.js, -activity.js, -dungeons.js and -events.js.

    K.worldPage(kind, draw, came)   one of those pages. draw(data, me) puts it
                         on the screen with K.show, again whenever the server
                         says something of it changed. came(data, me) looks at
                         an answer before it is drawn

    me.typed()           what is typed on it and not saved yet: leaving asks
    me.type(key, value)  keep one, or drop it with undefined
    me.field(key, words, value, wide)  a field: what is typed, or what is now
    me.unsaved(count)    how much is typed and not saved, kept right while they type
    me.draw()            draw it again
    me.send(what, fields)  a line to the server, fields as JSON
    me.no(words)         say what is wrong, in the foot
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var net = K.net, el = K.el, drawFoot = K.drawFoot, draw = K.draw, tabOf = K.tabOf;

  var staffWorldData=null,pages={};
  var announcementShown='',announcementLayer=null,announcementHide=0;

  function told(words,kind){S.status=words||'';S.statusKind=kind||'';drawFoot();}
  function worldPage(kind,draws,came){
    var key='staff-'+kind,counting=null,me={
      typed:function(){return S.typed[key]||(S.typed[key]={});},
      type:function(name,value){if(value===undefined)delete me.typed()[name];else me.typed()[name]=value;if(counting)counting();},
      unsaved:function(count){
        var s=el('span');
        counting=function(){s.textContent='';s.appendChild(K.unsaved(count?count():Object.keys(me.typed()).length));};
        counting();return s;
      },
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
  function staffWorldView(kind){
    var d=staffWorldData&&staffWorldData.tab===kind?staffWorldData:null;
    if(!d)K.show(K.none('Reading\u2026'));else pages[kind].draw(d,pages[kind].me);
  }
  function showAnnouncement(v){
    if(!v||typeof v.id!=='string'||v.id===announcementShown||typeof v.text!=='string'||v.text.length>300)return;
    announcementShown=v.id;if(announcementLayer)announcementLayer.remove();if(announcementHide)clearTimeout(announcementHide);
    var layer=el('div','');layer.setAttribute('role','status');layer.setAttribute('aria-label','Announcement from staff');
    layer.style.cssText='position:fixed;top:12%;left:50%;transform:translateX(-50%);max-width:min(70%,calc(1340*var(--hud)));padding:calc(18*var(--hud)) calc(30*var(--hud));text-align:center;font:calc(18*var(--hud)) Georgia,serif;color:#f8edcf;background:#211a12;border:1px solid #b8955a;z-index:2147482500;pointer-events:none';
    layer.appendChild(el('div','','Announcement from staff'));layer.appendChild(el('div','',v.text));document.body.appendChild(layer);announcementLayer=layer;
    announcementHide=setTimeout(function(){if(announcementLayer===layer){layer.remove();announcementLayer=null;}},10000);
  }

  /* World NPCs goes by the rules' own permission, so what is typed there outlives World's. */
  function forgetDrafts() { Object.keys(pages).forEach(function(kind){if(kind!=='npcs')S.typed['staff-'+kind]={};}); }
  function mayRules(c) { return c.staffWorldRules===undefined?c.staffWorld:c.staffWorldRules; }
  function isOurs(t) { return !!t && t.source === 'staff-world'; }
  K.page({
    name: 'world', views: {'from:staff-world': function (t) { staffWorldView(t.sub); }},
    drawnFrom: function (t) { return isOurs(t) ? {data: staffWorldData && staffWorldData.tab === t.sub ? staffWorldData.at : 0} : null; },
    left: function (t) { if (isOurs(t)) net('/staffworld '+t.sub+' close'); },
    closed: function (wasShown, t) { if (wasShown && isOurs(t)) net('/staffworld '+t.sub+' close'); },
    chosen: function (t) {
      if (!isOurs(t)) return false;
      staffWorldData=null;draw(true);net('/staffworld '+t.sub+' view');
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
        if(v.tab==='npcs'&&!v.admin)S.typed['staff-npcs']={};
        var page=pages[v.tab];
        if(!page)return;
        v.cameAt=Date.now();
        if(v.said)told(v.said,v.ok===false?'no':'ok');
        if(page.came)page.came(v,page.me);
        staffWorldData=v;if(S.shown&&isOurs(tabOf(S.tab)))draw(false);
      }
    }
  });
  K.share({worldPage: worldPage, told: told});
})();
