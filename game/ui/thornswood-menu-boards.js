'use strict';
/*
  The Esc menu (thornswood-menu.js has the frame, thornswood-menu-kit.js what
  every page shares).

  Notice boards moved to where the steward or staff stand, turned with Z, X and
  C. The steward's list is here, staff's on thornswood-menu-staff-boards.js.
*/
(function () {
  var K = window.thornswoodMenuKit, S = K.state;
  var el = K.el, officeSay = K.officeSay, officeRow = K.officeRow, reasonAction = K.reasonAction,
      draw = K.draw;

  /* Place the server-owned board and its drop box together, at the actor. */
  var boardPlacement=null;
  function officeBoards(boards){
    var card=el('div','card');card.appendChild(el('div','name','The notice boards'));
    card.appendChild(el('div','desc','Stand where the board should go. Choose its town, then set the rotation.'));
    (Array.isArray(boards)?boards:[]).forEach(function(h){
      var where=String(h.where||h.hold), row=officeRow(card,where,h.posts===undefined?'':h.posts+' posts up',[]);
      var start=el('button','tsbtn','Move it here');start.onclick=function(){
        placeBoard(String(h.hold),where,false);
      };row.appendChild(start);
      if(boardPlacement&&boardPlacement.hold===String(h.hold)){
        card.appendChild(el('div','desc','Rotation: '+boardPlacement.rotation+'°'));
        card.appendChild(boardTools());
      }
    });
    return card;
  }
  function placeBoard(hold,where,staff){boardPlacement={hold:hold,where:where,rotation:0,staff:staff};draw(true);}
  function boardTools(){
    var tools=el('div','row');
    [['Z −5°',-5],['X 180°',180],['C +5°',5]].forEach(function(spec){
      var button=el('button','tsbtn',spec[0]);button.onclick=function(){turnBoard(spec[1]);};tools.appendChild(button);
    });
    var set=el('button','tsbtn primary','Enter · Set');set.onclick=setBoardPosition;
    var cancel=el('button','tsbtn','Cancel');cancel.onclick=function(){boardPlacement=null;draw(true);};
    tools.appendChild(set);tools.appendChild(cancel);
    return tools;
  }
  /* The board staff are turning, over their list, or null. */
  function boardPlacer(){
    return boardPlacement&&K.sheet(boardPlacement.where+' board','where you stand, turned '+boardPlacement.rotation+'°',[boardTools()]);
  }
  function turnBoard(amount){
    if(!boardPlacement)return;
    boardPlacement.rotation=((boardPlacement.rotation+amount)%360+360)%360;draw(true);
  }
  function setBoardPosition(){
    if(!boardPlacement)return;
    var placement=boardPlacement;
    var send=function(reason){boardPlacement=null;officeSay('/board move '+placement.hold+' '+placement.rotation+(reason?' '+reason:''));draw(true);};
    if(placement.staff)reasonAction('Move '+placement.where+' board',send);
    else send('');
  }

  K.share({officeBoards: officeBoards, placeBoard: placeBoard, boardPlacer: boardPlacer});
  K.page({
    name: 'boards',
    left: function () { boardPlacement = null; },
    closed: function () { boardPlacement = null; },
    keydown: function (ev) {
      if (!boardPlacement || S.leaveChoice || ev.target && ['INPUT','TEXTAREA','SELECT'].includes(ev.target.tagName)) return false;
      var key=String(ev.key||'').toLowerCase();
      if(['z','x','c','enter'].includes(key)){ev.preventDefault();if(key==='enter')setBoardPosition();else turnBoard(key==='z'?-5:key==='x'?180:5);return true;}
      if(key==='escape'){ev.preventDefault();boardPlacement=null;draw(true);return true;}
      return false;
    }
  });
})();
