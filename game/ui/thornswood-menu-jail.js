'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  The jail ledger: who is in each jail, and the cells a guard locks.
*/
(function () {
  var K = window.thornswoodMenuKit;
  var el = K.el, officeButton = K.officeButton, officeRow = K.officeRow;

  var jailClockTimer=0;
  function officeJails(jails){
    var card=el('div','card');card.appendChild(el('div','name','Jail ledger'));
    var clocks=[];
    jails.forEach(function(jail){
      card.appendChild(el('div','name',jail.where));
      card.appendChild(el('div','desc',jail.people.length?'In the jail: '+jail.people.join(', '):'No characters currently in this jail.'));
      jail.cells.forEach(function(cell){
        var row=officeRow(card,cell.name,cell.locked?'Locked':'Unlocked',[]);
        if(cell.locked){var clock=el('span','dim',cell.lockedAt?'':' · Lock time unknown');row.appendChild(clock);if(cell.lockedAt)clocks.push({node:clock,at:cell.lockedAt});}
        if(jail.canLock){
          var action=officeButton(cell.locked?'Unlock':'Lock','/jailoffice '+(cell.locked?'unlock':'lock')+' '+cell.id);
          action.disabled=!cell.canLock;if(action.disabled)action.title='Stand within 15 m of this cell.';row.appendChild(action);
        }
      });
    });
    function tick(){clocks.forEach(function(c){var seconds=Math.max(0,Math.floor((Date.now()-c.at)/1000));c.node.textContent=' · Locked for '+Math.floor(seconds/60)+'m '+seconds%60+'s';});}
    tick();if(jailClockTimer&&typeof clearInterval==='function')clearInterval(jailClockTimer);if(clocks.length&&typeof setInterval==='function')jailClockTimer=setInterval(tick,1000);
    return card;
  }

  function stopClock() { if(jailClockTimer&&typeof clearInterval==='function')clearInterval(jailClockTimer);jailClockTimer=0; }
  K.share({officeJails: officeJails});
  K.page({name: 'jail', left: stopClock, closed: stopClock});
})();
