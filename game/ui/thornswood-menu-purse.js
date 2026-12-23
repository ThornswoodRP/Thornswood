'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  You, Purse: the gold carried and the trades made.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el;

  var purseOpen={};
  function purseView(){
    var data=S.character.purse,card=el('div','card');card.appendChild(el('div','name','Purse'));
    card.appendChild(el('div','desc',data.gold===null?'Gold unavailable':data.gold+' gold carried'));
    card.appendChild(el('div','name','Past trades'));
    (data.trades||[]).forEach(function(row){
      var details=el('details','card');details.open=!!purseOpen[row.id];details.ontoggle=function(){purseOpen[row.id]=details.open;};
      details.appendChild(el('summary','',String(row.them)+' · '+new Date(row.at).toLocaleString()));
      function pile(name,items,gold){details.appendChild(el('div','name',name));if(gold)details.appendChild(el('div','desc',gold+' gold'));(items||[]).forEach(function(item){details.appendChild(el('div','desc',item.c+' '+item.n));});if(!gold&&(!items||!items.length))details.appendChild(el('div','desc','Nothing'));}
      pile('You gave',row.gave,row.goldGave);pile('You received',row.got,row.goldGot);card.appendChild(details);
    });
    if(!data.trades||!data.trades.length)card.appendChild(el('div','desc','No recorded trades yet.'));
    S.elBody.appendChild(card);
  }

  K.page({
    name: 'purse', views: {'from:purse': purseView},
    drawnFrom: function (t) { return t.key === 'purse' ? {data: S.character} : null; }
  });
})();
