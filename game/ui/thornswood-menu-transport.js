'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Staff, World: the trade ships, the trade carts, and the carriages and ferries.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el, officeButton = K.officeButton, officeRow = K.officeRow;

  /* The trade ships' staff panel (#2700): ports, routes and ships, a draft staff confirm. */
  function officeShips() {
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', 'Trade ships'));
    card.appendChild(el('div', 'desc', 'The ports, routes and ships. Open a crate at a dock within a minute before, to make it a port. ' +
      'Every edit is a draft, and nothing changes until you confirm what the server proposes.'));
    officeRow(card, '', '', [officeButton('Ports and routes', '/ship staff')]);
    return card;
  }
  /* The trade carts' staff panel (#3158): cart stops, roads and carts, a draft staff confirm. */
  function officeCarts() {
    var card = el('div', 'card');
    card.appendChild(el('div', 'name', 'Trade carts'));
    card.appendChild(el('div', 'desc', 'The cart stops, the roads between them, and the carts. Open a crate at a stop within a minute ' +
      'before, to make it a cart stop. A road\'s minutes are the least a loaded cart takes on it. Every edit is a draft, and ' +
      'nothing changes until you confirm what the server proposes.'));
    officeRow(card, '', '', [officeButton('Cart stops and roads', '/cart staff')]);
    return card;
  }

  function rideCard() {
    var transport=el('div','card');
    transport.appendChild(el('div','name','Carriages and ferries'));
    officeRow(transport,'','',[officeButton('Fares and drivers','/ride staff all')]);
    return transport;
  }
  K.share({officeShips: officeShips, officeCarts: officeCarts, rideCard: rideCard});
  K.page({name: 'transport', tools: {
    ships: function (wrap) { wrap.appendChild(officeShips()); },
    carts: function (wrap, o) { wrap.appendChild(rideCard()); if (o.carts) wrap.appendChild(officeCarts()); }
  }});
})();
