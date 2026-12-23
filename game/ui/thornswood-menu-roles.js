'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, Server, Roles: which staff role may do what.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var net = K.net, el = K.el, cap = K.cap, drawFoot = K.drawFoot, own = K.own,
      confirmChoice = K.confirmChoice, draw = K.draw;

  var roleDraftRevision = null, rolePendingRevision = null, rolePendingAt=0;

  function rolesView() {
    var page=S.view&&S.view.roles;
    if(!page)return;
    if(S.view.said)S.elBody.appendChild(el('div','said'+(S.view.ok===false?' no':''),S.view.said));
    if(page.error)S.elBody.appendChild(el('div','said no',page.error));
    var mine=S.typed.roles||(S.typed.roles={});
    if(rolePendingRevision!==null&&page.revision>rolePendingRevision&&S.view.ok!==false){
      S.typed.roles=mine={};rolePendingRevision=roleDraftRevision=null;
    }else if(S.view.ok===false||rolePendingAt&&Date.now()-rolePendingAt>15000){rolePendingRevision=null;}
    var stale=roleDraftRevision!==null&&roleDraftRevision!==page.revision;
    var row=el('div','row'), count=Object.keys(mine).length;
    var save=el('button','tsbtn primary','Save'), undo=el('button','tsbtn','Undo');
    var reset=el('button','tsbtn','Reset to defaults'), refresh=el('button','tsbtn','Refresh');
    save.disabled=!count||stale||!!page.error||rolePendingRevision!==null;
    undo.disabled=!count||rolePendingRevision!==null;
    reset.disabled=!!page.error||rolePendingRevision!==null;
    refresh.onclick=function(){rolePendingRevision=null;net('/menustaff view');};
    function change(role,key,value){
      if(roleDraftRevision===null)roleDraftRevision=page.revision;
      var id=JSON.stringify([role,key]);
      var previous=own(page.overrides[role],key)?page.overrides[role][key]:null;
      if(previous===value)delete mine[id];else mine[id]=value;
      if(!Object.keys(mine).length)roleDraftRevision=null;
    }
    undo.onclick=function(){S.typed.roles={};roleDraftRevision=rolePendingRevision=null;draw(true);};
    reset.onclick=function(){
      page.roles.filter(function(r){return !r.council;}).forEach(function(r){
        page.fields.forEach(function(f){change(r.name,f.key,null);});
      });
      draw(true);
    };
    save.onclick=function(){
      var edits=Object.keys(mine).map(function(id){return JSON.parse(id).concat([mine[id]]);});
      var line='/menustaff roles '+roleDraftRevision+' '+encodeURIComponent(JSON.stringify(edits));
      if(line.length>8000){S.status='Save fewer changes at a time.';S.statusKind='no';drawFoot();return;}
      if(net(line)){rolePendingRevision=roleDraftRevision;rolePendingAt=Date.now();draw(true);}
      else {S.status='Could not send permissions. Try again.';S.statusKind='no';drawFoot();}
    };
    row.appendChild(el('span','dim',stale?'Permissions changed. Undo to reload.':count?count+' unsaved':'Saved'));
    row.appendChild(undo);row.appendChild(refresh);row.appendChild(save);row.appendChild(reset);
    if(page.canCopy){
      var waiting=page.copy&&page.copy.state==='waiting';
      var copy=el('button','tsbtn',waiting?'Check copy':'Copy to Main');
      copy.disabled=!!count||stale||!!page.error||rolePendingRevision!==null;
      copy.onclick=function(){
        if(waiting){net('/menustaff rolecopy status');return;}
        confirmChoice('Copy to Main','Copy the saved Dev role permissions to Main? This changes Main staff access.',function(){net('/menustaff rolecopy '+page.revision);});
      };
      row.appendChild(copy);
    }

    S.elBody.appendChild(row);
    var layout=el('div','role-layout'), box=el('div');box.style.overflowX='auto';
    var table=el('table','role-grid');table.setAttribute('aria-label','Staff role permissions');
    var header=el('tr');header.appendChild(el('th','','Permission'));
    page.roles.forEach(function(r){header.appendChild(el('th','',r.name));});table.appendChild(header);
    page.fields.forEach(function(f){
      var tr=el('tr');tr.appendChild(el('th','',f.label));
      page.roles.forEach(function(r){
        var td=el('td'), id=JSON.stringify([r.name,f.key]);
        if(r.council){td.appendChild(el('span','role-always','always'));tr.appendChild(td);return;}
        var stored=own(page.overrides[r.name],f.key)?page.overrides[r.name][f.key]:null;
        var v=own(mine,id)?mine[id]:stored;
        var allowed=v===null?page.defaults[r.name][f.key]:v;
        var button=el('button','role-cell'+(allowed?' allowed':'')+(own(mine,id)?' changed':''),allowed?'yes':'no');
        button.setAttribute('aria-label',r.name+' — '+f.label);
        button.setAttribute('aria-pressed',String(allowed));
        button.title=(v===null?'Default: ':'Override: ')+(allowed?'allowed':'denied');
        button.disabled=stale||!!page.error||rolePendingRevision!==null;
        button.onclick=function(){change(r.name,f.key,!allowed);draw(true);};
        td.appendChild(button);tr.appendChild(td);
      });
      table.appendChild(tr);
    });
    box.appendChild(table);layout.appendChild(box);
    var ranks=el('div'), ranking=el('table','role-ranks');
    ranks.appendChild(el('div','name','Discord roles to ranks'));
    var head=el('tr');head.appendChild(el('th','','Discord role'));head.appendChild(el('th','','Rank'));ranking.appendChild(head);
    page.roles.forEach(function(role){
      var line=el('tr');line.appendChild(el('td','',role.name));line.appendChild(el('td','',role.council?'Council':cap(role.tier)));ranking.appendChild(line);
    });
    ranks.appendChild(ranking);layout.appendChild(ranks);S.elBody.appendChild(layout);
  }

  K.page({
    name: 'roles', views: {'via:roles': rolesView},
    data: function () { if (!S.view || !S.view.roles) { delete S.typed.roles; roleDraftRevision = rolePendingRevision = null; } }
  });
})();
