'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  You, Records: what was written down about you. Staff read anybody's on
  thornswood-menu-staff-record.js.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;

  function hold(key) { return key === 'elsewhere' ? 'Elsewhere' : K.holdName(key); }
  /* Up to two days in hours, so a new character's first evening is not 0 days. */
  function stayed(ms) {
    var hours = ms / 3600000;
    return hours >= 48 ? K.number(hours / 24) + ' days' : hours >= 1 ? K.number(hours) + ' h' : Math.floor(ms / 60000) + ' min';
  }
  function view() {
    var d = S.character.records;
    function count(n, more) { return (K.number(n) || '0') + (more ? ' \u00b7 ' + more : ''); }
    var fish = d.bigFish, sold = (Number(d.sold) || 0) + (Number(d.stallSold) || 0);
    var gold = (Number(d.saleGold) || 0) + (Number(d.stallGold) || 0);
    var metres = Number(d.walked) || 0, holds = d.holds || {};
    var names = Object.keys(holds).filter(function (k) { return holds[k] > 0; }).sort(function (a, b) { return holds[b] - holds[a]; });
    K.show(
      K.tiles([
        K.tile('Fish caught', count(d.fish, fish && 'biggest ' + fish.weight + ' lb ' + fish.name)),
        K.tile('Potions made', count(d.potions)),
        K.tile('Things sold', count(sold, gold && K.number(gold) + ' gold')),
        K.tile('Deaths', count(d.deaths, d.lastDeath && 'last in ' + hold(d.lastDeath))),
        K.tile('Ore mined', count(d.ore)),
        K.tile('Animals hunted', count(d.carcasses)),
        K.tile('Crops grown', count(d.crops)),
        K.tile('Walked', metres < 10000 ? (metres / 1000).toFixed(1) + ' km' : K.number(metres / 1000) + ' km')
      ], 4),
      K.heading('Time in each hold'),
      names.length ? K.table(['Hold', 'Time', ''], names.map(function (k) {
        return [hold(k), stayed(holds[k]), K.meter(100 * holds[k] / holds[names[0]])];
      })) : K.none('None yet'));
  }

  K.page({
    name: 'records', views: {'from:records': view},
    drawnFrom: function (t) { return t.key === 'records' ? {data: S.character.records} : null; }
  });
})();
