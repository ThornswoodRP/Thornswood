'use strict';
/*
  The doors between the rooms of the five places that have a tier and are not
  on the tier table, each standing where Skyrim has it (#10508). The gamemode
  joins a place's rooms by the doors between them, so a stand-in world without
  these takes a back room for a dungeon of its own.

  ROOMS: a place's name to [its first room, its back room, the door out of the
  back room, the door into it]. stand(w) puts the doors into a stand-in world,
  before it boots.
*/
const ROOMS = {
  'Benkongerike': ['142e2:Dragonborn.esm', '1a7a8:Dragonborn.esm', '1a92d:Dragonborn.esm', '1a929:Dragonborn.esm'],
  'Bloodskal Barrow': ['142fc:Dragonborn.esm', '1e8cc:Dragonborn.esm', '1e8f5:Dragonborn.esm', '1b0ee:Dragonborn.esm'],
  'Forsaken Cave': ['1527e:Skyrim.esm', '2fd85:Skyrim.esm', '32812:Skyrim.esm', '32814:Skyrim.esm'],
  'Shimmermist Cave': ['1521c:Skyrim.esm', '1fc66:Skyrim.esm', '1fe78:Skyrim.esm', '1fe70:Skyrim.esm'],
  'Japhet\'s Folly': ['15281:Skyrim.esm', '414dd:Skyrim.esm', '41528:Skyrim.esm', '414e3:Skyrim.esm']
};

function stand(w) {
  Object.keys(ROOMS).forEach(function (name) {
    const [front, back, out, down] = ROOMS[name];
    w.ref(w.idOf(out), { base: '31897:Skyrim.esm', cell: back, pos: [0, 0, 0] });
    w.ref(w.idOf(down), { base: '31897:Skyrim.esm', cell: front, pos: [0, 0, 0] });
  });
}

module.exports = { ROOMS, stand };
