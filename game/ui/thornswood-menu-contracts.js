'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, People, Contracts: every contract written.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el;

  function staffContractsView() {
    var book = S.character.contracts;
    (book.signed || []).concat(book.all||[]).forEach(function(c){
      var card=el('div','card');
      card.appendChild(el('div','name','#'+c.n+' '+c.from+' and '+c.to));
      card.appendChild(el('div','desc',String(c.terms)));
      if(c.mark||c.otherMark) card.appendChild(el('div','desc',[c.mark,c.otherMark].filter(Boolean).join(' · ')));
      S.elBody.appendChild(card);
    });
    if (!(book.signed||[]).length && !(book.all||[]).length) S.elBody.appendChild(el('p','lead','No signed contracts.'));
  }

  K.page({
    name: 'contracts', views: {'from:contracts': staffContractsView},
    drawnFrom: function (t) { return t.key === 'staff-contracts' ? {data: S.character} : null; }
  });
})();
