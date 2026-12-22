'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  You, Body, Health: wounds and illness.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var net = K.net, el = K.el, close = K.close;

  function healthView() {
    var health = el('div','card'); health.appendChild(el('div','name','Wounds and illness'));
    if (!S.character.health.length) health.appendChild(el('p','desc','No current wounds or illness.'));
    else {
      S.character.health.forEach(function (line) { health.appendChild(el('div','desc',String(line))); });
      var treat = el('button','tsbtn','Tend to wounds');
      treat.onclick = function () { close(''); net('/treat me'); };
      health.appendChild(treat);
    }
    S.elBody.appendChild(health);
  }

  K.page({
    name: 'health', views: {'from:health': healthView},
    drawnFrom: function (t) { return t.key === 'health' ? {data: S.character} : null; }
  });
})();
