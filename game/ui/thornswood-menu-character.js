'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  You, Character: the live portrait and the facts beside it.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var tell = K.tell, el = K.el, draw = K.draw;

  var portraitWanted = 0, portraitLive = false, portraitAngle = Math.PI;
  var portraitDrag = null;

  function syncPortrait() {
    var wanted = S.shown && S.tab === 'identity' && S.character && !S.character.creating && S.character.identity ? Number(S.character.identity.profile) : 0;
    if (!(Number.isSafeInteger(wanted) && wanted > 0)) wanted = 0;
    if (wanted === portraitWanted) return;
    if (portraitWanted) tell('portrait close');
    portraitWanted = wanted; portraitLive = false; portraitAngle = Math.PI; portraitDrag = null;
    if (wanted) tell('portrait open ' + wanted);
  }
  function rotatePortrait(delta) {
    if (!portraitLive || !Number.isFinite(delta)) return;
    portraitAngle = ((portraitAngle + delta + Math.PI) % (2*Math.PI) + 2*Math.PI) % (2*Math.PI) - Math.PI;
    tell('portrait turn ' + portraitWanted + ' ' + portraitAngle.toFixed(5));
  }
  function identityView() {
    var id = S.character.identity || {}, layout = el('div','identity-layout');
    var picture=el('div','identity-picture');picture.tabIndex=portraitLive?0:-1;
    picture.setAttribute('aria-label','Character portrait. Drag or use the left and right arrow keys to turn.');
    picture.onpointerdown=function(ev){
      if(!portraitLive||ev.button!==0)return;
      portraitDrag={x:ev.clientX,id:ev.pointerId};
      if(picture.setPointerCapture)picture.setPointerCapture(ev.pointerId);
      ev.preventDefault();
    };
    picture.onpointermove=function(ev){
      if(!portraitDrag||portraitDrag.id!==ev.pointerId)return;
      var dx=ev.clientX-portraitDrag.x;portraitDrag.x=ev.clientX;rotatePortrait(dx*0.012);
    };
    picture.onpointerup=picture.onpointercancel=picture.onlostpointercapture=function(){
      if(!portraitDrag)return;portraitDrag=null;if(S.shown&&S.tab==='identity')draw(false);
    };
    picture.onkeydown=function(ev){if(ev.key==='ArrowLeft'||ev.key==='ArrowRight'){rotatePortrait(ev.key==='ArrowLeft'?-0.18:0.18);ev.preventDefault();}};
    layout.appendChild(picture);
    var facts=el('div','identity-facts');facts.appendChild(el('div','name',id.name||'Character'));
    var details=[];if(id.profile)details.push('#'+id.profile);if(id.race)details.push(id.race);
    if(Number.isFinite(id.created)&&id.created>0)details.push(Math.max(0,Math.floor((Date.now()-id.created)/86400000))+' days since creation');
    if(Number.isFinite(id.trackedMs))details.push((id.trackedMs/3600000).toFixed(1)+' h played since tracking began');
    if(details.length)facts.appendChild(el('div','desc',details.join(' · ')));
    var tiles=el('div','identity-tiles');
    function tile(label,value){
      if(value===undefined||value===null||value==='')return;
      var card=el('div','card');card.appendChild(el('div','desc',label));card.appendChild(el('div','name',String(value)));tiles.appendChild(card);return card;
    }
    (id.memberships||[]).forEach(function(row){tile(row.kind==='faction'?'Faction':'Business',row.name+' · '+row.rank);});
    if(Array.isArray(id.offices)&&id.offices.length)tile('Offices',id.offices.join(', '));
    if(id.discord){tile('Discord roles',(id.discord.roles||[]).join(', ')||'None');tile('Patron tier',id.discord.patron||'None');}
    tile('Gold carried',id.gold);tile('Class',S.character['class']);tile('Profession',S.character.profession);
    tile('Speciality',S.character.half);tile('Skill points',S.character.points);
    if(id.hair&&id.hair.current&&/^#[0-9a-f]{6}$/i.test(id.hair.current.colour||'')){
      var hair=tile('Hair',id.hair.current.name),swatch=el('span','tag','');swatch.style.background=id.hair.current.colour;swatch.style.width='23px';swatch.style.height='18px';hair.appendChild(swatch);
    }
    facts.appendChild(tiles);layout.appendChild(facts);S.elBody.appendChild(layout);
  }

  K.page({
    name: 'character', views: {'from:identity': identityView},
    drawnFrom: function (t) { return t.key === 'identity' ? {data: S.character} : null; },
    beforeDraw: syncPortrait,
    rootClass: function () { return portraitWanted && portraitLive ? 'portrait-live' : ''; },
    holds: function () { return !!portraitDrag && S.tab === 'identity'; },
    closed: function (wasShown) { if (wasShown) syncPortrait(); },
    api: {
      setPortrait: function(profile,live){
        if(Number(profile)!==portraitWanted||!S.shown||S.tab!=='identity'||portraitLive===!!live)return;
        portraitLive=!!live;portraitDrag=null;
        if(S.root){S.root.classList.toggle('portrait-live',portraitLive);var picture=S.root.querySelector('.identity-picture');if(picture)picture.tabIndex=portraitLive?0:-1;}
      }
    }
  });
})();
